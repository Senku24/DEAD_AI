'use client';

import { AnimatePresence, motion } from 'motion/react';
import { useEffect } from 'react';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { cn } from '@/lib/cn';
import { useGame, type Toast } from '@/lib/game-store';

const TOAST_MS = 4500;

function ToastItem({ toast, reducedMotion }: { toast: Toast; reducedMotion: boolean }) {
  useEffect(() => {
    const timer = setTimeout(() => useGame.getState().dismissToast(toast.id), TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast.id]);

  return (
    <motion.li
      layout={!reducedMotion}
      aria-live={toast.kind === 'clue' ? 'off' : undefined}
      initial={reducedMotion ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reducedMotion ? 0 : 0.28, ease: [0.22, 0.61, 0.36, 1] }}
      className={cn(
        'pointer-events-auto flex items-start gap-3 rounded-sm border bg-ink-850 px-4 py-3 shadow-xl shadow-ink-950/80',
        toast.kind === 'clue' ? 'border-brass-500/60' : 'border-line',
      )}
    >
      <p className="flex-1 text-sm leading-snug text-bone-100">
        {toast.kind === 'clue' ? (
          <span className="mb-0.5 block font-mono text-[10px] uppercase tracking-[0.12em] text-brass-300">
            New evidence
          </span>
        ) : null}
        {toast.message}
      </p>
      <button
        type="button"
        aria-label="Dismiss"
        onClick={() => useGame.getState().dismissToast(toast.id)}
        className="-my-2 -mr-2 inline-flex size-11 shrink-0 items-center justify-center text-bone-400 hover:text-brass-300"
      >
        <svg aria-hidden="true" viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
          <path d="M5 5l10 10M15 5L5 15" />
        </svg>
      </button>
    </motion.li>
  );
}

/** Transient notices (new evidence); top on mobile so the composer stays clear. */
export function ToastStack() {
  const toasts = useGame((s) => s.toasts);
  const reducedMotion = useReducedMotion();
  return (
    <ol
      aria-live="polite"
      className="pointer-events-none fixed inset-x-4 top-16 z-30 flex flex-col gap-2 sm:inset-x-auto sm:bottom-6 sm:right-6 sm:top-auto sm:w-80 desk:right-[364px]"
    >
      <AnimatePresence initial={false}>
        {toasts.map((toast) => (
          <ToastItem key={toast.id} toast={toast} reducedMotion={reducedMotion} />
        ))}
      </AnimatePresence>
    </ol>
  );
}
