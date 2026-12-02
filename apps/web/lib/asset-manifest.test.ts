import { existsSync, statSync } from 'node:fs';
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

  it('exposes the audio paths (files are created and checked in Task 22)', () => {
    expect(Object.keys(AUDIO_ASSETS)).toHaveLength(11);
    for (const url of Object.values(AUDIO_ASSETS)) expect(url).toMatch(/^\/assets\/audio\/.+\.(ogg|wav)$/);
  });
});
