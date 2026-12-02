/**
 * DEAD AIR image asset pipeline (PRD §8).
 *
 * Usage (from repo root):
 *   bun --env-file=.env scripts/assets/gen-images.ts [--only name1,name2] [--force]
 *
 * - Subject prompts (PRD §8.2–8.4) + the verbatim §8.1 global art direction go to the OpenAI Images API.
 * - Raw PNGs are cached in scripts/assets/.cache/ (gitignored); reruns skip cached images.
 * - sharp crops/resizes to the exact §8.5 paths as WebP (quality ~78, each file <= 350KB).
 * - Film grain, archival paper and dark leather are built procedurally (no model call).
 * - og-dead-air.webp is composited from the landing background + the hand-authored wordmark.
 *
 * The API key is read from OPENAI_API_KEY and is never logged.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';

const ROOT = join(import.meta.dir, '..', '..');
const OUT = join(ROOT, 'apps/web/public/assets');
const CACHE = join(import.meta.dir, '.cache');
const MAX_BYTES = 350 * 1024;
const WEBP_QUALITY = 78;

const MODEL = process.env.IMAGE_MODEL ?? 'gpt-image-2.6-sunburst';
const QUALITY = process.env.IMAGE_QUALITY ?? 'high';

/** PRD §8.1, verbatim. */
export const GLOBAL_ART_DIRECTION =
  'Original cinematic still from a sophisticated contemporary psychological murder mystery set in an isolated late-Victorian coastal mansion during a violent night storm. Analog noir, archival photography, restrained prestige-crime-thriller art direction, realistic materials, tactile dark oak, aged brass, rain on glass, deep ink blacks, storm blue shadows, muted bone highlights, subtle warm tungsten practical lights, fine film grain, soft halation, volumetric atmospheric haze, natural human anatomy, grounded realistic adult characters, believable wardrobe, emotionally nuanced expressions, 35mm cinema still, shallow depth of field where appropriate, expensive production design, composition with intentional negative space for interface typography. Palette: #090B0E, #141920, #35434D, #F0EADF, #A88A55, #8D3D42. No text, no logos, no watermark, no UI, no borders, no fantasy, no supernatural elements, no neon cyberpunk, no cartoon style.';

type Kind = 'portrait' | 'background' | 'evidence-landscape' | 'cover';

interface ImageJob {
  /** Output path relative to apps/web/public/assets. */
  out: string;
  kind: Kind;
  prompt: string;
}

/**
 * Backgrounds and evidence art carry the UI's portraits/overlays, so they must contain no people.
 * (The PRD §8.3/8.4 subjects do not list people; the first generation pass added them, so this is
 * appended after the global art direction.)
 */
const NO_PEOPLE =
  'Empty scene: absolutely no people, no human figures, no silhouettes of people, no faces, no portrait photographs.';

const g = (subject: string): string => `${subject} ${GLOBAL_ART_DIRECTION} ${NO_PEOPLE}`;

