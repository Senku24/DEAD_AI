import type { CharacterId, CharacterTurn, ScenarioDefinition } from '@dead-air/shared';
import { classifyTopics } from '../../services/evidence/topic-classifier.js';
import { demoLines } from '../../scenarios/case-001/demo-lines.js';
import type { Logger } from '../../logger.js';
import type { LlmProvider, LlmTurnRequest, LlmTurnResult } from './types.js';

const FALLBACK_LINE = 'I have nothing more to say on that, detective.';

/**
 * Labeled scripted provider (context D11). It never calls a model; the UI marks every demo
 * response. The speaker is identified by the character name in the system prompt.
 */
export class DemoLlmProvider implements LlmProvider {
  readonly kind = 'demo' as const;

  constructor(
    private readonly scenario: ScenarioDefinition,
    private readonly random: () => number = Math.random,
    private readonly logger?: Logger,
  ) {}

  generateCharacterTurn(req: LlmTurnRequest): Promise<LlmTurnResult> {
    const startedAt = performance.now();
    const speaker = this.identifySpeaker(req.system);
    const lastUser = [...req.messages].reverse().find((m) => m.role === 'user')?.content ?? '';
    if (speaker === null) this.logger?.debug('demo provider could not identify the speaker');
    const lines = speaker ? this.linesFor(speaker, lastUser) : [FALLBACK_LINE];
    const dialogue =
      lines[Math.min(lines.length - 1, Math.floor(this.random() * lines.length))] ?? FALLBACK_LINE;
    const raw: CharacterTurn = {
      dialogue,
      emotion: 'calm',
      delivery: 'normal',
      assertedFactIds: [],
      candidateClueIds: [],
      disclosureIds: [],
      memoryUpdate: { learnedClaims: [], emotionalShift: 0, currentStance: 'guarded' },
    };
    return Promise.resolve({
      raw,
      requestId: null,
      latencyMs: Math.round(performance.now() - startedAt),
    });
  }

  private identifySpeaker(system: string): CharacterId | null {
    const haystack = system.toLowerCase();
    // Prompts open with "You are <Name>, ..."; prefer that over a bare name mention.
    const opening = /^\s*you are\s+([^,.\n]+)/.exec(haystack)?.[1]?.trim();
    if (opening) {
      const match = this.scenario.characters.find((c) => c.name.toLowerCase() === opening);
      if (match) return match.id;
    }
    let best: { id: CharacterId; index: number } | null = null;
    for (const character of this.scenario.characters) {
      const first = character.name.split(/\s+/)[0] ?? character.name;
      for (const needle of [character.name, first]) {
        const index = haystack.indexOf(needle.toLowerCase());
        if (index >= 0 && (best === null || index < best.index)) best = { id: character.id, index };
      }
    }
    return best?.id ?? null;
  }

  private linesFor(speaker: CharacterId, text: string): string[] {
    const set = demoLines[speaker];
    for (const topicId of classifyTopics(text, this.scenario.topics)) {
      const lines = set.topics[topicId];
      if (lines && lines.length > 0) return lines;
    }
    return set.generic.length > 0 ? set.generic : [FALLBACK_LINE];
  }
}
