import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useRecorder, type RecordedClip } from './use-recorder';

const tracks = [{ stop: vi.fn() }];
let instances: FakeRecorder[] = [];

class FakeRecorder {
  static isTypeSupported = vi.fn((type: string) => type === 'audio/webm;codecs=opus');
  state: 'inactive' | 'recording' = 'inactive';
  mimeType: string;
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  constructor(
    public stream: unknown,
    opts?: { mimeType?: string },
  ) {
    this.mimeType = opts?.mimeType ?? '';
    instances.push(this);
  }
  start() {
    this.state = 'recording';
  }
  stop() {
    this.state = 'inactive';
    this.ondataavailable?.({ data: new Blob(['abc'], { type: 'audio/webm' }) });
    this.onstop?.();
  }
}

function stubMedia(getUserMedia: () => Promise<unknown>) {
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
}

beforeEach(() => {
  vi.useFakeTimers();
  instances = [];
  tracks[0]!.stop.mockClear();
  vi.stubGlobal('MediaRecorder', FakeRecorder);
  stubMedia(() => Promise.resolve({ getTracks: () => tracks }));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'mediaDevices');
});

describe('useRecorder', () => {
  it('reports permission_denied when the microphone is blocked', async () => {
    stubMedia(() => Promise.reject(Object.assign(new Error('no'), { name: 'NotAllowedError' })));
    const { result } = renderHook(() => useRecorder({ maxSeconds: 20 }));
    await act(() => result.current.start());
    expect(result.current.error).toBe('permission_denied');
    expect(result.current.status).toBe('error');
  });

  it('reports no_device when no microphone exists', async () => {
    stubMedia(() => Promise.reject(Object.assign(new Error('none'), { name: 'NotFoundError' })));
    const { result } = renderHook(() => useRecorder({ maxSeconds: 20 }));
    await act(() => result.current.start());
    expect(result.current.error).toBe('no_device');
  });

  it('reports unsupported when MediaRecorder is absent', async () => {
    vi.stubGlobal('MediaRecorder', undefined);
    const { result } = renderHook(() => useRecorder({ maxSeconds: 20 }));
    await act(() => result.current.start());
    expect(result.current.error).toBe('unsupported');
  });

  it('records with the preferred codec and returns a clip with the base mime', async () => {
    const { result } = renderHook(() => useRecorder({ maxSeconds: 20 }));
    await act(() => result.current.start());
    expect(result.current.status).toBe('recording');
    expect(instances[0]?.mimeType).toBe('audio/webm;codecs=opus');
    act(() => {
      vi.advanceTimersByTime(1500);
    });
    expect(result.current.elapsedMs).toBeGreaterThanOrEqual(1400);
    let clip: RecordedClip | null = null;
    await act(async () => {
      clip = await result.current.stop();
    });
    expect(clip).toMatchObject({ mime: 'audio/webm', durationMs: 1500 });
    expect(result.current.status).toBe('idle');
    expect(tracks[0]!.stop).toHaveBeenCalled();
  });

  it('auto-stops at maxSeconds and hands the clip to onAutoStop', async () => {
    const onAutoStop = vi.fn();
    const { result } = renderHook(() => useRecorder({ maxSeconds: 5, onAutoStop }));
    await act(() => result.current.start());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(onAutoStop).toHaveBeenCalledTimes(1);
    expect(onAutoStop.mock.calls[0]?.[0]).toMatchObject({ durationMs: 5000 });
    expect(result.current.status).toBe('idle');
  });

  it('treats a 300ms clip as no_audio', async () => {
    const { result } = renderHook(() => useRecorder({ maxSeconds: 20 }));
    await act(() => result.current.start());
    act(() => {
      vi.advanceTimersByTime(300);
    });
    let clip: RecordedClip | null = { blob: new Blob(), mime: '', durationMs: 0 };
    await act(async () => {
      clip = await result.current.stop();
    });
    expect(clip).toBeNull();
    expect(result.current.error).toBe('no_audio');
  });

  it('cancel discards the recording and releases the microphone', async () => {
    const { result } = renderHook(() => useRecorder({ maxSeconds: 20 }));
    await act(() => result.current.start());
    act(() => result.current.cancel());
    expect(result.current.status).toBe('idle');
    expect(tracks[0]!.stop).toHaveBeenCalled();
  });
});