const portraits: Record<string, string> = {
  evelyn:
    'An original fictional 34-year-old woman, estranged daughter of a wealthy sound archivist. Pale olive complexion, shoulder-length dark brown hair with a natural slight wave, sharp cheekbones, intelligent tired eyes, black tailored evening dress, tiny antique silver earrings. Her expression is controlled anger hiding grief; looking slightly past camera, shoulders composed, jaw subtly tense. Elegant, intelligent, guarded. Cinematic 4:5 head-and-shoulders portrait, dark oak mansion background, a soft window reflection and warm lamp bokeh.',
  soren:
    'An original fictional 51-year-old male family physician. Medium complexion, neatly combed salt-and-pepper hair, thin understated spectacles, fine lines around the eyes, charcoal three-piece suit, white shirt, no flashy tie. Calm clinical expression with a trace of private guilt, looking directly at camera. Intelligent, restrained, respectable. Cinematic 4:5 head-and-shoulders portrait, dim study background with blurred medical folder and warm desk lamp.',
  jonah:
    'An original fictional 46-year-old male head of security. Broad-shouldered, weathered face, close-cropped dark hair with some grey, subtle stubble, dark practical security jacket with rain-wet collar. Guarded expression, skeptical eyes, slight tension in brow, grounded working professional. Cinematic 4:5 head-and-shoulders portrait, security office background with soft blurred monitor light, no readable screens.',
  celia:
    'An original fictional 32-year-old female investigative journalist. Warm brown skin, short dark wavy bob, observant intelligent eyes, black trench coat, discreet audio recorder barely visible in one hand near the frame edge. Expression is curious and quietly confident, as if noticing a contradiction. Cinematic 4:5 head-and-shoulders portrait, conservatory glass and rain bokeh in the background.',
  mara: 'An original fictional 39-year-old female chief archivist. Light-medium complexion, straight dark hair just below the jaw with a precise center part, understated dark tailored suit, tiny aged-brass pin. Extremely composed expression, direct intelligent eyes, a restrained almost imperceptible smile. She should look trustworthy and professional, not like a stereotypical villain. Cinematic 4:5 head-and-shoulders portrait, archive shelves and tape reels blurred in background.',
};

const backgrounds: Record<string, string> = {
  'landing-vesper-house':
    'Wide 16:9 establishing shot of Vesper House on a black coastal cliff at night, lit windows, violent sea, rain, distant lightning. Main title negative space on left.',
  'grand-hall':
    'Wide 16:9 Grand Hall interior, portrait staircase, dark oak, old speaker grille, wet windows, warm chandelier.',
  'echo-room':
    'Wide 16:9 acoustically sealed listening room, heavy door, reel-to-reel machine, central chair, brass calibration weight, moody desk lamp. No body visible.',
  archive:
    'Wide 16:9 tall archival shelves, tape reels, catalog drawers, restoration workstation, warm narrow pools of light.',
  study:
    'Wide 16:9 dark oak study, desk lamp, papers, framed family photograph turned away and unreadable, rain window.',
  'security-office':
    'Wide 16:9 security office, low-lit monitor wall with abstract unreadable camera views, access terminal, utilitarian desk.',
  conservatory:
    'Wide 16:9 glass-roof conservatory at night, rain trails on glass, dark plants, small recorder on side table, moonlight.',
  accusation:
    'Wide 16:9 abstract nearly black textured archival paper with subtle red reflected light and negative space.',
  reveal:
    'Wide 16:9 Echo Room after discovery, empty listening chair and stopped tape reels, dramatic side lighting, no visible corpse.',
};

const evidence: Record<string, { kind: Kind; subject: string }> = {
  'casefile-cover': {
    kind: 'cover',
    subject:
      'Vertical 3:4 case file cover art: Vesper House silhouetted on a storm-lashed cliff at night with a small reel icon in the lower area. No text.',
  },
  tape: {
    kind: 'evidence-landscape',
    subject:
      'Macro photograph of reel-to-reel audio tape on a spool, with a handwritten but unreadable label on the tape box edge.',
  },
  'access-card': {
    kind: 'evidence-landscape',
    subject:
      'Close-up of an old plastic access badge and a printed timestamp strip lying on dark wood, all text illegible.',
  },
  'medical-paper': {
    kind: 'evidence-landscape',
    subject:
      'A medical record folder with stamped edges on a dark desk, no real legible personal data, text illegible.',
  },
  'audio-waveform': {
    kind: 'evidence-landscape',
    subject:
      'An analog audio waveform glowing on a dark oscilloscope-style monitor in a dim room, not a software UI screenshot, no labels.',
  },
};

const jobs: ImageJob[] = [
  ...Object.entries(portraits).map(
    ([id, p]): ImageJob => ({
      out: `characters/${id}.webp`,
      kind: 'portrait',
      // The PRD portrait prompts carry a literal "[GLOBAL ART DIRECTION]" placeholder.
      prompt: `${p} [GLOBAL ART DIRECTION].`.replace('[GLOBAL ART DIRECTION]', GLOBAL_ART_DIRECTION),
    }),
  ),
  ...Object.entries(backgrounds).map(
    ([id, s]): ImageJob => ({ out: `backgrounds/${id}.webp`, kind: 'background', prompt: g(s) }),
  ),
  ...Object.entries(evidence).map(
    ([id, e]): ImageJob => ({ out: `evidence/${id}.webp`, kind: e.kind, prompt: g(e.subject) }),
  ),
];

