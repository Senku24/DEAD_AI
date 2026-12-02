'use client';

import { COPY, MAX_PRESENTED_CLUES, type ClueId } from '@dead-air/shared';
import { useId } from 'react';
import { cn } from '@/lib/cn';
import { useGame } from '@/lib/game-store';

export interface PresentEvidenceButtonProps {
  clueId: ClueId;
  /** Called after the clue is attached (the drawer uses it to close and reveal the composer). */
  onPresented?: () => void;
  className?: string;
}

/** Moves keyboard focus to the interrogation composer, once any closing drawer has released focus. */
function focusComposer() {
  setTimeout(() => {
    document.querySelector<HTMLTextAreaElement>('textarea[data-composer-input]')?.focus();
  }, 0);
}

/**
 * PRESENT TO SUSPECT (PRD §7.6): attaches the clue to the composer. Only available while questioning
 * a selected suspect (INTERROGATION / EVIDENCE_REVIEW).
 */
export function PresentEvidenceButton({ clueId, onPresented, className }: PresentEvidenceButtonProps) {
  const hintId = useId();
  const phase = useGame((s) => s.state?.phase);
  const selected = useGame((s) => s.selected);
  const attached = useGame((s) => s.attachedClues);
  const characterName = useGame((s) => s.state?.characters.find((c) => c.id === s.selected)?.name);

  const questioning = phase === 'INTERROGATION' || phase === 'EVIDENCE_REVIEW';
  const already = attached.includes(clueId);
  const full = !already && attached.length >= MAX_PRESENTED_CLUES;

  let hint: string | null = null;
  if (!questioning) hint = 'Evidence can only be presented during questioning.';
  else if (!selected) hint = 'Select a suspect to present this to.';
  else if (already) hint = `Attached to your question for ${characterName ?? 'the suspect'}.`;
  else if (full) hint = `Up to ${MAX_PRESENTED_CLUES} pieces of evidence per question.`;

  const disabled = hint !== null;

  return (
    <div className={className}>
      <button
        type="button"
        disabled={disabled}
        aria-describedby={hint ? hintId : undefined}
        onClick={() => {
          useGame.getState().attachClue(clueId);
          onPresented?.();
          focusComposer();
        }}
        className={cn(
          'inline-flex min-h-11 items-center justify-center rounded-sm border px-4 font-mono text-[11px] uppercase tracking-[0.12em] transition-colors duration-[220ms] ease-out',
          disabled
            ? 'cursor-not-allowed border-line text-bone-400/70'
            : 'border-brass-500 bg-brass-500 text-ink-950 hover:bg-brass-300',
        )}
      >
        {already ? 'Attached' : COPY.evidenceAction}
      </button>
      {hint ? (
        <p id={hintId} className="mt-1 text-xs leading-snug text-bone-400">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
