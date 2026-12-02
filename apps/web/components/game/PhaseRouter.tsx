'use client';

import type { GamePhase } from '@dead-air/shared';
import type { SessionEvents } from '@/hooks/use-session-events';
import { useGame } from '@/lib/game-store';
import { GameShell } from './GameShell';
import { PhaseInterstitial, type InterstitialKind } from './PhaseInterstitial';

const ACTIVE: GamePhase[] = ['INTERROGATION', 'EVIDENCE_REVIEW'];

const INTERSTITIAL: Partial<Record<GamePhase, InterstitialKind>> = {
  ACCUSATION: 'accusation',
  REVEAL: 'closed',
  COMPLETED: 'closed',
  EXPIRED: 'expired',
};

/**
 * Picks the screen from the server phase: the investigation shell while questioning is open,
 * otherwise the scene that leads on to the result route. Opening the accusation early shows the
 * accusation scene with a way back to the questioning.
 */
export function PhaseRouter({ sessionId, events }: { sessionId: string; events: SessionEvents }) {
  const phase = useGame((s) => s.state?.phase);
  const accusationOpen = useGame((s) => s.accusationOpen);
  const closeAccusation = useGame((s) => s.closeAccusation);
  if (!phase) return null;

  if (ACTIVE.includes(phase)) {
    return accusationOpen ? (
      <PhaseInterstitial kind="accusation" sessionId={sessionId} onReturn={closeAccusation} />
    ) : (
      <GameShell events={events} />
    );
  }

  const kind = INTERSTITIAL[phase];
  return kind ? <PhaseInterstitial kind={kind} sessionId={sessionId} /> : null;
}