/** API sizes: multiples of 16, within the model's pixel/ratio limits. */
const API_SIZE: Record<Kind, { w: number; h: number }> = {
  portrait: { w: 1024, h: 1280 }, // exact 4:5
  background: { w: 1920, h: 1088 }, // cropped to 1920x1080
  'evidence-landscape': { w: 1536, h: 1024 }, // resized to 1200x800
  cover: { w: 1152, h: 1536 }, // exact 3:4, resized to 960x1280
};

const FINAL_SIZE: Record<Kind, { w: number; h: number }> = {
  portrait: { w: 1024, h: 1280 },
  background: { w: 1920, h: 1080 },
  'evidence-landscape': { w: 1200, h: 800 },
  cover: { w: 960, h: 1280 },
};

function log(msg: string): void {
  process.stdout.write(`${msg}\n`);
}

async function callImagesApi(prompt: string, size: { w: number; h: number }): Promise<Buffer> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new Error('OPENAI_API_KEY is not set (run with: bun --env-file=.env ...)');
  const body = JSON.stringify({
    model: MODEL,
    prompt,
    n: 1,
    size: `${size.w}x${size.h}`,
    quality: QUALITY,
    output_format: 'png',
  });
  let lastErr = 'unknown error';
  for (let attempt = 1; attempt <= 3; attempt++) {
    const res = await fetch('https://api.openai.com/v1/images/generations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body,
      signal: AbortSignal.timeout(10 * 60 * 1000),
    });
    const text = await res.text();
    if (res.ok) {
      const json = JSON.parse(text) as { data?: { b64_json?: string }[] };
      const b64 = json.data?.[0]?.b64_json;
      if (!b64) throw new Error('Images API returned no b64_json');
      return Buffer.from(b64, 'base64');
    }
    lastErr = `HTTP ${res.status}: ${text.slice(0, 400)}`;
    if (res.status !== 429 && res.status < 500) break;
    await new Promise((r) => setTimeout(r, 4000 * attempt));
  }
  throw new Error(lastErr);
}

async function rawImage(job: ImageJob, force: boolean): Promise<Buffer> {
  const size = API_SIZE[job.kind];
  const hash = createHash('sha1').update(`${MODEL}|${QUALITY}|${size.w}x${size.h}|${job.prompt}`).digest('hex').slice(0, 10);
  const file = join(CACHE, `${job.out.replace(/[\\/]/g, '_').replace(/\.webp$/, '')}.${hash}.png`);
  if (!force && existsSync(file)) {
    log(`cache  ${job.out}`);
    return readFileSync(file);
  }
  log(`gen    ${job.out} (${MODEL} ${QUALITY} ${size.w}x${size.h})`);
  const png = await callImagesApi(job.prompt, size);
  writeFileSync(file, png);
  return png;
}

/** Encode WebP, stepping quality (then dimensions) down until it fits the size budget. */
async function encodeWebp(input: sharp.Sharp, w: number, h: number): Promise<Buffer> {
  let scale = 1;
  for (;;) {
    const base = scale === 1 ? input.clone() : input.clone().resize(Math.round(w * scale), Math.round(h * scale));
    for (let q = WEBP_QUALITY; q >= 40; q -= 6) {
      const buf = await base.clone().webp({ quality: q, effort: 6, smartSubsample: true }).toBuffer();
      if (buf.length <= MAX_BYTES) return buf;
    }
    scale -= 0.1;
    if (scale < 0.5) throw new Error('could not fit image under the size budget');
  }
}

