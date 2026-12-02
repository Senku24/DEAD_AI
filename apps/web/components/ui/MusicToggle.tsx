'use client';

import { cn } from '@/lib/cn';
import { useSettings } from '@/lib/settings-store';

/** Mutes / unmutes the background music (ambience bus). Effects and voices are unaffected. */
export function MusicToggle({ className }: { className?: string }) {
  const muted = useSettings((s) => s.musicMuted);
  const set = useSettings((s) => s.set);
  return (
    <button
      type="button"
      onClick={() => set({ musicMuted: !muted })}
      aria-pressed={muted}
      aria-label={muted ? 'Unmute background music' : 'Mute background music'}
      title={muted ? 'Unmute background music' : 'Mute background music'}
      className={cn(
        'inline-flex size-11 items-center justify-center rounded-sm transition-colors duration-[220ms] ease-out hover:text-brass-300',
        muted ? 'text-bone-400' : 'text-bone-200',
        className,
      )}
    >
      <svg aria-hidden="true" viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 8v4h3l4 3.5v-11L6 8H3Z" />
        {muted ? (
          <path d="M13 8l4 4M17 8l-4 4" />
        ) : (
          <path d="M13 7.5a3.5 3.5 0 0 1 0 5M15 5.5a6.5 6.5 0 0 1 0 9" />
        )}
      </svg>
    </button>
  );
}
