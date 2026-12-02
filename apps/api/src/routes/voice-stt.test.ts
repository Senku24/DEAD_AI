import { Writable } from 'node:stream';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { TranscriptionResponseSchema } from '@dead-air/shared';
import { createApp, type AppDeps } from '../app';
import { loadConfig } from '../config/env';
import type { PrismaClient } from '../db/client';
import { createLogger } from '../logger';
import { ProviderError } from '../providers/llm/types';
import { OpenAiTranscriptionProvider } from '../providers/speech-to-text/openai-transcription';
import type { SpeechToTextProvider } from '../providers/speech-to-text/types';
import { EventBus } from '../services/infra/event-bus';
import { MemoryKv } from '../services/infra/kv';
import { signTranscriptToken, verifyTranscriptToken } from '../services/voice/transcript-token';
import { FakeLlm } from '../test/fakes';
import { resetTestDb } from '../test/setup-db';

const ORIGIN = 'http://localhost:3000';
const T0 = new Date('2026-03-01T12:00:00Z');
const TOKEN_SECRET = 'token-secret-for-tests-32chars-min';

let prisma: PrismaClient;
let clock: Date;
let stt: SpeechToTextProvider | null;
let app: ReturnType<typeof createApp>;

function buildApp(sttProvider: SpeechToTextProvider | null, logger = createLogger('silent')) {
  const config = loadConfig({
    DATABASE_URL: 'postgres://x',
    SESSION_TOKEN_SECRET: TOKEN_SECRET,
    COOKIE_SECRET: 'cookie-secret-for-tests-32chars-min',
    ALLOWED_ORIGINS: ORIGIN,
    ENABLE_DEMO_MODE: 'true',
    TRUST_PROXY: 'true',
  });
  const deps: AppDeps = {
    config,
    prisma,
    kv: new MemoryKv(() => clock.getTime()),
    llm: new FakeLlm(),
    stt: sttProvider,
    tts: null,
    bus: new EventBus(),
    logger,
    now: () => clock,
  };
  return createApp(deps);
}

beforeEach(async () => {
  prisma = await resetTestDb();
  clock = new Date(T0);
  stt = { transcribe: async () => ({ text: 'Where were you at nine?' }) };
  app = buildApp(stt);
});

afterAll(async () => {
  await prisma?.$disconnect();
});

function parseCookies(res: Response): Record<string, string> {
  const jar: Record<string, string> = {};
  for (const line of res.headers.getSetCookie()) {
    const [pair] = line.split(';');
    const [name, ...rest] = (pair ?? '').split('=');
    if (name) jar[name] = rest.join('=');
  }
  return jar;
}

async function createAndStart() {
  const createRes = await app.request('/v1/sessions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: ORIGIN, 'x-forwarded-for': '10.0.0.1' },
    body: JSON.stringify({ scenarioId: 'dead-air-case-001', mode: 'VOICE', locale: 'en' }),
  });
  const { sessionId } = (await createRes.json()) as { sessionId: string };
  const jar = parseCookies(createRes);
  const cookie = `da_session=${jar.da_session}; da_csrf=${jar.da_csrf}`;
  const csrf = jar.da_csrf!;
  await app.request(`/v1/sessions/${sessionId}/start`, {
    method: 'POST',
    headers: { origin: ORIGIN, cookie, 'x-csrf-token': csrf },
  });
  return { sessionId, cookie, csrf };
}

function audioForm(bytes = new Uint8Array([1, 2, 3, 4]), mime = 'audio/webm', durationMs = 2500) {
  const form = new FormData();
  form.set('audio', new File([bytes], 'clip.webm', { type: mime }));
  form.set('durationMs', String(durationMs));
  return form;
}

describe('transcript tokens', () => {
  it('verifies for same session and text, rejects another session, edited text, or expiry', () => {
    const { token } = signTranscriptToken('sess-1', 'hello silas', TOKEN_SECRET, 120, T0);
    expect(verifyTranscriptToken(token, 'sess-1', 'hello silas', TOKEN_SECRET, T0)).toBe(true);
    expect(verifyTranscriptToken(token, 'sess-2', 'hello silas', TOKEN_SECRET, T0)).toBe(false);
    expect(verifyTranscriptToken(token, 'sess-1', 'hello mara', TOKEN_SECRET, T0)).toBe(false);
    const expired = new Date(T0.getTime() + 121_000);
    expect(verifyTranscriptToken(token, 'sess-1', 'hello silas', TOKEN_SECRET, expired)).toBe(false);
  });
});

