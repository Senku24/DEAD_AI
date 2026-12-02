import { act, fireEvent, render, screen } from '@testing-library/react';
import { COPY } from '@dead-air/shared';
import type { SessionState } from '@dead-air/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useGame } from '@/lib/game-store';
import { PushToTalkButton } from './PushToTalkButton';

const voice = (patch: Partial<SessionState['voice']> = {}): SessionState['voice'] => ({
  enabled: true,
  sttAvailable: true,
  ttsAvailable: true,
  narratorAvailable: true,
  turnsRemaining: 12,
  ...patch,
});

function seed(patch?: Partial<SessionState['voice']>) {
  useGame.setState({ state: { voice: voice(patch) } as SessionState });
}

describe('PushToTalkButton', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    seed();
  });
  afterEach(() => {
    vi.useRealTimers();
    useGame.getState().reset();
  });

  it('renders disabled with the fallback copy when speech-to-text is unavailable', () => {
    seed({ sttAvailable: false });
    render(<PushToTalkButton status="idle" onStart={vi.fn()} onStop={vi.fn()} />);
    expect(screen.getByRole('button')).toBeDisabled();
    expect(screen.getByText(COPY.voiceFallback)).toBeInTheDocument();
  });

  it('disables voice when no voice turns remain', () => {
    seed({ turnsRemaining: 0 });
    render(<PushToTalkButton status="idle" onStart={vi.fn()} onStop={vi.fn()} />);
    expect(screen.getByRole('button')).toBeDisabled();
  });

  it('labels each state and exposes the recording state to assistive tech', () => {
    const { rerender } = render(<PushToTalkButton status="idle" onStart={vi.fn()} onStop={vi.fn()} />);
    expect(screen.getByRole('button', { name: COPY.voiceIdle })).toHaveAttribute('aria-pressed', 'false');
    rerender(<PushToTalkButton status="recording" onStart={vi.fn()} onStop={vi.fn()} />);
    expect(screen.getByRole('button', { name: COPY.voiceListening })).toHaveAttribute('aria-pressed', 'true');
    rerender(<PushToTalkButton status="processing" onStart={vi.fn()} onStop={vi.fn()} />);
    expect(screen.getByRole('button')).toBeDisabled();
    expect(screen.getAllByText(COPY.voiceProcessing).length).toBeGreaterThan(0);
  });

  it('stops on release after a long hold', () => {
    const onStart = vi.fn();
    const onStop = vi.fn();
    const { rerender } = render(<PushToTalkButton status="idle" onStart={onStart} onStop={onStop} />);
    const button = screen.getByRole('button');
    fireEvent.pointerDown(button, { button: 0, pointerId: 1 });
    expect(onStart).toHaveBeenCalledTimes(1);
    rerender(<PushToTalkButton status="recording" onStart={onStart} onStop={onStop} />);
    act(() => {
      vi.advanceTimersByTime(900);
    });
    fireEvent.pointerUp(button, { pointerId: 1 });
    expect(onStop).toHaveBeenCalledTimes(1);
  });

  it('keeps recording after a quick tap and stops on the next tap', () => {
    const onStart = vi.fn();
    const onStop = vi.fn();
    const { rerender } = render(<PushToTalkButton status="idle" onStart={onStart} onStop={onStop} />);
    const button = screen.getByRole('button');
    fireEvent.pointerDown(button, { button: 0, pointerId: 1 });
    rerender(<PushToTalkButton status="recording" onStart={onStart} onStop={onStop} />);
    act(() => {
      vi.advanceTimersByTime(100);
    });
    fireEvent.pointerUp(button, { pointerId: 1 });
    expect(onStop).not.toHaveBeenCalled();

    fireEvent.pointerDown(button, { button: 0, pointerId: 2 });
    expect(onStop).toHaveBeenCalledTimes(1);
    fireEvent.pointerUp(button, { pointerId: 2 });
    expect(onStop).toHaveBeenCalledTimes(1);
  });

  it('toggles from the keyboard with Space and Enter', () => {
    const onStart = vi.fn();
    const onStop = vi.fn();
    const { rerender } = render(<PushToTalkButton status="idle" onStart={onStart} onStop={onStop} />);
    const button = screen.getByRole('button');
    fireEvent.keyDown(button, { key: ' ' });
    fireEvent.keyUp(button, { key: ' ' });
    expect(onStart).toHaveBeenCalledTimes(1);
    rerender(<PushToTalkButton status="recording" onStart={onStart} onStop={onStop} />);
    fireEvent.keyDown(button, { key: 'Enter' });
    expect(onStop).toHaveBeenCalledTimes(1);
  });
});
