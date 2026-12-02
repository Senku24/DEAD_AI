/**
 * DEAD AIR procedural audio pack (PRD §6.4, §8.5).
 *
 * Usage (from repo root):  bun scripts/assets/gen-audio.ts
 *
 * Every sound is synthesised here in pure TypeScript DSP (seeded noise, one-pole and biquad filters,
 * envelopes, sine/FM) and written as 44.1kHz 16-bit mono WAV. Output is deterministic (seeded PRNG).
 * The two ambience loops are then encoded to OGG Vorbis q4 with `oggenc` (libvorbis; dev-only dependency:
 * `brew install vorbis-tools`, needed only to regenerate assets, never at runtime or in CI). Homebrew's
 * default `ffmpeg` bottle ships without libvorbis, so oggenc is used instead.
 * Everything is original; no samples or third-party audio are used.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const SR = 44100;
const OUT = join(import.meta.dir, '..', '..', 'apps/web/public/assets/audio');
const TAU = Math.PI * 2;

// ---------- primitives ----------

type Rand = () => number;

/** mulberry32: small, fast, deterministic. Returns [0, 1). */
function prng(seed: number): Rand {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const secs = (s: number): number => Math.round(s * SR);
const buf = (s: number): Float32Array => new Float32Array(secs(s));
const white = (r: Rand, n: number): Float32Array => Float32Array.from({ length: n }, () => r() * 2 - 1);

function lowpass(x: Float32Array, hz: number): Float32Array {
  const a = 1 - Math.exp((-TAU * hz) / SR);
  const y = new Float32Array(x.length);
  let s = 0;
  for (let i = 0; i < x.length; i++) {
    s += a * (x[i]! - s);
    y[i] = s;
  }
  return y;
}

function highpass(x: Float32Array, hz: number): Float32Array {
  const lp = lowpass(x, hz);
  return x.map((v, i) => v - lp[i]!);
}

/** RBJ band-pass biquad (constant 0 dB peak gain). */
function bandpass(x: Float32Array, hz: number, q: number): Float32Array {
  const w = (TAU * hz) / SR;
  const alpha = Math.sin(w) / (2 * q);
  const a0 = 1 + alpha;
  const b0 = alpha / a0;
  const b2 = -alpha / a0;
  const a1 = (-2 * Math.cos(w)) / a0;
  const a2 = (1 - alpha) / a0;
  const y = new Float32Array(x.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const xi = x[i]!;
    const yi = b0 * xi + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = xi;
    y2 = y1;
    y1 = yi;
    y[i] = yi;
  }
  return y;
}

/** Leaky-integrated white noise: brown noise, roughly unit-variance after normalisation. */
function brown(r: Rand, n: number): Float32Array {
  const y = new Float32Array(n);
  let s = 0;
  for (let i = 0; i < n; i++) {
    s = s * 0.998 + (r() * 2 - 1) * 0.05;
    y[i] = s;
  }
  return scaleToPeak(y, 1);
}

function peakOf(x: Float32Array): number {
  let p = 0;
  for (const v of x) p = Math.max(p, Math.abs(v));
  return p;
}

function rmsOf(x: Float32Array): number {
  let s = 0;
  for (const v of x) s += v * v;
  return Math.sqrt(s / x.length);
}

const dbToLin = (db: number): number => 10 ** (db / 20);
const linToDb = (v: number): number => 20 * Math.log10(Math.max(v, 1e-9));

function scaleToPeak(x: Float32Array, db: number): Float32Array {
  const g = dbToLin(db) / Math.max(peakOf(x), 1e-9);
  return x.map((v) => v * g);
}

/** Exponential decay envelope value at time t (seconds) with time constant tau. */
const decay = (t: number, tau: number): number => Math.exp(-t / tau);

/** Mix `src` into `dst` at `at` seconds with gain `g` (clipped to dst length). */
function mixInto(dst: Float32Array, src: Float32Array, at: number, g = 1): void {
  const o = secs(at);
  for (let i = 0; i < src.length && o + i < dst.length; i++) dst[o + i]! += src[i]! * g;
}

function fadeEdges(x: Float32Array, inMs: number, outMs: number): Float32Array {
  const y = x.slice();
  const nIn = Math.min(Math.round((inMs / 1000) * SR), y.length);
  const nOut = Math.min(Math.round((outMs / 1000) * SR), y.length);
  for (let i = 0; i < nIn; i++) y[i]! *= i / nIn;
  for (let i = 0; i < nOut; i++) y[y.length - 1 - i]! *= i / nOut;
  return y;
}

/**
 * Make `raw` (length = loop + xfade) seamlessly loopable: the extra tail is blended into the head with an
 * equal-power crossfade, so out[last] flows into out[0].
 */
function loopify(raw: Float32Array, loopSeconds: number): Float32Array {
  const n = secs(loopSeconds);
  const x = raw.length - n;
  const out = raw.slice(0, n);
  for (let i = 0; i < x; i++) {
    const t = ((i + 0.5) / x) * (Math.PI / 2);
    out[i] = raw[i]! * Math.sin(t) + raw[n + i]! * Math.cos(t);
  }
  return out;
}

/** Phase-accumulating oscillator following a per-sample frequency curve. */
function osc(n: number, freqAt: (t: number) => number, wave: (p: number) => number = Math.sin): Float32Array {
  const y = new Float32Array(n);
  let p = 0;
  for (let i = 0; i < n; i++) {
    p += (TAU * freqAt(i / SR)) / SR;
    y[i] = wave(p);
  }
  return y;
}

const triangle = (p: number): number => (2 / Math.PI) * Math.asin(Math.sin(p));

// ---------- reusable voices ----------

/** Dull mechanical thud: low sine drop plus filtered noise body. */
function clunk(r: Rand, seconds: number, hz: number, bodyHz: number): Float32Array {
  const n = secs(seconds);
  const noise = lowpass(white(r, n), bodyHz);
  const tone = osc(n, (t) => hz * (1 + 0.6 * decay(t, 0.02)));
  return Float32Array.from({ length: n }, (_, i) => {
    const t = i / SR;
    return (tone[i]! * 0.8 + noise[i]! * 1.6) * decay(t, seconds / 5);
  });
}

/** Reel motor: triangle drone with pitch curve, gentle flutter and a hiss of bearing noise. */
function motor(r: Rand, seconds: number, freqAt: (t: number) => number, ampAt: (t: number) => number): Float32Array {
  const n = secs(seconds);
  const tone = osc(n, (t) => freqAt(t) * (1 + 0.012 * Math.sin(TAU * 11 * t)), triangle);
  const hiss = bandpass(white(r, n), 900, 0.8);
  return Float32Array.from({ length: n }, (_, i) => {
    const t = i / SR;
    return (tone[i]! * 0.6 + hiss[i]! * 0.25) * ampAt(t);
  });
}

// ---------- ambience ----------

function thunderSwell(r: Rand, seconds: number): Float32Array {
  const n = secs(seconds);
  const rumble = lowpass(brown(r, n), 140);
  const grit = lowpass(white(r, n), 320);
  const peakT = seconds * 0.28;
  return Float32Array.from({ length: n }, (_, i) => {
    const t = i / SR;
    const env = t < peakT ? Math.sin((t / peakT) * (Math.PI / 2)) ** 2 : decay(t - peakT, seconds * 0.22);
    // slow rolling modulation so it reads as rolling, not a single boom
    const roll = 0.75 + 0.25 * Math.sin(TAU * 1.3 * t + 2 * Math.sin(TAU * 0.4 * t));
    return (rumble[i]! * 1.2 + grit[i]! * 0.35) * env * roll;
  });
}

function stormLoop(): Float32Array {
  const r = prng(0xdead01);
  const LOOP = 45;
  const XFADE = 4;
  const n = secs(LOOP + XFADE);

  // wind / surf bed: brown noise, low-passed, with slow gusting
  const bed = lowpass(brown(r, n), 650);
  const gust = Float32Array.from({ length: n }, (_, i) => {
    const t = i / SR;
    return 0.7 + 0.18 * Math.sin(TAU * 0.07 * t + 1) + 0.12 * Math.sin(TAU * 0.19 * t + 4);
  });
  const out = bed.map((v, i) => v * gust[i]! * 1.0);

  // steady rain wash on the window
  const wash = bandpass(white(r, n), 4200, 0.6);
  for (let i = 0; i < n; i++) out[i]! += wash[i]! * 0.07;

  // rain-on-glass ticks: sparse bandpassed micro-clicks
  const tickDur = secs(0.012);
  let t = 0;
  while (t < LOOP + XFADE - 0.05) {
    t += -Math.log(1 - r()) / 38;
    const at = secs(t);
    const hz = 2400 + r() * 3600;
    const amp = 0.04 + r() * 0.16;
    const click = bandpass(white(r, tickDur), hz, 4);
    for (let i = 0; i < tickDur && at + i < n; i++) out[at + i]! += click[i]! * decay(i / SR, 0.0035) * amp * 6;
  }

  // three distant thunder swells, kept away from the crossfade seam
  mixInto(out, thunderSwell(r, 9), 6.5, 0.55);
  mixInto(out, thunderSwell(r, 8), 20, 0.4);
  mixInto(out, thunderSwell(r, 10), 33, 0.5);

  return scaleToPeak(loopify(out, LOOP), -9);
}

function roomTone(): Float32Array {
  const r = prng(0xdead02);
  const LOOP = 30;
  const XFADE = 3;
  const n = secs(LOOP + XFADE);

  // warm mains-style hum: partials chosen as whole cycles per 30s so even the raw tail is phase-consistent
  const partials: [number, number][] = [
    [55, 1],
    [110, 0.55],
    [165, 0.22],
    [220, 0.12],
  ];
  const out = new Float32Array(n);
  for (const [hz, a] of partials) {
    const o = osc(n, () => hz);
    for (let i = 0; i < n; i++) {
      const lfo = 1 + 0.12 * Math.sin((TAU * 3 * i) / SR / LOOP * 1);
      out[i]! += o[i]! * a * lfo * 0.5;
    }
  }

  // air: low-passed pink-ish noise with a soft slow swell
  const air = lowpass(lowpass(white(r, n), 1400), 900);
  const body = lowpass(brown(r, n), 300);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const swell = 0.8 + 0.2 * Math.sin((TAU * 2 * t) / LOOP);
    out[i]! += (air[i]! * 0.6 + body[i]! * 0.5) * swell;
  }
  return scaleToPeak(loopify(out, LOOP), -9);
}

