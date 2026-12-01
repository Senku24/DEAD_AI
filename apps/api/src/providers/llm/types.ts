export interface LlmTurnRequest {
  system: string;
  context: string;
  messages: { role: 'user' | 'assistant'; content: string }[];
  maxOutputTokens: number;
  signal?: AbortSignal;
}

export interface LlmTurnResult {
  raw: unknown;
  requestId: string | null;
  latencyMs: number;
}

export interface LlmProvider {
  readonly kind: 'openai' | 'demo';
  generateCharacterTurn(req: LlmTurnRequest): Promise<LlmTurnResult>;
}

export type ProviderErrorKind =
  'timeout' | 'rate_limited' | 'refusal' | 'incomplete' | 'unavailable' | 'invalid';

export class ProviderError extends Error {
  constructor(
    readonly kind: ProviderErrorKind,
    readonly retryable: boolean,
    message?: string,
  ) {
    super(message ?? kind);
    this.name = 'ProviderError';
  }
}
