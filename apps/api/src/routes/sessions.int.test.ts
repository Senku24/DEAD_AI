import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { SessionEvent, SessionState } from '@dead-air/shared';
import { createApp, type AppDeps } from '../app';
import { loadConfig } from '../config/env';
import type { PrismaClient } from '../db/client';
import { createLogger } from '../logger';
import { createLlmProvider } from '../providers/llm/index';
import { case001 } from '../scenarios/case-001';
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

function build(env: Record<string, string> = {}) {
  const config = loadConfig({
    DATABASE_URL: 'postgres://x',
    SESSION_TOKEN_SECRET: 'token-secret',
    COOKIE_SECRET: 'cookie-secret',
    ALLOWED_ORIGINS: ORIGIN,
    ENABLE_DEMO_MODE: 'true',
    TRUST_PROXY: 'true',
    ...env,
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
  };
  return createApp(deps);
}

beforeEach(async () => {
  prisma = await resetTestDb();
  clock = new Date(T0);
  bus = new EventBus();
  app = build();
});

afterAll(async () => {
  await prisma?.$disconnect();
});

interface Player {
  sessionId: string;
  cookie: string;
  csrf: string;
}

function parseCookies(res: Response): Record<string, string> {
  const jar: Record<string, string> = {};
  for (const line of res.headers.getSetCookie()) {
    const [pair] = line.split(';');
    const [name, ...rest] = (pair ?? '').split('=');
    if (name) jar[name] = rest.join('=');
  }
  return jar;
}

async function create(
  ip = '10.0.0.1',
  cookie?: string,
): Promise<{ res: Response; player: Player }> {
  const res = await app.request('/v1/sessions', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: ORIGIN,
      'x-forwarded-for': ip,
      ...(cookie ? { cookie } : {}),
    },
    body: BODY,
  });
  const jar = parseCookies(res);
  const body = (await res
    .clone()
    .json()
    .catch(() => ({}))) as { sessionId?: string };
  return {
    res,
    player: {
      sessionId: body.sessionId ?? '',
      cookie: `da_session=${jar.da_session}; da_csrf=${jar.da_csrf}`,
      csrf: jar.da_csrf ?? '',
    },
  };
}

const get = (p: Player, path: string) =>
  app.request(`/v1${path}`, { headers: { cookie: p.cookie } });
const mutate = (p: Player, method: 'POST' | 'DELETE', path: string, csrf: string | null = p.csrf) =>
  app.request(`/v1${path}`, {
    method,
    headers: {
      cookie: p.cookie,
      origin: ORIGIN,
      ...(csrf === null ? {} : { 'x-csrf-token': csrf }),
    },
  });
const state = async (p: Player) =>
  (await (await get(p, `/sessions/${p.sessionId}/state`)).json()) as SessionState;

