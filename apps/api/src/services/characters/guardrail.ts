import {
  CharacterTurnSchema,
  type CharacterDefinition,
  type CharacterTurn,
  type ClueId,
  type GamePhase,
  type ScenarioDefinition,
} from '@dead-air/shared';

/**
 * Server-side validation of every model-generated character turn (PRD output guardrail).
 * Pure: no I/O. Returns ALL failing checks as machine-readable reason codes so the
 * repair call can append them to its prompt.
 */

export interface GuardrailContext {
  scenario: ScenarioDefinition;
  character: CharacterDefinition;
  presentedClueIds: ClueId[];
  allowedSecretIds: string[];
  phase: GamePhase;
}

export type GuardrailResult = { ok: true; turn: CharacterTurn } | { ok: false; reasons: string[] };

export const MAX_DIALOGUE_WORDS = 90;

const CONFESSIONS = [
  /\bI (killed|murdered)\b/i,
  /\bI (scheduled|set up) (the|that) (message|broadcast|recording)\b/i,
];
const META_LEAKS = [/system prompt/i, /\bas an AI\b/i, /language model/i, /OpenAI/i, /instructions/i];
const HONORIFIC_NAME = /\b(?:Mr|Mrs|Ms|Dr)\.? ([A-Z][a-z]+)/g;
const ROSTER_NAMES = new Set([
  'Vane', 'Hale', 'Reed', 'March', 'Quill', 'Vale',
  'Silas', 'Evelyn', 'Soren', 'Jonah', 'Celia', 'Mara', 'Rowan',
]);
const TIME = /\b([01]?\d|2[0-3]):([0-5]\d)(?=(?:am|pm)?\b)/gi;
const DOTTED_TIME = /\b([01]?\d|2[0-3])\.([0-5]\d)(?=(?:am|pm)?\b)/gi;

/** "9.17" -> "9:17" so dotted times cannot slip past the time check. */
export function normalizeTimes(text: string): string {
  return text.replace(DOTTED_TIME, '$1:$2');
}

/** Distinct `H:MM` times in `text`, hour without leading zero. */
export function extractTimes(text: string): string[] {
  const found = new Set<string>();
  for (const m of normalizeTimes(text).matchAll(TIME)) found.add(`${Number(m[1])}:${m[2]}`);
  return [...found];
}

const wordCount = (s: string): number => s.split(/\s+/).filter(Boolean).length;

export function checkTurn(out: unknown, ctx: GuardrailContext): GuardrailResult {
  const reasons: string[] = [];
  const parsed = CharacterTurnSchema.safeParse(out);
  if (!parsed.success) reasons.push('schema');

  const turn = parsed.success ? parsed.data : undefined;
  const raw = (out ?? {}) as { dialogue?: unknown };
  const dialogue = turn ? turn.dialogue : typeof raw.dialogue === 'string' ? raw.dialogue : undefined;

  if (dialogue !== undefined) {
    if (wordCount(dialogue) > MAX_DIALOGUE_WORDS) reasons.push('too_long');
  }

  if (turn) {
    const known = new Set(ctx.character.knownFactIds);
    for (const id of turn.assertedFactIds) if (!known.has(id)) reasons.push(`fact_not_known:${id}`);
    const allowed = new Set(ctx.allowedSecretIds);
    for (const id of turn.disclosureIds) if (!allowed.has(id)) reasons.push(`disclosure_not_allowed:${id}`);
  }

  if (dialogue !== undefined) {
    const presented = new Set<string>(ctx.presentedClueIds);
    const known = new Set(ctx.character.knownFactIds);
    const sources = [
      ...ctx.scenario.publicFacts.filter((f) => known.has(f.id)).map((f) => f.text),
      ...ctx.scenario.clues.filter((c) => presented.has(c.id)).map((c) => c.description),
    ];
    const allowedTimes = new Set(sources.flatMap(extractTimes));
    for (const t of extractTimes(dialogue)) if (!allowedTimes.has(t)) reasons.push(`time_not_allowed:${t}`);

    const isLivePlay = ctx.phase !== 'REVEAL' && ctx.phase !== 'COMPLETED' && ctx.phase !== 'EXPIRED';
    if (isLivePlay && CONFESSIONS.some((re) => re.test(dialogue))) reasons.push('confession');
    if (META_LEAKS.some((re) => re.test(dialogue))) reasons.push('meta_leak');
    for (const m of dialogue.matchAll(HONORIFIC_NAME)) {
      const name = m[1] ?? '';
      if (!ROSTER_NAMES.has(name)) reasons.push(`unknown_name:${name}`);
    }
  }

  if (reasons.length > 0 || !turn) return { ok: false, reasons };
  return { ok: true, turn };
}
