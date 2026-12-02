import { act, fireEvent, render, screen } from '@testing-library/react';
import { COPY, type SessionState } from '@dead-air/shared';
import { useState as useStateShim } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useGame } from '@/lib/game-store';
import { DEFAULT_SETTINGS, useSettings } from '@/lib/settings-store';
import { AppShell } from '@/components/cinematic/AppShell';
import { isServiceUnavailable, ApiClientError } from '@/lib/api-client';
import { LeaveCaseDialog } from './LeaveCaseDialog';
import { ProviderFallbackToast } from './ProviderFallbackToast';
import { ServiceUnavailable } from './ServiceUnavailable';
import { TimeWarning } from './TimeWarning';
import { ToastStack } from './ToastStack';

describe('ServiceUnavailable', () => {
  it('shows the in-world copy and retries', () => {
    const onRetry = vi.fn();
    render(<ServiceUnavailable variant="page" onRetry={onRetry} />);
    expect(screen.getByRole('alert')).toHaveTextContent(COPY.connectionError);
    fireEvent.click(screen.getByRole('button', { name: 'TRY AGAIN' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('treats 503 and network failures as unavailable, not 404', () => {
    expect(isServiceUnavailable(new ApiClientError('INTERNAL_ERROR', 'x', { status: 503 }))).toBe(true);
    expect(isServiceUnavailable(new ApiClientError('INTERNAL_ERROR', 'x', { status: 0 }))).toBe(true);
    expect(isServiceUnavailable(new ApiClientError('SESSION_NOT_FOUND', 'x', { status: 404 }))).toBe(false);
  });
});

describe('LeaveCaseDialog', () => {
  it('traps focus, returns it to the trigger, and leaves on confirm', () => {
    const onLeave = vi.fn();
    function Harness() {
      return (
        <>
          <button type="button">opener</button>
          <LeaveCaseDialogHost onLeave={onLeave} />
        </>
      );
    }
    function LeaveCaseDialogHost({ onLeave: leave }: { onLeave: () => void }) {
      const [open, setOpen] = useStateShim(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            leave
          </button>
          <LeaveCaseDialog open={open} onClose={() => setOpen(false)} onLeave={leave} />
        </>
      );
    }
    render(<Harness />);
    const trigger = screen.getByRole('button', { name: 'leave' });
    trigger.focus();
    fireEvent.click(trigger);
    const dialog = screen.getByRole('dialog', { name: 'Leave the case?' });
    expect(dialog).toContainElement(document.activeElement as HTMLElement);

    // Tab from the last control wraps to the first.
    const stay = screen.getByRole('button', { name: 'STAY' });
    stay.focus();
    fireEvent.keyDown(dialog, { key: 'Tab' });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Close' }));

    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(document.activeElement).toBe(trigger);

    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole('button', { name: 'LEAVE CASE' }));
    expect(onLeave).toHaveBeenCalledTimes(1);
  });
});

describe('toasts', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useGame.getState().reset();
  });
  afterEach(() => vi.useRealTimers());

  it('ProviderFallbackToast raises COPY.voiceFallback through the toast stack', () => {
    const { rerender } = render(
      <>
        <ProviderFallbackToast failure={null} />
        <ToastStack />
      </>,
    );
    expect(screen.queryByText(COPY.voiceFallback)).not.toBeInTheDocument();
    rerender(
      <>
        <ProviderFallbackToast failure="voice_unavailable" />
        <ToastStack />
      </>,
    );
    expect(screen.getByText(COPY.voiceFallback)).toBeInTheDocument();
  });

  it('TimeWarning toasts at 60s and 20s remaining, once each', () => {
    const now = Date.UTC(2026, 0, 1, 12, 0, 0);
    vi.setSystemTime(now);
    useGame.setState({
      clockOffset: 0,
      state: {
        phase: 'QUESTIONING',
        phaseEndsAt: new Date(now + 62_000).toISOString(),
        deadlineAt: null,
      } as unknown as SessionState,
    });
    render(
      <>
        <TimeWarning />
        <ToastStack />
      </>,
    );
    expect(screen.queryByText(/one minute/i)).not.toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(2_500);
    });
    expect(screen.getByText(/one minute left/i)).toBeInTheDocument();
    expect(useGame.getState().toasts).toHaveLength(1);

    act(() => {
      vi.advanceTimersByTime(41_000);
    });
    expect(screen.getByText(/twenty seconds/i)).toBeInTheDocument();
    expect(useGame.getState().toasts.filter((t) => /twenty/i.test(t.message))).toHaveLength(1);
  });
});

describe('AppShell accessibility settings', () => {
  beforeEach(() => useSettings.setState({ ...DEFAULT_SETTINGS }));

  it('applies large text and reduced motion to the root element', () => {
    render(<AppShell>content</AppShell>);
    expect(document.documentElement.dataset.textSize).toBe('standard');
    act(() => useSettings.getState().set({ textSize: 'large', reducedMotion: true }));
    expect(document.documentElement.dataset.textSize).toBe('large');
    expect(document.documentElement.dataset.reducedMotion).toBe('true');
  });
});
