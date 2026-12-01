import { describe, expect, it } from 'vitest';
import { CLUE_IDS } from '@dead-air/shared';
import { case001 } from './case-001';
import { publicTimeline, toPublicCharacter, toPublicClue } from './public-projection';
import { getScenario, validateAllScenarios } from './registry';

const FORBIDDEN = [
  'murderer',
  'calibration weight',
  'stole',
  'forged',
  'privateKnowledge',
  'secret_',
  'fact_',
];

const publicCharacters = case001.characters.map(toPublicCharacter);
const publicClues = case001.clues.map((c) => toPublicClue(c, new Date('2026-01-01T00:00:00Z')));
const serialised = JSON.stringify({
  publicCharacters,
  publicClues,
  timeline: publicTimeline(case001, [...CLUE_IDS]),
});

describe('registry', () => {
  it('returns the registered scenario', () => {
    expect(getScenario(case001.id, case001.version)).toBe(case001);
  });

  it('throws INVALID_REQUEST for unknown scenarios', () => {
    expect(() => getScenario('nope', '1.0.0')).toThrowError(
      expect.objectContaining({ code: 'INVALID_REQUEST' }),
    );
    expect(() => getScenario(case001.id, '9.9.9')).toThrowError(
      expect.objectContaining({ code: 'INVALID_REQUEST', status: 400 }),
    );
  });

  it('validates all scenarios', () => {
    expect(() => validateAllScenarios()).not.toThrow();
  });
});

describe('public projection', () => {
  it.each(FORBIDDEN)('characters never contain %s', (word) => {
    expect(JSON.stringify(publicCharacters)).not.toContain(word);
  });

  it.each(FORBIDDEN)('all projections (every clue discovered) never contain %s', (word) => {
    expect(serialised).not.toContain(word);
  });

  it('never leaks privateKnowledge, secrets or the reveal text', () => {
    const secrets = case001.characters.flatMap((c) => [
      ...c.privateKnowledge,
      ...c.secrets.map((s) => s.content),
    ]);
    const reveal = [...case001.solution.revealCorrect, ...case001.solution.revealIncorrect];
    expect(secrets.length).toBeGreaterThan(0);
    expect(reveal.length).toBeGreaterThan(0);
    for (const text of [...secrets, ...reveal]) {
      expect(serialised).not.toContain(text);
    }
  });

  it('toPublicClue omits unlockRules and significance and maps discoveredAt', () => {
    const clue = case001.clues[0]!;
    const pub = toPublicClue(clue, new Date('2026-01-01T00:00:00Z'));
    expect(pub).not.toHaveProperty('unlockRules');
    expect(pub).not.toHaveProperty('significance');
    expect(pub.discoveredAt).toBe('2026-01-01T00:00:00.000Z');
    expect(toPublicClue(clue, null).discoveredAt).toBeNull();
    for (const c of publicClues) expect(Object.keys(c)).not.toContain('significance');
  });

  it('timeline shows exactly the 3 public entries by default', () => {
    const entries = publicTimeline(case001, []);
    expect(entries.map((e) => e.id)).toEqual([
      'tl_850_announcement',
      'tl_917_broadcast',
      'tl_924_body',
    ]);
    expect(entries.every((e) => e.range === false)).toBe(true);
  });

  it('clue_access_log adds the 9:03-9:08 range entry in time order', () => {
    const entries = publicTimeline(case001, ['clue_access_log']);
    expect(entries.map((e) => e.id)).toEqual([
      'tl_850_announcement',
      'tl_903_908_access',
      'tl_917_broadcast',
      'tl_924_body',
    ]);
    expect(entries[1]).toEqual({
      id: 'tl_903_908_access',
      time: '9:03–9:08 PM',
      label: "Mara's archive credential enters and exits the Echo Room.",
      range: true,
    });
  });
});