// ---------- SFX ----------

function tapeStart(): Float32Array {
  const r = prng(0xdead10);
  const out = buf(0.8);
  mixInto(out, clunk(r, 0.16, 85, 220), 0, 0.9);
  const m = motor(
    r,
    0.62,
    (t) => 35 + 80 * (1 - decay(t, 0.18)),
    (t) => Math.min(1, t / 0.08) * 0.55 * (1 - 0.35 * (t / 0.62)),
  );
  mixInto(out, m, 0.14);
  mixInto(out, clunk(r, 0.07, 140, 600), 0.14, 0.4);
  return out;
}

function tapeStop(): Float32Array {
  const r = prng(0xdead11);
  const out = buf(0.9);
  const m = motor(
    r,
    0.7,
    (t) => 110 * Math.exp(-t / 0.22) + 22,
    (t) => 0.6 * Math.exp(-t / 0.4),
  );
  mixInto(out, m, 0);
  mixInto(out, clunk(r, 0.2, 70, 200), 0.62, 1);
  return out;
}

function radioStatic(): Float32Array {
  const r = prng(0xdead12);
  const n = secs(0.6);
  const hiss = bandpass(white(r, n), 2300, 0.7);
  const out = new Float32Array(n);
  // crackle: random sparse impulses, band-limited like a small speaker
  const crackle = new Float32Array(n);
  for (let i = 0; i < n; i++) if (r() < 0.0035) crackle[i] = (r() * 2 - 1) * 2.2;
  const band = highpass(lowpass(crackle, 5200), 700);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const gate = 0.55 + 0.45 * Math.sin(TAU * 17 * t + 3 * Math.sin(TAU * 5 * t)) ** 2;
    const env = Math.min(1, t / 0.04) * Math.min(1, (0.6 - t) / 0.18);
    out[i] = (hiss[i]! * 0.5 * gate + band[i]! * 1.4) * env;
  }
  return out;
}

