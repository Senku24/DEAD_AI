import { MAX_TTS_CHARS, OPENING_NARRATION, type CharacterId } from '@dead-air/shared';
import type { GameSession } from '../../../generated/prisma/client.js';
import type { AppDeps } from '../../app.js';
import { ApiError } from '../../middleware/errors.js';
import { ProviderError } from '../../providers/llm/types.js';
import { createMessageRepo } from '../../repositories/message-repo.js';
import { getScenario } from '../../scenarios/registry.js';
import { computePhase } from '../game/clock.js';
import { assertCanAct } from '../game/phase.js';
import { revealSections } from '../game/scoring.js';

export const TTS_CACHE_TTL_SECONDS = 3600;
export const TTS_CACHE_MAX_BYTES = 1024 * 1024;

export type NarrationScript = 'opening' | 'reveal';
export type SpeechAudio = Uint8Array | ReadableStream<Uint8Array>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REVEAL_PHASES = new Set(['REVEAL', 'COMPLETED', 'EXPIRED']);

/** Speaks only server-held text: persisted character dialogue and fixed narration. */
export class VoiceService {
  constructor(private readonly deps: AppDeps) {}

  async speakTurn(
    session: GameSession,
    characterId: CharacterId,
    turnId: string,
    signal?: AbortSignal,
  ): Promise<SpeechAudio> {
    assertCanAct('speak', computePhase(session, this.deps.now()).phase);
    const voiceId = this.requireVoice(characterId);

    if (!UUID.test(turnId)) throw new ApiError('INVALID_REQUEST', 'Unknown turn');
    const message = await createMessageRepo(this.deps.prisma).findCharacterLine(
      session.id,
      characterId,
      turnId,
    );
    if (!message) throw new ApiError('INVALID_REQUEST', 'Unknown turn');
    if (message.content.length > MAX_TTS_CHARS) {
      throw new ApiError('INVALID_REQUEST', 'Line is too long to speak');
    }

    const scenario = getScenario(session.scenarioId, session.scenarioVersion);
    const instructions = scenario.characters.find((c) => c.id === characterId)?.voice.instructions;
    return this.synthesize(
      `tts:${session.id}:${turnId}`,
      message.content,
      voiceId,
      session.id,
      instructions,
      signal,
    );
  }

  async narrate(
    session: GameSession,
    script: NarrationScript,
    signal?: AbortSignal,
  ): Promise<SpeechAudio> {
    const voiceId = this.requireVoice('narrator');
    let text: string;
    if (script === 'opening') {
      text = OPENING_NARRATION.join(' ');
    } else {
      const phase = computePhase(session, this.deps.now()).phase;
      if (!REVEAL_PHASES.has(phase)) {
        throw new ApiError('INVALID_PHASE', `Cannot narrate reveal during ${phase}`);
      }
      const scenario = getScenario(session.scenarioId, session.scenarioVersion);
      text = revealSections(scenario, session.isCorrect === true).join(' ');
    }
    return this.synthesize(
      `tts:${session.id}:narration:${script}`,
      text,
      voiceId,
      session.id,
      undefined,
      signal,
    );
  }

  private requireVoice(key: CharacterId | 'narrator'): string {
    const { tts, config } = this.deps;
    const voiceId = config.tts.voiceIds[key];
    if (!config.flags.voice || !tts || !config.tts.apiKey || !config.tts.model || !voiceId) {
      throw new ApiError('VOICE_UNAVAILABLE', 'Speech is unavailable');
    }
    return voiceId;
  }

  private async synthesize(
    cacheKey: string,
    text: string,
    voiceId: string,
    sessionId: string,
    instructions: string | undefined,
    signal: AbortSignal | undefined,
  ): Promise<SpeechAudio> {
    const { kv, tts, config, logger } = this.deps;
    const cached = await kv.get(cacheKey);
    if (cached) return new Uint8Array(Buffer.from(cached, 'base64'));

    let source: ReadableStream<Uint8Array>;
    try {
      source = await tts!.stream(text, voiceId, {
        modelId: config.tts.model,
        ...(instructions ? { instructions } : {}),
        ...(signal ? { signal } : {}),
      });
    } catch (err) {
      logger.warn(
        { err, kind: err instanceof ProviderError ? err.kind : 'unknown', sessionId },
        'speech synthesis failed',
      );
      throw new ApiError('SPEECH_FAILED', 'Speech synthesis failed', {
        retryable: err instanceof ProviderError ? err.retryable : true,
      });
    }

    // Tee: forward every chunk to the client while buffering for the cache. The cache write
    // happens only on a clean end of stream, so an aborted or failed stream is never cached.
    const chunks: Uint8Array[] = [];
    let size = 0;
    let overflow = false;
    return source.pipeThrough(
      new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, controller) {
          controller.enqueue(chunk);
          if (overflow) return;
          size += chunk.byteLength;
          if (size > TTS_CACHE_MAX_BYTES) {
            overflow = true;
            chunks.length = 0;
            return;
          }
          chunks.push(chunk);
        },
        async flush() {
          if (overflow || size === 0) return;
          try {
            await kv.set(
              cacheKey,
              Buffer.concat(chunks).toString('base64'),
              TTS_CACHE_TTL_SECONDS,
            );
          } catch (err) {
            logger.warn({ err, sessionId }, 'speech cache write failed');
          }
        },
      }),
    );
  }
}
