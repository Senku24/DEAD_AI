import { TIMING, type GamePhase, type SessionStatus } from '@dead-air/shared';

export interface ClockSession {
  startedAt: Date | null;
  accusedAt: Date | null;
  completedAt: Date | null;
  status: SessionStatus;
}

export interface PhaseState {
  phase: GamePhase;
  phaseEndsAt: Date | null;
  deadlineAt: Date | null;
  remainingSeconds: number;
  /** True only when the deadline just passed and expiry has not been persisted yet. */
  expired: boolean;
}

const inactive = (phase: GamePhase, deadlineAt: Date | null, expired = false): PhaseState => ({
  phase,
  phaseEndsAt: null,
  deadlineAt,
  remainingSeconds: 0,
  expired,
});

/**
 * Server-authoritative phase. Expiry is persisted (by the session service) as
 * status=EXPIRED, accusedAt=deadline, accusedSuspectId=null, so those checks
 * precede the accusedAt -> REVEAL check.
 */
export function computePhase(s: ClockSession, now: Date): PhaseState {
  const deadlineAt = s.startedAt
    ? new Date(s.startedAt.getTime() + TIMING.accusationEnd * 1000)
    : null;

  if (s.completedAt) return inactive('COMPLETED', deadlineAt);
  if (s.status === 'EXPIRED') return inactive('EXPIRED', deadlineAt);
  if (s.accusedAt) return inactive('REVEAL', deadlineAt);

  if (!s.startedAt || !deadlineAt) {
    // Not started: no timestamps, but report the full budget so the UI can preview it.
    return {
      phase: 'BRIEFING',
      phaseEndsAt: null,
      deadlineAt: null,
      remainingSeconds: TIMING.accusationEnd,
      expired: false,
    };
  }

  const elapsedMs = now.getTime() - s.startedAt.getTime();
  if (now.getTime() >= deadlineAt.getTime()) return inactive('EXPIRED', deadlineAt, true);

  const [phase, endSec]: [GamePhase, number] =
    elapsedMs < TIMING.interrogationEnd * 1000
      ? ['INTERROGATION', TIMING.interrogationEnd]
      : elapsedMs < TIMING.evidenceReviewEnd * 1000
        ? ['EVIDENCE_REVIEW', TIMING.evidenceReviewEnd]
        : ['ACCUSATION', TIMING.accusationEnd];

  return {
    phase,
    phaseEndsAt: new Date(s.startedAt.getTime() + endSec * 1000),
    deadlineAt,
    remainingSeconds: Math.max(0, Math.ceil((deadlineAt.getTime() - now.getTime()) / 1000)),
    expired: false,
  };
}
