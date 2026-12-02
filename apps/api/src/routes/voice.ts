import { Hono } from 'hono';
import { AUDIO_BODY_LIMIT_BYTES, type AppEnv } from '../app.js';
import { requireCsrf } from '../middleware/csrf.js';
import { ApiError } from '../middleware/errors.js';
import { requireSession } from '../middleware/session-auth.js';
import { ProviderError } from '../providers/llm/types.js';
import { createMessageRepo } from '../repositories/message-repo.js';
import { computePhase } from '../services/game/clock.js';
import { assertCanAct } from '../services/game/phase.js';
import { rateLimit } from '../services/infra/rate-limiter.js';
import { signTranscriptToken } from '../services/voice/transcript-token.js';

const ALLOWED_AUDIO_MIMES = new Set(['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/wav']);
const TRANSCRIPT_TOKEN_TTL_SECONDS = 120;
const STT_RATE_LIMIT = 10;
const STT_RATE_WINDOW_SECONDS = 60;

export const voiceRoutes = new Hono<AppEnv>().post(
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

    const baseMime = audio.type.split(';')[0]?.trim().toLowerCase() ?? '';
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
);
