import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { COPY, OPENING_NARRATION } from '@dead-air/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiClientError } from '@/lib/api-client';
import { useGame } from '@/lib/game-store';
import { useSettings } from '@/lib/settings-store';
import BriefingPage from './page';

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  currentSession: vi.fn(),
  state: vi.fn(),
  start: vi.fn(),
  narration: vi.fn(),
  unlock: vi.fn(() => Promise.resolve()),
  playSfx: vi.fn(),
  playStream: vi.fn(),
  stop: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push, replace: mocks.replace }),
}));

vi.mock('@/lib/api-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api-client')>();
  return {
    ...actual,
    api: {
      currentSession: mocks.currentSession,
      state: mocks.state,
      start: mocks.start,
      narration: mocks.narration,
    },
  };
});

const audio = {
  unlock: mocks.unlock,
  playSfx: mocks.playSfx,
  playStream: mocks.playStream,
  startAmbience: vi.fn(),
  stopAmbience: vi.fn(),
};
vi.mock('@/hooks/use-audio', () => ({ useAudio: () => audio }));

const sessionState = (narratorAvailable = true) => ({
  sessionId: 'sess-1',
  status: 'ACTIVE',
  phase: 'BRIEFING',
  mode: 'TEXT',
  serverNow: '2026-01-01T00:00:00.000Z',
  startedAt: null,
  phaseEndsAt: null,
  deadlineAt: null,
  remainingSeconds: null,
  characters: [],
  clues: [],
  timeline: [],
  interrogatedCharacterIds: [],
  evidenceSourceCharacterIds: [],
  nudge: null,
  accusation: null,
  demoMode: false,
  voice: { enabled: true, sttAvailable: true, ttsAvailable: true, narratorAvailable, turnsRemaining: 10 },
});

const ready = async (narratorAvailable = true) => {
  mocks.currentSession.mockResolvedValue({ sessionId: 'sess-1', phase: 'BRIEFING' });
  mocks.state.mockResolvedValue(sessionState(narratorAvailable));
  render(<BriefingPage />);
  await screen.findByRole('button', { name: COPY.briefingCta });
};

