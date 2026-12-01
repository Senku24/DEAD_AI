import {
  ScenarioDefinitionSchema,
  type ErrorCode,
  type ScenarioDefinition,
} from '@dead-air/shared';
import { case001 } from './case-001';

/** Raised for lookups that cannot be served; carries the public API error code. */
export class ScenarioRegistryError extends Error {
  readonly code: ErrorCode = 'INVALID_REQUEST';

  constructor(message: string) {
    super(message);
    this.name = 'ScenarioRegistryError';
  }
}

const SCENARIOS: readonly ScenarioDefinition[] = [case001];

function key(id: string, version: string): string {
  return `${id}@${version}`;
}

export function getScenario(id: string, version: string): ScenarioDefinition {
  const found = SCENARIOS.find((s) => key(s.id, s.version) === key(id, version));
  if (!found) throw new ScenarioRegistryError(`Unknown scenario ${key(id, version)}`);
  return found;
}

/** Parses every registered scenario against the shared schema. Run at boot; throws on drift. */
export function validateAllScenarios(): void {
  for (const scenario of SCENARIOS) {
    const result = ScenarioDefinitionSchema.safeParse(scenario);
    if (!result.success) {
      throw new Error(
        `Scenario ${key(scenario.id, scenario.version)} is invalid: ${result.error.message}`,
      );
    }
  }
}

export function listScenarioKeys(): string[] {
  return SCENARIOS.map((s) => key(s.id, s.version));
}
