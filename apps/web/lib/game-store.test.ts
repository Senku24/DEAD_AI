import type { PublicClue, SessionState, TurnResponse } from '@dead-air/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_NOTE_CHARS, useGame } from './game-store';

const mocks = vi.hoisted(() => ({
  messages: vi.fn(),
  turn: vi.fn(),
  state: vi.fn(),
}));

vi.mock('./api-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./api-client')>();
  return {
    ...actual,
    api: { messages: mocks.messages, turn: mocks.turn, state: mocks.state },
  };
});

const baseState = (): SessionState => ({
  sessionId: 'sess-1',
  status: 'ACTIVE',
  phase: 'INTERROGATION',
  mode: 'TEXT',
  serverNow: '2026-01-01T00:00:00.000Z',
  startedAt: '2026-01-01T00:00:00.000Z',
  phaseEndsAt: '2026-01-01T00:05:00.000Z',
  deadlineAt: '2026-01-01T00:06:45.000Z',
  remainingSeconds: 300,
  characters: [],
  clues: [],
  timeline: [],
  interrogatedCharacterIds: [],
  evidenceSourceCharacterIds: [],
  nudge: null,
  accusation: null,
  demoMode: false,
  voice: {
    enabled: false,
    sttAvailable: false,
    ttsAvailable: false,
    narratorAvailable: false,
    turnsRemaining: 15,
  },
});

const clue = (id: PublicClue['id'], title = id): PublicClue => ({
  id,
  title,
  description: 'desc',
  sourceCharacterId: 'jonah',
  annotation: 'note',
  image: null,
  alwaysAvailable: false,
  discoveredAt: '2026-01-01T00:01:00.000Z',
});

beforeEach(() => {
  useGame.getState().reset();
  mocks.messages.mockReset().mockResolvedValue([]);
  mocks.turn.mockReset();
  mocks.state.mockReset();
});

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

  it('keeps each suspect draft when switching between them', async () => {
    const store = useGame.getState();
    store.setState(baseState());
    store.selectCharacter('soren');
    store.setDraft('soren', 'Where were you at 9:17?');
    store.selectCharacter('mara');
    const s = useGame.getState();
    expect(s.selected).toBe('mara');
    expect(s.drafts.mara).toBe('');
    expect(s.drafts.soren).toBe('Where were you at 9:17?');
    await vi.waitFor(() => expect(mocks.messages).toHaveBeenCalledTimes(2));
  });

  it('marks pendingTurn while a turn is in flight and ignores a second submit', async () => {
    let resolveTurn: (r: TurnResponse) => void = () => undefined;
    mocks.turn.mockReturnValue(
      new Promise<TurnResponse>((resolve) => {
        resolveTurn = resolve;
      }),
    );
    const store = useGame.getState();
    store.setState(baseState());
    store.selectCharacter('soren');
    await vi.waitFor(() => expect(useGame.getState().history.soren).toBe('ready'));
    store.setDraft('soren', 'Who found him?');

    const first = useGame.getState().submitTurn('soren');
    expect(useGame.getState().pendingTurn).toBe('soren');
    await useGame.getState().submitTurn('soren');
    expect(mocks.turn).toHaveBeenCalledTimes(1);
    expect(mocks.turn).toHaveBeenCalledWith('sess-1', 'soren', {
      text: 'Who found him?',
      mode: 'TEXT',
      presentedClueIds: [],
    });

    resolveTurn({
      turnId: 't1',
      characterId: 'soren',
      dialogue: 'Jonah forced the door.',
      emotion: 'nervous',
      delivery: 'quiet',
      newClues: [],
      remainingSeconds: 280,
      fallback: false,
      demo: false,
    });
    await first;
    const s = useGame.getState();
    expect(s.pendingTurn).toBeNull();
    expect(s.messages.soren.map((m) => m.role)).toEqual(['USER', 'CHARACTER']);
    expect(s.emotions.soren).toBe('nervous');
  });

  it('submits a voice transcript with its token, leaves the draft alone and spends a voice turn', async () => {
    mocks.turn.mockResolvedValue({
      turnId: 't2',
      characterId: 'soren',
      dialogue: 'I heard the door.',
      emotion: 'calm',
      delivery: 'quiet',
      newClues: [],
      remainingSeconds: 270,
      fallback: false,
      demo: false,
    } satisfies TurnResponse);
    const store = useGame.getState();
    store.setState(baseState());
    store.selectCharacter('soren');
    await vi.waitFor(() => expect(useGame.getState().history.soren).toBe('ready'));
    store.setDraft('soren', 'unrelated draft');

    const result = await useGame.getState().submitTurn('soren', {
      text: 'Who found him?',
      mode: 'VOICE',
      transcriptToken: 'tok',
    });
    expect(result).toEqual({ turnId: 't2', fallback: false });
    expect(mocks.turn).toHaveBeenCalledWith('sess-1', 'soren', {
      text: 'Who found him?',
      mode: 'VOICE',
      presentedClueIds: [],
      transcriptToken: 'tok',
    });
    const s = useGame.getState();
    expect(s.drafts.soren).toBe('unrelated draft');
    expect(s.messages.soren.map((m) => m.mode)).toEqual(['VOICE', 'VOICE']);
    expect(s.state?.voice.turnsRemaining).toBe(14);
  });

  it('returns a failed voice transcript to the composer', async () => {
    mocks.turn.mockRejectedValue(new Error('offline'));
    const store = useGame.getState();
    store.setState(baseState());
    store.selectCharacter('soren');
    await vi.waitFor(() => expect(useGame.getState().history.soren).toBe('ready'));
    const result = await useGame
      .getState()
      .submitTurn('soren', { text: 'Who found him?', mode: 'VOICE', transcriptToken: 'tok' });
    expect(result).toBeNull();
    expect(useGame.getState().drafts.soren).toBe('Who found him?');
  });

  it('adds clues once per id', () => {
    const store = useGame.getState();
    store.setState(baseState());
    const fresh = store.addClues([clue('clue_access_log'), clue('clue_access_log')]);
    expect(fresh).toHaveLength(1);
    expect(useGame.getState().addClues([clue('clue_access_log'), clue('clue_security_gap')])).toHaveLength(1);
    const s = useGame.getState();
    expect(s.state?.clues.map((c) => c.id)).toEqual(['clue_access_log', 'clue_security_gap']);
    expect(s.state?.evidenceSourceCharacterIds).toEqual(['jonah']);
    expect(s.toasts.filter((t) => t.kind === 'clue')).toHaveLength(2);
  });
});
