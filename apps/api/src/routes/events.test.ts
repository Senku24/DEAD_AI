import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { SessionEvent } from '@dead-air/shared';
import { createApp, type AppDeps } from '../app';
import { loadConfig } from '../config/env';
import type { PrismaClient } from '../db/client';
import { createLogger } from '../logger';
import { createLlmProvider } from '../providers/llm/index';
import { EventBus } from '../services/infra/event-bus';
import { MemoryKv } from '../services/infra/kv';
import { resetTestDb } from '../test/setup-db';

const ORIGIN = 'http://localhost:3000';
const T0 = new Date('2026-03-01T12:00:00Z');
const BODY = JSON.stringify({ scenarioId: 'dead-air-case-001', mode: 'TEXT', locale: 'en' });

let prisma: PrismaClient;
let clock: Date;
let bus: EventBus;
let app: ReturnType<typeof createApp>;

beforeEach(async () => {
  prisma = await resetTestDb();
  clock = new Date(T0);
  bus = new EventBus();
  const config = loadConfig({
    DATABASE_URL: 'postgres://x',
    SESSION_TOKEN_SECRET: 'token-secret',
    COOKIE_SECRET: 'cookie-secret',
    ALLOWED_ORIGINS: ORIGIN,
    ENABLE_DEMO_MODE: 'true',
    TRUST_PROXY: 'true',
  });
  const deps: AppDeps = {
    config,
    prisma,
    kv: new MemoryKv(),
    llm: createLlmProvider(config),
    stt: null,
    tts: null,
    bus,
    logger: createLogger('silent'),
    now: () => clock,
    sse: { clockIntervalMs: 40, pingIntervalMs: 60 },
  };
  app = createApp(deps);
});

afterAll(async () => {
  await prisma?.$disconnect();
});

async function createPlayer(ip = '10.0.0.1') {
  const res = await app.request('/v1/sessions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: ORIGIN, 'x-forwarded-for': ip },
    body: BODY,
  });
  const jar: Record<string, string> = {};
  for (const line of res.headers.getSetCookie()) {
    const [pair] = line.split(';');
    const [name, ...rest] = (pair ?? '').split('=');
    if (name) jar[name] = rest.join('=');
  }
  const body = (await res.json()) as { sessionId: string };
  return {
    sessionId: body.sessionId,
    cookie: `da_session=${jar.da_session}; da_csrf=${jar.da_csrf}`,
    csrf: jar.da_csrf ?? '',
  };
}

interface Frame {
  event?: string;
  data?: string;
  comment?: string;
}

/** Reads SSE frames off the stream, buffering partial chunks. */
function frameReader(res: Response) {
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const next = async (): Promise<Frame> => {
    for (;;) {
      const end = buffer.indexOf('\n\n');
      if (end >= 0) {
        const raw = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        const frame: Frame = {};
        for (const line of raw.split('\n')) {
          if (line.startsWith(':')) frame.comment = line.slice(1).trim();
          else if (line.startsWith('event:')) frame.event = line.slice(6).trim();
          else if (line.startsWith('data:')) frame.data = line.slice(5).trim();
        }
        return frame;
      }
      const { done, value } = await reader.read();
      if (done) throw new Error('stream ended');
      buffer += decoder.decode(value, { stream: true });
    }
  };
  const until = async (pred: (f: Frame) => boolean): Promise<Frame> => {
    for (let i = 0; i < 50; i++) {
      const f = await next();
      if (pred(f)) return f;
    }
    throw new Error('frame not found');
  };
  return { next, until, cancel: () => reader.cancel() };
}

const open = (p: { sessionId: string; cookie: string }) =>
  app.request(`/v1/sessions/${p.sessionId}/events`, { headers: { cookie: p.cookie } });

const waitFor = async (cond: () => boolean) => {
  for (let i = 0; i < 100 && !cond(); i++) await new Promise((r) => setTimeout(r, 10));
  expect(cond()).toBe(true);
};

describe('GET /v1/sessions/:sessionId/events', () => {
  it('streams session.clock first, forwards bus events, pings, and unsubscribes on abort', async () => {
    const p = await createPlayer();
    const res = await open(p);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(/text\/event-stream/);
    const frames = frameReader(res);

    const first = await frames.next();
    expect(first.event).toBe('session.clock');
    expect(JSON.parse(first.data!)).toMatchObject({ type: 'session.clock', phase: 'BRIEFING' });
    expect(bus.listenerCount(p.sessionId)).toBe(1);

    const clue = {
      id: 'clue-x',
      title: 'T',
      description: 'D',
      sourceCharacterId: null,
      annotation: '',
      image: null,
      alwaysAvailable: false,
      discoveredAt: T0.toISOString(),
    };
    bus.publish(p.sessionId, { type: 'clue.discovered', clue } as unknown as SessionEvent);
    const forwarded = await frames.until((f) => f.event === 'clue.discovered');
    expect(JSON.parse(forwarded.data!)).toMatchObject({
      type: 'clue.discovered',
      clue: { id: 'clue-x' },
    });

    await frames.until((f) => f.comment === 'ping');
    // The interval keeps emitting clocks.
    await frames.until((f) => f.event === 'session.clock');

    await frames.cancel();
    await waitFor(() => bus.listenerCount(p.sessionId) === 0);
  });

  it('detects expiry on a clock tick and pushes session.expired', async () => {
    const p = await createPlayer();
    await app.request(`/v1/sessions/${p.sessionId}/start`, {
      method: 'POST',
      headers: { cookie: p.cookie, origin: ORIGIN, 'x-csrf-token': p.csrf },
    });
    const frames = frameReader(await open(p));
    expect(JSON.parse((await frames.next()).data!)).toMatchObject({ phase: 'INTERROGATION' });

    clock = new Date(T0.getTime() + 24 * 3600 * 1000);
    const expired = await frames.until((f) => f.event === 'session.expired');
    expect(JSON.parse(expired.data!)).toEqual({ type: 'session.expired' });
    await frames.cancel();
  });

  it('returns the 404 envelope without a cookie or with a foreign session', async () => {
    const a = await createPlayer('10.0.0.1');
    const b = await createPlayer('10.0.0.2');

    const anon = await app.request(`/v1/sessions/${a.sessionId}/events`);
    expect(anon.status).toBe(404);
    expect(anon.headers.get('content-type')).toMatch(/application\/json/);
    expect(await anon.json()).toMatchObject({ error: { code: 'SESSION_NOT_FOUND' } });

    const foreign = await app.request(`/v1/sessions/${a.sessionId}/events`, {
      headers: { cookie: b.cookie },
    });
    expect(foreign.status).toBe(404);
    expect(bus.listenerCount(a.sessionId)).toBe(0);
  });
});
