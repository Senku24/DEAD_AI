import { Hono } from 'hono';
import { NarrationRequestSchema, SpeechRequestSchema } from '@dead-air/shared';
import { AUDIO_BODY_LIMIT_BYTES, type AppEnv } from '../app.js';
import { requireCsrf } from '../middleware/csrf.js';
import { ApiError } from '../middleware/errors.js';
import { requireSession } from '../middleware/session-auth.js';
import { ProviderError } from '../providers/llm/types.js';
import { createMessageRepo } from '../repositories/message-repo.js';
import { computePhase } from '../services/game/clock.js';
import { assertCanAct } from '../services/game/phase.js';
import { rateLimit } from '../services/infra/rate-limiter.js';
import { VoiceService } from '../services/voice/voice-service.js';
import { signTranscriptToken } from '../services/voice/transcript-token.js';

const ALLOWED_AUDIO_MIMES = new Set(['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/wav']);
const TRANSCRIPT_TOKEN_TTL_SECONDS = 120;
const STT_RATE_LIMIT = 10;
const STT_RATE_WINDOW_SECONDS = 60;
const TTS_RATE_LIMIT = 30;
const TTS_RATE_WINDOW_SECONDS = 60;
const AUDIO_HEADERS = { 'content-type': 'audio/mpeg', 'cache-control': 'no-store' };

/** `audio/webm;codecs=opus` → `audio/webm`; containers sniffed as `video/*` map to `audio/*`. */
function normalizeAudioMime(raw: string): string {
  const base = raw.split(';')[0]?.trim().toLowerCase() ?? '';
  return base.startsWith('video/') ? `audio/${base.slice('video/'.length)}` : base;
}

const SpeechBody = SpeechRequestSchema.strict();
const NarrationBody = NarrationRequestSchema.strict();

async function readBody(c: { req: { json: () => Promise<unknown> } }): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    throw new ApiError('INVALID_REQUEST', 'Invalid request body');
  }
}

export const voiceRoutes = new Hono<AppEnv>()
  .post(
  '/sessions/:sessionId/voice/transcription',
  requireCsrf,
  requireSession,
  async (c) => {
    const deps = c.get('deps');
    const session = c.get('session');
    const now = deps.now();

    assertCanAct('transcribe', computePhase(session, now).phase);

    if (!deps.config.flags.voice || !deps.stt) {
      throw new ApiError('VOICE_UNAVAILABLE', 'Voice transcription is unavailable');
    }

    await rateLimit(deps.kv, `stt:${session.id}`, STT_RATE_LIMIT, STT_RATE_WINDOW_SECONDS);

    const voiceTurns = await createMessageRepo(deps.prisma).countVoiceTurns(session.id);
    if (voiceTurns >= deps.config.voice.maxTurns) {
      throw new ApiError('RATE_LIMITED', 'Voice turn limit reached');
    }

    const body = await c.req.parseBody();
    const audio = body.audio;
    if (!(audio instanceof Blob) || audio.size === 0) {
      throw new ApiError('INVALID_REQUEST', 'Missing audio file');
    }
    if (audio.size > AUDIO_BODY_LIMIT_BYTES) {
      throw new ApiError('INVALID_REQUEST', 'Audio file exceeds 2MB limit', { status: 413 });
    }

    // Bun's multipart parser ignores a part's Content-Type and sniffs it from the filename
    // (`.webm` → `video/webm`, no extension → ''), so the client also sends the mime as a field.
    const baseMime =
      [typeof body.mime === 'string' ? body.mime : '', audio.type]
        .map(normalizeAudioMime)
        .find((mime) => ALLOWED_AUDIO_MIMES.has(mime)) ?? '';
    if (!ALLOWED_AUDIO_MIMES.has(baseMime)) {
      throw new ApiError('INVALID_REQUEST', 'Unsupported audio format');
    }

    const durationMs = Number(body.durationMs);
    const maxDurationMs = deps.config.voice.maxSeconds * 1000 + 500;
    if (!Number.isFinite(durationMs) || durationMs <= 0 || durationMs > maxDurationMs) {
      throw new ApiError('INVALID_REQUEST', 'Audio duration out of bounds');
    }

    let text: string;
    try {
      const result = await deps.stt.transcribe(audio, baseMime, c.req.raw.signal);
      text = result.text.trim();
    } catch (err) {
      const retryable = err instanceof ProviderError ? err.retryable : true;
      deps.logger.warn(
        { err, kind: err instanceof ProviderError ? err.kind : 'unknown', sessionId: session.id },
        'transcription failed',
      );
      throw new ApiError('TRANSCRIPTION_FAILED', 'Transcription failed', { retryable });
    }

    if (!text) {
      throw new ApiError('TRANSCRIPTION_FAILED', 'No speech detected');
    }

    const { token, expiresAt } = signTranscriptToken(
      session.id,
      text,
      deps.config.sessionTokenSecret,
      TRANSCRIPT_TOKEN_TTL_SECONDS,
      now,
    );
    return c.json({ transcript: text, transcriptToken: token, expiresAt });
  },
)
  .post('/sessions/:sessionId/voice/speech', requireCsrf, requireSession, async (c) => {
    const deps = c.get('deps');
    const session = c.get('session');
    const parsed = SpeechBody.safeParse(await readBody(c));
    if (!parsed.success) throw new ApiError('INVALID_REQUEST', 'Invalid speech request');
    await rateLimit(deps.kv, `tts:${session.id}`, TTS_RATE_LIMIT, TTS_RATE_WINDOW_SECONDS);
    const audio = await new VoiceService(deps).speakTurn(
      session,
      parsed.data.characterId,
      parsed.data.turnId,
      c.req.raw.signal,
    );
    return new Response(audio, { headers: AUDIO_HEADERS });
  })
  .post('/sessions/:sessionId/voice/narration', requireCsrf, requireSession, async (c) => {
    const deps = c.get('deps');
    const session = c.get('session');
    const parsed = NarrationBody.safeParse(await readBody(c));
    if (!parsed.success) throw new ApiError('INVALID_REQUEST', 'Invalid narration request');
    await rateLimit(deps.kv, `tts:${session.id}`, TTS_RATE_LIMIT, TTS_RATE_WINDOW_SECONDS);
    const audio = await new VoiceService(deps).narrate(
      session,
      parsed.data.script,
      c.req.raw.signal,
    );
    return new Response(audio, { headers: AUDIO_HEADERS });
  });
