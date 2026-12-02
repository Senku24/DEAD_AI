import { act, renderHook } from '@testing-library/react';
import type { SessionState } from '@dead-air/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useGame } from '@/lib/game-store';
import { useSessionEvents } from './use-session-events';

const mocks = vi.hoisted(() => ({ state: vi.fn() }));
vi.mock('@/lib/api-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api-client')>();
  return { ...actual, api: { state: mocks.state } };
});

class FakeEventSource {
  static instances: FakeEventSource[] = [];
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  closed = false;
  private listeners = new Map<string, (e: Event) => void>();
  constructor(
    readonly url: string,
    readonly init?: EventSourceInit,
  ) {
    FakeEventSource.instances.push(this);
  }
  addEventListener(type: string, fn: (e: Event) => void) {
    this.listeners.set(type, fn);
  }
  close() {
    this.closed = true;
  }
  emit(type: string, data: unknown) {
    this.listeners.get(type)?.(new MessageEvent(type, { data: JSON.stringify(data) }));
  }
}

const state = { sessionId: 's1', phase: 'INTERROGATION', clues: [], evidenceSourceCharacterIds: [] };

beforeEach(() => {
  vi.useFakeTimers();
  FakeEventSource.instances = [];
  vi.stubGlobal('EventSource', FakeEventSource);
  useGame.getState().reset();
  useGame.getState().setState({
    ...state,
    serverNow: '2026-01-01T00:00:00.000Z',
    phaseEndsAt: null,
    deadlineAt: null,
  } as unknown as SessionState);
  mocks.state.mockReset().mockResolvedValue(useGame.getState().state);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('useSessionEvents', () => {
  it('opens a credentialed stream and applies clock and clue events', () => {
    const { result } = renderHook(() => useSessionEvents('s1'));
    const es = FakeEventSource.instances[0]!;
    expect(es.url).toBe('/v1/sessions/s1/events');
    expect(es.init).toEqual({ withCredentials: true });
    act(() => es.onopen?.());
    expect(result.current.connected).toBe(true);

    act(() =>
      es.emit('session.clock', {
        type: 'session.clock',
        serverNow: '2026-01-01T00:01:00.000Z',
        phase: 'INTERROGATION',
        phaseEndsAt: '2026-01-01T00:05:00.000Z',
        deadlineAt: '2026-01-01T00:06:45.000Z',
        remainingSeconds: 240,
      }),
    );
    expect(useGame.getState().state?.phaseEndsAt).toBe('2026-01-01T00:05:00.000Z');
  });

  it('reconnects with growing backoff and refetches state after recovering', () => {
    const { result } = renderHook(() => useSessionEvents('s1'));
    act(() => FakeEventSource.instances[0]!.onerror?.());
    expect(result.current.state).toBe('reconnecting');
    act(() => vi.advanceTimersByTime(999));
    expect(FakeEventSource.instances).toHaveLength(1);
    act(() => vi.advanceTimersByTime(1));
    expect(FakeEventSource.instances).toHaveLength(2);

    act(() => FakeEventSource.instances[1]!.onerror?.());
    act(() => vi.advanceTimersByTime(1999));
    expect(FakeEventSource.instances).toHaveLength(2);
    act(() => vi.advanceTimersByTime(1));
    expect(FakeEventSource.instances).toHaveLength(3);

    act(() => FakeEventSource.instances[2]!.onopen?.());
    expect(result.current.connected).toBe(true);
    expect(mocks.state).toHaveBeenCalledWith('s1');
  });

  it('switches phase immediately on phase.changed and re-reads the state', () => {
    renderHook(() => useSessionEvents('s1'));
    const offset = useGame.getState().clockOffset;
    act(() => vi.advanceTimersByTime(5000));
    act(() =>
      FakeEventSource.instances[0]!.emit('phase.changed', {
        type: 'phase.changed',
        phase: 'EVIDENCE_REVIEW',
      }),
    );
    expect(useGame.getState().state?.phase).toBe('EVIDENCE_REVIEW');
    expect(useGame.getState().clockOffset).toBe(offset);
    expect(mocks.state).toHaveBeenCalledWith('s1');
  });

  it('closes the stream on unmount', () => {
    const { unmount } = renderHook(() => useSessionEvents('s1'));
    unmount();
    expect(FakeEventSource.instances[0]!.closed).toBe(true);
  });
});