describe('OpenAiTranscriptionProvider', () => {
  it('posts multipart audio and normalizes timeout errors', async () => {
    let seenUrl = '';
    const okProvider = new OpenAiTranscriptionProvider({
      apiKey: 'sk-test',
      model: 'gpt-transcribe',
      timeoutMs: 5000,
      fetch: async (url) => {
        seenUrl = String(url);
        return new Response(JSON.stringify({ text: 'Test transcript' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      },
    });
    const out = await okProvider.transcribe(new Blob([new Uint8Array([1, 2])], { type: 'audio/webm' }), 'audio/webm');
    expect(seenUrl).toContain('/audio/transcriptions');
    expect(out.text).toBe('Test transcript');

    const timeoutProvider = new OpenAiTranscriptionProvider({
      apiKey: 'sk-test',
      model: 'gpt-transcribe',
      timeoutMs: 10,
      sleep: async () => undefined,
      // The SDK probes FormData support with a `data:` fetch first; only the real API call hangs.
      fetch: (url, init) =>
        String(url).startsWith('data:')
          ? Promise.resolve(new Response(null))
          : new Promise((_resolve, reject) => {
              init?.signal?.addEventListener('abort', () => {
                const err = new Error('aborted');
                err.name = 'AbortError';
                reject(err);
              });
            }),
    });
    await expect(
      timeoutProvider.transcribe(new Blob([new Uint8Array([1])], { type: 'audio/webm' }), 'audio/webm'),
    ).rejects.toMatchObject({ kind: 'timeout', retryable: true });
  });
});

describe('POST /v1/sessions/:id/voice/transcription', () => {
  it('returns transcript and verifiable session-bound token', async () => {
    const player = await createAndStart();
    const res = await app.request(`/v1/sessions/${player.sessionId}/voice/transcription`, {
      method: 'POST',
      headers: { origin: ORIGIN, cookie: player.cookie, 'x-csrf-token': player.csrf },
      body: audioForm(),
    });
    expect(res.status).toBe(200);
    const body = TranscriptionResponseSchema.parse(await res.json());
    expect(body.transcript).toBe('Where were you at nine?');
    expect(
      verifyTranscriptToken(body.transcriptToken, player.sessionId, body.transcript, TOKEN_SECRET, clock),
    ).toBe(true);
  });

  it('returns 413 for a 3MB upload', async () => {
    const player = await createAndStart();
    const big = new Uint8Array(3 * 1024 * 1024);
    const res = await app.request(`/v1/sessions/${player.sessionId}/voice/transcription`, {
      method: 'POST',
      headers: { origin: ORIGIN, cookie: player.cookie, 'x-csrf-token': player.csrf },
      body: audioForm(big),
    });
    expect(res.status).toBe(413);
  });

  it('returns 503 VOICE_UNAVAILABLE when STT is not configured', async () => {
    app = buildApp(null);
    const player = await createAndStart();
    const res = await app.request(`/v1/sessions/${player.sessionId}/voice/transcription`, {
      method: 'POST',
      headers: { origin: ORIGIN, cookie: player.cookie, 'x-csrf-token': player.csrf },
      body: audioForm(),
    });
    expect(res.status).toBe(503);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe('VOICE_UNAVAILABLE');
  });

  it('returns TRANSCRIPTION_FAILED with retryable:true on provider timeout', async () => {
    const lines: string[] = [];
    const sink = new Writable({
      write(chunk, _enc, cb) {
        lines.push(String(chunk));
        cb();
      },
    });
    app = buildApp(
      {
        transcribe: async () => {
          throw new ProviderError('timeout', true, 'request timed out');
        },
      },
      createLogger('warn', sink),
    );
    const player = await createAndStart();
    const res = await app.request(`/v1/sessions/${player.sessionId}/voice/transcription`, {
      method: 'POST',
      headers: { origin: ORIGIN, cookie: player.cookie, 'x-csrf-token': player.csrf },
      body: audioForm(),
    });
    expect(res.status).toBe(502);
    const body = (await res.json()) as { error: { code: string; retryable: boolean } };
    expect(body.error.code).toBe('TRANSCRIPTION_FAILED');
    expect(body.error.retryable).toBe(true);
    const logged = lines.map((l) => JSON.parse(l) as Record<string, unknown>);
    const warn = logged.find((l) => l.msg === 'transcription failed');
    expect(warn).toMatchObject({ level: 40, kind: 'timeout', sessionId: player.sessionId });
    expect(lines.join('')).not.toContain('Where were you');
  });

  it('accepts the declared mime field when the multipart part type is lost (Bun drops it)', async () => {
    const player = await createAndStart();
    const form = new FormData();
    form.set('audio', new File([new Uint8Array([1, 2, 3, 4])], 'utterance', { type: '' }));
    form.set('mime', 'audio/webm');
    form.set('durationMs', '2500');
    const res = await app.request(`/v1/sessions/${player.sessionId}/voice/transcription`, {
      method: 'POST',
      headers: { origin: ORIGIN, cookie: player.cookie, 'x-csrf-token': player.csrf },
      body: form,
    });
    expect(res.status).toBe(200);
  });

  it('treats an extension-sniffed video/webm part as audio/webm', async () => {
    const player = await createAndStart();
    const res = await app.request(`/v1/sessions/${player.sessionId}/voice/transcription`, {
      method: 'POST',
      headers: { origin: ORIGIN, cookie: player.cookie, 'x-csrf-token': player.csrf },
      body: audioForm(new Uint8Array([1, 2, 3, 4]), 'video/webm'),
    });
    expect(res.status).toBe(200);
  });

  it('returns TRANSCRIPTION_FAILED on empty transcript and 400 on out-of-bounds duration or bad mime', async () => {
    app = buildApp({ transcribe: async () => ({ text: '   ' }) });
    const player = await createAndStart();

    const emptyRes = await app.request(`/v1/sessions/${player.sessionId}/voice/transcription`, {
      method: 'POST',
      headers: { origin: ORIGIN, cookie: player.cookie, 'x-csrf-token': player.csrf },
      body: audioForm(),
    });
    expect(emptyRes.status).toBe(502);
    expect(((await emptyRes.json()) as { error: { code: string } }).error.code).toBe(
      'TRANSCRIPTION_FAILED',
    );

    const longRes = await app.request(`/v1/sessions/${player.sessionId}/voice/transcription`, {
      method: 'POST',
      headers: { origin: ORIGIN, cookie: player.cookie, 'x-csrf-token': player.csrf },
      body: audioForm(new Uint8Array([1, 2]), 'audio/webm', 21_000),
    });
    expect(longRes.status).toBe(400);

    const badMimeRes = await app.request(`/v1/sessions/${player.sessionId}/voice/transcription`, {
      method: 'POST',
      headers: { origin: ORIGIN, cookie: player.cookie, 'x-csrf-token': player.csrf },
      body: audioForm(new Uint8Array([1, 2]), 'text/plain', 2000),
    });
    expect(badMimeRes.status).toBe(400);
  });
});
