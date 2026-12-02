import { cn } from '@/lib/cn';

export type InputMode = 'TEXT' | 'VOICE';

const OPTIONS: Array<{ mode: InputMode; label: string }> = [
  { mode: 'TEXT', label: 'TEXT' },
  { mode: 'VOICE', label: 'VOICE' },
];

interface ModeToggleProps {
  mode: InputMode;
  onChange: (mode: InputMode) => void;
  /** Voice cannot be chosen (provider unavailable or no voice turns left). Text always works. */
  voiceDisabled?: boolean;
  disabled?: boolean;
}

/** TEXT / VOICE switch beside the composer (PRD §6.2: text mode is available at all times). */
export function ModeToggle({ mode, onChange, voiceDisabled = false, disabled = false }: ModeToggleProps) {
  return (
    <div role="group" aria-label="Question mode" className="inline-flex rounded-sm border border-line">
      {OPTIONS.map(({ mode: value, label }) => {
        const active = mode === value;
        return (
          <button
            key={value}
            type="button"
            aria-pressed={active}
            disabled={disabled || (value === 'VOICE' && voiceDisabled)}
            onClick={() => onChange(value)}
            className={cn(
              'min-h-11 min-w-16 px-3 font-mono text-[11px] uppercase tracking-[0.12em] transition-colors duration-[220ms] ease-out disabled:cursor-not-allowed disabled:opacity-40',
              active ? 'bg-brass-500 text-ink-950' : 'text-bone-200 hover:text-brass-300',
            )}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}
