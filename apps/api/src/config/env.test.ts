import { describe, expect, it } from 'vitest';
import { loadConfig } from './env';

const SECRET = 'x'.repeat(32);
const minimal = {
  DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/deadair',
  SESSION_TOKEN_SECRET: SECRET,
  COOKIE_SECRET: SECRET,
};

describe('loadConfig', () => {
  it('parses a minimal env and derives demo mode', () => {
    const config = loadConfig(minimal);
    expect(config.flags.demoMode).toBe(true);
    expect(config.ai.apiKey).toBeNull();
    expect(config.redisUrl).toBeNull();
    expect(config.port).toBe(3001);
    expect(config.trustProxy).toBe(false);
    expect(config.trustProxyHops).toBe(1);
  });

  it('parses TRUST_PROXY_HOPS and rejects values below 1', () => {
    expect(loadConfig({ ...minimal, TRUST_PROXY_HOPS: '2' }).trustProxyHops).toBe(2);
    expect(() => loadConfig({ ...minimal, TRUST_PROXY_HOPS: '0' })).toThrow();
  });

  it('is not demo mode when key and model are set and demo flag is off', () => {
    const config = loadConfig({
      ...minimal,
      OPENAI_API_KEY: 'sk-test',
      OPENAI_TEXT_MODEL: 'some-model',
    });
    expect(config.flags.demoMode).toBe(false);
    expect(config.ai.model).toBe('some-model');
  });

  it('parses OPENAI_REASONING_EFFORT: blank is null, valid passes, invalid is rejected', () => {
    expect(loadConfig(minimal).ai.reasoningEffort).toBeNull();
    expect(loadConfig({ ...minimal, OPENAI_REASONING_EFFORT: '' }).ai.reasoningEffort).toBeNull();
    expect(loadConfig({ ...minimal, OPENAI_REASONING_EFFORT: 'none' }).ai.reasoningEffort).toBe(
      'none',
    );
    expect(() => loadConfig({ ...minimal, OPENAI_REASONING_EFFORT: 'turbo' })).toThrow(
      /OPENAI_REASONING_EFFORT/,
    );
  });

  it('forces demo mode with ENABLE_DEMO_MODE=true or an empty model', () => {
    const base = { ...minimal, OPENAI_API_KEY: 'sk-test', OPENAI_TEXT_MODEL: 'm' };
    expect(loadConfig({ ...base, ENABLE_DEMO_MODE: 'true' }).flags.demoMode).toBe(true);
    expect(loadConfig({ ...base, OPENAI_TEXT_MODEL: '' }).flags.demoMode).toBe(true);
  });

  it('rejects short secrets in production and names the variable', () => {
    expect(() =>
      loadConfig({ ...minimal, NODE_ENV: 'production', COOKIE_SECRET: 'short' }),
    ).toThrow(/COOKIE_SECRET/);
    expect(() =>
      loadConfig({ ...minimal, NODE_ENV: 'production', SESSION_TOKEN_SECRET: 'short' }),
    ).toThrow(/SESSION_TOKEN_SECRET/);
  });

  it('allows short secrets outside production', () => {
    expect(() => loadConfig({ ...minimal, COOKIE_SECRET: 'short' })).not.toThrow();
  });

  it('splits ALLOWED_ORIGINS on commas', () => {
    expect(loadConfig({ ...minimal, ALLOWED_ORIGINS: 'a,b' }).allowedOrigins).toEqual(['a', 'b']);
  });

  it('gives a null TTS key without throwing when ElevenLabs is unset', () => {
    const config = loadConfig({ ...minimal, ELEVENLABS_API_KEY: '' });
    expect(config.tts.apiKey).toBeNull();
    expect(config.tts.voiceIds.narrator).toBeNull();
  });

  it('maps voice ids per character', () => {
    const config = loadConfig({
      ...minimal,
      ELEVENLABS_VOICE_ID_MARA: 'v-mara',
      ELEVENLABS_VOICE_ID_NARRATOR: 'v-narr',
    });
    expect(config.tts.voiceIds.mara).toBe('v-mara');
    expect(config.tts.voiceIds.narrator).toBe('v-narr');
    expect(config.tts.voiceIds.evelyn).toBeNull();
  });

  it('throws when DATABASE_URL is missing', () => {
    expect(() => loadConfig({ ...minimal, DATABASE_URL: undefined })).toThrow(/DATABASE_URL/);
  });
});
