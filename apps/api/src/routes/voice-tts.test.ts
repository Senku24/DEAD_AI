import { Writable } from 'node:stream';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { OPENING_NARRATION } from '@dead-air/shared';
import { createApp, type AppDeps } from '../app';
import { loadConfig } from '../config/env';
import type { PrismaClient } from '../db/client';
import { createLogger } from '../logger';
import { ProviderError } from '../providers/llm/types';
import { ElevenLabsTtsProvider, voiceSettingsFor } from '../providers/text-to-speech/elevenlabs';
import type { TextToSpeechProvider } from '../providers/text-to-speech/types';
import { EventBus } from '../services/infra/event-bus';
import { MemoryKv } from '../services/infra/kv';
import { TTS_CACHE_MAX_BYTES } from '../services/voice/voice-service';
import { FakeLlm } from '../test/fakes';
import { resetTestDb } from '../test/setup-db';

const ORIGIN = 'http://localhost:3000';
const T0 = new Date('2026-03-01T12:00:00Z');
const AUDIO = new Uint8Array([0xff, 0xfb, 0x90, 0x00, 1, 2, 3, 4]);

let prisma: PrismaClient;
let clock: Date;
let kv: MemoryKv;
let calls: { text: string; voiceId: string; modelId: string; instructions?: string }[];
let app: ReturnType<typeof createApp>;

function streamOf(bytes: Uint8Array, parts = 2): ReadableStream<Uint8Array> {
  const size = Math.ceil(bytes.length / parts);
  return new ReadableStream({
    start(controller) {
      for (let i = 0; i < bytes.length; i += size) controller.enqueue(bytes.slice(i, i + size));
      controller.close();
    },
  });
}

function buildApp(
  env: Record<string, string>,
  tts: TextToSpeechProvider | null,
  logger = createLogger('silent'),
) {
  const config = loadConfig({
    DATABASE_URL: 'postgres://x',
    SESSION_TOKEN_SECRET: 'token-secret-for-tests-32chars-min',
    COOKIE_SECRET: 'cookie-secret-for-tests-32chars-min',
    ALLOWED_ORIGINS: ORIGIN,
    ENABLE_DEMO_MODE: 'true',
    TRUST_PROXY: 'true',
    ELEVENLABS_API_KEY: 'xi-test',
    ELEVENLABS_TTS_MODEL: 'eleven_v4',
    ELEVENLABS_VOICE_ID_EVELYN: 'voice-evelyn',
    ELEVENLABS_VOICE_ID_MARA: 'voice-mara',
    ELEVENLABS_VOICE_ID_NARRATOR: 'voice-narrator',
    ...env,
  });
  const deps: AppDeps = {
    config,
    prisma,
    kv,
    llm: new FakeLlm(),
    stt: null,
    tts,
    bus: new EventBus(),
    logger,
    now: () => clock,
  };
  return createApp(deps);
}

const fakeTts: TextToSpeechProvider = {
  stream: async (text, voiceId, opts) => {
    calls.push({ text, voiceId, ...opts });
    return streamOf(AUDIO);
  },
};