function messageChime(): Float32Array {
  const out = buf(0.85);
  const tone = (hz: number, dur: number, tau: number, idx: number): Float32Array => {
    const n = secs(dur);
    return Float32Array.from({ length: n }, (_, i) => {
      const t = i / SR;
      const mod = idx * decay(t, tau * 0.6) * Math.sin(TAU * hz * 2 * t);
      return Math.sin(TAU * hz * t + mod) * decay(t, tau);
    });
  };
  mixInto(out, tone(740, 0.45, 0.12, 1.1), 0, 0.8);
  mixInto(out, tone(554.37, 0.7, 0.18, 0.8), 0.2, 0.8);
  return out;
}

function evidenceAdded(): Float32Array {
  const r = prng(0xdead14);
  const out = buf(0.55);
  // paper slide: swelling high-passed noise
  const n = secs(0.3);
  const slide = bandpass(white(r, n), 3200, 0.5);
  const paper = Float32Array.from({ length: n }, (_, i) => {
    const t = i / SR;
    return slide[i]! * Math.sin((t / 0.3) * Math.PI) ** 2 * 0.55;
  });
  mixInto(out, paper, 0.02);
  // small metal click with a short ring
  const m = secs(0.18);
  const click = Float32Array.from({ length: m }, (_, i) => {
    const t = i / SR;
    return (
      (Math.sin(TAU * 3100 * t) * 0.5 + Math.sin(TAU * 4720 * t) * 0.25) * decay(t, 0.025) +
      (r() * 2 - 1) * decay(t, 0.002) * 0.8
    );
  });
  mixInto(out, click, 0.3, 0.9);
  return out;
}

