import { describe, expect, it } from 'vitest';
import {
  CHARACTER_IDS,
  CLUE_IDS,
  CharacterTurnSchema,
  CurrentSessionResponseSchema,
  PresentClueResponseSchema,
  CreateSessionRequestSchema,
  ERROR_CODES,
  OPENING_NARRATION,
  TurnRequestSchema,
  characterTurnJsonSchema,
} from './index';

const validTurn = {
  dialogue: 'I was in the archive.',
  emotion: 'calm',
  delivery: 'measured',
  assertedFactIds: [],
  candidateClueIds: [],
  disclosureIds: [],
  memoryUpdate: { learnedClaims: [], emotionalShift: 0, currentStance: 'guarded' },
};

describe('shared contracts', () => {
  it('parses the PRD create-session example', () => {
    expect(
      CreateSessionRequestSchema.parse({ scenarioId: 'dead-air-case-001', mode: 'TEXT', locale: 'en' }),
    ).toEqual({ scenarioId: 'dead-air-case-001', mode: 'TEXT', locale: 'en' });
  });

  it('CharacterTurnSchema accepts a valid turn, rejects extra keys and long dialogue', () => {
    expect(CharacterTurnSchema.safeParse(validTurn).success).toBe(true);
    expect(CharacterTurnSchema.safeParse({ ...validTurn, extra: 1 }).success).toBe(false);
    expect(
      CharacterTurnSchema.safeParse({
        ...validTurn,
        memoryUpdate: { ...validTurn.memoryUpdate, extra: 1 },
      }).success,
    ).toBe(false);
    expect(CharacterTurnSchema.safeParse({ ...validTurn, dialogue: 'a'.repeat(901) }).success).toBe(false);
    expect(CharacterTurnSchema.safeParse({ ...validTurn, dialogue: 'a'.repeat(900) }).success).toBe(true);
  });

  it('exposes exact ids', () => {
    expect([...CHARACTER_IDS]).toEqual(['evelyn', 'soren', 'jonah', 'celia', 'mara']);
    expect(CLUE_IDS.length).toBe(9);
  });

  it('TurnRequest enforces text length and known clue ids', () => {
    expect(TurnRequestSchema.safeParse({ text: 'a'.repeat(1200), mode: 'TEXT' }).success).toBe(true);
    expect(TurnRequestSchema.safeParse({ text: 'a'.repeat(1201), mode: 'TEXT' }).success).toBe(false);
    expect(
      TurnRequestSchema.safeParse({ text: 'hi', mode: 'TEXT', presentedClueIds: ['clue_unknown'] }).success,
    ).toBe(false);
    expect(
      TurnRequestSchema.safeParse({
        text: 'hi',
        mode: 'TEXT',
        presentedClueIds: ['clue_917_broadcast', 'clue_medical_window', 'clue_audio_anomaly', 'clue_access_log'],
      }).success,
    ).toBe(false);
  });

  it('error codes include the required codes', () => {
    expect(ERROR_CODES).toContain('SESSION_EXPIRED');
    expect(ERROR_CODES).toContain('INVALID_PHASE');
    expect(ERROR_CODES.length).toBe(12);
  });

  it('opening narration ends with the call to action', () => {
    expect(OPENING_NARRATION.at(-1)).toBe('Detective, find out who killed Silas Vane.');
  });

  it('characterTurnJsonSchema is OpenAI strict-mode compatible', () => {
    const check = (node: unknown): void => {
      if (typeof node !== 'object' || node === null) return;
      const n = node as Record<string, unknown>;
      if (n.type === 'object') {
        expect(n.additionalProperties).toBe(false);
        const props = Object.keys(n.properties as object).sort();
        expect([...(n.required as string[])].sort()).toEqual(props);
        Object.values(n.properties as object).forEach(check);
      }
      if (n.type === 'array') check(n.items);
    };
    check(characterTurnJsonSchema);
    expect(Object.keys(characterTurnJsonSchema.properties)).toEqual(Object.keys(validTurn));
  });
});

describe('session/evidence response contracts', () => {
  it('parses the current-session and present-clue responses', () => {
    expect(
      CurrentSessionResponseSchema.safeParse({ sessionId: 's1', phase: 'INTERROGATION' }).success,
    ).toBe(true);
    expect(CurrentSessionResponseSchema.safeParse({ sessionId: 's1', phase: 'nope' }).success).toBe(
      false,
    );
    const ok = {
      ok: true,
      characterId: 'mara',
      clueId: 'clue_917_broadcast',
      presentedClueIds: ['clue_917_broadcast'],
    };
    expect(PresentClueResponseSchema.safeParse(ok).success).toBe(true);
    expect(PresentClueResponseSchema.safeParse({ ...ok, clueId: 'clue_x' }).success).toBe(false);
  });
});
