'use client';

import { COPY, type CharacterId } from '@dead-air/shared';
import { MessageComposer, type MessageComposerProps } from '@/components/interrogation/MessageComposer';
import { useVoiceTurn, type VoiceFailure } from '@/hooks/use-voice-turn';
import { useGame } from '@/lib/game-store';
import { ProviderFallbackToast } from '@/components/overlays/ProviderFallbackToast';
import { ModeToggle } from './ModeToggle';
import { PushToTalkButton } from './PushToTalkButton';
import { RecordingIndicator } from './RecordingIndicator';
import { TranscriptionPreview } from './TranscriptionPreview';
import { VoiceNotice } from './VoiceNotice';
import { VoicePlaybackControls } from './VoicePlaybackControls';

const DETAIL: Record<VoiceFailure, string> = {
  permission_denied: 'Microphone access is blocked in your browser settings.',
  no_device: 'No microphone was found.',
  unsupported: "This browser can't record audio.",
  no_audio: "Nothing was picked up.",
  transcription_failed: "Your question couldn't be transcribed.",
  voice_unavailable: 'Voice is not available right now.',
  tts_failed: "The reply couldn't be voiced.",
  tts_unavailable: 'Spoken replies are not available right now.',
};

export interface VoiceComposerProps
  extends Omit<MessageComposerProps, 'modeSlot' | 'voiceSlot' | 'statusSlot'> {
  characterId: CharacterId;
  speakerName: string;
}

/**
 * The composer with the voice layer plugged in (Task 28): TEXT/VOICE toggle, push-to-talk, recording
 * time, transcript with Edit, speaking controls and failure states. Mount keyed by suspect.
 */
export function VoiceComposer({ characterId, speakerName, disabled, ...composer }: VoiceComposerProps) {
  const v = useVoiceTurn(characterId);
  const pendingTurn = useGame((s) => s.pendingTurn);
  const failure = v.failure ?? v.recorder.error;
  const recorderStatus = v.recorder.status;
  const buttonStatus =
    recorderStatus === 'requesting' || recorderStatus === 'recording'
      ? recorderStatus
      : v.phase === 'processing' || recorderStatus === 'processing'
        ? 'processing'
        : 'idle';
  const providerFailure =
    failure === 'voice_unavailable' || failure === 'tts_unavailable' || failure === 'tts_failed' || failure === 'transcription_failed'
      ? failure
      : null;
  const speaking = v.phase === 'speaking';
  const voiceMode = v.mode === 'VOICE';

  const status = (
    <div className="space-y-1" aria-live="polite">
      {recorderStatus === 'recording' ? (
        <RecordingIndicator
          elapsedMs={v.recorder.elapsedMs}
          maxSeconds={v.maxSeconds}
          onCancel={v.cancelRecording}
        />
      ) : null}
      {buttonStatus === 'processing' ? (
        <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-brass-300">{COPY.voiceProcessing}</p>
      ) : null}
      {voiceMode && v.transcript !== null ? (
        <TranscriptionPreview transcript={v.transcript} onEdit={v.editTranscript} />
      ) : null}
      <VoicePlaybackControls active={speaking} speakerName={speakerName} onStop={v.stopSpeaking} />
      {failure ? (
        <div role="alert" className="flex items-start justify-between gap-2 rounded-sm border border-brass-500/40 bg-ink-850/80 pl-3">
          <p className="py-2.5 text-sm leading-6 text-bone-200">
            <span className="text-brass-300">{COPY.voiceFallback}</span> {DETAIL[failure]}
          </p>
          <button
            type="button"
            onClick={v.dismissFailure}
            aria-label="Dismiss"
            className="inline-flex size-11 shrink-0 items-center justify-center text-bone-400 transition-colors duration-[220ms] ease-out hover:text-brass-300"
          >
            <svg aria-hidden="true" viewBox="0 0 20 20" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
              <path d="M5 5l10 10M15 5L5 15" />
            </svg>
          </button>
        </div>
      ) : null}
    </div>
  );

  const modeSlot = (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <ModeToggle
        mode={v.mode}
        onChange={v.requestMode}
        voiceDisabled={v.block !== null}
        disabled={v.phase === 'processing'}
      />
      {v.block === 'turns_exhausted' ? (
        <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-bone-400">
          No voice turns left. Continue in text.
        </span>
      ) : v.block ? (
        <span className="font-mono text-[11px] tracking-[0.04em] text-bone-400">{COPY.voiceFallback}</span>
      ) : voiceMode && v.turnsRemaining !== null ? (
        <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-bone-400">
          {v.turnsRemaining} voice {v.turnsRemaining === 1 ? 'turn' : 'turns'} left
        </span>
      ) : null}
    </div>
  );

  return (
    <>
      <ProviderFallbackToast failure={providerFailure} />
      <MessageComposer
        {...composer}
        disabled={disabled || buttonStatus === 'processing' || pendingTurn !== null}
        statusSlot={status}
        modeSlot={modeSlot}
        voiceSlot={
          voiceMode ? (
            <PushToTalkButton
              status={buttonStatus}
              disabled={disabled}
              onStart={v.startRecording}
              onStop={v.stopRecording}
            />
          ) : null
        }
      />
      <VoiceNotice open={v.noticeOpen} onAccept={v.acceptNotice} onDecline={v.declineNotice} />
    </>
  );
}
