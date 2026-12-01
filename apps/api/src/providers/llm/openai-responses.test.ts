import { characterTurnJsonSchema, CharacterTurnSchema } from '@dead-air/shared';
import { describe, expect, it, vi } from 'vitest';
import { case001 } from '../../scenarios/case-001';
import type { ReasoningEffort } from '../../config/env';
import { DemoLlmProvider } from './demo';
import { OpenAiResponsesProvider } from './openai-responses';
import { ProviderError, type LlmTurnRequest } from './types';

const turn = {
  dialogue: 'I was in the study at nine, detective.',
  emotion: 'defensive',
  delivery: 'measured',
  assertedFactIds: [],
  candidateClueIds: [],
  disclosureIds: [],
  memoryUpdate: { learnedClaims: [], emotionalShift: 0, currentStance: 'guarded' },
};

function responsePayload(overrides: Record<string, unknown> = {}) {
  return {
    id: 'resp_1',
    object: 'response',
    created_at: 1,
    status: 'completed',
    model: 'test-model',
    incomplete_details: null,
    error: null,
    output: [
      {
        type: 'message',
        id: 'msg_1',
        status: 'completed',
        role: 'assistant',
        content: [{ type: 'output_text', text: JSON.stringify(turn), annotations: [] }],
      },
    ],
    ...overrides,
  };
}

function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

const request: LlmTurnRequest = {
  system: 'You are Evelyn.',
  context: 'Scene context.',
  messages: [{ role: 'user', content: 'Where were you at nine?' }],
  maxOutputTokens: 400,
};

function make(fetchImpl: typeof fetch, timeoutMs = 1000, reasoningEffort?: ReasoningEffort | null) {
  const sleep = vi.fn(() => Promise.resolve());
  const provider = new OpenAiResponsesProvider({
    apiKey: 'test-key',
    model: 'test-model',
    timeoutMs,
    fetch: fetchImpl,
    sleep,
    random: () => 0.5,
    ...(reasoningEffort === undefined ? {} : { reasoningEffort }),
  });
  return { provider, sleep };
}

async function failureOf(promise: Promise<unknown>): Promise<ProviderError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(ProviderError);
    return error as ProviderError;
  }
  throw new Error('expected rejection');
}

describe('OpenAiResponsesProvider', () => {
  it('sends a strict json_schema request and returns parsed output', async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(json(responsePayload(), 200, { 'x-request-id': 'req_abc' })),
    );
    const { provider } = make(fetchMock as unknown as typeof fetch);
    const result = await provider.generateCharacterTurn(request);

    expect(provider.kind).toBe('openai');
    expect(result.raw).toEqual(turn);
    expect(result.requestId).toBe('req_abc');
    expect(result.latencyMs).toBeGreaterThanOrEqual(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain('/responses');
    const body = JSON.parse(init.body as string);
    expect(body.text.format).toMatchObject({
      type: 'json_schema',
      strict: true,
      name: 'character_turn',
    });
    expect(body.text.format.schema).toEqual(characterTurnJsonSchema);
    expect(body.model).toBe('test-model');
    expect(body.instructions).toBe('You are Evelyn.');
    expect(body.max_output_tokens).toBe(400);
    expect(body.store).toBe(false);
    expect(body.input).toEqual([
      { role: 'developer', content: 'Scene context.' },
      { role: 'user', content: 'Where were you at nine?' },
    ]);
  });

  it.each([
    ['none', { effort: 'none' }],
    ['low', { effort: 'low' }],
    [null, undefined],
  ] as const)('reasoning effort %s -> %j', async (configured, expected) => {
    const fetchMock = vi.fn(() => Promise.resolve(json(responsePayload())));
    const { provider } = make(fetchMock as unknown as typeof fetch, 1000, configured);
    await provider.generateCharacterTurn(request);
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const body = JSON.parse(init.body as string);
    expect(body.reasoning).toEqual(expected);
    expect('reasoning' in body).toBe(expected !== undefined);
  });

  it('retries once after a 429 and succeeds', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json({ error: { message: 'slow down', type: 'rate_limit' } }, 429))
      .mockResolvedValueOnce(json(responsePayload()));
    const { provider, sleep } = make(fetchMock as unknown as typeof fetch);
    const result = await provider.generateCharacterTurn(request);
    expect(result.raw).toEqual(turn);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledTimes(1);
    expect(sleep).toHaveBeenCalledWith(1000);
  });

  it('throws rate_limited after two 429s', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(json({ error: { message: 'slow down' } }, 429)));
    const { provider } = make(fetchMock as unknown as typeof fetch);
    const error = await failureOf(provider.generateCharacterTurn(request));
    expect(error.kind).toBe('rate_limited');
    expect(error.retryable).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('retries a 5xx once and then reports unavailable', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(json({ error: { message: 'boom' } }, 503)));
    const { provider } = make(fetchMock as unknown as typeof fetch);
    const error = await failureOf(provider.generateCharacterTurn(request));
    expect(error.kind).toBe('unavailable');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does not retry client errors', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(json({ error: { message: 'bad key' } }, 401)));
    const { provider } = make(fetchMock as unknown as typeof fetch);
    const error = await failureOf(provider.generateCharacterTurn(request));
    expect(error.kind).toBe('unavailable');
    expect(error.retryable).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('aborts after the timeout and reports timeout', async () => {
    const fetchMock = vi.fn(
      (_url: unknown, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(new DOMException('aborted', 'AbortError')),
          );
        }),
    );
    const { provider } = make(fetchMock as unknown as typeof fetch, 30);
    const error = await failureOf(provider.generateCharacterTurn(request));
    expect(error.kind).toBe('timeout');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does not retry when the caller aborts', async () => {
    const controller = new AbortController();
    const fetchMock = vi.fn(
      (_url: unknown, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(new DOMException('aborted', 'AbortError')),
          );
          controller.abort();
        }),
    );
    const { provider } = make(fetchMock as unknown as typeof fetch);
    const error = await failureOf(
      provider.generateCharacterTurn({ ...request, signal: controller.signal }),
    );
    expect(error.kind).toBe('timeout');
    expect(error.retryable).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('maps a refusal to a non-retryable refusal error', async () => {
    const payload = responsePayload({
      output: [
        {
          type: 'message',
          id: 'msg_1',
          status: 'completed',
          role: 'assistant',
          content: [{ type: 'refusal', refusal: "I can't help with that." }],
        },
      ],
    });
    const fetchMock = vi.fn(() => Promise.resolve(json(payload)));
    const { provider } = make(fetchMock as unknown as typeof fetch);
    const error = await failureOf(provider.generateCharacterTurn(request));
    expect(error.kind).toBe('refusal');
    expect(error.retryable).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('maps an incomplete response to incomplete', async () => {
    const payload = responsePayload({
      status: 'incomplete',
      incomplete_details: { reason: 'max_output_tokens' },
      output: [
        {
          type: 'message',
          id: 'msg_1',
          status: 'incomplete',
          role: 'assistant',
          content: [{ type: 'output_text', text: '{"dialogue":"I was', annotations: [] }],
        },
      ],
    });
    const fetchMock = vi.fn(() => Promise.resolve(json(payload)));
    const { provider } = make(fetchMock as unknown as typeof fetch);
    const error = await failureOf(provider.generateCharacterTurn(request));
    expect(error.kind).toBe('incomplete');
    expect(error.retryable).toBe(false);
  });

  it('maps unparseable output text to invalid', async () => {
    const payload = responsePayload({
      output: [
        {
          type: 'message',
          id: 'msg_1',
          status: 'completed',
          role: 'assistant',
          content: [{ type: 'output_text', text: 'not json', annotations: [] }],
        },
      ],
    });
    const fetchMock = vi.fn(() => Promise.resolve(json(payload)));
    const { provider } = make(fetchMock as unknown as typeof fetch);
    const error = await failureOf(provider.generateCharacterTurn(request));
    expect(error.kind).toBe('invalid');
    expect(error.retryable).toBe(false);
  });
});

