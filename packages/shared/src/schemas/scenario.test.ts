import { describe, expect, it } from 'vitest';
import { DisclosureRuleSchema, UnlockRuleSchema } from './scenario';

describe('UnlockRuleSchema per-type requirements', () => {
  it.each([
    { type: 'topic_match', characterId: 'soren', triggerIds: ['death_time'] },
    { type: 'question_intent', characterId: 'soren', triggerIds: ['death_time'] },
    { type: 'presented_clue', characterId: 'soren', requiredClueIds: ['clue_917_broadcast'] },
    { type: 'fact_known', requiredFactIds: ['fact_will_changed'] },
    { type: 'phase_elapsed', minElapsedSeconds: 345 },
    { type: 'phase_elapsed', minElapsedSeconds: 0 },
  ])('accepts a complete $type rule', (rule) => {
    expect(UnlockRuleSchema.safeParse(rule).success).toBe(true);
  });

  it.each([
    [{ type: 'topic_match', characterId: 'soren' }, 'triggerIds'],
    [{ type: 'topic_match', characterId: 'soren', triggerIds: [] }, 'triggerIds'],
    [{ type: 'question_intent', triggerIds: ['death_time'] }, 'characterId'],
    [{ type: 'presented_clue', characterId: 'soren' }, 'requiredClueIds'],
    [{ type: 'presented_clue', characterId: 'soren', requiredClueIds: [] }, 'requiredClueIds'],
    [{ type: 'presented_clue', requiredClueIds: ['clue_917_broadcast'] }, 'characterId'],
    [{ type: 'fact_known', requiredFactIds: [] }, 'requiredFactIds'],
    [{ type: 'phase_elapsed' }, 'minElapsedSeconds'],
  ])('rejects %o (missing %s)', (rule, path) => {
    const result = UnlockRuleSchema.safeParse(rule);
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((i) => i.path.join('.'))).toContain(path);
  });

  it('applies the same requirements to disclosure rules', () => {
    expect(DisclosureRuleSchema.safeParse({ type: 'phase_elapsed' }).success).toBe(false);
  });
});
