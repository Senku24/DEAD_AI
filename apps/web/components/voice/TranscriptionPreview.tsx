interface TranscriptionPreviewProps {
  transcript: string;
  /** Moves the transcript into the composer and switches to text so it can be corrected and resent. */
  onEdit: () => void;
}

/** What the player's voice was heard as, with an Edit control (PRD §6.2 fast path). */
export function TranscriptionPreview({ transcript, onEdit }: TranscriptionPreviewProps) {
  return (
    <div className="flex items-start justify-between gap-3 rounded-sm border border-line bg-ink-850/80 pl-3">
      <p className="py-2.5 text-sm leading-6 text-bone-200">
        <span className="mr-2 font-mono text-[11px] uppercase tracking-[0.12em] text-bone-400">You said</span>
        <q>{transcript}</q>
      </p>
      <button
        type="button"
        onClick={onEdit}
        className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center px-3 font-mono text-[11px] uppercase tracking-[0.12em] text-brass-300 transition-colors duration-[220ms] ease-out hover:text-brass-500"
      >
        Edit
      </button>
    </div>
  );
}
