import type { AppConfig } from '../../config/env.js';
import { case001 } from '../../scenarios/case-001/index.js';
import { DemoLlmProvider } from './demo.js';
import { OpenAiResponsesProvider } from './openai-responses.js';
import type { LlmProvider } from './types.js';

export function createLlmProvider(config: AppConfig): LlmProvider {
  const { apiKey, model, timeoutMs, reasoningEffort } = config.ai;
  if (config.flags.demoMode || apiKey === null || model === null)
    return new DemoLlmProvider(case001);
  return new OpenAiResponsesProvider({ apiKey, model, timeoutMs, reasoningEffort });
}
