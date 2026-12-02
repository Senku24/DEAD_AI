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
  }

  private applySettings(): void {
    if (!this.ctx || !this.buses) return;
    const s = useSettings.getState();
    const t = this.ctx.currentTime;
    this.buses.master.gain.setTargetAtTime(s.master, t, 0.02);
    this.buses.ambience.gain.setTargetAtTime(s.ambience, t, 0.02);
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
    if (!ctx || !buses || ctx.state !== 'running') return;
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
   * Plays voice audio from a URL or an already-issued `Response` on the voice bus. The body is
   * fully downloaded then decoded (browsers cannot decode partial MP3 via decodeAudioData).
   */
  playStream(input: string | Response): StreamHandle {
    let stopped = false;
    let source: AudioBufferSourceNode | null = null;
    let finish: () => void = () => undefined;
    const ended = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const stop = () => {
      stopped = true;
      this.voices.delete(stop);
      try {
        source?.stop();
      } catch {
        // not started
      }
      finish();
    };

    const { ctx, buses } = this;
    if (!ctx || !buses || ctx.state !== 'running') {
      finish();
      return { stop, ended };
    }
    this.voices.add(stop);

    void (async () => {
      try {
        const res = typeof input === 'string' ? await fetch(input, { credentials: 'include' }) : input;
        if (!res.ok) return;
        const buffer = await ctx.decodeAudioData(await res.arrayBuffer());
        if (stopped) return;
        source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(buses.voice);
        source.onended = () => {
          this.voices.delete(stop);
          finish();
        };
        source.start();
      } catch {
        // voice is an enhancement; captions remain
      } finally {
        if (!source) {
          this.voices.delete(stop);
          finish();
        }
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
