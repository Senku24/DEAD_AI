import { ProviderError } from '../llm/types.js';
import type { TextToSpeechProvider } from './types.js';

export interface ElevenLabsOptions {
  apiKey: string;
  timeoutMs: number;
  baseUrl?: string;
  /** Test seam. */
  fetch?: (url: URL, init: RequestInit) => Promise<Response>;
}

const DEFAULT_BASE_URL = 'https://api.elevenlabs.io';
const OUTPUT_FORMAT = 'mp3_44100_128';

interface VoiceSettings {
  stability: number;
  style: number;
  speed: number;
}

const NEUTRAL: VoiceSettings = { stability: 0.5, style: 0, speed: 1 };

/**
 * The stream endpoint has no free-text direction field, so the authored delivery notes steer the
 * documented `voice_settings` instead: slow/measured/calm reads steadier and slower, quick and
 * expressive reads looser and faster. Notes with no matching cue use neutral settings.
 */
export function voiceSettingsFor(instructions: string | undefined): VoiceSettings {
  if (!instructions) return NEUTRAL;
  const text = instructions.toLowerCase();
  const settings = { ...NEUTRAL };
  if (/\b(measured|calm|clinical|controlled|restrained|slower|cool)\b/.test(text)) {
    settings.stability = 0.6;
    settings.speed = 0.95;
  }
  if (/\b(quick|expressive|amused|upward)\b/.test(text)) {
    settings.stability = 0.4;
    settings.style = 0.3;
    settings.speed = 1.05;
  }
  if (/\b(gravelly|roughness|guarded|dry)\b/.test(text)) {
    settings.stability = 0.55;
    settings.style = 0.15;
  }
  return settings;
}

const isAbort = (err: unknown): boolean =>
  err instanceof Error && (err.name === 'AbortError' || err.name === 'TimeoutError');

/** ElevenLabs streaming text-to-speech (`POST /v1/text-to-speech/{voice_id}/stream`). */
export class ElevenLabsTtsProvider implements TextToSpeechProvider {
  constructor(private readonly options: ElevenLabsOptions) {}

  async stream(
    text: string,
    voiceId: string,
    opts: { modelId: string; instructions?: string; signal?: AbortSignal },
  ): Promise<ReadableStream<Uint8Array>> {
    const doFetch = this.options.fetch ?? ((u: URL, i: RequestInit) => fetch(u, i));
    const timeout = AbortSignal.timeout(this.options.timeoutMs);
    const signal = opts.signal ? AbortSignal.any([opts.signal, timeout]) : timeout;
    const url = new URL(
      `/v1/text-to-speech/${encodeURIComponent(voiceId)}/stream`,
      this.options.baseUrl ?? DEFAULT_BASE_URL,
    );
    url.searchParams.set('output_format', OUTPUT_FORMAT);

    let res: Response;
    try {
      res = await doFetch(url, {
        method: 'POST',
        headers: { 'xi-api-key': this.options.apiKey, 'content-type': 'application/json' },
        body: JSON.stringify({
          text,
          model_id: opts.modelId,
          voice_settings: voiceSettingsFor(opts.instructions),
        }),
        signal,
      });
    } catch (err) {
      if (isAbort(err) && timeout.aborted) throw new ProviderError('timeout', true, 'tts timeout');
      if (isAbort(err)) throw new ProviderError('unavailable', false, 'tts aborted');
      throw new ProviderError('unavailable', true, 'tts connection failed');
    }

    if (!res.ok) {
      await res.body?.cancel().catch(() => undefined);
      if (res.status === 429) throw new ProviderError('rate_limited', true, 'tts rate limited');
      if (res.status >= 500) throw new ProviderError('unavailable', true, `tts status ${res.status}`);
      throw new ProviderError('invalid', false, `tts status ${res.status}`);
    }
    if (!res.body) throw new ProviderError('incomplete', true, 'tts empty body');
    return res.body;
  }
}
