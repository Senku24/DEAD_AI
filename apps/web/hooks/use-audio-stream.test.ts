import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { audioEngine } from '@/lib/audio-engine';

class FakeNode {
  gain = { value: 1, setTargetAtTime: vi.fn() };
  connect = vi.fn();
  disconnect = vi.fn();
}
class FakeContext {
  state = 'running';
  currentTime = 0;
  destination = new FakeNode();
  createGain() {
    return new FakeNode();
  }
  createMediaElementSource() {
    return new FakeNode();
  }
  resume = vi.fn(async () => undefined);
  close = vi.fn(async () => undefined);
}

class FakeSourceBuffer {
  handlers = new Map<string, Set<() => void>>();
  appended: Uint8Array[] = [];
  addEventListener(t: string, h: () => void) {
    if (!this.handlers.has(t)) this.handlers.set(t, new Set());
    this.handlers.get(t)!.add(h);
  }
  removeEventListener(t: string, h: () => void) {
    this.handlers.get(t)?.delete(h);
  }
  appendBuffer(c: Uint8Array) {
    this.appended.push(c);
    queueMicrotask(() => [...(this.handlers.get('updateend') ?? [])].forEach((h) => h()));
  }
  listenerCount() {
    return [...this.handlers.values()].reduce((n, s) => n + s.size, 0);
  }
}
let lastSb: FakeSourceBuffer | null = null;
let openMediaSource = true;
class FakeMediaSource {
  static isTypeSupported = () => true;
  readyState = 'closed';
  addEventListener(t: string, h: () => void) {
    if (t === 'sourceopen' && openMediaSource) {
      this.readyState = 'open';
      queueMicrotask(h);
    }
  }
  addSourceBuffer() {
    lastSb = new FakeSourceBuffer();
    return lastSb;
  }
  endOfStream = vi.fn();
}

function bodyOf(chunks: number, cancel = vi.fn()) {
  let i = 0;
  return new Response(
    new ReadableStream<Uint8Array>({
      pull(c) {
        if (i < chunks) c.enqueue(new Uint8Array([i++]));
        else c.close();
      },
      cancel,
    }),
    { status: 200 },
  );
}

const flush = () => new Promise((r) => setTimeout(r, 10));
let play: ReturnType<typeof vi.fn>;
let createUrl: ReturnType<typeof vi.fn>;
let revokeUrl: ReturnType<typeof vi.fn>;

beforeEach(async () => {
  vi.stubGlobal('AudioContext', FakeContext);
  vi.stubGlobal('MediaSource', FakeMediaSource);
  openMediaSource = true;
  lastSb = null;
  play = vi.fn(() => new Promise<void>(() => undefined)); // never resolves
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(play as never);
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => undefined);
  createUrl = vi.fn(() => 'blob:fake');
  revokeUrl = vi.fn();
  URL.createObjectURL = createUrl as never;
  URL.revokeObjectURL = revokeUrl as never;
  await audioEngine.unlock();
});

afterEach(async () => {
  await audioEngine.dispose();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('playStream', () => {
  it('does not await play() before appending later chunks', async () => {
    audioEngine.playStream(bodyOf(3));
    await flush();
    expect(play).toHaveBeenCalledTimes(1);
    expect(lastSb!.appended).toHaveLength(3);
    expect(lastSb!.listenerCount()).toBe(0); // no leaked append listeners
  });

  it('cancels the body and resolves ended when stopped before sourceopen', async () => {
    openMediaSource = false;
    const cancel = vi.fn();
    const handle = audioEngine.playStream(bodyOf(2, cancel));
    await flush();
    handle.stop();
    await expect(handle.ended).resolves.toBeUndefined();
    await flush();
    expect(cancel).toHaveBeenCalled();
    expect(lastSb).toBeNull();
  });

  it('cancels a pending read when stopped mid-stream', async () => {
    const cancel = vi.fn();
    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(new Uint8Array([1]));
      },
      cancel,
    });
    const handle = audioEngine.playStream(new Response(stream));
    await flush();
    handle.stop();
    await flush();
    expect(cancel).toHaveBeenCalled();
  });

  it('does not create an object URL when stopped while the blob downloads', async () => {
    vi.stubGlobal('MediaSource', undefined);
    let release: (b: Blob) => void = () => undefined;
    const res = new Response('x');
    vi.spyOn(res, 'blob').mockReturnValue(new Promise<Blob>((r) => (release = r)));
    const handle = audioEngine.playStream(res);
    await flush();
    handle.stop();
    release(new Blob(['a']));
    await flush();
    expect(createUrl).not.toHaveBeenCalled();
    expect(play).not.toHaveBeenCalled();
  });

  it('revokes the object URL on stop after playback started', async () => {
    vi.stubGlobal('MediaSource', undefined);
    const handle = audioEngine.playStream(new Response('x'));
    await flush();
    expect(createUrl).toHaveBeenCalledTimes(1);
    handle.stop();
    expect(revokeUrl).toHaveBeenCalledWith('blob:fake');
  });
});
