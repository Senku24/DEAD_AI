import { act, fireEvent, render, screen } from '@testing-library/react';
import { COPY, type PublicClue, type SessionState } from '@dead-air/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useGame } from '@/lib/game-store';
import { CaseFilePanel } from './CaseFilePanel';
import { EvidenceLiveRegion } from './EvidenceBoard';

vi.mock('@/lib/audio-engine', () => ({
  audioEngine: { playSfx: vi.fn().mockResolvedValue(undefined) },
}));

const clue = (id: PublicClue['id'], title: string, extra: Partial<PublicClue> = {}): PublicClue => ({
  id,
  title,
  description: `${title} description`,
  sourceCharacterId: null,
  annotation: '',
  image: null,
  alwaysAvailable: false,
  discoveredAt: null,
  ...extra,
});

const FOUR = [
  clue('clue_917_broadcast', 'Broadcast at 9:17', { alwaysAvailable: true }),
  clue('clue_medical_window', 'Medical window'),
  clue('clue_audio_anomaly', 'Audio anomaly'),
  clue('clue_access_log', 'Access log'),
];

const stateWith = (clues: PublicClue[], extra: Partial<SessionState> = {}): SessionState => ({
  sessionId: 's1',
  status: 'ACTIVE',
  phase: 'INTERROGATION',
  mode: 'TEXT',
  serverNow: '2026-01-01T00:00:00.000Z',
  startedAt: '2026-01-01T00:00:00.000Z',
  phaseEndsAt: null,
  deadlineAt: null,
  remainingSeconds: 300,
  characters: [],
  clues,
  timeline: [{ id: 't1', time: '9:10 – 9:25 PM', label: 'The storm hits.', range: true }],
  interrogatedCharacterIds: [],
  evidenceSourceCharacterIds: [],
  nudge: null,
  accusation: null,
  demoMode: false,
  voice: { enabled: false, sttAvailable: false, ttsAvailable: false, narratorAvailable: false, turnsRemaining: 15 },
  ...extra,
});

beforeEach(() => {
  useGame.getState().reset();
});

describe('case file panel', () => {
  it('shows the empty state, then known facts apart from collected evidence', () => {
    useGame.setState({ state: stateWith([]) });
    const { unmount } = render(<CaseFilePanel />);
    expect(screen.getByText(COPY.evidenceEmpty)).toBeInTheDocument();
    unmount();
    useGame.setState({ state: stateWith(FOUR) });
    render(<CaseFilePanel />);
    expect(screen.getByRole('region', { name: 'Known facts' })).toHaveTextContent('Broadcast at 9:17');
    expect(screen.getByRole('region', { name: 'Collected evidence' })).toHaveTextContent('Access log');
  });

  it('refuses a fourth pinned clue with a message', () => {
    useGame.setState({ state: stateWith(FOUR) });
    render(<CaseFilePanel />);
    for (const title of ['Broadcast at 9:17', 'Medical window', 'Audio anomaly']) {
      fireEvent.click(screen.getByRole('button', { name: `Pin: ${title}` }));
    }
    fireEvent.click(screen.getByRole('button', { name: 'Pin: Access log' }));
    expect(useGame.getState().pinned).toHaveLength(3);
    expect(screen.getByText(/already pinned/i)).toBeInTheDocument();
  });

  it('draws connector lines only after the player links two pinned clues', () => {
    useGame.setState({ state: stateWith(FOUR) });
    const { container } = render(<CaseFilePanel />);
    fireEvent.click(screen.getByRole('button', { name: 'Pin: Medical window' }));
    fireEvent.click(screen.getByRole('button', { name: 'Pin: Audio anomaly' }));
    expect(container.querySelectorAll('svg path.text-brass-500')).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: /^Link: Medical window/ }));
    expect(useGame.getState().linked).toHaveLength(1);
    expect(container.querySelectorAll('svg path.text-brass-500')).toHaveLength(1);
  });

  it('disables present without a suspect and attaches the clue with one', () => {
    useGame.setState({ state: stateWith(FOUR) });
    render(<CaseFilePanel />);
    const buttons = screen.getAllByRole('button', { name: COPY.evidenceAction });
    expect(buttons[0]).toBeDisabled();
    act(() => useGame.setState({ selected: 'jonah' }));
    const enabled = screen.getAllByRole('button', { name: COPY.evidenceAction })[0];
    expect(enabled).toBeEnabled();
    fireEvent.click(enabled as HTMLElement);
    expect(useGame.getState().attachedClues).toEqual(['clue_917_broadcast']);
  });

  it('disables present outside questioning phases', () => {
    useGame.setState({ state: stateWith(FOUR, { phase: 'ACCUSATION' }), selected: 'jonah' });
    render(<CaseFilePanel />);
    expect(screen.getAllByRole('button', { name: COPY.evidenceAction })[0]).toBeDisabled();
  });

  it('shows the nudge once in evidence review and remembers its dismissal', () => {
    useGame.setState({ state: stateWith(FOUR, { phase: 'EVIDENCE_REVIEW', nudge: 'Check the access log.' }) });
    render(<CaseFilePanel />);
    expect(screen.getByText('Check the access log.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss note' }));
    expect(screen.queryByText('Check the access log.')).not.toBeInTheDocument();
    expect(useGame.getState().nudgeDismissed).toBe(true);
  });

  it('lists the timeline with ranges marked', () => {
    useGame.setState({ state: stateWith(FOUR) });
    render(<CaseFilePanel />);
    fireEvent.click(screen.getByRole('tab', { name: 'TIMELINE' }));
    expect(screen.getByText(/9:10 – 9:25 PM/)).toBeInTheDocument();
    expect(screen.getByText('(range)')).toBeInTheDocument();
  });

  it('blocks a 181st character in a note', () => {
    useGame.setState({ state: stateWith(FOUR) });
    render(<CaseFilePanel />);
    fireEvent.click(screen.getByRole('tab', { name: 'NOTES' }));
    const field = screen.getByLabelText('New note') as HTMLTextAreaElement;
    expect(field).toHaveAttribute('maxlength', '180');
    fireEvent.change(field, { target: { value: 'a'.repeat(181) } });
    expect(field.value).toHaveLength(180);
    fireEvent.click(screen.getByRole('button', { name: 'Add note' }));
    expect(useGame.getState().notes[0]).toHaveLength(180);
  });
});

describe('evidence live region', () => {
  it('announces newly added clues but not those already held', () => {
    useGame.setState({ state: stateWith(FOUR.slice(0, 1)) });
    render(<EvidenceLiveRegion />);
    const region = screen.getByRole('status');
    expect(region).toHaveAttribute('aria-live', 'polite');
    expect(region).toHaveTextContent('');
    act(() => {
      useGame.getState().addClues([clue('clue_access_log', 'Access log')]);
    });
    expect(region).toHaveTextContent('Evidence added: Access log');
  });
});
