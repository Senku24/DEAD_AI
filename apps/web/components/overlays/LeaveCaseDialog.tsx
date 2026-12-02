'use client';

import { Button } from '@/components/ui';
import { Dialog } from './Dialog';

export interface LeaveCaseDialogProps {
  open: boolean;
  onClose: () => void;
  onLeave: () => void;
}

/** Pause/leave confirmation (PRD §7.10). The case stays resumable; the clock keeps running. */
export function LeaveCaseDialog({ open, onClose, onLeave }: LeaveCaseDialogProps) {
  return (
    <Dialog open={open} onClose={onClose} title="Leave the case?" eyebrow="CASE 001">
      <p className="text-sm leading-relaxed text-bone-200">
        Your case is safe and you can resume it from the landing page. The clock does not stop while
        you are away.
      </p>
      <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onLeave} className="tracking-[0.12em]">
          LEAVE CASE
        </Button>
        <Button onClick={onClose} className="tracking-[0.12em]">
          STAY
        </Button>
      </div>
    </Dialog>
  );
}
