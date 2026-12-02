'use client';

import { Dialog } from '@/components/overlays/Dialog';
import { Button } from '@/components/ui';

interface VoiceNoticeProps {
  open: boolean;
  onAccept: () => void;
  onDecline: () => void;
}

/** One-time privacy notice before first voice use (PRD §12.2, §6.2 AI-voice disclosure). */
export function VoiceNotice({ open, onAccept, onDecline }: VoiceNoticeProps) {
  return (
    <Dialog open={open} onClose={onDecline} title="Before you speak" eyebrow="VOICE MODE">
      <div className="space-y-3 text-[15px] leading-relaxed text-bone-200">
        <p>
          Your microphone audio is sent to the configured speech provider to be transcribed. It is not
          stored; only the transcript is kept for this case.
        </p>
        <p>Character voices are AI-generated. Text mode stays available at all times.</p>
      </div>
      <div className="mt-6 flex flex-wrap justify-end gap-3">
        <Button variant="ghost" onClick={onDecline}>
          Stay in text
        </Button>
        <Button onClick={onAccept}>Use voice</Button>
      </div>
    </Dialog>
  );
}
