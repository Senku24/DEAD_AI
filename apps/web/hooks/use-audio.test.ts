import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { audioEngine, selectStreamStrategy } from '@/lib/audio-engine';
import { useAudio } from './use-audio';

class FakeParam {
  value = 1;
  setTargetAtTime = vi.fn();
  setValueAtTime = vi.fn();
  linearRampToValueAtTime = vi.fn();
  cancelScheduledValues = vi.fn();
}
class FakeNode {
  gain = new FakeParam();
  connect = vi.fn();
}

const created: FakeContext[] = [];
class FakeContext {
  state: 'suspended' | 'running' = 'suspended';
  currentTime = 0;
  destination = new FakeNode();
  constructor() {
    created.push(this);
  }
  createGain() {
    return new FakeNode();
  }
  createBufferSource() {
    return { connect: vi.fn(), start: vi.fn(), stop: vi.fn(), buffer: null, loop: false, onended: null };
  }
  decodeAudioData = vi.fn(async () => ({}) as AudioBuffer);
  resume = vi.fn(async () => {
    this.state = 'running';
  });
  close = vi.fn(async () => undefined);
}

afterEach(async () => {
  await audioEngine.dispose();
  created.length = 0;
  vi.unstubAllGlobals();
});

describe('useAudio', () => {
  it('does not create an AudioContext until unlock() is called', async () => {
    vi.stubGlobal('AudioContext', FakeContext);
    const { result } = renderHook(() => useAudio());
    result.current.playSfx('sfx-tape-start');
    result.current.startAmbience('ambience-storm-loop');
    expect(created).toHaveLength(0);

    await result.current.unlock();
    expect(created).toHaveLength(1);
    expect(created[0]!.state).toBe('running');
  });

  it('treats a missing audio file as a silent no-op', async () => {
    vi.stubGlobal('AudioContext', FakeContext);
    vi.stubGlobal('fetch', vi.fn(async () => new Response('nope', { status: 404 })));
    const { result } = renderHook(() => useAudio());
    await result.current.unlock();
    await expect(audioEngine.playSfx('sfx-case-closed')).resolves.toBeUndefined();
    const handle = result.current.playStream('/missing.mp3');
    await expect(handle.ended).resolves.toBeUndefined();
  });

  it('starts ambience requested before the context is running once unlock() completes', async () => {
    vi.stubGlobal('AudioContext', FakeContext);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(new ArrayBuffer(8), { status: 200 })),
    );
    const { result } = renderHook(() => useAudio());
    await result.current.unlock();
    created[0]!.state = 'suspended'; // e.g. browser re-suspended before the request
    created[0]!.resume.mockImplementation(async () => {
      created[0]!.state = 'running';
    });
    const sources = vi.spyOn(created[0]!, 'createBufferSource');
    result.current.startAmbience('ambience-room-tone');
    expect(sources).not.toHaveBeenCalled();
    await result.current.unlock();
    await vi.waitFor(() => expect(sources).toHaveBeenCalledTimes(1));
  });

  it('selects the stream strategy from MediaSource MP3 support', () => {
    vi.stubGlobal('MediaSource', undefined);
    expect(selectStreamStrategy()).toBe('blob');
    vi.stubGlobal('MediaSource', { isTypeSupported: () => false });
    expect(selectStreamStrategy()).toBe('blob');
    vi.stubGlobal('MediaSource', {
      isTypeSupported: (t: string) => t === 'audio/mpeg',
    });
    expect(selectStreamStrategy()).toBe('mediasource');
  });

  it('is a no-op when Web Audio is unavailable', async () => {
    const { result } = renderHook(() => useAudio());
    await expect(result.current.unlock()).resolves.toBeUndefined();
    const handle = result.current.playStream(new Response('x'));
    await expect(handle.ended).resolves.toBeUndefined();
    expect(() => handle.stop()).not.toThrow();
  });
});