describe('POST /v1/sessions', () => {
  it('sets HttpOnly da_session and a readable da_csrf, and never puts the token in the body', async () => {
    const { res, player } = await create();
    expect(res.status).toBe(201);
    const cookies = res.headers.getSetCookie();
    const session = cookies.find((c) => c.startsWith('da_session='))!;
    const csrf = cookies.find((c) => c.startsWith('da_csrf='))!;
    expect(session).toMatch(/HttpOnly/i);
    expect(session).toMatch(/SameSite=Lax/i);
    expect(session).toMatch(/Path=\//);
    expect(session).toMatch(/Max-Age=86400/);
    expect(session).not.toMatch(/Secure/i);
    expect(csrf).not.toMatch(/HttpOnly/i);
    const body = (await res.json()) as { characters: unknown[] };
    expect(JSON.stringify(body)).not.toContain(parseCookies(res).da_session!);
    expect(body).toMatchObject({ phase: 'BRIEFING', deadlineAt: null });
    expect(body.characters).toHaveLength(5);
    expect(player.sessionId).toBeTruthy();
  });

  it('adds Secure in production', async () => {
    app = build({
      NODE_ENV: 'production',
      SESSION_TOKEN_SECRET: 'x'.repeat(32),
      COOKIE_SECRET: 'y'.repeat(32),
    });
    const { res } = await create();
    for (const line of res.headers.getSetCookie()) expect(line).toMatch(/Secure/);
  });

  it('rejects a disallowed or missing origin with 403 INVALID_REQUEST', async () => {
    const bad = await app.request('/v1/sessions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'https://evil.example' },
      body: BODY,
    });
    expect(bad.status).toBe(403);
    expect(((await bad.json()) as { error: { code: string } }).error.code).toBe('INVALID_REQUEST');
    const none = await app.request('/v1/sessions', { method: 'POST', body: BODY });
    expect(none.status).toBe(403);
  });

  it('falls back to the Referer origin when Origin is absent', async () => {
    const ok = await app.request('/v1/sessions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', referer: `${ORIGIN}/case/001/briefing` },
      body: BODY,
    });
    expect(ok.status).toBe(201);
    const bad = await app.request('/v1/sessions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', referer: 'https://evil.example/x' },
      body: BODY,
    });
    expect(bad.status).toBe(403);
  });

  it('rejects an invalid body', async () => {
    const res = await app.request('/v1/sessions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN },
      body: JSON.stringify({ scenarioId: 'nope' }),
    });
    expect(res.status).toBe(400);
  });

  it('allows 3 per IP per rolling hour and answers the 4th with 429', async () => {
    for (let i = 0; i < 3; i += 1) expect((await create('9.9.9.9')).res.status).toBe(201);
    const fourth = await create('9.9.9.9');
    expect(fourth.res.status).toBe(429);
    expect(((await fourth.res.json()) as { error: { code: string } }).error.code).toBe(
      'RATE_LIMITED',
    );
    expect((await create('8.8.8.8')).res.status).toBe(201);
    clock = new Date(T0.getTime() + 3_600_000 + 1000);
    expect((await create('9.9.9.9')).res.status).toBe(201);
  });

  it('takes the rightmost trusted hop, ignoring spoofed leftmost entries', async () => {
    for (let i = 0; i < 3; i += 1)
      expect((await create(`spoof-${i}, 7.7.7.7`)).res.status).toBe(201);
    expect((await create('spoof-x, 7.7.7.7')).res.status).toBe(429);
    const rows = await prisma.gameSession.findMany({ select: { ipHash: true } });
    expect(new Set(rows.map((r) => r.ipHash)).size).toBe(1);
  });

  it('honours TRUST_PROXY_HOPS and falls back to the connection address on short chains', async () => {
    app = build({ TRUST_PROXY_HOPS: '2' });
    for (let i = 0; i < 3; i += 1) await create(`5.5.5.5, proxy-${i}`);
    expect((await create('5.5.5.5, other')).res.status).toBe(429);
    // One entry with hops=2 is not trustworthy: shares the "unknown" connection bucket.
    for (let i = 0; i < 3; i += 1) expect((await create(`4.4.4.${i}`)).res.status).toBe(201);
    expect((await create('4.4.4.99')).res.status).toBe(429);
  });

  it('ignores x-forwarded-for entirely without trustProxy', async () => {
    app = build({ TRUST_PROXY: 'false' });
    for (let i = 0; i < 3; i += 1) expect((await create(`6.6.6.${i}`)).res.status).toBe(201);
    expect((await create('6.6.6.99')).res.status).toBe(429);
  });

  it('abandons the previous ACTIVE session of the same cookie and stores only hashes', async () => {
    const first = (await create('1.2.3.4')).player;
    await create('1.2.3.5', first.cookie);
    const row = await prisma.gameSession.findUniqueOrThrow({ where: { id: first.sessionId } });
    expect(row.status).toBe('ABANDONED');
    expect(row.publicTokenHash).not.toContain(first.cookie.split(';')[0]!.split('=')[1]!);
    expect(row.ipHash).toMatch(/^[0-9a-f]{64}$/);
    expect(row.ipHash).not.toContain('1.2.3.4');
  });
});

