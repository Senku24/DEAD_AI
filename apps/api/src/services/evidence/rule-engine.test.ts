import { describe, expect, it } from 'vitest';
import type { CharacterId, ClueId } from '@dead-air/shared';
import { case001 } from '../../scenarios/case-001';
import { classifyTopics, normalizeForTopics } from './topic-classifier';
import { evaluateDisclosures, evaluateUnlocks, ruleMatches, type RuleContext } from './rule-engine';

const ctxFor = (
  characterId: CharacterId,
  text: string,
  over: Partial<RuleContext> = {},
): RuleContext => ({
  characterId,
  topics: classifyTopics(text, case001.topics),
  presentedToCharacter: [],
  discovered: [],
  characterFactIds: [],
  elapsedSeconds: 0,
  ...over,
});
const unlocks = (id: CharacterId, text: string, over: Partial<RuleContext> = {}) =>
  evaluateUnlocks(case001, ctxFor(id, text, over));
const disclosures = (id: CharacterId, text: string, over: Partial<RuleContext> = {}) =>
  evaluateDisclosures(
    case001.characters.find((c) => c.id === id)!,
    ctxFor(id, text, over),
  );

describe('normalizeForTopics', () => {
  it.each([
    'did 9.17 sound live',
    'did nine seventeen sound live',
    'did 917 sound live',
    'DID 9:17  SOUND\tLIVE',
  ])('canonicalises %j', (t) => expect(normalizeForTopics(t)).toBe('did 9:17 sound live'));
  it('applies NFKC, strips control characters and collapses whitespace', () => {
    expect(normalizeForTopics('ＷＨＥＮ\u0000 did\n\n he​  die')).toBe('when did he die');
  });
  it('leaves other numbers alone', () => {
    expect(normalizeForTopics('room 1917 and 19.17 and 9.175')).toBe(
      'room 1917 and 19.17 and 9.175',
    );
  });
});

describe('classifyTopics', () => {
  it('matches 9.17 / nine seventeen / 917 to the same topic', () => {
    for (const t of ['the 9.17 message', 'the nine seventeen message', 'the 917 message'])
      expect(classifyTopics(t, case001.topics)).toContain('917_message');
  });
  it('returns nothing for unrelated text and caches compilation per array', () => {
    expect(classifyTopics('nice weather', case001.topics)).toEqual([]);
    expect(classifyTopics('nice weather', case001.topics)).toEqual([]);
  });
});

describe('evaluateUnlocks', () => {
  it.each(['When did he die?', 'what time of death are we looking at', 'describe the body'])(
    'soren + %j unlocks the medical window',
    (q) => expect(unlocks('soren', q)).toContain('clue_medical_window'),
  );
  it.each(['When did he die?', 'what time of death are we looking at', 'describe the body'])(
    'jonah + %j unlocks nothing',
    (q) => expect(unlocks('jonah', q)).toEqual([]),
  );
  it('soren with the 9:17 broadcast presented unlocks the medical window', () => {
    expect(
      unlocks('soren', 'thoughts?', { presentedToCharacter: ['clue_917_broadcast'] }),
    ).toContain('clue_medical_window');
  });
  it('celia + 9.17 question unlocks the audio anomaly', () => {
    expect(unlocks('celia', 'did the 9.17 message sound live to you?')).toContain(
      'clue_audio_anomaly',
    );
  });
  it('jonah + echo room question unlocks the access log', () => {
    expect(unlocks('jonah', 'who went into the Echo Room?')).toContain('clue_access_log');
  });
  it('does not return already-discovered clues', () => {
    const discovered: ClueId[] = ['clue_medical_window'];
    expect(unlocks('soren', 'when did he die?', { discovered })).not.toContain(
      'clue_medical_window',
    );
  });
  it('never returns alwaysAvailable clues', () => {
    const always = case001.clues.filter((c) => c.alwaysAvailable).map((c) => c.id);
    const all = case001.characters.flatMap((c) =>
      unlocks(c.id, 'anything', { elapsedSeconds: 9999 }),
    );
    for (const id of always) expect(all).not.toContain(id);
  });
});

describe('ruleMatches', () => {
  const base = ctxFor('soren', '');
  it('topic_match requires character, topic and discovered prerequisites', () => {
    const rule = {
      type: 'topic_match' as const,
      characterId: 'soren' as const,
      triggerIds: ['death_time'],
      requiredClueIds: ['clue_917_broadcast' as const],
    };
    const ctx = { ...base, topics: ['death_time'] };
    expect(ruleMatches(rule, ctx)).toBe(false);
    expect(ruleMatches(rule, { ...ctx, discovered: ['clue_917_broadcast'] })).toBe(true);
    expect(
      ruleMatches(rule, { ...ctx, discovered: ['clue_917_broadcast'], characterId: 'jonah' }),
    ).toBe(false);
  });
  it('fact_known requires all facts', () => {
    const rule = { type: 'fact_known' as const, requiredFactIds: ['a', 'b'] };
    expect(ruleMatches(rule, { ...base, characterFactIds: ['a'] })).toBe(false);
    expect(ruleMatches(rule, { ...base, characterFactIds: ['a', 'b'] })).toBe(true);
  });
  it('phase_elapsed requires elapsed time', () => {
    const rule = { type: 'phase_elapsed' as const, minElapsedSeconds: 100 };
    expect(ruleMatches(rule, { ...base, elapsedSeconds: 99 })).toBe(false);
    expect(ruleMatches(rule, { ...base, elapsedSeconds: 100 })).toBe(true);
  });
});

describe('evaluateDisclosures', () => {
  it('mara reel excuse needs the access log presented', () => {
    expect(disclosures('mara', 'hello')).not.toContain('secret_mara_reel_excuse');
    expect(disclosures('mara', 'hello', { presentedToCharacter: ['clue_access_log'] })).toContain(
      'secret_mara_reel_excuse',
    );
  });
  it('mara murder is never allowed', () => {
    const everything: Partial<RuleContext> = {
      presentedToCharacter: [...case001.clues.map((c) => c.id)],
      discovered: [...case001.clues.map((c) => c.id)],
      elapsedSeconds: 9999,
    };
    expect(disclosures('mara', 'did you kill him?', everything)).not.toContain(
      'secret_mara_murder',
    );
  });
  it('evelyn will motive is allowed when asked about the will', () => {
    expect(disclosures('evelyn', 'what happened with the will')).toContain(
      'secret_evelyn_motive_will',
    );
    expect(disclosures('evelyn', 'hello')).not.toContain('secret_evelyn_motive_will');
  });
  it('non-conceal secrets are always allowed', () => {
    expect(disclosures('mara', 'hello')).toContain('secret_mara_professional_conflict');
  });
});
