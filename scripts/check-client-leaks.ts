/**
 * Release gate: the shipped web bundle must never contain spoilers or secrets (PRD §12.1, §21.17).
 *
 * Usage (from repo root):  bun scripts/check-client-leaks.ts [--no-build]
 *
 * Builds apps/web (unless --no-build), then scans `apps/web/.next/static/**` and the server-rendered
 * pages under `apps/web/.next/server/app/**` (.html and .rsc) for
 *   1. fixed forbidden tokens (solution id, internal ids, secret env/header names), and
 *   2. every sentence the scenario keeps server-side: each character's `privateKnowledge`, secret
 *      `content`, non-public fact text, clue `significance`, and the reveal paragraphs.
 * Scenario strings are compared after normalisation (HTML entities and JS escapes decoded, reduced to
 * lowercase alphanumerics) so quoting or escaping cannot hide a hit. Exits 1 on any leak.
 */
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { case001 } from '../apps/api/src/scenarios/case-001/index';

const ROOT = join(import.meta.dir, '..');
const WEB = join(ROOT, 'apps/web');
const NEXT = join(WEB, '.next');

/** Matched case-sensitively, not preceded by an identifier character (so `artifact_` is not `fact_`). */
const FORBIDDEN_TOKENS = [
  'murdererId',
  'calibration weight',
  'stole',
  'forged',
  'fact_',
  'secret_',
  'privateKnowledge',
  'OPENAI_API_KEY',
  'xi-api-key',
] as const;

/** Shorter normalised needles risk false positives in framework code; scenario sentences are longer. */
const MIN_NEEDLE_LENGTH = 24;

export interface Hit {
  file: string;
  label: string;
}

export function normalise(text: string): string {
  return text
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number(dec)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '');
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Scenario sentences that must stay server-side, labelled for the report. */
export function scenarioNeedles(): { label: string; text: string }[] {
  const needles: { label: string; text: string }[] = [];
  for (const character of case001.characters) {
    character.privateKnowledge.forEach((text, i) =>
      needles.push({ label: `${character.id}.privateKnowledge[${i}]`, text }),
    );
    for (const secret of character.secrets)
      needles.push({ label: `secret ${secret.id}`, text: secret.content });
  }
  for (const fact of case001.publicFacts)
    if (fact.visibility !== 'public')
      needles.push({ label: `fact ${fact.id} (${fact.visibility})`, text: fact.text });
  for (const clue of case001.clues)
    needles.push({ label: `clue ${clue.id}.significance`, text: clue.significance });
  const { revealCorrect, revealIncorrect } = case001.solution;
  revealCorrect.forEach((text, i) => needles.push({ label: `revealCorrect[${i}]`, text }));
  revealIncorrect.forEach((text, i) => needles.push({ label: `revealIncorrect[${i}]`, text }));
  return needles;
}

export function scanContent(content: string, file: string, needles = scenarioNeedles()): Hit[] {
  const hits: Hit[] = [];
  for (const token of FORBIDDEN_TOKENS) {
    if (new RegExp(`(?<![A-Za-z0-9_])${escapeRegExp(token)}`).test(content))
      hits.push({ file, label: `forbidden token "${token}"` });
  }
  const haystack = normalise(content);
  for (const { label, text } of needles) {
    const needle = normalise(text);
    if (needle.length >= MIN_NEEDLE_LENGTH && haystack.includes(needle))
      hits.push({ file, label: `scenario text: ${label}` });
  }
  return hits;
}

function walk(dir: string, accept: (path: string) => boolean): string[] {
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return [];
  }
  return entries.flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return walk(path, accept);
    return accept(path) ? [path] : [];
  });
}

function build(): void {
  console.log('Building apps/web (set API_URL/SITE_URL to match the target deployment)...');
  const result = spawnSync('bun', ['run', '--cwd', 'apps/web', 'build'], {
    cwd: ROOT,
    stdio: 'inherit',
    // Bun auto-loads the root .env (NODE_ENV=development), which breaks `next build` prerendering.
    env: { ...process.env, NODE_ENV: 'production' },
  });
  if (result.status !== 0) {
    console.error('Web build failed; cannot check for leaks.');
    process.exit(result.status ?? 1);
  }
}

function main(): void {
  if (!process.argv.includes('--no-build')) build();

  const files = [
    ...walk(join(NEXT, 'static'), () => true),
    ...walk(join(NEXT, 'server/app'), (p) => /\.(html|rsc)$/.test(p)),
  ];
  if (files.length === 0) {
    console.error('No build output found under apps/web/.next; run without --no-build.');
    process.exit(1);
  }

  const needles = scenarioNeedles();
  const hits = files.flatMap((file) =>
    scanContent(readFileSync(file, 'utf8'), relative(ROOT, file), needles),
  );

  for (const hit of hits) console.error(`LEAK  ${hit.file}  ${hit.label}`);
  console.log(
    `Scanned ${files.length} files against ${FORBIDDEN_TOKENS.length} tokens and ${needles.length} scenario strings: ${hits.length} leaks`,
  );
  process.exit(hits.length === 0 ? 0 : 1);
}

if (import.meta.main) main();
