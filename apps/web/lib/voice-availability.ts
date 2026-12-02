import type { SessionState } from '@dead-air/shared';

export type VoiceBlock = 'stt_unavailable' | 'tts_unavailable' | 'turns_exhausted';

/**
 * Why voice input can't be used right now, from the server's `state.voice` (PRD §6.5, §12.3).
 * Null means push-to-talk is allowed. A missing TTS only blocks speech playback, not input, so it is
 * reported separately by `ttsAvailable`.
 */
export function voiceInputBlock(voice: SessionState['voice'] | undefined): VoiceBlock | null {
  if (!voice || !voice.enabled || !voice.sttAvailable) return 'stt_unavailable';
  if (voice.turnsRemaining <= 0) return 'turns_exhausted';
  return null;
}

export function canSpeak(voice: SessionState['voice'] | undefined): boolean {
  return Boolean(voice?.enabled && voice.ttsAvailable);
}
