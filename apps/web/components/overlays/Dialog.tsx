'use client';

import { AnimatePresence, motion } from 'motion/react';
import {
  useEffect,
  useId,
  useRef,
  useSyncExternalStore,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { Eyebrow } from '@/components/ui';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { cn } from '@/lib/cn';

const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

const noopSubscribe = () => () => {};

function focusables(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) => !el.closest('[inert]'),
  );
}

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  /** Optional mono label above the title. */
  eyebrow?: string;
  children: ReactNode;
  className?: string;
  /** `center` modal (default), or `drawer`: bottom sheet below 640px, right-hand drawer above. */
  placement?: 'center' | 'drawer';
}

/**
 * Accessible modal: role=dialog + aria-modal, labelled by its title. Traps Tab, closes on Escape or
 * backdrop click, locks page scroll, and returns focus to whatever opened it.
 */
export function Dialog({
  open,
  onClose,
  title,
  eyebrow,
  children,
  className,
  placement = 'center',
}: DialogProps) {
  const isClient = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const reduced = useReducedMotion();
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const panel = panelRef.current;
    if (panel) (focusables(panel)[0] ?? panel).focus();

    // Pull focus back if it escapes (e.g. a click on page chrome behind the backdrop).
    const onFocusIn = (event: FocusEvent) => {
      const current = panelRef.current;
      if (current && event.target instanceof Node && !current.contains(event.target)) {
        (focusables(current)[0] ?? current).focus();
      }
    };
    document.addEventListener('focusin', onFocusIn);

    return () => {
      document.removeEventListener('focusin', onFocusIn);
      document.body.style.overflow = previousOverflow;
      if (trigger?.isConnected) trigger.focus();
    };
  }, [open]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      onCloseRef.current();
      return;
    }
    if (event.key !== 'Tab' || !panelRef.current) return;
    const items = focusables(panelRef.current);
    const first = items[0];
    const last = items[items.length - 1];
    if (!first || !last) {
      event.preventDefault();
      return;
    }
    const active = document.activeElement;
    if (event.shiftKey && (active === first || active === panelRef.current)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  };

  if (!isClient) return null;

  const fade = { duration: reduced ? 0 : 0.22, ease: [0.22, 0.61, 0.36, 1] as const };

  return createPortal(
    <AnimatePresence>
      {open ? (
        <motion.div
          key="dialog"
          className={cn(
            'fixed inset-0 z-40 flex items-end justify-center',
            placement === 'drawer' ? 'sm:items-stretch sm:justify-end' : 'p-4 sm:items-center',
          )}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={fade}
        >
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-ink-950/80"
            onClick={() => onCloseRef.current()}
          />
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            tabIndex={-1}
            onKeyDown={onKeyDown}
            initial={reduced ? false : { y: 8 }}
            animate={{ y: 0 }}
            exit={reduced ? undefined : { y: 8 }}
            transition={fade}
            className={cn(
              'relative flex w-full flex-col overflow-hidden border border-line bg-ink-850 shadow-2xl shadow-ink-950 outline-none',
              placement === 'drawer'
                ? 'max-h-[85dvh] rounded-t-sm pb-[env(safe-area-inset-bottom)] sm:h-full sm:pb-0 sm:max-h-none sm:max-w-sm sm:rounded-none sm:border-y-0 sm:border-r-0'
                : 'max-h-[88dvh] max-w-lg rounded-sm',
              className,
            )}
          >
            <header className="flex items-start justify-between gap-4 border-b border-line px-6 pb-4 pt-5">
              <div>
                {eyebrow ? <Eyebrow className="mb-1 text-brass-500">{eyebrow}</Eyebrow> : null}
                <h2 id={titleId} className="font-display text-3xl font-medium tracking-tight text-bone-100">
                  {title}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={() => onCloseRef.current()}
                className="-mr-2 inline-flex size-11 shrink-0 items-center justify-center rounded-sm text-bone-400 transition-colors duration-[220ms] ease-out hover:text-brass-300"
              >
                <svg aria-hidden="true" viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
                  <path d="M5 5l10 10M15 5L5 15" />
                </svg>
              </button>
            </header>
            <div className="overflow-y-auto px-6 py-5">{children}</div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}
