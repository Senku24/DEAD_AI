import { useSettings } from './settings-store';

/** PRD §8.5 audio basenames → public paths. Files ship with the asset pack; missing files are silent no-ops. */
export const AUDIO_FILES = {
  'ambience-storm-loop': '/assets/audio/ambience-storm-loop.ogg',
  'ambience-room-tone': '/assets/audio/ambience-room-tone.ogg',
  'sfx-tape-start': '/assets/audio/sfx-tape-start.wav',
  'sfx-tape-stop': '/assets/audio/sfx-tape-stop.wav',
  'sfx-radio-static': '/assets/audio/sfx-radio-static.wav',
  'sfx-message-chime': '/assets/audio/sfx-message-chime.wav',
  'sfx-evidence-added': '/assets/audio/sfx-evidence-added.wav',
  'sfx-scene-transition': '/assets/audio/sfx-scene-transition.wav',
  'sfx-warning-tick': '/assets/audio/sfx-warning-tick.wav',
  'sfx-case-closed': '/assets/audio/sfx-case-closed.wav',
  'sfx-case-unsolved': '/assets/audio/sfx-case-unsolved.wav',
} as const;

export type AudioName = keyof typeof AUDIO_FILES;
export type AmbienceName = Extract<AudioName, `ambience-${string}`>;
export type SfxName = Exclude<AudioName, AmbienceName>;

export interface StreamHandle {
  stop: () => void;
  /** Resolves when playback ended, was stopped or failed. Never rejects. */
  ended: Promise<void>;
}

const AMBIENCE_FADE_S = 1.5;

export type StreamStrategy = 'mediasource' | 'blob';

/** Progressive MediaSource playback where MP3 SourceBuffers exist (Chrome/Edge/Safari 17+), else blob. */
export function selectStreamStrategy(): StreamStrategy {
  try {
    if (typeof MediaSource !== 'undefined' && MediaSource.isTypeSupported('audio/mpeg')) {
      return 'mediasource';
    }
  } catch {
    // fall through
  }
  return 'blob';
}

type ContextCtor = new () => AudioContext;

function contextCtor(): ContextCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { AudioContext?: ContextCtor; webkitAudioContext?: ContextCtor };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

interface Buses {
  master: GainNode;
  ambience: GainNode;
  effects: GainNode;
  voice: GainNode;
}

