import { z } from 'zod';
import type { CharacterId } from '@dead-air/shared';

type VoiceKey = CharacterId | 'narrator';
const VOICE_KEYS: readonly VoiceKey[] = ['evelyn', 'soren', 'jonah', 'celia', 'mara', 'narrator'];

const MIN_PRODUCTION_SECRET_LENGTH = 32;

/** Empty strings behave as unset so `.env` files can leave keys blank. */
const blankToUndefined = (value: unknown) =>
  typeof value === 'string' && value.trim() === '' ? undefined : value;

const optionalString = z.preprocess(blankToUndefined, z.string().optional());
const withDefault = <T extends z.ZodType>(schema: T, fallback: z.input<T>) =>
  z.preprocess(blankToUndefined, schema.default(fallback as never));

const positiveInt = (fallback: number) => withDefault(z.coerce.number().int().positive(), fallback);

const boolString = (fallback: boolean) =>
  z.preprocess(
    blankToUndefined,
    z
      .enum(['true', 'false'])
      .default(fallback ? 'true' : 'false')
      .transform((v) => v === 'true'),
  );

export const REASONING_EFFORTS = [
  'none',
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
  'max',
] as const;
export type ReasoningEffort = (typeof REASONING_EFFORTS)[number];

const EnvSchema = z.object({
  NODE_ENV: withDefault(z.enum(['development', 'test', 'production']), 'development'),
  PORT: positiveInt(3001),
  WEB_URL: withDefault(z.string().url(), 'http://localhost:3000'),
  ALLOWED_ORIGINS: withDefault(z.string(), 'http://localhost:3000'),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: optionalString,
  SESSION_TOKEN_SECRET: z.string().min(1),
  COOKIE_SECRET: z.string().min(1),
  SESSION_RETENTION_HOURS: positiveInt(24),
  AI_PROVIDER: withDefault(z.string().min(1), 'openai'),
  OPENAI_API_KEY: optionalString,
  OPENAI_TEXT_MODEL: optionalString,
  OPENAI_TEXT_TIMEOUT_MS: positiveInt(16000),
  OPENAI_REASONING_EFFORT: z.preprocess(blankToUndefined, z.enum(REASONING_EFFORTS).optional()),
  STT_PROVIDER: withDefault(z.string().min(1), 'openai'),
  OPENAI_TRANSCRIPTION_MODEL: withDefault(z.string().min(1), 'gpt-live-transcribe'),
  OPENAI_TRANSCRIPTION_TIMEOUT_MS: positiveInt(15000),
  TTS_PROVIDER: withDefault(z.string().min(1), 'elevenlabs'),
  ELEVENLABS_API_KEY: optionalString,
  ELEVENLABS_TTS_MODEL: withDefault(z.string().min(1), 'eleven_v4'),
  ELEVENLABS_TIMEOUT_MS: positiveInt(15000),
  ELEVENLABS_VOICE_ID_EVELYN: optionalString,
  ELEVENLABS_VOICE_ID_SOREN: optionalString,
  ELEVENLABS_VOICE_ID_JONAH: optionalString,
  ELEVENLABS_VOICE_ID_CELIA: optionalString,
  ELEVENLABS_VOICE_ID_MARA: optionalString,
  ELEVENLABS_VOICE_ID_NARRATOR: optionalString,
  VOICE_MAX_SECONDS: positiveInt(20),
  VOICE_MAX_TURNS_PER_SESSION: positiveInt(15),
  ENABLE_VOICE: boolString(true),
  ENABLE_AUDIO_AMBIENCE: boolString(true),
  ENABLE_DEMO_MODE: boolString(false),
  TRUST_PROXY: boolString(false),
  TRUST_PROXY_HOPS: positiveInt(1),
  LOG_LEVEL: withDefault(
    z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']),
    'info',
  ),
  SENTRY_DSN: optionalString,
});