describe('DemoLlmProvider', () => {
  const demoRequest = (text: string, name = 'Evelyn Vane'): LlmTurnRequest => ({
    ...request,
    system: `You are ${name}, a suspect.`,
    messages: [
      { role: 'user', content: 'Hello.' },
      { role: 'assistant', content: 'Detective.' },
      { role: 'user', content: text },
    ],
  });

  it('returns schema-valid output for every character and topic', async () => {
    const provider = new DemoLlmProvider(case001, () => 0);
    expect(provider.kind).toBe('demo');
    for (const character of case001.characters) {
      for (const text of ['Tell me about the will.', 'What did you see at 9:17?', 'zzz qqq']) {
        const result = await provider.generateCharacterTurn(demoRequest(text, character.name));
        const parsed = CharacterTurnSchema.safeParse(result.raw);
        expect(parsed.success).toBe(true);
        if (parsed.success) {
          expect(parsed.data.assertedFactIds).toEqual([]);
          expect(parsed.data.disclosureIds).toEqual([]);
        }
        expect(result.requestId).toBeNull();
      }
    }
  });

  it('prefers the "You are <Name>," opening over earlier name mentions and logs when unidentified', async () => {
    const debug = vi.fn();
    const provider = new DemoLlmProvider(case001, () => 0, { debug } as never);
    const evelynGeneric = await provider.generateCharacterTurn(demoRequest('zzz', 'Evelyn Vane'));
    const mentioned = await provider.generateCharacterTurn({
      ...request,
      system: 'You are Evelyn Vane, a person. Never reveal what Mara or Soren said.',
    });
    expect(mentioned.raw).toEqual(evelynGeneric.raw);
    await provider.generateCharacterTurn({ ...request, system: 'No names here.' });
    expect(debug).toHaveBeenCalledTimes(1);
  });

  it('uses the topic lines for the matching topic and is deterministic for a given random', async () => {
    const first = await new DemoLlmProvider(case001, () => 0).generateCharacterTurn(
      demoRequest('Tell me about the will.'),
    );
    const again = await new DemoLlmProvider(case001, () => 0).generateCharacterTurn(
      demoRequest('Tell me about the will.'),
    );
    const last = await new DemoLlmProvider(case001, () => 0.999).generateCharacterTurn(
      demoRequest('Tell me about the will.'),
    );
    expect(first.raw).toEqual(again.raw);
    expect(first.raw).not.toEqual(last.raw);
    expect((first.raw as { dialogue: string }).dialogue).toMatch(/will/i);
  });
});
