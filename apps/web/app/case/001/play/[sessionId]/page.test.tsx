import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { COPY, type SessionState, type TurnResponse } from '@dead-air/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useGame } from '@/lib/game-store';
import PlayPage from './page';

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  push: vi.fn(),
  currentSession: vi.fn(),
  state: vi.fn(),
  messages: vi.fn(),
  turn: vi.fn(),
  reveal: vi.fn(),
  playSfx: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push, replace: mocks.replace }),
  useParams: () => ({ sessionId: 'sess-1' }),
}));

vi.mock('@/lib/api-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api-client')>();
  return {
    ...actual,
    api: {
      currentSession: mocks.currentSession,
      state: mocks.state,
      messages: mocks.messages,
      turn: mocks.turn,
      reveal: mocks.reveal,
    },
  };
});

const audio = {
  unlock: vi.fn(() => Promise.resolve()),
  playSfx: mocks.playSfx,
  playStream: vi.fn(),
  startAmbience: vi.fn(),
  stopAmbience: vi.fn(),
};
vi.mock('@/hooks/use-audio', () => ({ useAudio: () => audio }));

class SilentEventSource {
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  addEventListener() {}
  close() {}
}

const sessionState = (patch: Partial<SessionState> = {}): SessionState => ({
  sessionId: 'sess-1',
  status: 'ACTIVE',
  phase: 'INTERROGATION',
  mode: 'TEXT',
  serverNow: new Date().toISOString(),
  startedAt: new Date().toISOString(),
  phaseEndsAt: new Date(Date.now() + 272_000).toISOString(),
  deadlineAt: new Date(Date.now() + 377_000).toISOString(),
  remainingSeconds: 272,
  characters: [
    {
      id: 'soren',
      name: 'Dr. Soren Hale',
      role: 'Family physician',
      portrait: '/assets/characters/soren.webp',
      location: 'The Grand Hall',
      introduction: 'Detective Vale. I will tell you what I observed.',
    },
    {
      id: 'mara',
      name: 'Mara Quill',
      role: 'Chief archivist',
      portrait: '/assets/characters/mara.webp',
      location: 'The Archive',
      introduction: 'Ask what you came to ask.',
    },
  ],
  clues: [],
  timeline: [],
  interrogatedCharacterIds: [],
  evidenceSourceCharacterIds: [],
  nudge: null,
  accusation: null,
  demoMode: true,
  voice: { enabled: false, sttAvailable: false, ttsAvailable: false, narratorAvailable: false, turnsRemaining: 15 },
  ...patch,
});

beforeEach(() => {
  vi.stubGlobal('EventSource', SilentEventSource);
  useGame.getState().reset();
  for (const fn of Object.values(mocks)) fn.mockReset();
  mocks.currentSession.mockResolvedValue({ sessionId: 'sess-1', phase: 'INTERROGATION' });
  mocks.state.mockResolvedValue(sessionState());
  mocks.messages.mockResolvedValue([]);
});

afterEach(() => vi.unstubAllGlobals());

describe('PlayPage', () => {
  it('sends a player whose cookie belongs to another session back to the landing page', async () => {
    mocks.currentSession.mockResolvedValue({ sessionId: 'other', phase: 'INTERROGATION' });
    render(<PlayPage />);
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith('/'));
    expect(mocks.state).not.toHaveBeenCalled();
  });

  it('sends a session still in the briefing back to the briefing', async () => {
    mocks.currentSession.mockResolvedValue({ sessionId: 'sess-1', phase: 'BRIEFING' });
    render(<PlayPage />);
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith('/case/001/briefing'));
  });

  it('renders the shell with the timer, the five and the demo badge', async () => {
    render(<PlayPage />);
    expect(await screen.findAllByText(COPY.suspectRail)).not.toHaveLength(0);
    expect(screen.getAllByText('DEMO MODE — scripted responses, not AI').length).toBeGreaterThan(0);
    expect(screen.getByRole('timer')).toHaveAccessibleName(/TIME REMAINING 4 minutes 3[12] seconds/);
  });

  it('shows the intro once, interrogates, and enters new evidence', async () => {
    let resolveTurn: (r: TurnResponse) => void = () => undefined;
    mocks.turn.mockReturnValue(new Promise<TurnResponse>((r) => (resolveTurn = r)));
    render(<PlayPage />);
    const [soren] = await screen.findAllByRole('button', { name: /Dr\. Soren Hale/ });
    fireEvent.click(soren!);
    expect(await screen.findByText('Detective Vale. I will tell you what I observed.')).toBeInTheDocument();
    expect(mocks.messages).toHaveBeenCalledWith('sess-1', 'soren');

    const input = await screen.findByPlaceholderText(COPY.composerPlaceholder);
    await waitFor(() => expect(input).not.toBeDisabled());
    fireEvent.change(input, { target: { value: 'Who forced the door?' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(await screen.findByText(COPY.characterComposing)).toBeInTheDocument();
    expect(screen.getByText('Who forced the door?')).toBeInTheDocument();
    expect(input).toBeDisabled();

    await act(async () =>
      resolveTurn({
        turnId: 't1',
        characterId: 'soren',
        dialogue: 'Jonah did. I was behind him.',
        emotion: 'defensive',
        delivery: 'measured',
        newClues: [
          {
            id: 'clue_medical_window',
            title: 'The medical window',
            description: 'Time of death narrowed.',
            sourceCharacterId: 'soren',
            annotation: '',
            image: null,
            alwaysAvailable: false,
            discoveredAt: new Date().toISOString(),
          },
        ],
        remainingSeconds: 260,
        fallback: false,
        demo: true,
      }),
    );

    expect(await screen.findAllByText('Jonah did. I was behind him.')).not.toHaveLength(0);
    expect(screen.getByText('Guarded')).toBeInTheDocument();
    expect(screen.getByText(/Entered into evidence: The medical window/)).toBeInTheDocument();
    expect(screen.queryByText(COPY.characterComposing)).not.toBeInTheDocument();
  });

  it('shows the expiry line first for an expired session, then the reveal', async () => {
    mocks.state.mockResolvedValue(sessionState({ phase: 'EXPIRED', status: 'EXPIRED' }));
    mocks.reveal.mockResolvedValue({
      correct: false,
      selectedSuspectId: null,
      phase: 'EXPIRED',
      result: 'CASE_UNSOLVED',
      reveal: { sections: ['It was Mara.'] },
      report: {
        outcome: 'CASE_UNSOLVED',
        selectedSuspectId: null,
        murdererId: 'mara',
        cluesFound: 0,
        cluesTotal: 8,
        supportingFound: 0,
        supportingTotal: 4,
        suspectsQuestioned: 0,
        durationSeconds: 377,
        recap: [],
        timeline: [],
      },
    });
    render(<PlayPage />);
    expect(await screen.findByText(COPY.expired)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /skip/i }));
    expect(await screen.findByText('It was Mara.')).toBeInTheDocument();
  });

  it('sends a completed case to the result page', async () => {
    mocks.state.mockResolvedValue(sessionState({ phase: 'COMPLETED', status: 'COMPLETED' }));
    render(<PlayPage />);
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith('/case/001/result/sess-1'));
  });
});
