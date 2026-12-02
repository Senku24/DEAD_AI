import { Writable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { ApiErrorSchema } from '@dead-air/shared';
import { createApp, type AppDeps } from './app';
import { loadConfig } from './config/env';
import type { PrismaClient } from './db/client';
import { createLogger } from './logger';
import { createLlmProvider } from './providers/llm/index';
import { ApiError } from './middleware/errors';
import { EventBus } from './services/infra/event-bus';
import { MemoryKv } from './services/infra/kv';

const baseEnv = {
  DATABASE_URL: 'postgres://x',
  SESSION_TOKEN_SECRET: 's',
  COOKIE_SECRET: 'c',
  ALLOWED_ORIGINS: 'http://localhost:3000',
  ENABLE_DEMO_MODE: 'true',
};

function makeDeps(over: Partial<AppDeps> = {}, env: Record<string, string> = {}): AppDeps {
  const config = loadConfig({ ...baseEnv, ...env });
  return {
    config,
    prisma: { $queryRaw: async () => [{ '?column?': 1 }] } as unknown as PrismaClient,
    kv: new MemoryKv(),
    llm: createLlmProvider(config),
    stt: null,
    tts: null,
    bus: new EventBus(),
    logger: createLogger('silent'),
    now: () => new Date('2026-01-01T00:00:00Z'),
    ...over,
  };
}

describe('GET /v1/health', () => {
  it('reports demo mode, no redis, no voice', async () => {
    const res = await createApp(makeDeps()).request('/v1/health');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      status: 'ok',
      db: true,
      redis: null,
      ai: 'demo',
      voice: { stt: false, tts: false },
    });
  });

  it('reports degraded when the database query fails', async () => {
    const prisma = {
      $queryRaw: async () => {
        throw new Error('db down');
      },
    } as unknown as PrismaClient;
    const res = await createApp(makeDeps({ prisma })).request('/v1/health');
    const body = (await res.json()) as { status: string; db: boolean };
    expect(body).toMatchObject({ status: 'degraded', db: false });
  });

  it('reports redis health via kv when configured and live ai/voice flags', async () => {
    const kv = new MemoryKv();
    kv.healthy = async () => false;
    const deps = makeDeps(
      {
        kv,
        stt: { transcribe: async () => ({ text: '' }) },
        tts: { stream: async () => new ReadableStream() },
      },
      {
        REDIS_URL: 'redis://localhost:1',
        OPENAI_API_KEY: 'k',
        OPENAI_TEXT_MODEL: 'm',
        ENABLE_DEMO_MODE: 'false',
      },
    );
    const res = await createApp(deps).request('/v1/health');
    expect(await res.json()).toEqual({
      status: 'ok',
      db: true,
      redis: false,
      ai: 'live',
      voice: { stt: true, tts: true },
    });
  });
});

