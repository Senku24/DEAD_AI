import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { COPY } from '@dead-air/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiClientError } from '@/lib/api-client';
import { LandingScene } from './LandingScene';

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  createSession: vi.fn(),
  currentSession: vi.fn(),
  unlock: vi.fn(() => Promise.resolve()),
  startAmbience: vi.fn(),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push }) }));

vi.mock('@/lib/api-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api-client')>();
  return {
    ...actual,
    api: { createSession: mocks.createSession, currentSession: mocks.currentSession },
  };
});

vi.mock('@/hooks/use-audio', () => ({
  useAudio: () => ({
    unlock: mocks.unlock,
    startAmbience: mocks.startAmbience,
    stopAmbience: vi.fn(),
    playSfx: vi.fn(),
    playStream: vi.fn(),
  }),
}));

const created = {
  sessionId: 'sess-1',
  scenario: { id: 'dead-air-case-001', version: '1.0.0', title: 'The Last Recording' },
  phase: 'BRIEFING' as const,
  deadlineAt: null,
  characters: [],
};

const noSession = () =>
  mocks.currentSession.mockRejectedValue(
    new ApiClientError('SESSION_NOT_FOUND', 'none', { status: 404 }),
  );

describe('LandingScene', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('creates exactly one session on a double click, starts the storm and opens the briefing', async () => {
    noSession();
    let resolve!: (v: typeof created) => void;
    mocks.createSession.mockReturnValue(new Promise((r) => (resolve = r)));
    render(<LandingScene />);

    const cta = screen.getByRole('button', { name: COPY.landingCta });
    fireEvent.click(cta);
    fireEvent.click(cta);

    expect(mocks.createSession).toHaveBeenCalledTimes(1);
    expect(mocks.createSession).toHaveBeenCalledWith('TEXT');
    expect(mocks.unlock).toHaveBeenCalled();
    expect(mocks.startAmbience).toHaveBeenCalledWith('ambience-storm-loop');

    await act(async () => resolve(created));
    expect(mocks.push).toHaveBeenCalledWith('/case/001/briefing');
    expect(mocks.createSession).toHaveBeenCalledTimes(1);
  });

  it('offers RESUME CASE for an active session and routes by phase', async () => {
    mocks.currentSession.mockResolvedValue({ sessionId: 'abc', phase: 'INTERROGATION' });
    render(<LandingScene />);
    fireEvent.click(await screen.findByRole('button', { name: 'RESUME CASE' }));
    expect(mocks.push).toHaveBeenCalledWith('/case/001/play/abc');
  });

  it('resumes a finished case on its result page', async () => {
    mocks.currentSession.mockResolvedValue({ sessionId: 'abc', phase: 'EXPIRED' });
    render(<LandingScene />);
    fireEvent.click(await screen.findByRole('button', { name: 'RESUME CASE' }));
    expect(mocks.push).toHaveBeenCalledWith('/case/001/result/abc');
  });

  it('does not offer RESUME CASE when there is no session', async () => {
    noSession();
    render(<LandingScene />);
    await waitFor(() => expect(mocks.currentSession).toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: 'RESUME CASE' })).not.toBeInTheDocument();
  });

  it('shows the service-unavailable panel on a 503 and allows a retry', async () => {
    noSession();
    mocks.createSession.mockRejectedValueOnce(
      new ApiClientError('AI_UNAVAILABLE', 'down', { status: 503, retryable: true }),
    );
    render(<LandingScene />);
    fireEvent.click(screen.getByRole('button', { name: COPY.landingCta }));

    expect(await screen.findByText(COPY.connectionError)).toBeInTheDocument();
    expect(mocks.push).not.toHaveBeenCalled();

    mocks.createSession.mockResolvedValueOnce(created);
    fireEvent.click(screen.getByRole('button', { name: 'TRY AGAIN' }));
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith('/case/001/briefing'));
    expect(mocks.createSession).toHaveBeenCalledTimes(2);
  });

  it('shows an in-world message when session creation is rate limited', async () => {
    noSession();
    mocks.createSession.mockRejectedValue(
      new ApiClientError('RATE_LIMITED', 'slow down', { status: 429 }),
    );
    render(<LandingScene />);
    fireEvent.click(screen.getByRole('button', { name: COPY.landingCta }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/too many cases/i);
    expect(screen.queryByText(COPY.connectionError)).not.toBeInTheDocument();
  });

  it('opens How to Play and returns focus to its trigger on close', async () => {
    noSession();
    render(<LandingScene />);
    const trigger = screen.getByRole('button', { name: 'HOW TO PLAY' });
    trigger.focus();
    fireEvent.click(trigger);

    const dialog = screen.getByRole('dialog', { name: 'How to play' });
    expect(dialog).toHaveTextContent(/nine minutes/i);
    expect(dialog).toHaveTextContent(/AI-driven fictional characters/i);

    act(() => {
      fireEvent.keyDown(dialog, { key: 'Escape' });
    });
    expect(document.activeElement).toBe(trigger);
  });

  it('opens Settings from the settings icon button', () => {
    noSession();
    render(<LandingScene />);
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    expect(screen.getByRole('dialog', { name: 'Settings' })).toBeInTheDocument();
  });
});
