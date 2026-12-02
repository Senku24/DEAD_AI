import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { CHARACTER_IDS, CLUE_IDS } from '@dead-air/shared';
import { describe, expect, it } from 'vitest';
import { AUDIO_ASSETS, CHARACTER_BACKGROUND, CLUE_IMAGE, IMAGE_ASSETS } from './asset-manifest';

const PUBLIC_DIR = join(import.meta.dirname, '..', 'public');
const MAX_BYTES = 350 * 1024;
const onDisk = (url: string): string => join(PUBLIC_DIR, url);
const flatten = (o: Record<string, Record<string, string>>): string[] =>
  Object.values(o).flatMap((group) => Object.values(group));

const imageUrls = flatten(IMAGE_ASSETS);

describe('image asset manifest', () => {
  it('lists the 26 PRD §8.5 image paths', () => {
    expect(imageUrls).toHaveLength(26);
    expect(new Set(imageUrls).size).toBe(26);
  });

  it.each(imageUrls)('%s exists and is at most 350KB', (url) => {
    expect(existsSync(onDisk(url))).toBe(true);
    expect(statSync(onDisk(url)).size).toBeLessThanOrEqual(MAX_BYTES);
  });

  it.each(Object.values(IMAGE_ASSETS.characters))('%s is a 4:5 portrait', async (url) => {
    const { width, height } = await sharp(onDisk(url)).metadata();
    expect(width! * 5).toBe(height! * 4);
  });

  it.each(Object.values(IMAGE_ASSETS.backgrounds))('%s is 16:9', async (url) => {
    const { width, height } = await sharp(onDisk(url)).metadata();
    expect(width! * 9).toBe(height! * 16);
  });

  it('casefile cover is 3:4 and the social card is 1200x630', async () => {
    const cover = await sharp(onDisk(IMAGE_ASSETS.evidence.casefileCover)).metadata();
    expect(cover.width! * 4).toBe(cover.height! * 3);
    const og = await sharp(onDisk(IMAGE_ASSETS.brand.og)).metadata();
    expect([og.width, og.height]).toEqual([1200, 630]);
  });
});

describe('manifest mappings', () => {
  const known = new Set(imageUrls);

  it('maps every character to a known background', () => {
    expect(Object.keys(CHARACTER_BACKGROUND).sort()).toEqual([...CHARACTER_IDS].sort());
    for (const url of Object.values(CHARACTER_BACKGROUND)) expect(known.has(url)).toBe(true);
  });

  it('maps every clue to a known evidence image', () => {
    for (const id of CLUE_IDS) expect(known.has(CLUE_IMAGE[id] ?? '')).toBe(true);
  });
});

/** Duration in seconds from a RIFF/WAVE file's `fmt ` and `data` chunks. */
function wavDuration(path: string): number {
  const b = readFileSync(path);
  expect(b.toString('ascii', 0, 4)).toBe('RIFF');
  expect(b.toString('ascii', 8, 12)).toBe('WAVE');
  let rate = 0;
  let frameBytes = 0;
  for (let o = 12; o + 8 <= b.length; ) {
    const id = b.toString('ascii', o, o + 4);
    const size = b.readUInt32LE(o + 4);
    if (id === 'fmt ') {
      rate = b.readUInt32LE(o + 12);
      frameBytes = b.readUInt16LE(o + 20);
    } else if (id === 'data') {
      return size / frameBytes / rate;
    }
    o += 8 + size + (size % 2);
  }
  throw new Error(`no data chunk in ${path}`);
}

/** PRD §6.4 duration bounds in seconds (open at 0 where the PRD says "under"/"short"). */
const SFX_BOUNDS: Record<string, [number, number]> = {
  sfxTapeStart: [0.3, 1.5],
  sfxTapeStop: [0.3, 1.5],
  sfxRadioStatic: [0.1, 1],
  sfxMessageChime: [0.5, 1],
  sfxEvidenceAdded: [0.1, 0.7],
  sfxSceneTransition: [1.5, 2],
  sfxWarningTick: [0.15, 0.25],
  sfxCaseClosed: [1.4, 1.6],
  sfxCaseUnsolved: [1.4, 1.6],
};

describe('audio asset manifest', () => {
  const entries = Object.entries(AUDIO_ASSETS);

  it('lists the 11 PRD §8.5 audio paths', () => {
    expect(entries).toHaveLength(11);
    expect(new Set(Object.values(AUDIO_ASSETS)).size).toBe(11);
    for (const [, url] of entries) expect(url).toMatch(/^\/assets\/audio\/.+\.(ogg|wav)$/);
  });

  it.each(entries)('%s exists and is non-empty', (_key, url) => {
    expect(existsSync(onDisk(url))).toBe(true);
    expect(statSync(onDisk(url)).size).toBeGreaterThan(1000);
  });

  it.each(Object.entries(SFX_BOUNDS))('%s duration is within its PRD bound', (key, [min, max]) => {
    const url = AUDIO_ASSETS[key as keyof typeof AUDIO_ASSETS];
    const d = wavDuration(onDisk(url));
    expect(d).toBeGreaterThanOrEqual(min);
    expect(d).toBeLessThanOrEqual(max);
  });

  it.each([AUDIO_ASSETS.ambienceStormLoop, AUDIO_ASSETS.ambienceRoomTone])('%s is an OGG under 1.2MB', (url) => {
    const b = readFileSync(onDisk(url));
    expect(b.toString('ascii', 0, 4)).toBe('OggS');
    expect(b.length).toBeLessThan(1.2 * 1024 * 1024);
  });
});
