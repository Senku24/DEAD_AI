import { COPY } from '@dead-air/shared';

const clock = (ms: number) => {
  const total = Math.floor(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
};

interface RecordingIndicatorProps {
  elapsedMs: number;
  maxSeconds: number;
  onCancel: () => void;
}

/** Elapsed recording time with a cancel action (PRD §6.2). The label is announced by the mic button. */
export function RecordingIndicator({ elapsedMs, maxSeconds, onCancel }: RecordingIndicatorProps) {
  const nearLimit = elapsedMs >= (maxSeconds - 5) * 1000;
  return (
    <div className="flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.12em]">
      <span aria-hidden="true" className="size-2 rounded-full bg-signal-500 motion-safe:animate-pulse" />
      <span className="text-signal-300">{COPY.voiceListening}</span>
      <span className={nearLimit ? 'text-signal-300' : 'text-bone-200'} aria-label={`${Math.floor(elapsedMs / 1000)} of ${maxSeconds} seconds`}>
        {clock(elapsedMs)} / {clock(maxSeconds * 1000)}
      </span>
      <button
        type="button"
        onClick={onCancel}
        className="inline-flex min-h-11 min-w-11 items-center justify-center px-2 text-bone-400 transition-colors duration-[220ms] ease-out hover:text-brass-300"
      >
        Cancel
      </button>
    </div>
  );
}
