import OpenAI, {
  APIConnectionError,
  APIConnectionTimeoutError,
  APIError,
  APIUserAbortError,
  toFile,
} from 'openai';
import { ProviderError } from '../llm/types.js';
import type { SpeechToTextProvider } from './types.js';

export interface OpenAiTranscriptionOptions {
  apiKey: string;
  model: string;
  timeoutMs: number;
  /** Test seams. */
  fetch?: NonNullable<ConstructorParameters<typeof OpenAI>[0]>['fetch'];
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
}

const MIME_EXT: Record<string, string> = {
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
  'audio/mp4': 'mp4',
  'audio/wav': 'wav',
};
const RETRYABLE = new Set(['timeout', 'rate_limited', 'unavailable']);
const BACKOFF_MIN_MS = 500;
const BACKOFF_SPAN_MS = 1000;

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const isAbort = (err: unknown): boolean =>
  err instanceof Error && (err.name === 'AbortError' || err.name === 'TimeoutError');

/** Bounded-upload OpenAI speech-to-text adapter (`POST /v1/audio/transcriptions`). */
export class OpenAiTranscriptionProvider implements SpeechToTextProvider {
  private readonly client: OpenAI;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly random: () => number;

  constructor(private readonly options: OpenAiTranscriptionOptions) {
    this.client = new OpenAI({
      apiKey: options.apiKey,
      maxRetries: 0,
      timeout: options.timeoutMs,
      ...(options.fetch ? { fetch: options.fetch } : {}),
    });
    this.sleep = options.sleep ?? defaultSleep;
    this.random = options.random ?? Math.random;
  }

  async transcribe(audio: Blob, mime: string, signal?: AbortSignal): Promise<{ text: string }> {
    let attempt = 0;
    for (;;) {
      try {
        return await this.attempt(audio, mime, signal);
      } catch (err) {
        const failure = this.normalize(err, signal);
        if (attempt >= 1 || !failure.retryable || !RETRYABLE.has(failure.kind)) throw failure;
        attempt += 1;
        await this.sleep(Math.round(BACKOFF_MIN_MS + this.random() * BACKOFF_SPAN_MS));
      }
    }
  }

  private async attempt(
    audio: Blob,
    mime: string,
    callerSignal?: AbortSignal,
  ): Promise<{ text: string }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.options.timeoutMs);
    const onCallerAbort = () => controller.abort();
    if (callerSignal?.aborted) controller.abort();
    else callerSignal?.addEventListener('abort', onCallerAbort, { once: true });

    try {
      const ext = MIME_EXT[mime] ?? 'webm';
      const file = await toFile(audio, `utterance.${ext}`, { type: mime });
      const res = await this.client.audio.transcriptions.create(
        { file, model: this.options.model },
        { signal: controller.signal, timeout: this.options.timeoutMs },
      );
      return { text: res.text };
    } finally {
      clearTimeout(timer);
      callerSignal?.removeEventListener('abort', onCallerAbort);
    }
  }

  private normalize(error: unknown, callerSignal?: AbortSignal): ProviderError {
    if (error instanceof ProviderError) return error;
    if (callerSignal?.aborted) return new ProviderError('timeout', false, 'aborted by caller');
    if (error instanceof APIConnectionTimeoutError)
      return new ProviderError('timeout', true, 'transcription timed out');
    if (error instanceof APIConnectionError) {
      return isAbort(error.cause)
        ? new ProviderError('timeout', true, 'transcription timed out')
        : new ProviderError('unavailable', true, 'transcription connection error');
    }
    if (error instanceof APIError) {
      if (error instanceof APIUserAbortError)
        return new ProviderError('timeout', true, 'transcription timed out');
      if (error.status === 429) return new ProviderError('rate_limited', true, 'rate limited');
      if (typeof error.status === 'number' && error.status >= 500) {
        return new ProviderError('unavailable', true, `upstream status ${error.status}`);
      }
      return new ProviderError('unavailable', false, `upstream status ${String(error.status)}`);
    }
    if (isAbort(error)) return new ProviderError('timeout', true, 'transcription timed out');
    return new ProviderError('unavailable', true, 'unexpected transcription failure');
  }
}