function sceneTransition(): Float32Array {
  const r = prng(0xdead15);
  const dur = 1.8;
  const n = secs(dur);
  const noise = lowpass(white(r, n), 1600);
  const sub = osc(n, (t) => 48 + 8 * (t / dur));
  const out = new Float32Array(n);
  let lp = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const env = Math.sin((t / dur) * Math.PI) ** 2.2;
    // swell filter opens then closes
    const cutoff = 150 + 900 * Math.sin((t / dur) * Math.PI);
    lp += (1 - Math.exp((-TAU * cutoff) / SR)) * (noise[i]! - lp);
    out[i] = (lp * 1.8 + sub[i]! * 0.6) * env;
  }
  return out;
}

function warningTick(): Float32Array {
  const r = prng(0xdead16);
  const n = secs(0.2);
  const knock = bandpass(white(r, n), 900, 3);
  return Float32Array.from({ length: n }, (_, i) => {
    const t = i / SR;
    return (Math.sin(TAU * 410 * t) * 0.7 * decay(t, 0.03) + knock[i]! * 1.5 * decay(t, 0.012)) * Math.min(1, t / 0.001);
  });
}

function caseClosed(): Float32Array {
  const r = prng(0xdead17);
  const out = buf(1.5);
  // low impact
  const n = secs(1.2);
  const thump = lowpass(white(r, n), 180);
  const impact = Float32Array.from({ length: n }, (_, i) => {
    const t = i / SR;
    const f = 42 + 55 * decay(t, 0.06);
    return (Math.sin(TAU * f * t) * 0.9 + thump[i]! * 2.2 * decay(t, 0.08)) * decay(t, 0.28);
  });
  mixInto(out, impact, 0, 1);
  // tape stop trailing it
  const m = motor(
    r,
    0.9,
    (t) => 95 * Math.exp(-t / 0.28) + 20,
    (t) => 0.4 * Math.exp(-t / 0.3),
  );
  mixInto(out, m, 0.45);
  mixInto(out, clunk(r, 0.15, 65, 180), 1.15, 0.5);
  return out;
}