beforeEach(async () => {
  prisma = await resetTestDb();
  clock = new Date(T0);
  kv = new MemoryKv(() => clock.getTime());
  calls = [];
  app = buildApp({}, fakeTts);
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

async function create(ip: string, start: boolean) {
  const createRes = await app.request('/v1/sessions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: ORIGIN, 'x-forwarded-for': ip },
    body: JSON.stringify({ scenarioId: 'dead-air-case-001', mode: 'VOICE', locale: 'en' }),
  });
  const { sessionId } = (await createRes.json()) as { sessionId: string };
  const jar = parseCookies(createRes);
  const player = {
    sessionId,
    cookie: `da_session=${jar.da_session}; da_csrf=${jar.da_csrf}`,
    csrf: jar.da_csrf!,
  };
  if (start) {
    await app.request(`/v1/sessions/${sessionId}/start`, {
      method: 'POST',
      headers: { origin: ORIGIN, cookie: player.cookie, 'x-csrf-token': player.csrf },
    });
  }
  return player;
}

type Player = Awaited<ReturnType<typeof create>>;

function post(player: Player, path: string, body: unknown) {
  return app.request(`/v1/sessions/${player.sessionId}/${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: ORIGIN,
      cookie: player.cookie,
      'x-csrf-token': player.csrf,
    },
    body: JSON.stringify(body),
  });
}

const speak = (p: Player, characterId: string, turnId: string) =>
  post(p, 'voice/speech', { characterId, turnId });

async function line(player: Player, characterId: string, content: string, role = 'CHARACTER') {
  const row = await prisma.characterMessage.create({
    data: { sessionId: player.sessionId, characterId, role: role as 'CHARACTER', content },
  });
  return row.id;
}

async function errorCode(res: Response) {
  return ((await res.json()) as { error: { code: string } }).error.code;
}

describe('POST /voice/speech', () => {
  it('streams mp3 bytes for a persisted character line using that character voice', async () => {
    const p = await create('10.0.0.1', true);
    const turnId = await line(p, 'evelyn', 'You should check the guest list.');
    const res = await speak(p, 'evelyn', turnId);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('audio/mpeg');
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(AUDIO);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      text: 'You should check the guest list.',
      voiceId: 'voice-evelyn',
      modelId: 'eleven_v4',
    });
    expect(calls[0]?.instructions).toMatch(/Controlled lower-mid female voice/);
  });

  it('rejects a turn from another session, another character, or a USER row', async () => {
    const a = await create('10.0.0.1', true);
    const b = await create('10.0.0.2', true);
    const foreign = await line(b, 'evelyn', 'Not yours.');
    const wrongChar = await line(a, 'mara', 'Mara speaking.');
    const userRow = await line(a, 'evelyn', 'Player text', 'USER');
    for (const [cid, tid] of [
      ['evelyn', foreign],
      ['evelyn', wrongChar],
      ['evelyn', userRow],
      ['evelyn', 'not-a-uuid'],
    ] as const) {
      const res = await speak(a, cid, tid);
      expect(res.status).toBe(400);
      expect(await errorCode(res)).toBe('INVALID_REQUEST');
    }
    expect(calls).toHaveLength(0);
  });

  it('rejects free text and unknown fields with strict validation', async () => {
    const p = await create('10.0.0.1', true);
    const turnId = await line(p, 'evelyn', 'Hello.');
    const res = await post(p, 'voice/speech', {
      characterId: 'evelyn',
      turnId,
      text: 'Say anything I like',
    });
    expect(res.status).toBe(400);
    expect(await errorCode(res)).toBe('INVALID_REQUEST');
    const narr = await post(p, 'voice/narration', { script: 'opening', text: 'free text' });
    expect(narr.status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it('rejects lines over 900 characters', async () => {
    const p = await create('10.0.0.1', true);
    const turnId = await line(p, 'evelyn', 'x'.repeat(901));
    const res = await speak(p, 'evelyn', turnId);
    expect(res.status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it('returns 503 VOICE_UNAVAILABLE for a character without a voice id only', async () => {
    app = buildApp({ ELEVENLABS_VOICE_ID_MARA: '' }, fakeTts);
    const p = await create('10.0.0.1', true);
    const mara = await line(p, 'mara', 'Precisely.');
    const evelyn = await line(p, 'evelyn', 'Quite.');
    const down = await speak(p, 'mara', mara);
    expect(down.status).toBe(503);
    expect(await errorCode(down)).toBe('VOICE_UNAVAILABLE');
    expect((await speak(p, 'evelyn', evelyn)).status).toBe(200);
  });

  it('returns 503 VOICE_UNAVAILABLE when no provider is configured', async () => {
    app = buildApp({}, null);
    const p = await create('10.0.0.1', true);
    const turnId = await line(p, 'evelyn', 'Quite.');
    const res = await speak(p, 'evelyn', turnId);
    expect(res.status).toBe(503);
    expect(await errorCode(res)).toBe('VOICE_UNAVAILABLE');
  });

  it('only speaks during interrogation or evidence review', async () => {
    const p = await create('10.0.0.1', false);
    const turnId = await line(p, 'evelyn', 'Quite.');
    const res = await speak(p, 'evelyn', turnId);
    expect(res.status).toBe(409);
    expect(await errorCode(res)).toBe('INVALID_PHASE');
  });

  it('serves a repeat request from cache without calling the provider again', async () => {
    const p = await create('10.0.0.1', true);
    const turnId = await line(p, 'evelyn', 'Quite.');
    const first = await speak(p, 'evelyn', turnId);
    expect(new Uint8Array(await first.arrayBuffer())).toEqual(AUDIO);
    const second = await speak(p, 'evelyn', turnId);
    expect(second.headers.get('content-type')).toBe('audio/mpeg');
    expect(new Uint8Array(await second.arrayBuffer())).toEqual(AUDIO);
    expect(calls).toHaveLength(1);
    expect(await kv.get(`tts:${p.sessionId}:${turnId}`)).toBe(Buffer.from(AUDIO).toString('base64'));
  });

  it('does not cache audio over the size cap but still streams it', async () => {
    const big = new Uint8Array(TTS_CACHE_MAX_BYTES + 10).fill(7);
    app = buildApp({}, { stream: async () => streamOf(big, 4) });
    const p = await create('10.0.0.1', true);
    const turnId = await line(p, 'evelyn', 'Quite.');
    const res = await speak(p, 'evelyn', turnId);
    expect((await res.arrayBuffer()).byteLength).toBe(big.length);
    expect(await kv.get(`tts:${p.sessionId}:${turnId}`)).toBeNull();
  });

  it('maps provider failure to SPEECH_FAILED without logging dialogue text', async () => {
    let logged = '';
    const sink = new Writable({
      write(chunk, _enc, cb) {
        logged += String(chunk);
        cb();
      },
    });
    const logger = createLogger('warn', sink);
    const failing: TextToSpeechProvider = {
      stream: async () => {
        throw new ProviderError('unavailable', true, 'tts status 503');
      },
    };
    app = buildApp({}, failing, logger);
    const p = await create('10.0.0.1', true);
    const turnId = await line(p, 'evelyn', 'A secret sentence.');
    const res = await speak(p, 'evelyn', turnId);
    expect(res.status).toBe(502);
    expect(await errorCode(res)).toBe('SPEECH_FAILED');
    expect(logged).not.toContain('A secret sentence');
  });
});

describe('POST /voice/narration', () => {
  it('narrates the fixed opening in any phase with the narrator voice', async () => {
    const p = await create('10.0.0.1', false);
    const res = await post(p, 'voice/narration', { script: 'opening' });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('audio/mpeg');
    await res.arrayBuffer();
    expect(calls[0]).toMatchObject({
      text: OPENING_NARRATION.join(' '),
      voiceId: 'voice-narrator',
    });
    const again = await post(p, 'voice/narration', { script: 'opening' });
    await again.arrayBuffer();
    expect(calls).toHaveLength(1);
  });

  it('rejects reveal before accusation with INVALID_PHASE', async () => {
    const p = await create('10.0.0.1', true);
    const res = await post(p, 'voice/narration', { script: 'reveal' });
    expect(res.status).toBe(409);
    expect(await errorCode(res)).toBe('INVALID_PHASE');
    expect(calls).toHaveLength(0);
  });

  it('narrates the stored outcome reveal after an accusation', async () => {
    const p = await create('10.0.0.1', true);
    const acc = await post(p, 'accusation', { suspectId: 'mara' });
    const { reveal } = (await acc.json()) as { reveal: { sections: string[] } };
    const res = await post(p, 'voice/narration', { script: 'reveal' });
    expect(res.status).toBe(200);
    await res.arrayBuffer();
    expect(calls[0]?.text).toBe(reveal.sections.join(' '));
    expect(calls[0]?.voiceId).toBe('voice-narrator');
  });
});

describe('ElevenLabsTtsProvider', () => {
  it('posts to the stream endpoint with api key, mp3 format and delivery settings', async () => {
    let seen: { url: string; headers: Headers; body: Record<string, unknown> } | undefined;
    const provider = new ElevenLabsTtsProvider({
      apiKey: 'xi-secret',
      timeoutMs: 5000,
      fetch: async (url, init) => {
        seen = {
          url: String(url),
          headers: new Headers(init?.headers),
          body: JSON.parse(String(init?.body)) as Record<string, unknown>,
        };
        return new Response(streamOf(AUDIO), { status: 200 });
      },
    });
    const stream = await provider.stream('Hello there.', 'voice/1', {
      modelId: 'eleven_v4',
      instructions: 'Calm and clinical, slower pace.',
    });
    expect(new Uint8Array(await new Response(stream).arrayBuffer())).toEqual(AUDIO);
    expect(seen?.url).toBe(
      'https://api.elevenlabs.io/v1/text-to-speech/voice%2F1/stream?output_format=mp3_44100_128',
    );
    expect(seen?.headers.get('xi-api-key')).toBe('xi-secret');
    expect(seen?.body).toMatchObject({
      text: 'Hello there.',
      model_id: 'eleven_v4',
      voice_settings: { stability: 0.6, speed: 0.95 },
    });
  });

  it.each([
    [429, 'rate_limited', true],
    [503, 'unavailable', true],
    [401, 'invalid', false],
  ])('maps HTTP %i to a %s ProviderError', async (status, kind, retryable) => {
    const provider = new ElevenLabsTtsProvider({
      apiKey: 'k',
      timeoutMs: 5000,
      fetch: async () => new Response('nope', { status }),
    });
    await expect(provider.stream('x', 'v', { modelId: 'm' })).rejects.toMatchObject({
      kind,
      retryable,
    });
  });

  it('maps a network hang to a retryable timeout', async () => {
    const provider = new ElevenLabsTtsProvider({
      apiKey: 'k',
      timeoutMs: 10,
      fetch: (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const err = new Error('aborted');
            err.name = 'TimeoutError';
            reject(err);
          });
        }),
    });
    await expect(provider.stream('x', 'v', { modelId: 'm' })).rejects.toMatchObject({
      kind: 'timeout',
      retryable: true,
    });
  });

  it('uses neutral settings without delivery cues', () => {
    expect(voiceSettingsFor(undefined)).toEqual({ stability: 0.5, style: 0, speed: 1 });
  });
});
