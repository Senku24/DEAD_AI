import { describe, expect, it } from 'vitest';
import { TIMING, type GamePhase, type SessionStatus } from '@dead-air/shared';
import { ApiError } from '../../middleware/errors';
import { assertCanAct } from './phase';
import { computePhase } from './clock';

const T = new Date('2026-01-01T00:00:00.000Z');
const at = (sec: number) => new Date(T.getTime() + sec * 1000);

interface S {
  startedAt: Date | null;
  accusedAt: Date | null;
  completedAt: Date | null;
  status: SessionStatus;
}
const active: S = { startedAt: T, accusedAt: null, completedAt: null, status: 'ACTIVE' };

describe('computePhase', () => {
  it('not started -> BRIEFING with full budget and no deadline', () => {
    const r = computePhase({ ...active, startedAt: null }, at(10));
    expect(r).toEqual({
      phase: 'BRIEFING',
      phaseEndsAt: null,
      deadlineAt: null,
      remainingSeconds: 405,
      expired: false,
    });
  });

  const rows: [string, number, GamePhase, number, number][] = [
    ['T+0', 0, 'INTERROGATION', 405, 300],
    ['T+299', 299, 'INTERROGATION', 106, 300],
    ['T+299.5', 299.5, 'INTERROGATION', 106, 300],
    ['T+300', 300, 'EVIDENCE_REVIEW', 105, 375],
    ['T+374', 374, 'EVIDENCE_REVIEW', 31, 375],
    ['T+375', 375, 'ACCUSATION', 30, 405],
    ['T+404', 404, 'ACCUSATION', 1, 405],
  ];
  it.each(rows)('%s', (_n, sec, phase, remaining, endsSec) => {
    const r = computePhase(active, at(sec));
    expect(r.phase).toBe(phase);
    expect(r.remainingSeconds).toBe(remaining);
    expect(r.phaseEndsAt).toEqual(at(endsSec));
    expect(r.deadlineAt).toEqual(at(TIMING.accusationEnd));
    expect(r.expired).toBe(false);
  });

  it('T+405 without accusation -> EXPIRED, must be persisted', () => {
    const r = computePhase(active, at(405));
    expect(r.phase).toBe('EXPIRED');
    expect(r.expired).toBe(true);
    expect(r.remainingSeconds).toBe(0);
    expect(r.phaseEndsAt).toBeNull();
    expect(r.deadlineAt).toEqual(at(405));
  });

  it('accusedAt set -> REVEAL', () => {
    const r = computePhase({ ...active, accusedAt: at(100) }, at(120));
    expect(r.phase).toBe('REVEAL');
    expect(r.expired).toBe(false);
    expect(r.remainingSeconds).toBe(0);
  });

  it('accusation persisted before deadline stays REVEAL after deadline', () => {
    expect(computePhase({ ...active, accusedAt: at(400) }, at(900)).phase).toBe('REVEAL');
  });

  it('completedAt set -> COMPLETED', () => {
    const r = computePhase(
      { ...active, accusedAt: at(100), completedAt: at(200), status: 'COMPLETED' },
      at(250),
    );
    expect(r.phase).toBe('COMPLETED');
    expect(r.expired).toBe(false);
  });

  it('persisted expiry (status EXPIRED) -> EXPIRED, expired:false', () => {
    const r = computePhase({ ...active, status: 'EXPIRED', accusedAt: at(405) }, at(500));
    expect(r.phase).toBe('EXPIRED');
    expect(r.expired).toBe(false);
    expect(r.remainingSeconds).toBe(0);
  });

  it('completed after expiry -> COMPLETED', () => {
    const r = computePhase(
      { ...active, status: 'EXPIRED', accusedAt: at(405), completedAt: at(420) },
      at(500),
    );
    expect(r.phase).toBe('COMPLETED');
  });
});

describe('assertCanAct', () => {
  const code = (fn: () => void) => {
    try {
      fn();
    } catch (e) {
      expect(e).toBeInstanceOf(ApiError);
      return (e as ApiError).code;
    }
    return null;
  };

  it('throws INVALID_PHASE for turn in ACCUSATION', () => {
    expect(code(() => assertCanAct('turn', 'ACCUSATION'))).toBe('INVALID_PHASE');
  });
  it('allows early accusation', () => {
    expect(() => assertCanAct('accuse', 'INTERROGATION')).not.toThrow();
  });
  it('turn in EXPIRED -> SESSION_EXPIRED', () => {
    expect(code(() => assertCanAct('turn', 'EXPIRED'))).toBe('SESSION_EXPIRED');
  });
  it('allows revisit in EVIDENCE_REVIEW', () => {
    expect(() => assertCanAct('turn', 'EVIDENCE_REVIEW')).not.toThrow();
  });

  const allowed: Record<string, GamePhase[]> = {
    start: ['BRIEFING', 'INTERROGATION'],
    turn: ['INTERROGATION', 'EVIDENCE_REVIEW'],
    present: ['INTERROGATION', 'EVIDENCE_REVIEW'],
    transcribe: ['INTERROGATION', 'EVIDENCE_REVIEW'],
    speak: ['INTERROGATION', 'EVIDENCE_REVIEW'],
    accuse: ['INTERROGATION', 'EVIDENCE_REVIEW', 'ACCUSATION'],
    complete: ['REVEAL', 'EXPIRED', 'COMPLETED'],
  };
  const expiredCodes = new Set(['turn', 'present', 'transcribe', 'speak', 'accuse']);
  const phases: GamePhase[] = [
    'BRIEFING',
    'INTERROGATION',
    'EVIDENCE_REVIEW',
    'ACCUSATION',
    'REVEAL',
    'COMPLETED',
    'EXPIRED',
  ];
  for (const [action, ok] of Object.entries(allowed)) {
    for (const phase of phases) {
      const want = ok.includes(phase)
        ? null
        : phase === 'EXPIRED' && expiredCodes.has(action)
          ? 'SESSION_EXPIRED'
          : 'INVALID_PHASE';
      it(`${action} in ${phase} -> ${want ?? 'ok'}`, () => {
        expect(
          code(() =>
            assertCanAct(
              action as
                'start' | 'turn' | 'present' | 'accuse' | 'complete' | 'transcribe' | 'speak',
              phase,
            ),
          ),
        ).toBe(want);
      });
    }
  }
});