function caseUnsolved(): Float32Array {
  const r = prng(0xdead18);
  const dur = 1.5;
  const n = secs(dur);
  const detunes = [1, 1.004, 0.5, 0.749];
  const voices = detunes.map((d) => osc(n, (t) => (233 * d) * (1 - 0.42 * (t / dur) ** 1.2), triangle));
  const breath = lowpass(white(r, n), 500);
  return Float32Array.from({ length: n }, (_, i) => {
    const t = i / SR;
    const env = Math.min(1, t / 0.06) * Math.exp(-t / 0.7);
    let v = 0;
    for (const vo of voices) v += vo[i]! * 0.25;
    return (v + breath[i]! * 0.5 * decay(t, 0.5)) * env;
  });
}

// ---------- output ----------

function wavBytes(x: Float32Array): Buffer {
  const data = Buffer.alloc(x.length * 2);
  for (let i = 0; i < x.length; i++) {
    data.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(x[i]! * 32767))), i * 2);
  }
  const h = Buffer.alloc(44);
  h.write('RIFF', 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write('WAVE', 8);
  h.write('fmt ', 12);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(SR, 24);
  h.writeUInt32LE(SR * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write('data', 36);
  h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

const sfx: Record<string, () => Float32Array> = {
  'sfx-tape-start': tapeStart,
  'sfx-tape-stop': tapeStop,
  'sfx-radio-static': radioStatic,
  'sfx-message-chime': messageChime,
  'sfx-evidence-added': evidenceAdded,
  'sfx-scene-transition': sceneTransition,
  'sfx-warning-tick': warningTick,
  'sfx-case-closed': caseClosed,
  'sfx-case-unsolved': caseUnsolved,
};

const ambience: Record<string, () => Float32Array> = {
  'ambience-storm-loop': stormLoop,
  'ambience-room-tone': roomTone,
};

function summary(name: string, x: Float32Array): string {
  const seconds = (x.length / SR).toFixed(2).padStart(6);
  return `${name.padEnd(22)} ${seconds}s  peak ${linToDb(peakOf(x)).toFixed(1).padStart(6)} dBFS  rms ${linToDb(rmsOf(x)).toFixed(1).padStart(6)} dBFS`;
}

mkdirSync(OUT, { recursive: true });
const lines: string[] = [];

for (const [name, make] of Object.entries(sfx)) {
  // 3ms in / 8ms out fades prevent clicks at the file edges, then peak-normalise to -3 dBFS
  const x = scaleToPeak(fadeEdges(make(), 3, 8), -3);
  writeFileSync(join(OUT, `${name}.wav`), wavBytes(x));
  lines.push(summary(`${name}.wav`, x));
}

for (const [name, make] of Object.entries(ambience)) {
  const x = make();
  const tmp = join(OUT, `${name}.tmp.wav`);
  const ogg = join(OUT, `${name}.ogg`);
  writeFileSync(tmp, wavBytes(x));
  const res = spawnSync('oggenc', ['-Q', '-q', '4', '-o', ogg, tmp], { encoding: 'utf8' });
  rmSync(tmp, { force: true });
  if (res.status !== 0) throw new Error(`oggenc failed for ${name}: ${res.stderr || res.error}`);
  lines.push(summary(`${name}.ogg`, x));
}

console.log(lines.join('\n'));
