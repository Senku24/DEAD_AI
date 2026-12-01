import type { CharacterTurn, ClueId } from '@dead-air/shared';
import type { CharacterMemoryRow } from './context-builder';

export const MAX_PLAYER_CLAIMS = 12;
export const CLAIM_PREFIX = 'Detective claimed: ';
const MAX_CLAIM_CHARS = 200;
const SUMMARY_STANCES = 3;
const SUMMARY_SEPARATOR = ' | ';
export const MAX_SUMMARY_CHARS = 600;

const clean = (text: string): string => text.replace(/\s+/g, ' ').trim();
const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));
const union = (a: string[], b: string[]): string[] => [...new Set([...a, ...b])];

/** Model claims become detective claims (never facts); a repeated claim moves to the most recent slot. */
function mergeClaims(existing: string[], learned: string[]): string[] {
  let claims = [...existing];
  for (const raw of learned) {
    const text = clean(raw).slice(0, MAX_CLAIM_CHARS);
    if (!text) continue;
    const claim = `${CLAIM_PREFIX}${text}`;
    claims = [...claims.filter((c) => c !== claim), claim];
  }
  return claims.slice(-MAX_PLAYER_CLAIMS);
}

/** Deterministic compaction (no LLM): the last three stances, oldest first, at most 600 chars. */
export function compactSummary(previous: string, stance: string): string {
  const stances = previous.split(SUMMARY_SEPARATOR).map(clean).filter(Boolean);
  if (stance) stances.push(stance);
  return stances.slice(-SUMMARY_STANCES).join(SUMMARY_SEPARATOR).slice(0, MAX_SUMMARY_CHARS);
}

export class MemoryService {
  /** Pure: returns the next memory row; the input row is not mutated. */
  apply(
    memory: CharacterMemoryRow,
    out: CharacterTurn,
    newlyPresented: ClueId[],
    disclosed: string[],
  ): CharacterMemoryRow {
    const update = out.memoryUpdate;
    // "|" is the summary separator, so it cannot appear inside a stored stance.
    const stance = clean(update.currentStance.replaceAll('|', '/'));
    return {
      ...memory,
      turnCount: memory.turnCount + 1,
      emotionalState: clamp(memory.emotionalState + update.emotionalShift, -1, 1),
      currentStance: stance || memory.currentStance,
      recentSummary: compactSummary(memory.recentSummary, stance),
      playerClaims: mergeClaims(memory.playerClaims, update.learnedClaims),
      presentedClueIds: union(memory.presentedClueIds, newlyPresented),
      revealedSecretIds: union(memory.revealedSecretIds, disclosed),
    };
  }
}