function save(rel: string, buf: Buffer): void {
  const path = join(OUT, rel);
  mkdirSync(join(path, '..'), { recursive: true });
  writeFileSync(path, buf);
  log(`wrote  ${rel} (${(buf.length / 1024).toFixed(0)}KB)`);
}

async function build(job: ImageJob, force: boolean): Promise<void> {
  const png = await rawImage(job, force);
  const { w, h } = FINAL_SIZE[job.kind];
  const img = sharp(png).resize(w, h, { fit: 'cover', position: 'centre' });
  save(job.out, await encodeWebp(img, w, h));
}

// ---------- procedural textures ----------

/** Deterministic PRNG so textures are reproducible. */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussianNoise(n: number, rand: () => number): Float32Array {
  const a = new Float32Array(n * n);
  for (let i = 0; i < a.length; i += 2) {
    const u = Math.max(rand(), 1e-9);
    const v = rand();
    const r = Math.sqrt(-2 * Math.log(u));
    a[i] = r * Math.cos(2 * Math.PI * v);
    if (i + 1 < a.length) a[i + 1] = r * Math.sin(2 * Math.PI * v);
  }
  return a;
}

/** Separable gaussian blur with wrap-around, so the result tiles seamlessly. */
function blurWrap(src: Float32Array, n: number, sigma: number): Float32Array {
  if (sigma <= 0) return src;
  const radius = Math.ceil(sigma * 3);
  const k = new Float32Array(radius * 2 + 1);
  let sum = 0;
  for (let i = -radius; i <= radius; i++) {
    const v = Math.exp(-(i * i) / (2 * sigma * sigma));
    k[i + radius] = v;
    sum += v;
  }
  for (let i = 0; i < k.length; i++) k[i] = (k[i] ?? 0) / sum;
  const tmp = new Float32Array(src.length);
  const out = new Float32Array(src.length);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      let acc = 0;
      for (let i = -radius; i <= radius; i++) acc += (src[y * n + ((x + i + n) % n)] ?? 0) * (k[i + radius] ?? 0);
      tmp[y * n + x] = acc;
    }
  }
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      let acc = 0;
      for (let i = -radius; i <= radius; i++) acc += (tmp[((y + i + n) % n) * n + x] ?? 0) * (k[i + radius] ?? 0);
      out[y * n + x] = acc;
    }
  }
  return out;
}

/** Zero-mean, unit-variance field. */
function normalize(a: Float32Array): Float32Array {
  let mean = 0;
  for (const v of a) mean += v;
  mean /= a.length;
  let variance = 0;
  for (const v of a) variance += (v - mean) ** 2;
  const sd = Math.sqrt(variance / a.length) || 1;
  return a.map((v) => (v - mean) / sd);
}

function field(n: number, sigma: number, seed: number): Float32Array {
  return normalize(blurWrap(gaussianNoise(n, rng(seed)), n, sigma));
}

const clamp8 = (v: number): number => Math.max(0, Math.min(255, Math.round(v)));