/**
 * Web Audio engine. Nothing touches `AudioContext` until `unlock()` runs inside a user gesture, so
 * it is safe to import and call during SSR/tests (every method is a silent no-op until unlocked).
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private buses: Buses | null = null;
  private unsubscribe: (() => void) | null = null;
  private readonly buffers = new Map<AudioName, Promise<AudioBuffer | null>>();
  private ambience: { name: AmbienceName; source: AudioBufferSourceNode; gain: GainNode } | null =
    null;
  private ambienceToken = 0;
  private pendingAmbience: AmbienceName | null = null;
  private readonly voices = new Set<() => void>();

  get unlocked(): boolean {
    return this.ctx !== null && this.ctx.state === 'running';
  }

  async unlock(): Promise<void> {
    if (!this.ctx) {
      const Ctor = contextCtor();
      if (!Ctor) return;
      try {
        this.ctx = new Ctor();
      } catch {
        return;
      }
      const ctx = this.ctx;
      const master = ctx.createGain();
      const ambience = ctx.createGain();
      const effects = ctx.createGain();
      const voice = ctx.createGain();
      ambience.connect(master);
      effects.connect(master);
      voice.connect(master);
      master.connect(ctx.destination);
      this.buses = { master, ambience, effects, voice };
      this.applySettings();
      this.unsubscribe = useSettings.subscribe(() => this.applySettings());
    }
    if (this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch {
        // stays suspended; playback calls remain no-ops until a later gesture succeeds
      }
    }
    const pending = this.pendingAmbience;
    if (pending && this.ctx.state === 'running') {
      this.pendingAmbience = null;
      await this.startAmbience(pending);
    }
  }

  private applySettings(): void {
    if (!this.ctx || !this.buses) return;
    const s = useSettings.getState();
    const t = this.ctx.currentTime;
    this.buses.master.gain.setTargetAtTime(s.master, t, 0.02);
    this.buses.ambience.gain.setTargetAtTime(s.musicMuted ? 0 : s.ambience, t, 0.02);
    this.buses.effects.gain.setTargetAtTime(s.effects, t, 0.02);
    this.buses.voice.gain.setTargetAtTime(s.voice, t, 0.02);
  }

  private load(name: AudioName): Promise<AudioBuffer | null> {
    const cached = this.buffers.get(name);
    if (cached) return cached;
    const ctx = this.ctx;
    const pending = (async () => {
      if (!ctx) return null;
      try {
        const res = await fetch(AUDIO_FILES[name]);
        if (!res.ok) return null;
        return await ctx.decodeAudioData(await res.arrayBuffer());
      } catch {
        return null;
      }
    })();
    this.buffers.set(name, pending);
    // A failed load is retried on next use (assets may arrive later in dev).
    void pending.then((b) => {
      if (b === null && this.buffers.get(name) === pending) this.buffers.delete(name);
    });
    return pending;
  }

  async playSfx(name: SfxName): Promise<void> {
    const { ctx, buses } = this;
    if (!ctx || !buses || ctx.state !== 'running') return;
    const buffer = await this.load(name);
    if (!buffer) return;
    try {
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(buses.effects);
      source.start();
    } catch {
      // never let audio break the game
    }
  }

  async startAmbience(name: AmbienceName): Promise<void> {
    const { ctx, buses } = this;
    if (!ctx || !buses || ctx.state !== 'running') {
      // Requested before unlock()/resume() finished: remember it and start once running.
      this.pendingAmbience = name;
      return;
    }
    this.pendingAmbience = null;
    if (this.ambience?.name === name) return;
    const token = ++this.ambienceToken;
    this.fadeOutAmbience();
    const buffer = await this.load(name);
    if (!buffer || token !== this.ambienceToken) return;
    try {
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(1, ctx.currentTime + AMBIENCE_FADE_S);
      gain.connect(buses.ambience);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.connect(gain);
      source.start();
      this.ambience = { name, source, gain };
    } catch {
      // ignore
    }
  }

  stopAmbience(): void {
    this.pendingAmbience = null;
    this.ambienceToken++;
    this.fadeOutAmbience();
  }

  private fadeOutAmbience(): void {
    const current = this.ambience;
    this.ambience = null;
    const ctx = this.ctx;
    if (!current || !ctx) return;
    try {
      const now = ctx.currentTime;
      current.gain.gain.cancelScheduledValues(now);
      current.gain.gain.setValueAtTime(current.gain.gain.value, now);
      current.gain.gain.linearRampToValueAtTime(0, now + AMBIENCE_FADE_S);
      current.source.stop(now + AMBIENCE_FADE_S + 0.05);
    } catch {
      // already stopped
    }
  }

  /**
   * Plays voice audio (URL or an already-issued `Response`) on the voice bus through an
   * HTMLAudioElement so MP3 starts before the download finishes: MediaSource when it supports
   * 'audio/mpeg', otherwise the full body as a blob URL. Failures are silent (captions remain).
   */
  playStream(input: string | Response): StreamHandle {
    let stopped = false;
    let finish: () => void = () => undefined;
    const ended = new Promise<void>((resolve) => {
      finish = resolve;
    });
    let cleanup: () => void = () => undefined;
    let cancelBody: () => void = () => undefined;
    let onStopped: () => void = () => undefined;
    const stoppedSignal = new Promise<void>((resolve) => {
      onStopped = resolve;
    });
    const stop = () => {
      if (stopped) return;
      stopped = true;
      this.voices.delete(stop);
      cancelBody();
      cleanup();
      onStopped();
      finish();
    };

    const { ctx, buses } = this;
    if (!ctx || !buses || ctx.state !== 'running' || typeof document === 'undefined') {
      finish();
      return { stop, ended };
    }
    this.voices.add(stop);

    void (async () => {
      let objectUrl: string | null = null;
      let node: MediaElementAudioSourceNode | null = null;
      const el = document.createElement('audio');
      cleanup = () => {
        el.pause();
        el.removeAttribute('src');
        el.load();
        node?.disconnect();
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        objectUrl = null;
      };
      try {
        const res = typeof input === 'string' ? await fetch(input, { credentials: 'include' }) : input;
        cancelBody = () => void res.body?.cancel().catch(() => undefined);
        if (stopped) {
          cancelBody();
          return;
        }
        if (!res.ok) {
          stop();
          return;
        }
        node = ctx.createMediaElementSource(el);
        node.connect(buses.voice);
        el.onended = () => stop();

        if (selectStreamStrategy() === 'mediasource' && res.body) {
          const reader = res.body.getReader();
          cancelBody = () => void reader.cancel().catch(() => undefined);
          const mediaSource = new MediaSource();
          const opened = new Promise<void>((resolve) =>
            mediaSource.addEventListener('sourceopen', () => resolve(), { once: true }),
          );
          objectUrl = URL.createObjectURL(mediaSource);
          el.src = objectUrl;
          await Promise.race([opened, stoppedSignal]);
          if (stopped) return;
          const sb = mediaSource.addSourceBuffer('audio/mpeg');
          const append = (chunk: Uint8Array<ArrayBuffer>) =>
            new Promise<void>((resolve, reject) => {
              const done = () => {
                sb.removeEventListener('updateend', onEnd);
                sb.removeEventListener('error', onError);
              };
              const onEnd = () => {
                done();
                resolve();
              };
              const onError = () => {
                done();
                reject(new Error('append failed'));
              };
              sb.addEventListener('updateend', onEnd);
              sb.addEventListener('error', onError);
              sb.appendBuffer(chunk);
            });
          let playing = false;
          for (;;) {
            const { done, value } = await reader.read();
            if (stopped) return;
            if (done) break;
            await append(value as Uint8Array<ArrayBuffer>);
            if (stopped) return;
            if (!playing) {
              playing = true;
              // play() resolves only once data is buffered, so it must not block further appends.
              void el.play().catch(() => stop());
            }
          }
          if (mediaSource.readyState === 'open') mediaSource.endOfStream();
          if (!playing) stop();
        } else {
          const blob = await res.blob();
          if (stopped) return;
          objectUrl = URL.createObjectURL(blob);
          el.src = objectUrl;
          await el.play();
        }
      } catch {
        // voice is an enhancement; captions remain
        stop();
      }
    })();

    return { stop, ended };
  }

  stopAllVoices(): void {
    for (const stop of [...this.voices]) stop();
  }

  /** Test hook / teardown. */
  async dispose(): Promise<void> {
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.stopAllVoices();
    this.stopAmbience();
    this.pendingAmbience = null;
    const ctx = this.ctx;
    this.ctx = null;
    this.buses = null;
    this.buffers.clear();
    try {
      await ctx?.close();
    } catch {
      // ignore
    }
  }
}

export const audioEngine = new AudioEngine();
