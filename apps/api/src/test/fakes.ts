import type { LlmProvider, LlmTurnRequest, LlmTurnResult } from '../providers/llm/types.js';

type QueuedOutcome =
  | { kind: 'ok'; raw: unknown }
  | { kind: 'err'; error: Error };

/** Scriptable fake LLM provider for deterministic integration tests. */
export class FakeLlm implements LlmProvider {
  readonly kind = 'demo' as const;
  readonly requests: LlmTurnRequest[] = [];
  private readonly queue: QueuedOutcome[] = [];

  enqueue(raw: unknown): void {
    this.queue.push({ kind: 'ok', raw });
  }

  enqueueError(error: Error): void {
    this.queue.push({ kind: 'err', error });
  }

  async generateCharacterTurn(req: LlmTurnRequest): Promise<LlmTurnResult> {
    this.requests.push(req);
    const next = this.queue.shift();
    if (!next) throw new Error('FakeLlm queue exhausted');
    if (next.kind === 'err') throw next.error;
    return { raw: next.raw, requestId: null, latencyMs: 1 };
  }
}