describe('session access', () => {
  it('state without the cookie is 404 SESSION_NOT_FOUND', async () => {
    const { player } = await create();
    const res = await app.request(`/v1/sessions/${player.sessionId}/state`);
    expect(res.status).toBe(404);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe(
      'SESSION_NOT_FOUND',
    );
  });

  it("session A's cookie on session B's id is 404", async () => {
    const a = (await create('1.1.1.1')).player;
    const b = (await create('2.2.2.2')).player;
    const res = await get(a, `/sessions/${b.sessionId}/state`);
    expect(res.status).toBe(404);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe(
      'SESSION_NOT_FOUND',
    );
  });

  it('GET /current resumes the cookie session and 404s without one', async () => {
    const { player } = await create();
    const res = await get(player, '/sessions/current');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ sessionId: player.sessionId, phase: 'BRIEFING' });
    expect((await app.request('/v1/sessions/current')).status).toBe(404);
  });

  it('GET /current is 404 for an abandoned session and resumable once expired', async () => {
    const first = (await create('1.2.3.4')).player;
    await create('1.2.3.5', first.cookie);
    expect((await get(first, '/sessions/current')).status).toBe(404);

    const p = (await create('3.3.3.3')).player;
    await mutate(p, 'POST', `/sessions/${p.sessionId}/start`);
    clock = new Date(T0.getTime() + 406_000);
    const res = await get(p, '/sessions/current');
    expect(await res.json()).toEqual({ sessionId: p.sessionId, phase: 'EXPIRED' });
  });
});

describe('start and state', () => {
  it('start without the CSRF header is 403 INVALID_REQUEST; a wrong token too', async () => {
    const { player } = await create();
    for (const token of [null, 'wrong']) {
      const res = await mutate(player, 'POST', `/sessions/${player.sessionId}/start`, token);
      expect(res.status).toBe(403);
      expect(((await res.json()) as { error: { code: string } }).error.code).toBe(
        'INVALID_REQUEST',
      );
    }
    expect((await state(player)).phase).toBe('BRIEFING');
  });

  it('start with a disallowed origin is 403 even with a valid token', async () => {
    const { player } = await create();
    const res = await app.request(`/v1/sessions/${player.sessionId}/start`, {
      method: 'POST',
      headers: {
        cookie: player.cookie,
        origin: 'https://evil.example',
        'x-csrf-token': player.csrf,
      },
    });
    expect(res.status).toBe(403);
  });

  it('start enters INTERROGATION with a 405s deadline and seeds briefing clues idempotently', async () => {
    const { player } = await create();
    const res = await mutate(player, 'POST', `/sessions/${player.sessionId}/start`);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ phase: 'INTERROGATION', serverNow: T0.toISOString() });

    clock = new Date(T0.getTime() + 60_000);
    const again = await mutate(player, 'POST', `/sessions/${player.sessionId}/start`);
    expect(((await again.json()) as { deadlineAt: string }).deadlineAt).toBe(
      new Date(T0.getTime() + 405_000).toISOString(),
    );

    const s = await state(player);
    expect(s.phase).toBe('INTERROGATION');
    expect(new Date(s.deadlineAt!).getTime() - new Date(s.startedAt!).getTime()).toBe(405_000);
    expect(s.startedAt).toBe(T0.toISOString());
    const briefing = case001.clues.filter((c) => c.alwaysAvailable).map((c) => c.id);
    expect(s.clues.map((c) => c.id).sort()).toEqual([...briefing].sort());
    expect(await prisma.sessionClue.count()).toBe(briefing.length);
    const row = await prisma.sessionClue.findFirstOrThrow();
    expect(row).toMatchObject({ discoveryMethod: 'briefing', sourceCharacterId: null });
  });

  it('moves through phases by the clock and persists them', async () => {
    const { player } = await create();
    await mutate(player, 'POST', `/sessions/${player.sessionId}/start`);
    clock = new Date(T0.getTime() + 301_000);
    expect((await state(player)).phase).toBe('EVIDENCE_REVIEW');
    expect((await prisma.gameSession.findFirstOrThrow()).phase).toBe('EVIDENCE_REVIEW');
    clock = new Date(T0.getTime() + 380_000);
    expect((await state(player)).phase).toBe('ACCUSATION');
  });

  it('shows the nudge only in EVIDENCE_REVIEW while a key clue is undiscovered', async () => {
    const { player } = await create();
    await mutate(player, 'POST', `/sessions/${player.sessionId}/start`);
    expect((await state(player)).nudge).toBeNull();
    clock = new Date(T0.getTime() + 301_000);
    expect((await state(player)).nudge).toBe(case001.nudge);
    for (const clueId of ['clue_medical_window', 'clue_audio_anomaly', 'clue_access_log']) {
      await prisma.sessionClue.create({
        data: {
          sessionId: player.sessionId,
          clueId,
          sourceCharacterId: 'soren',
          discoveryMethod: 'test',
        },
      });
    }
    const s = await state(player);
    expect(s.nudge).toBeNull();
    expect(s.evidenceSourceCharacterIds).toEqual(['soren']);
  });

  it('reports interrogated characters and voice turns remaining', async () => {
    const { player } = await create();
    await mutate(player, 'POST', `/sessions/${player.sessionId}/start`);
    const base = { sessionId: player.sessionId, content: 'hi' };
    await prisma.characterMessage.createMany({
      data: [
        { ...base, characterId: 'celia', role: 'USER', interactionMode: 'VOICE' },
        { ...base, characterId: 'celia', role: 'CHARACTER' },
        { ...base, characterId: 'jonah', role: 'CHARACTER' },
      ],
    });
    const s = await state(player);
    expect(s.interrogatedCharacterIds).toEqual(['celia']);
    expect(s.voice).toEqual({
      enabled: true,
      sttAvailable: false,
      ttsAvailable: false,
      narratorAvailable: false,
      turnsRemaining: 14,
    });
    expect(s.demoMode).toBe(true);
    expect(s.accusation).toBeNull();
  });

  it('never leaks the solution or any scenario secret', async () => {
    const { player } = await create();
    await mutate(player, 'POST', `/sessions/${player.sessionId}/start`);
    clock = new Date(T0.getTime() + 301_000);
    const text = JSON.stringify(await state(player));
    expect(text).not.toMatch(/murdererId|killerId|solution/);
    const secrets = case001.characters.flatMap((c) => [
      ...c.privateKnowledge,
      ...c.secrets.map((x) => x.content),
    ]);
    const reveal = [...case001.solution.revealCorrect, ...case001.solution.revealIncorrect];
    expect(secrets.length).toBeGreaterThan(0);
    for (const s of [...secrets, ...reveal]) expect(text).not.toContain(s);
  });
});

