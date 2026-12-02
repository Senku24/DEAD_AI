interface VoicePlaybackControlsProps {
  /** Speech is being fetched or is playing. */
  active: boolean;
  speakerName: string;
  onStop: () => void;
}

/** Speaking state with an immediate Stop (PRD §6.2). Captions are the dialogue already in the transcript. */
export function VoicePlaybackControls({ active, speakerName, onStop }: VoicePlaybackControlsProps) {
  if (!active) return null;
  return (
    <div className="flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.12em]" role="status">
      <span aria-hidden="true" className="size-2 rounded-full bg-brass-500 motion-safe:animate-pulse" />
      <span className="text-bone-200">{speakerName} speaking</span>
      <button
        type="button"
        onClick={onStop}
        className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-sm border border-line px-3 text-bone-100 transition-colors duration-[220ms] ease-out hover:border-brass-500 hover:text-brass-300"
      >
        Stop
      </button>
    </div>
  );
}
