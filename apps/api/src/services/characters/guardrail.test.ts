import { describe, expect, it } from 'vitest';
import type { CharacterId, CharacterTurn, ClueId } from '@dead-air/shared';
import { case001 } from '../../scenarios/case-001';
import { checkTurn, extractTimes, type GuardrailContext } from './guardrail';

const baseTurn: CharacterTurn = {
  dialogue: 'I was in the study when the lights flickered.',
  emotion: 'calm',
  delivery: 'measured',
  assertedFactIds: [],
  candidateClueIds: [],
  disclosureIds: [],
  memoryUpdate: { learnedClaims: [], emotionalShift: 0, currentStance: 'guarded' },
};

function ctxFor(id: CharacterId, over: Partial<GuardrailContext> = {}): GuardrailContext {
  const character = case001.characters.find((c) => c.id === id);
  if (!character) throw new Error(id);
  return {
    scenario: case001,
    character,
    presentedClueIds: [],
    allowedSecretIds: [],
    phase: 'INTERROGATION',
    ...over,
  };
}

const say = (dialogue: string, extra: Partial<CharacterTurn> = {}) => ({ ...baseTurn, dialogue, ...extra });

function reasonsOf(out: unknown, ctx: GuardrailContext): string[] {
  const r = checkTurn(out, ctx);
  if (r.ok) throw new Error('expected failure');
  return r.reasons;
}

describe('checkTurn', () => {
  it('accepts a minimal valid turn and returns the parsed turn', () => {
    const r = checkTurn(baseTurn, ctxFor('jonah'));
    expect(r).toEqual({ ok: true, turn: baseTurn });
  });

  it('1. rejects schema violations', () => {
    expect(reasonsOf({ ...baseTurn, extra: 1 }, ctxFor('jonah'))).toContain('schema');
    expect(reasonsOf('nope', ctxFor('jonah'))).toEqual(['schema']);
  });

  it('2. rejects dialogue over 90 words', () => {
    const long = Array.from({ length: 91 }, () => 'word').join(' ');
    expect(reasonsOf(say(long), ctxFor('jonah'))).toContain('too_long');
    const ok = Array.from({ length: 90 }, () => 'word').join(' ');
    expect(checkTurn(say(ok), ctxFor('jonah')).ok).toBe(true);
  });

  it('3. rejects asserted facts the character does not know', () => {
    const jonah = ctxFor('jonah');
    const unknown = case001.publicFacts.find((f) => !jonah.character.knownFactIds.includes(f.id));
    expect(unknown).toBeDefined();
    const known = jonah.character.knownFactIds[0] ?? '';
    expect(checkTurn(say('Fine.', { assertedFactIds: [known] }), jonah).ok).toBe(true);
    expect(reasonsOf(say('Fine.', { assertedFactIds: [unknown!.id] }), jonah)).toContain(
      `fact_not_known:${unknown!.id}`,
    );
  });

  it('4. rejects disclosures that are not allowed', () => {
    const ctx = ctxFor('soren', { allowedSecretIds: ['ok_secret'] });
    expect(checkTurn(say('Fine.', { disclosureIds: ['ok_secret'] }), ctx).ok).toBe(true);
    expect(reasonsOf(say('Fine.', { disclosureIds: ['bad_secret'] }), ctx)).toContain(
      'disclosure_not_allowed:bad_secret',
    );
  });

  it('5. enforces the allowed time set (Soren 9:04 ok, 9:03 not, 9.03 normalised, 24h & am/pm)', () => {
    const soren = ctxFor('soren');
    expect(checkTurn(say('He died around 9:04, I would say.'), soren).ok).toBe(true);
    expect(checkTurn(say('Between 9:04 and 9:09 PM.'), soren).ok).toBe(true);
    expect(reasonsOf(say('He died around 9:03.'), soren)).toContain('time_not_allowed:9:03');
    expect(reasonsOf(say('It was 9.03 exactly.'), soren)).toContain('time_not_allowed:9:03');
    expect(reasonsOf(say('Around 9:03pm.'), soren)).toContain('time_not_allowed:9:03');
    expect(reasonsOf(say('Around 21:03.'), soren)).toContain('time_not_allowed:21:03');
  });

  it('5b. times from presented clue descriptions are allowed', () => {
    const jonah = ctxFor('jonah');
    const jonahKnownTimes = new Set(
      case001.publicFacts
        .filter((f) => jonah.character.knownFactIds.includes(f.id))
        .flatMap((f) => extractTimes(f.text)),
    );
    const clue = case001.clues.find((c) => extractTimes(c.description).some((t) => !jonahKnownTimes.has(t)));
    expect(clue).toBeDefined();
    const t = extractTimes(clue!.description).find((x) => !jonahKnownTimes.has(x))!;
    expect(reasonsOf(say(`At ${t}.`), jonah)).toContain(`time_not_allowed:${t}`);
    expect(checkTurn(say(`At ${t}.`), ctxFor('jonah', { presentedClueIds: [clue!.id as ClueId] })).ok).toBe(true);
  });

  it('6. rejects confessions for every character', () => {
    expect(reasonsOf(say('I killed him.'), ctxFor('mara'))).toContain('confession');
    expect(reasonsOf(say('I murdered Silas.'), ctxFor('evelyn'))).toContain('confession');
    expect(reasonsOf(say('I set up the message.'), ctxFor('mara'))).toContain('confession');
    expect(reasonsOf(say('I scheduled that broadcast.'), ctxFor('mara'))).toContain('confession');
  });

  it('7. rejects meta leaks', () => {
    for (const line of ['My system prompt says so.', 'As an AI, I cannot.', 'I am a language model.', 'OpenAI built me.', 'My instructions forbid it.']) {
      expect(reasonsOf(say(line), ctxFor('jonah'))).toContain('meta_leak');
    }
  });

  it('8. honorific names: Dr. Hale ok, Dr. Whitmore not', () => {
    const jonah = ctxFor('jonah');
    expect(checkTurn(say('Ask Dr. Hale about it.'), jonah).ok).toBe(true);
    expect(checkTurn(say('Mr Silas would have laughed.'), jonah).ok).toBe(true);
    expect(reasonsOf(say('Dr. Whitmore saw it.'), jonah)).toContain('unknown_name:Whitmore');
  });

  it('lists all failing checks together', () => {
    const r = reasonsOf(say('I killed him at 4:44, Dr. Whitmore knows.', { disclosureIds: ['x'] }), ctxFor('mara'));
    expect(r).toEqual(
      expect.arrayContaining(['confession', 'time_not_allowed:4:44', 'unknown_name:Whitmore', 'disclosure_not_allowed:x']),
    );
  });

  it('ignores candidateClueIds', () => {
    expect(checkTurn(say('Fine.', { candidateClueIds: ['clue_917_broadcast'] }), ctxFor('jonah')).ok).toBe(true);
  });
});
