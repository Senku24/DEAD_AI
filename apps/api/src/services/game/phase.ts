import type { GamePhase } from '@dead-air/shared';
import { ApiError } from '../../middleware/errors';

export type GameAction =
  'start' | 'turn' | 'present' | 'accuse' | 'complete' | 'transcribe' | 'speak';

const ACTIVE_TALK: readonly GamePhase[] = ['INTERROGATION', 'EVIDENCE_REVIEW'];

const ALLOWED: Record<GameAction, readonly GamePhase[]> = {
  // INTERROGATION: start is idempotent once the clock is running.
  start: ['BRIEFING', 'INTERROGATION'],
  turn: ACTIVE_TALK,
  present: ACTIVE_TALK,
  transcribe: ACTIVE_TALK,
  // Character speech only; narration is gated separately.
  speak: ACTIVE_TALK,
  accuse: ['INTERROGATION', 'EVIDENCE_REVIEW', 'ACCUSATION'],
  complete: ['REVEAL', 'EXPIRED', 'COMPLETED'],
};

const EXPIRY_AWARE: ReadonlySet<GameAction> = new Set([
  'turn',
  'present',
  'transcribe',
  'speak',
  'accuse',
]);

export function assertCanAct(action: GameAction, phase: GamePhase): void {
  if (ALLOWED[action].includes(phase)) return;
  if (phase === 'EXPIRED' && EXPIRY_AWARE.has(action)) {
    throw new ApiError('SESSION_EXPIRED', 'The session has expired');
  }
  throw new ApiError('INVALID_PHASE', `Cannot ${action} during ${phase}`);
}