export interface AppConfig {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  webUrl: string;
  allowedOrigins: string[];
  databaseUrl: string;
  redisUrl: string | null;
  sessionTokenSecret: string;
  cookieSecret: string;
  retentionHours: number;
  ai: {
    provider: string;
    apiKey: string | null;
    model: string | null;
    timeoutMs: number;
    reasoningEffort: ReasoningEffort | null;
  };
  stt: { provider: string; model: string; timeoutMs: number };
  tts: {
    provider: string;
    apiKey: string | null;
    model: string;
    voiceIds: Record<VoiceKey, string | null>;
    timeoutMs: number;
  };
  voice: { maxSeconds: number; maxTurns: number };
  flags: { voice: boolean; ambience: boolean; demoMode: boolean };
  logLevel: 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace' | 'silent';
  sentryDsn: string | null;
  trustProxy: boolean;
  trustProxyHops: number;
}

export function loadConfig(env: Record<string, string | undefined>): AppConfig {
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  const e = parsed.data;

  if (e.NODE_ENV === 'production') {
    for (const name of ['SESSION_TOKEN_SECRET', 'COOKIE_SECRET'] as const) {
      if (e[name].length < MIN_PRODUCTION_SECRET_LENGTH) {
        throw new Error(
          `Invalid environment configuration: ${name} must be at least ${MIN_PRODUCTION_SECRET_LENGTH} characters in production`,
        );
      }
    }
  }

  const voiceEnv: Record<VoiceKey, string | undefined> = {
    evelyn: e.ELEVENLABS_VOICE_ID_EVELYN,
    soren: e.ELEVENLABS_VOICE_ID_SOREN,
    jonah: e.ELEVENLABS_VOICE_ID_JONAH,
    celia: e.ELEVENLABS_VOICE_ID_CELIA,
    mara: e.ELEVENLABS_VOICE_ID_MARA,
    narrator: e.ELEVENLABS_VOICE_ID_NARRATOR,
  };
  const voiceIds = Object.fromEntries(
    VOICE_KEYS.map((key) => [key, voiceEnv[key] ?? null]),
  ) as Record<VoiceKey, string | null>;

  const aiKey = e.OPENAI_API_KEY ?? null;
  const aiModel = e.OPENAI_TEXT_MODEL ?? null;

  return {
    nodeEnv: e.NODE_ENV,
    port: e.PORT,
    webUrl: e.WEB_URL,
    allowedOrigins: e.ALLOWED_ORIGINS.split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
    databaseUrl: e.DATABASE_URL,
    redisUrl: e.REDIS_URL ?? null,
    sessionTokenSecret: e.SESSION_TOKEN_SECRET,
    cookieSecret: e.COOKIE_SECRET,
    retentionHours: e.SESSION_RETENTION_HOURS,
    ai: {
      provider: e.AI_PROVIDER,
      apiKey: aiKey,
      model: aiModel,
      timeoutMs: e.OPENAI_TEXT_TIMEOUT_MS,
      reasoningEffort: e.OPENAI_REASONING_EFFORT ?? null,
    },
    stt: {
      provider: e.STT_PROVIDER,
      model: e.OPENAI_TRANSCRIPTION_MODEL,
      timeoutMs: e.OPENAI_TRANSCRIPTION_TIMEOUT_MS,
    },
    tts: {
      provider: e.TTS_PROVIDER,
      apiKey: e.ELEVENLABS_API_KEY ?? null,
      model: e.ELEVENLABS_TTS_MODEL,
      voiceIds,
      timeoutMs: e.ELEVENLABS_TIMEOUT_MS,
    },
    voice: { maxSeconds: e.VOICE_MAX_SECONDS, maxTurns: e.VOICE_MAX_TURNS_PER_SESSION },
    flags: {
      voice: e.ENABLE_VOICE,
      ambience: e.ENABLE_AUDIO_AMBIENCE,
      demoMode: e.ENABLE_DEMO_MODE || aiKey === null || aiModel === null,
    },
    logLevel: e.LOG_LEVEL,
    sentryDsn: e.SENTRY_DSN ?? null,
    trustProxy: e.TRUST_PROXY,
    trustProxyHops: e.TRUST_PROXY_HOPS,
  };
}