describe('expiry', () => {
  it('past the deadline: EXPIRED loss, one event row, one bus publish, idempotent', async () => {
    const { player } = await create();
    await mutate(player, 'POST', `/sessions/${player.sessionId}/start`);
    const events: SessionEvent[] = [];
    bus.subscribe(player.sessionId, (e) => events.push(e));

    clock = new Date(T0.getTime() + 406_000);
    const s = await state(player);
    expect(s.phase).toBe('EXPIRED');
    expect(s.status).toBe('EXPIRED');
    expect(s.accusation).toEqual({ suspectId: null });
    await state(player);

    const row = await prisma.gameSession.findFirstOrThrow();
    expect(row).toMatchObject({
      status: 'EXPIRED',
      phase: 'EXPIRED',
      accusedSuspectId: null,
      isCorrect: false,
    });
    expect(row.accusedAt?.toISOString()).toBe(new Date(T0.getTime() + 405_000).toISOString());
    expect(await prisma.gameEvent.count({ where: { type: 'session.expired' } })).toBe(1);
    expect(events).toEqual([{ type: 'session.expired' }]);
  });

  it('concurrent reads past the deadline write exactly one event and end EXPIRED', async () => {
    const { player } = await create();
    await mutate(player, 'POST', `/sessions/${player.sessionId}/start`);
    clock = new Date(T0.getTime() + 406_000);
    const [a, b] = await Promise.all([state(player), state(player)]);
    expect([a.phase, b.phase]).toEqual(['EXPIRED', 'EXPIRED']);
    expect(await prisma.gameEvent.count({ where: { type: 'session.expired' } })).toBe(1);
    expect(await prisma.gameSession.findFirstOrThrow()).toMatchObject({
      status: 'EXPIRED',
      phase: 'EXPIRED',
    });
  });

  it('does not expire a session that already accused', async () => {
    const { player } = await create();
    await mutate(player, 'POST', `/sessions/${player.sessionId}/start`);
    await prisma.gameSession.update({
      where: { id: player.sessionId },
      data: {
        accusedAt: new Date(T0.getTime() + 100_000),
        accusedSuspectId: 'mara',
        isCorrect: true,
      },
    });
    clock = new Date(T0.getTime() + 500_000);
    const s = await state(player);
    expect(s.phase).toBe('REVEAL');
    expect(s.accusation).toEqual({ suspectId: 'mara' });
    expect(await prisma.gameEvent.count()).toBe(0);
  });

  it('cannot start an expired session', async () => {
    const { player } = await create();
    await mutate(player, 'POST', `/sessions/${player.sessionId}/start`);
    clock = new Date(T0.getTime() + 406_000);
    const res = await mutate(player, 'POST', `/sessions/${player.sessionId}/start`);
    expect(res.status).toBe(409);
  });
});