describe('request id', () => {
  it('echoes a valid incoming id and replaces an invalid one', async () => {
    const app = createApp(makeDeps());
    const ok = await app.request('/v1/health', { headers: { 'x-request-id': 'abcd-1234-efgh' } });
    expect(ok.headers.get('x-request-id')).toBe('abcd-1234-efgh');
    const bad = await app.request('/v1/health', { headers: { 'x-request-id': 'bad id!' } });
    expect(bad.headers.get('x-request-id')).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe('error envelope', () => {
  it('returns a 404 envelope for unknown routes', async () => {
    const res = await createApp(makeDeps()).request('/v1/nope');
    expect(res.status).toBe(404);
    const body = ApiErrorSchema.parse(await res.json());
    expect(body.error.code).toBe('INVALID_REQUEST');
    expect(body.error.requestId).toBe(res.headers.get('x-request-id'));
  });

  it('maps ApiError RATE_LIMITED to 429 retryable', async () => {
    const deps = makeDeps();
    const app = createApp(deps);
    app.get('/v1/boom', () => {
      throw new ApiError('RATE_LIMITED');
    });
    const res = await app.request('/v1/boom');
    expect(res.status).toBe(429);
    const body = ApiErrorSchema.parse(await res.json());
    expect(body.error).toMatchObject({ code: 'RATE_LIMITED', retryable: true });
  });

  it('maps unknown errors to 500 without leaking details, logging the stack', async () => {
    const lines: string[] = [];
    const sink = new Writable({
      write(chunk, _enc, cb) {
        lines.push(String(chunk));
        cb();
      },
    });
    const app = createApp(makeDeps({ logger: createLogger('error', sink) }));
    app.get('/v1/boom', () => {
      throw new Error('secret internal detail');
    });
    const res = await app.request('/v1/boom');
    expect(res.status).toBe(500);
    const text = await res.text();
    expect(text).not.toContain('secret internal detail');
    expect(text).not.toContain('at ');
    expect(ApiErrorSchema.parse(JSON.parse(text)).error.code).toBe('INTERNAL_ERROR');
    expect(res.headers.get('x-request-id')).toBeTruthy();
    expect(lines.join('')).toContain('secret internal detail');
  });

  it('maps malformed JSON to 400', async () => {
    const app = createApp(makeDeps());
    app.post('/v1/echo', async (c) => c.json(await c.req.json()));
    const res = await app.request('/v1/echo', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{not json',
    });
    expect(res.status).toBe(400);
    expect(ApiErrorSchema.parse(await res.json()).error.code).toBe('INVALID_REQUEST');
  });
});

describe('body limits', () => {
  it('rejects JSON bodies over 16KB with 413', async () => {
    const app = createApp(makeDeps());
    app.post('/v1/echo', async (c) => c.json(await c.req.json()));
    const res = await app.request('/v1/echo', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ a: 'x'.repeat(17 * 1024) }),
    });
    expect(res.status).toBe(413);
    const body = ApiErrorSchema.parse(await res.json());
    expect(body.error.code).toBe('INVALID_REQUEST');
  });

  it('allows up to 2MB on the transcription route', async () => {
    const app = createApp(makeDeps());
    const body = new Uint8Array(1024 * 1024);
    // The real route sits behind CSRF, so a within-limit body is rejected as 403, never 413.
    const ok = await app.request('/v1/sessions/abc/voice/transcription', { method: 'POST', body });
    expect(ok.status).not.toBe(413);
    const tooBig = await app.request('/v1/sessions/abc/voice/transcription', {
      method: 'POST',
      body: new Uint8Array(2 * 1024 * 1024 + 1),
    });
    expect(tooBig.status).toBe(413);
  });
});

describe('CORS', () => {
  it('allows listed origins with credentials', async () => {
    const res = await createApp(makeDeps()).request('/v1/health', {
      headers: { origin: 'http://localhost:3000' },
    });
    expect(res.headers.get('access-control-allow-origin')).toBe('http://localhost:3000');
    expect(res.headers.get('access-control-allow-credentials')).toBe('true');
  });

  it('gives no allow-origin header to a disallowed origin', async () => {
    const res = await createApp(makeDeps()).request('/v1/health', {
      headers: { origin: 'http://evil.example' },
    });
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
  });
});

describe('logger redaction', () => {
  it('redacts sensitive fields', () => {
    const lines: string[] = [];
    const sink = new Writable({
      write(chunk, _enc, cb) {
        lines.push(String(chunk));
        cb();
      },
    });
    const log = createLogger('info', sink);
    log.info(
      {
        req: { headers: { cookie: 'da_session=abc' } },
        body: { apiKey: 'k1', token: 't1', text: 'hello', transcript: 'tr', dialogue: 'dl' },
      },
      'x',
    );
    const out = lines.join('');
    for (const secret of ['da_session=abc', 'k1', 't1', 'hello', '"tr"', '"dl"']) {
      expect(out).not.toContain(secret);
    }
  });
});