describe('BriefingPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useGame.getState().reset();
    useSettings.getState().reset();
    useSettings.getState().set({ reducedMotion: false });
    mocks.playStream.mockReturnValue({ stop: mocks.stop, ended: new Promise<void>(() => undefined) });
  });

  it('reveals one paragraph first and every paragraph after Skip narration', async () => {
    await ready();
    expect(screen.getByText(OPENING_NARRATION[0]!)).toBeInTheDocument();
    expect(screen.queryByText(OPENING_NARRATION[1]!)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Skip narration' }));
    for (const line of OPENING_NARRATION) {
      expect(screen.getByText(line)).toBeInTheDocument();
    }
    expect(screen.queryByRole('button', { name: 'Skip narration' })).not.toBeInTheDocument();
  });

  it('Continue reveals exactly one more paragraph', async () => {
    await ready();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByText(OPENING_NARRATION[1]!)).toBeInTheDocument();
    expect(screen.queryByText(OPENING_NARRATION[2]!)).not.toBeInTheDocument();
  });

  it('reveals paragraphs on a timer', async () => {
    vi.useFakeTimers();
    try {
      mocks.currentSession.mockResolvedValue({ sessionId: 'sess-1', phase: 'BRIEFING' });
      mocks.state.mockResolvedValue(sessionState());
      render(<BriefingPage />);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });
      expect(screen.queryByText(OPENING_NARRATION[1]!)).not.toBeInTheDocument();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2700);
      });
      expect(screen.getByText(OPENING_NARRATION[1]!)).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows everything at once under reduced motion', async () => {
    useSettings.getState().set({ reducedMotion: true });
    await ready();
    expect(screen.getByText(OPENING_NARRATION.at(-1)!)).toBeInTheDocument();
  });

  it('shows the timeline times', async () => {
    await ready();
    const timeline = screen.getByRole('list', { name: 'Timeline of the night' });
    expect(timeline).toHaveTextContent('8:50');
    expect(timeline).toHaveTextContent('9:17');
    expect(timeline).toHaveTextContent('9:24');
  });

  it('BEGIN calls api.start, plays the transition and routes to play; double click is safe', async () => {
    let resolve!: (v: unknown) => void;
    mocks.start.mockReturnValue(new Promise((r) => (resolve = r)));
    await ready();
    const cta = screen.getByRole('button', { name: COPY.briefingCta });
    fireEvent.click(cta);
    fireEvent.click(cta);
    expect(mocks.start).toHaveBeenCalledTimes(1);
    expect(mocks.start).toHaveBeenCalledWith('sess-1');
    expect(mocks.push).not.toHaveBeenCalled();

    await act(async () => resolve({}));
    expect(mocks.playSfx).toHaveBeenCalledWith('sfx-scene-transition');
    expect(mocks.push).toHaveBeenCalledWith('/case/001/play/sess-1');
    expect(mocks.start).toHaveBeenCalledTimes(1);
  });

  it('shows an in-world error when start fails and allows retry', async () => {
    mocks.start.mockRejectedValueOnce(new ApiClientError('INTERNAL_ERROR', 'x', { retryable: true }));
    await ready();
    fireEvent.click(screen.getByRole('button', { name: COPY.briefingCta }));
    expect(await screen.findByRole('alert')).toHaveTextContent(COPY.connectionError);
    expect(mocks.push).not.toHaveBeenCalled();

    mocks.start.mockResolvedValueOnce({});
    fireEvent.click(screen.getByRole('button', { name: COPY.briefingCta }));
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith('/case/001/play/sess-1'));
  });

  it('redirects to the landing page without a session', async () => {
    mocks.currentSession.mockRejectedValue(new ApiClientError('SESSION_NOT_FOUND', 'none', { status: 404 }));
    render(<BriefingPage />);
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith('/'));
    expect(mocks.state).not.toHaveBeenCalled();
  });

  it('routes a session that is past the briefing to play or result', async () => {
    mocks.currentSession.mockResolvedValue({ sessionId: 'abc', phase: 'INTERROGATION' });
    render(<BriefingPage />);
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith('/case/001/play/abc'));
  });

  it('routes a finished session to its result', async () => {
    mocks.currentSession.mockResolvedValue({ sessionId: 'abc', phase: 'EXPIRED' });
    render(<BriefingPage />);
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith('/case/001/result/abc'));
  });

  it('loads the session state into the game store', async () => {
    await ready();
    expect(useGame.getState().state?.sessionId).toBe('sess-1');
  });

  it('LISTEN streams the opening narration and READ stops it', async () => {
    const response = new Response('audio');
    mocks.narration.mockResolvedValue(response);
    await ready();
    fireEvent.click(screen.getByRole('button', { name: 'LISTEN' }));
    await waitFor(() => expect(mocks.playStream).toHaveBeenCalledWith(response));
    expect(mocks.narration).toHaveBeenCalledWith('sess-1', 'opening', expect.any(AbortSignal));

    fireEvent.click(screen.getByRole('button', { name: 'READ' }));
    expect(mocks.stop).toHaveBeenCalled();
  });

  it('falls back to READ with the voice notice when narration fails', async () => {
    mocks.narration.mockRejectedValue(new ApiClientError('AI_UNAVAILABLE', 'down', { status: 503 }));
    await ready();
    fireEvent.click(screen.getByRole('button', { name: 'LISTEN' }));
    expect(await screen.findByText(COPY.voiceFallback)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'READ' })).toHaveAttribute('aria-pressed', 'true');
    expect(mocks.playStream).not.toHaveBeenCalled();
  });

  it('falls back without calling the API when the narrator is unavailable', async () => {
    await ready(false);
    fireEvent.click(screen.getByRole('button', { name: 'LISTEN' }));
    expect(await screen.findByText(COPY.voiceFallback)).toBeInTheDocument();
    expect(mocks.narration).not.toHaveBeenCalled();
  });

  it('stops narration on BEGIN and on unmount', async () => {
    mocks.narration.mockResolvedValue(new Response('audio'));
    mocks.start.mockResolvedValue({});
    await ready();
    fireEvent.click(screen.getByRole('button', { name: 'LISTEN' }));
    await waitFor(() => expect(mocks.playStream).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: COPY.briefingCta }));
    await waitFor(() => expect(mocks.push).toHaveBeenCalled());
    expect(mocks.stop).toHaveBeenCalled();
  });

  it('stops narration when the page unmounts', async () => {
    mocks.narration.mockResolvedValue(new Response('audio'));
    mocks.currentSession.mockResolvedValue({ sessionId: 'sess-1', phase: 'BRIEFING' });
    mocks.state.mockResolvedValue(sessionState());
    const { unmount } = render(<BriefingPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'LISTEN' }));
    await waitFor(() => expect(mocks.playStream).toHaveBeenCalled());
    unmount();
    expect(mocks.stop).toHaveBeenCalled();
  });
});