describe('messages and delete', () => {
  it("lists one character's USER/CHARACTER messages, excluding SYSTEM and other characters", async () => {
    const { player } = await create();
    const base = { sessionId: player.sessionId };
    await prisma.characterMessage.create({
      data: { ...base, characterId: 'mara', role: 'USER', content: 'q1' },
    });
    await prisma.characterMessage.create({
      data: { ...base, characterId: 'mara', role: 'SYSTEM', content: 'internal' },
    });
    await prisma.characterMessage.create({
      data: {
        ...base,
        characterId: 'mara',
        role: 'CHARACTER',
        content: 'a1',
        interactionMode: 'VOICE',
      },
    });
    await prisma.characterMessage.create({
      data: { ...base, characterId: 'soren', role: 'CHARACTER', content: 'other' },
    });
    const res = await get(player, `/sessions/${player.sessionId}/characters/mara/messages`);
    const body = (await res.json()) as { role: string; content: string; mode: string }[];
    expect(body.map((m) => [m.role, m.content, m.mode])).toEqual([
      ['USER', 'q1', 'TEXT'],
      ['CHARACTER', 'a1', 'VOICE'],
    ]);
    const bad = await get(player, `/sessions/${player.sessionId}/characters/nobody/messages`);
    expect(bad.status).toBe(400);
  });

  it('DELETE requires CSRF, cascades every table and clears both cookies', async () => {
    const { player } = await create();
    await mutate(player, 'POST', `/sessions/${player.sessionId}/start`);
    await prisma.characterMessage.create({
      data: { sessionId: player.sessionId, characterId: 'mara', role: 'USER', content: 'x' },
    });
    await prisma.characterMemory.create({
      data: { sessionId: player.sessionId, characterId: 'mara' },
    });
    await prisma.gameEvent.create({ data: { sessionId: player.sessionId, type: 't' } });

    expect((await mutate(player, 'DELETE', `/sessions/${player.sessionId}`, null)).status).toBe(
      403,
    );
    const res = await mutate(player, 'DELETE', `/sessions/${player.sessionId}`);
    expect(res.status).toBe(204);
    for (const line of res.headers.getSetCookie()) expect(line).toMatch(/Max-Age=0|Expires=/);
    expect(
      res.headers
        .getSetCookie()
        .map((l) => l.split('=')[0])
        .sort(),
    ).toEqual(['da_csrf', 'da_session']);
    expect(await prisma.gameSession.count()).toBe(0);
    expect(await prisma.characterMessage.count()).toBe(0);
    expect(await prisma.characterMemory.count()).toBe(0);
    expect(await prisma.sessionClue.count()).toBe(0);
    expect(await prisma.gameEvent.count()).toBe(0);
  });
});
