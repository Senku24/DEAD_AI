import type { AppConfig } from '../../config/env.js';
import { ProviderError, type LlmProvider } from './types.js';

/** Provider adapters are wired in a later task; until then every turn reports the provider as unavailable. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- config is consumed once adapters are wired
export function createLlmProvider(_config: AppConfig): LlmProvider {
  return {
    kind: 'demo',
    generateCharacterTurn: () =>
      Promise.reject(new ProviderError('unavailable', false, 'LLM providers not wired yet')),
  };
}
