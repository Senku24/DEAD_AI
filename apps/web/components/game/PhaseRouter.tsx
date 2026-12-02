'use client';

import type { AccusationResponse } from '@dead-air/shared';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { RevealScene } from '@/components/cinematic/RevealScene';
import type { SessionEvents } from '@/hooks/use-session-events';
import { useGame } from '@/lib/game-store';
import { AccusationScene } from './AccusationScene';
import { GameShell } from './GameShell';

/**
 * Picks the screen from the server phase: the investigation shell while questioning is open, the
 * accusation scene (also reachable early from the top bar), then the reveal. A completed case
 * belongs on the result route.
 */
export function PhaseRouter({ sessionId, events }: { sessionId: string; events: SessionEvents }) {
  const router = useRouter();
  const phase = useGame((s) => s.state?.phase);
  const characters = useGame((s) => s.state?.characters);
  const accusationOpen = useGame((s) => s.accusationOpen);
  const closeAccusation = useGame((s) => s.closeAccusation);
  const [revealed, setRevealed] = useState<AccusationResponse | null>(null);

  useEffect(() => {
    if (phase === 'COMPLETED' && !revealed) router.replace(`/case/001/result/${encodeURIComponent(sessionId)}`);
  }, [phase, revealed, router, sessionId]);

  if (!phase || !characters) return null;

  if (revealed) return <RevealScene sessionId={sessionId} initial={revealed} />;
  if (phase === 'EXPIRED') return <RevealScene sessionId={sessionId} expired />;
  if (phase === 'REVEAL') return <RevealScene sessionId={sessionId} />;
  if (phase === 'COMPLETED') return null;

  if (phase === 'ACCUSATION' || accusationOpen) {
    return (
      <AccusationScene
        sessionId={sessionId}
        characters={characters}
        onRevealed={setRevealed}
        onReturn={phase === 'ACCUSATION' ? undefined : closeAccusation}
      />
    );
  }
  return <GameShell events={events} />;
}
