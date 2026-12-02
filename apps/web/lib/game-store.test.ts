import { beforeEach, describe, expect, it } from 'vitest';
import { MAX_NOTE_CHARS, useGame } from './game-store';

beforeEach(() => useGame.getState().reset());

describe('game store', () => {
  it('caps pinned clues at 3', () => {
    const { togglePin } = useGame.getState();
    togglePin('clue_917_broadcast');
    togglePin('clue_medical_window');
    togglePin('clue_audio_anomaly');
    togglePin('clue_access_log');
    expect(useGame.getState().pinned).toEqual([
      'clue_917_broadcast',
      'clue_medical_window',
      'clue_audio_anomaly',
    ]);
    togglePin('clue_medical_window');
    expect(useGame.getState().pinned).not.toContain('clue_medical_window');
  });

  it('caps notes at 3 entries of 180 characters', () => {
    const { addNote } = useGame.getState();
    addNote('x'.repeat(500));
    addNote('two');
    addNote('three');
    addNote('four');
    const { notes } = useGame.getState();
    expect(notes).toHaveLength(3);
    expect(notes[0]).toHaveLength(MAX_NOTE_CHARS);
  });

  it('limits attached clues to the presentation maximum and de-duplicates', () => {
    const { attachClue } = useGame.getState();
    attachClue('clue_917_broadcast');
    attachClue('clue_917_broadcast');
    attachClue('clue_medical_window');
    attachClue('clue_audio_anomaly');
    attachClue('clue_access_log');
    expect(useGame.getState().attachedClues).toHaveLength(3);
  });

  it('keeps drafts per character and de-duplicates appended messages', () => {
    const { setDraft, appendMessages } = useGame.getState();
    setDraft('mara', 'hello');
    expect(useGame.getState().drafts.mara).toBe('hello');
    expect(useGame.getState().drafts.evelyn).toBe('');
    const msg = {
      id: 'm1',
      role: 'USER' as const,
      content: 'hi',
      createdAt: '2026-01-01T00:00:00.000Z',
      mode: 'TEXT' as const,
    };
    appendMessages('mara', [msg]);
    appendMessages('mara', [msg]);
    expect(useGame.getState().messages.mara).toHaveLength(1);
  });
});
