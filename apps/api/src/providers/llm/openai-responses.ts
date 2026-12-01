import { characterTurnJsonSchema } from '@dead-air/shared';
import OpenAI, {
  APIConnectionError,
  APIConnectionTimeoutError,
  APIError,
  APIUserAbortError,
} from 'openai';
import type { Response as OpenAiResponse } from 'openai/resources/responses/responses';
import type { ReasoningEffort } from '../../config/env.js';
import {
  ProviderError,
  type LlmProvider,
  type LlmTurnRequest,
  type LlmTurnResult,
} from './types.js';

export interface OpenAiResponsesOptions {
  apiKey: string;
  model: string;
  timeoutMs: number;
  /** Sent as `reasoning.effort` only when set; non-reasoning models reject the parameter. */
  reasoningEffort?: ReasoningEffort | null;
  /** Test seams. */
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
}

const RETRYABLE = new Set(['timeout', 'rate_limited', 'unavailable']);
const BACKOFF_MIN_MS = 500;
const BACKOFF_SPAN_MS = 1000;

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class OpenAiResponsesProvider implements LlmProvider {
  readonly kind = 'openai' as const;
  private readonly client: OpenAI;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly random: () => number;

  constructor(private readonly options: OpenAiResponsesOptions) {
    this.client = new OpenAI({
      apiKey: options.apiKey,
      maxRetries: 0,
      timeout: options.timeoutMs,
      ...(options.fetch ? { fetch: options.fetch } : {}),
    });
    this.sleep = options.sleep ?? defaultSleep;
    this.random = options.random ?? Math.random;
  }

  async generateCharacterTurn(req: LlmTurnRequest): Promise<LlmTurnResult> {
    const startedAt = performance.now();
    let attempt = 0;
    for (;;) {
      try {
        const { raw, requestId } = await this.attempt(req);
        return { raw, requestId, latencyMs: Math.round(performance.now() - startedAt) };
      } catch (error) {
        const failure = this.normalize(error, req.signal);
        if (attempt >= 1 || !failure.retryable || !RETRYABLE.has(failure.kind)) throw failure;
        attempt += 1;
        await this.sleep(Math.round(BACKOFF_MIN_MS + this.random() * BACKOFF_SPAN_MS));
      }
    }
  }

  private async attempt(req: LlmTurnRequest): Promise<{ raw: unknown; requestId: string | null }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.options.timeoutMs);
    const onCallerAbort = () => controller.abort();
    if (req.signal?.aborted) controller.abort();
    else req.signal?.addEventListener('abort', onCallerAbort, { once: true });
    try {
      const { data, request_id } = await this.client.responses
        .create(
          {
            model: this.options.model,
            instructions: req.system,
            input: [{ role: 'developer', content: req.context }, ...req.messages],
            text: {
              format: {
                type: 'json_schema',
                name: 'character_turn',
                strict: true,
                schema: characterTurnJsonSchema as unknown as Record<string, unknown>,
              },
            },
            max_output_tokens: req.maxOutputTokens,
            store: false,
            ...(this.options.reasoningEffort
              ? { reasoning: { effort: this.options.reasoningEffort } }
              : {}),
          },
          { signal: controller.signal, timeout: this.options.timeoutMs },
        )
        .withResponse();
      return { raw: this.extract(data), requestId: request_id };
    } finally {
      clearTimeout(timer);
      req.signal?.removeEventListener('abort', onCallerAbort);
    }
  }

  private extract(response: OpenAiResponse): unknown {
    for (const item of response.output) {
      if (item.type !== 'message') continue;
      if (item.content.some((part) => part.type === 'refusal')) {
        throw new ProviderError('refusal', false, 'model refused the request');
      }
    }
    if (response.status === 'incomplete') {
      throw new ProviderError(
        'incomplete',
        false,
        `response incomplete: ${response.incomplete_details?.reason ?? 'unknown'}`,
      );
    }
    if (response.status === 'failed' || response.status === 'cancelled') {
      throw new ProviderError('unavailable', true, `response ${response.status}`);
    }
    try {
      return JSON.parse(response.output_text) as unknown;
    } catch {
      throw new ProviderError('invalid', false, 'output was not valid JSON');
    }
  }

  private normalize(error: unknown, callerSignal?: AbortSignal): ProviderError {
    if (error instanceof ProviderError) return error;
    if (callerSignal?.aborted)
      return new ProviderError('timeout', false, 'request aborted by caller');
    if (error instanceof APIConnectionTimeoutError)
      return new ProviderError('timeout', true, 'request timed out');
    if (error instanceof APIConnectionError) {
      // The SDK wraps our abort as a connection error with an AbortError-like cause.
      return isAbort(error.cause)
        ? new ProviderError('timeout', true, 'request timed out')
        : new ProviderError('unavailable', true, 'connection error');
    }
    if (error instanceof APIError) {
      if (error instanceof APIUserAbortError)
        return new ProviderError('timeout', true, 'request timed out');
      if (error.status === 429) return new ProviderError('rate_limited', true, 'rate limited');
      if (typeof error.status === 'number' && error.status >= 500) {
        return new ProviderError('unavailable', true, `upstream status ${error.status}`);
      }
      return new ProviderError('unavailable', false, `upstream status ${String(error.status)}`);
    }
    if (isAbort(error)) return new ProviderError('timeout', true, 'request timed out');
    return new ProviderError('unavailable', true, 'unexpected provider failure');
  }
}

function isAbort(error: unknown): boolean {
  return error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError');
}
