import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { COPY, type AccusationResponse, type PublicCharacter } from '@dead-air/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RevealScene } from '@/components/cinematic/RevealScene';
import { useSettings } from '@/lib/settings-store';
import { AccusationScene } from './AccusationScene';

const mocks = vi.hoisted(() => ({
  accuse: vi.fn(),
  reveal: vi.fn(),
  narration: vi.fn(),
  createSession: vi.fn(),
  push: vi.fn(),
  playSfx: vi.fn(),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push, replace: vi.fn() }) }));
vi.mock('@/lib/api-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api-client')>();
  return {
    ...actual,
    api: {
      accuse: mocks.accuse,
      reveal: mocks.reveal,
      narration: mocks.narration,
      createSession: mocks.createSession,
    },
  };
});
vi.mock('@/hooks/use-audio', () => ({
  useAudio: () => ({
    unlock: vi.fn(),
    playSfx: mocks.playSfx,
    playStream: vi.fn(),
    startAmbience: vi.fn(),
    stopAmbience: vi.fn(),
  }),
}));

const ids = ['evelyn', 'soren', 'jonah', 'celia', 'mara'] as const;
const characters: PublicCharacter[] = ids.map((id) => ({
  id,
  name: `Name ${id}`,
  role: `Role ${id}`,
  portrait: `/assets/characters/${id}.webp`,
  location: 'Somewhere',
  introduction: 'Hello.',
}));

const response = (correct: boolean): AccusationResponse => ({
  correct,
  selectedSuspectId: 'soren',
  phase: 'REVEAL',
  result: correct ? 'CASE_CLOSED' : 'CASE_UNSOLVED',
  reveal: { sections: ['First section.', 'Second section.'] },
  report: {
    outcome: correct ? 'CASE_CLOSED' : 'CASE_UNSOLVED',
    selectedSuspectId: 'soren',
    killerId: 'mara',
    cluesFound: 3,
    cluesTotal: 8,
    supportingFound: 1,
    supportingTotal: 4,
    suspectsQuestioned: 2,
    durationSeconds: 301,
    recap: [],
    timeline: [],
  },
});

beforeEach(() => {
  for (const fn of Object.values(mocks)) fn.mockReset();
  useSettings.setState({ reducedMotion: true, narration: 'read' });
});

describe('AccusationScene', () => {
  it('shows five cards with no confirm until one is selected', () => {
    render(<AccusationScene sessionId="s1" characters={characters} onRevealed={vi.fn()} />);
    expect(screen.getByRole('heading', { name: 'WHO KILLED SILAS VANE?' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { pressed: false })).toHaveLength(5);
    expect(screen.queryByText(COPY.accusationFinal)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /confirm accusation/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Name soren/ }));
    expect(screen.getByRole('button', { name: /Name soren/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(COPY.accusationFinal)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /confirm accusation/i })).toBeInTheDocument();
  });

  it('calls api.accuse once when confirm is double-clicked', async () => {
    mocks.accuse.mockResolvedValue(response(true));
    const onRevealed = vi.fn();
    render(<AccusationScene sessionId="s1" characters={characters} onRevealed={onRevealed} />);
    fireEvent.click(screen.getByRole('button', { name: /Name soren/ }));
    const confirm = screen.getByRole('button', { name: /confirm accusation/i });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    await waitFor(() => expect(onRevealed).toHaveBeenCalledTimes(1));
    expect(mocks.accuse).toHaveBeenCalledTimes(1);
    expect(mocks.accuse).toHaveBeenCalledWith('s1', 'soren');
  });
});

describe('RevealScene', () => {
  it('names the outcome as text with CASE UNSOLVED when the accusation was wrong', async () => {
    render(<RevealScene sessionId="s1" initial={response(false)} />);
    expect(await screen.findByRole('heading', { name: /CASE UNSOLVED/ })).toBeInTheDocument();
    expect(screen.getByText('Second section.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'VIEW CASE REPORT' })).toHaveAttribute('href', '/case/001/result/s1');
    expect(mocks.playSfx).toHaveBeenCalledWith('sfx-case-unsolved');
  });

  it('shows the reveal when the accusation response arrives after the REVEAL phase mounted the scene', async () => {
    mocks.reveal.mockReturnValue(new Promise(() => undefined));
    const { rerender } = render(<RevealScene sessionId="s1" />);
    expect(screen.getByText('Opening the sealed file…')).toBeInTheDocument();
    rerender(<RevealScene sessionId="s1" initial={response(true)} />);
    expect(await screen.findByRole('heading', { name: /CASE CLOSED/ })).toBeInTheDocument();
  });

  it('names CASE CLOSED for a correct accusation', async () => {
    render(<RevealScene sessionId="s1" initial={response(true)} />);
    expect(await screen.findByRole('heading', { name: /CASE CLOSED/ })).toBeInTheDocument();
    expect(mocks.playSfx).toHaveBeenCalledWith('sfx-case-closed');
  });

  it('starts a fresh text session from PLAY AGAIN', async () => {
    mocks.createSession.mockResolvedValue({});
    render(<RevealScene sessionId="s1" initial={response(true)} />);
    fireEvent.click(await screen.findByRole('button', { name: 'PLAY AGAIN' }));
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith('/case/001/briefing'));
    expect(mocks.createSession).toHaveBeenCalledWith('TEXT');
  });
});