async function textures(): Promise<void> {
  // Film grain: seamless mean-grey monochrome tile (overlay-blend friendly). Lossless to keep the grain crisp.
  {
    const n = 220;
    const fine = field(n, 0, 11);
    const soft = field(n, 0.8, 12);
    const px = Buffer.alloc(n * n);
    for (let i = 0; i < px.length; i++) px[i] = clamp8(128 + 34 * (0.65 * (fine[i] ?? 0) + 0.35 * (soft[i] ?? 0)));
    const buf = await sharp(px, { raw: { width: n, height: n, channels: 1 } }).webp({ lossless: true, effort: 6 }).toBuffer();
    if (buf.length > MAX_BYTES) throw new Error('film grain tile exceeds budget');
    save('textures/film-grain.webp', buf);
  }
  // Archival paper: warm grey, soft mottling + fibres + fine tooth.
  {
    const n = 1024;
    const low = field(n, 40, 21);
    const mid = field(n, 6, 22);
    const fine = field(n, 0.9, 23);
    const px = Buffer.alloc(n * n * 3);
    for (let i = 0; i < n * n; i++) {
      const d = 9 * (low[i] ?? 0) + 6 * (mid[i] ?? 0) + 5 * (fine[i] ?? 0);
      px[i * 3] = clamp8(121 + d);
      px[i * 3 + 1] = clamp8(116 + d);
      px[i * 3 + 2] = clamp8(104 + d * 0.9);
    }
    save('textures/archival-paper.webp', await encodeWebp(sharp(px, { raw: { width: n, height: n, channels: 3 } }), n, n));
  }
  // Dark leather: pebbled ridges (1-|noise|) over a deep brown-black base with soft sheen variation.
  {
    const n = 1024;
    const sheen = field(n, 60, 31);
    const cell = field(n, 3.2, 32);
    const fine = field(n, 0.8, 33);
    const px = Buffer.alloc(n * n * 3);
    for (let i = 0; i < n * n; i++) {
      const ridge = 1 - Math.min(Math.abs(cell[i] ?? 0), 2) / 1;
      const d = 7 * ridge + 3 * (fine[i] ?? 0) + 4 * (sheen[i] ?? 0);
      px[i * 3] = clamp8(26 + d);
      px[i * 3 + 1] = clamp8(22 + d * 0.9);
      px[i * 3 + 2] = clamp8(19 + d * 0.8);
    }
    save('textures/dark-leather.webp', await encodeWebp(sharp(px, { raw: { width: n, height: n, channels: 3 } }), n, n));
  }
}

// ---------- Open Graph card ----------

async function ogCard(): Promise<void> {
  const W = 1200;
  const H = 630;
  const bgJob = jobs.find((j) => j.out === 'backgrounds/landing-vesper-house.webp');
  if (!bgJob) throw new Error('landing job missing');
  const bg = await rawImage(bgJob, false);
  const wordmark = await sharp(join(OUT, 'brand/dead-air-wordmark.svg'), { density: 150 })
    .resize({ width: 640 })
    .png()
    .toBuffer();
  const mark = await sharp(join(OUT, 'brand/dead-air-mark.svg'), { density: 150 }).resize(120, 120).png().toBuffer();
  const shade = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">` +
      `<defs><linearGradient id="g" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#090B0E" stop-opacity="0.92"/>` +
      `<stop offset="0.55" stop-color="#090B0E" stop-opacity="0.55"/><stop offset="1" stop-color="#090B0E" stop-opacity="0.1"/></linearGradient></defs>` +
      `<rect width="${W}" height="${H}" fill="url(#g)"/></svg>`,
  );
  const img = sharp(bg)
    .resize(W, H, { fit: 'cover', position: 'centre' })
    .composite([
      { input: shade, left: 0, top: 0 },
      { input: mark, left: 64, top: 150 },
      { input: wordmark, left: 56, top: 150 + 120 + 24 },
    ]);
  save('brand/og-dead-air.webp', await encodeWebp(img, W, H));
}

// ---------- main ----------

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const force = args.includes('--force');
  const onlyIdx = args.indexOf('--only');
  const only = onlyIdx >= 0 ? new Set((args[onlyIdx + 1] ?? '').split(',')) : null;
  const wanted = (name: string): boolean => !only || only.has(name);

  mkdirSync(CACHE, { recursive: true });

  const selected = jobs.filter((j) => wanted(j.out.replace(/^.*\//, '').replace('.webp', '')));
  const CONCURRENCY = 3;
  const queue = [...selected];
  const failures: string[] = [];
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      for (let job = queue.shift(); job; job = queue.shift()) {
        try {
          await build(job, force);
        } catch (err) {
          const m = err instanceof Error ? err.message : String(err);
          failures.push(`${job.out}: ${m}`);
          log(`FAIL   ${job.out}: ${m}`);
        }
      }
    }),
  );

  if (wanted('textures')) await textures();
  if (wanted('og-dead-air') && !failures.some((f) => f.startsWith('backgrounds/landing'))) await ogCard();

  if (failures.length > 0) {
    log(`\n${failures.length} image(s) failed`);
    process.exit(1);
  }
}

await main();
