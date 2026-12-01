import type {
  CharacterDefinition,
  CharacterId,
  ClueId,
  ScenarioDefinition,
  UnlockRule,
} from '@dead-air/shared';

export interface RuleContext {
  characterId: CharacterId;
  topics: string[];
  presentedToCharacter: ClueId[];
  discovered: ClueId[];
  characterFactIds: string[];
  elapsedSeconds: number;
}

const containsAll = <T>(required: readonly T[] | undefined, have: readonly T[]): boolean =>
  (required ?? []).every((x) => have.includes(x));

export function ruleMatches(rule: UnlockRule, ctx: RuleContext): boolean {
  switch (rule.type) {
    case 'topic_match':
    case 'question_intent':
      return (
        rule.characterId === ctx.characterId &&
        (rule.triggerIds ?? []).some((t) => ctx.topics.includes(t)) &&
        containsAll(rule.requiredClueIds, ctx.discovered)
      );
    case 'presented_clue':
      return (
        rule.characterId === ctx.characterId &&
        containsAll(rule.requiredClueIds, ctx.presentedToCharacter)
      );
    case 'fact_known':
      return containsAll(rule.requiredFactIds, ctx.characterFactIds);
    case 'phase_elapsed':
      return rule.minElapsedSeconds !== undefined && ctx.elapsedSeconds >= rule.minElapsedSeconds;
  }
}

/** Clues newly unlocked by this context: any matching rule, excluding discovered and always-available. */
export function evaluateUnlocks(s: ScenarioDefinition, ctx: RuleContext): ClueId[] {
  return s.clues
    .filter(
      (c) =>
        !c.alwaysAvailable &&
        !ctx.discovered.includes(c.id) &&
        c.unlockRules.some((r) => ruleMatches(r, ctx)),
    )
    .map((c) => c.id);
}

/** Secret ids the character may disclose in this context. postGameOnly secrets are never allowed. */
export function evaluateDisclosures(character: CharacterDefinition, ctx: RuleContext): string[] {
  return character.secrets
    .filter((s) => {
      if (s.postGameOnly) return false;
      if (!s.concealByDefault) return true;
      return s.disclosureRules.some((r) => ruleMatches(r, ctx));
    })
    .map((s) => s.id);
}
