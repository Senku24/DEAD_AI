'use client';

import { COPY } from '@dead-air/shared';
import type { ConnectionState } from '@/hooks/use-session-events';

/** In-world notice while the live line (SSE) is down, with an immediate retry. */
export function ConnectionStatus({
  state,
  onReconnect,
}: {
  state: ConnectionState;
  onReconnect: () => void;
}) {
  if (state !== 'reconnecting') return null;
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 border-b border-signal-500/40 bg-ink-850 px-4 py-2 sm:px-6"
    >
      <p className="text-sm leading-snug text-bone-200">{COPY.connectionError}</p>
      <button
        type="button"
        onClick={onReconnect}
        className="inline-flex min-h-11 items-center px-2 font-mono text-xs uppercase tracking-[0.12em] text-brass-300 underline-offset-4 transition-colors duration-[220ms] ease-out hover:underline"
      >
        Reconnect
      </button>
    </div>
  );
}
