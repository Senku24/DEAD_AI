'use client';

import { MAX_VOICE_UTTERANCE_SECONDS, type CharacterId } from '@dead-air/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api-client';
import { audioEngine, type StreamHandle } from '@/lib/audio-engine';
import { useGame } from '@/lib/game-store';
import { useSettings } from '@/lib/settings-store';
import { canSpeak, voiceInputBlock, type VoiceBlock } from '@/lib/voice-availability';
import { useRecorder, type RecordedClip, type RecorderError } from './use-recorder';

export type VoiceFailure =
  | RecorderError
  | 'transcription_failed'
  | 'voice_unavailable'
  | 'tts_failed'
  | 'tts_unavailable';

export type VoicePhase = 'idle' | 'processing' | 'speaking';

/** Transcription that takes longer than this is abandoned (PRD §6.2 transcription timeout). */
export const TRANSCRIBE_TIMEOUT_MS = 25_000;

const noop = () => undefined;

interface Job {
  cancelled: boolean;
  handle: StreamHandle | null;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err: unknown) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

export interface UseVoiceTurn {
  mode: 'TEXT' | 'VOICE';
  block: VoiceBlock | null;
  turnsRemaining: number | null;
  recorder: ReturnType<typeof useRecorder>;
  phase: VoicePhase;
  transcript: string | null;
  failure: VoiceFailure | null;
  noticeOpen: boolean;
  maxSeconds: number;
  requestMode: (mode: 'TEXT' | 'VOICE') => void;
  acceptNotice: () => void;
  declineNotice: () => void;
  startRecording: () => void;
  stopRecording: () => void;
  cancelRecording: () => void;
  stopSpeaking: () => void;
  editTranscript: () => void;
  dismissFailure: () => void;
}

/**
 * Orchestrates one suspect's voice loop (PRD §6.2): record → transcribe → submit the transcript as a
 * VOICE turn → speak the validated reply with captions. Every failure ends in the same place: the
 * in-world fallback line, TEXT mode, and any transcript kept in the composer (PRD §6.5).
 * Mount it keyed by suspect so a switch discards in-flight work.
 */
export function useVoiceTurn(characterId: CharacterId): UseVoiceTurn {
  const micDeviceId = useSettings((s) => s.micDeviceId);
  const voiceNoticeAccepted = useSettings((s) => s.voiceNoticeAccepted);
  const inputMode = useGame((s) => s.inputMode);
  const voice = useGame((s) => s.state?.voice);
  const block = voiceInputBlock(voice);
  const mode = block ? 'TEXT' : inputMode;

  const [phase, setPhase] = useState<VoicePhase>('idle');
  const [transcript, setTranscript] = useState<string | null>(null);
  const [failure, setFailure] = useState<VoiceFailure | null>(null);
  const [noticeOpen, setNoticeOpen] = useState(false);
  const job = useRef<Job | null>(null);

  const toText = useCallback((reason: VoiceFailure) => {
    setFailure(reason);
    setPhase('idle');
    useGame.getState().setInputMode('TEXT');
  }, []);

  const endJob = useCallback((current: Job) => {
    if (job.current === current) {
      job.current = null;
      useGame.getState().setStopVoice(noop);
    }
  }, []);

  const speak = useCallback(
    async (current: Job, turnId: string) => {
      const sessionId = useGame.getState().state?.sessionId;
      if (!sessionId) return;
      if (!canSpeak(useGame.getState().state?.voice)) {
        toText('tts_unavailable');
        return;
      }
      setPhase('speaking');
      try {
        const response = await api.speech(sessionId, characterId, turnId);
        if (current.cancelled) return;
        current.handle = audioEngine.playStream(response);
        await current.handle.ended;
      } catch {
        if (!current.cancelled) toText('tts_failed');
        return;
      }
      if (!current.cancelled) setPhase('idle');
    },
    [characterId, toText],
  );

  const handleClip = useCallback(
    async (clip: RecordedClip | null) => {
      if (!clip) return;
      const sessionId = useGame.getState().state?.sessionId;
      if (!sessionId) return;
      const current: Job = { cancelled: false, handle: null };
      job.current = current;
      useGame.getState().setStopVoice(() => {
        current.cancelled = true;
        current.handle?.stop();
        setPhase('idle');
      });
      setPhase('processing');
      setTranscript(null);
      try {
        let heard: Awaited<ReturnType<typeof api.transcribe>>;
        try {
          heard = await withTimeout(
            api.transcribe(sessionId, clip.blob, clip.mime, clip.durationMs),
            TRANSCRIBE_TIMEOUT_MS,
          );
        } catch (err) {
          if (current.cancelled) return;
          const code = typeof err === 'object' && err !== null ? (err as { code?: unknown }).code : undefined;
          toText(code === 'VOICE_UNAVAILABLE' ? 'voice_unavailable' : 'transcription_failed');
          return;
        }
        if (current.cancelled) return;
        const text = heard.transcript.trim();
        if (text === '') {
          toText('no_audio');
          return;
        }
        setTranscript(text);
        const result = await useGame
          .getState()
          .submitTurn(characterId, { text, mode: 'VOICE', transcriptToken: heard.transcriptToken });
        if (current.cancelled) return;
        if (!result) {
          // The turn failed or was blocked; the store already returned the text to the composer.
          setPhase('idle');
          if (useGame.getState().drafts[characterId] === text) {
            useGame.getState().setInputMode('TEXT');
          }
          return;
        }
        if (result.fallback) {
          setPhase('idle');
          return;
        }
        await speak(current, result.turnId);
      } finally {
        endJob(current);
      }
    },
    [characterId, endJob, speak, toText],
  );

  const recorder = useRecorder({
    maxSeconds: MAX_VOICE_UTTERANCE_SECONDS,
    deviceId: micDeviceId,
    onAutoStop: (clip) => void handleClip(clip),
  });
  const { cancel: cancelRecorder, start: startRecorder, stop: stopRecorder, error: recorderError } = recorder;

  // Recorder failures (blocked, missing, unsupported, too short) hand the player back to text.
  useEffect(() => {
    if (recorderError) useGame.getState().setInputMode('TEXT');
  }, [recorderError]);

  // Leaving this suspect (or the stage) silences and discards anything in flight.
  useEffect(
    () => () => {
      const current = job.current;
      if (current) {
        current.cancelled = true;
        current.handle?.stop();
        job.current = null;
        useGame.getState().setStopVoice(noop);
      }
    },
    [],
  );

  const requestMode = useCallback(
    (next: 'TEXT' | 'VOICE') => {
      const store = useGame.getState();
      if (next === 'TEXT') {
        cancelRecorder();
        store.setInputMode('TEXT');
        return;
      }
      if (voiceInputBlock(store.state?.voice)) return;
      cancelRecorder();
      setFailure(null);
      if (!useSettings.getState().voiceNoticeAccepted) {
        setNoticeOpen(true);
        return;
      }
      store.setInputMode('VOICE');
    },
    [cancelRecorder],
  );

  const acceptNotice = useCallback(() => {
    useSettings.getState().set({ voiceNoticeAccepted: true });
    setNoticeOpen(false);
    useGame.getState().setInputMode('VOICE');
  }, []);

  const startRecording = useCallback(() => {
    if (phase !== 'idle') return;
    useGame.getState().stopVoice();
    setFailure(null);
    setTranscript(null);
    void startRecorder();
  }, [phase, startRecorder]);

  const stopRecording = useCallback(() => {
    void stopRecorder().then(handleClip);
  }, [handleClip, stopRecorder]);

  const stopSpeaking = useCallback(() => useGame.getState().stopVoice(), []);

  const editTranscript = useCallback(() => {
    if (transcript === null) return;
    useGame.getState().setDraft(characterId, transcript);
    useGame.getState().setInputMode('TEXT');
    setTranscript(null);
    setTimeout(() => document.querySelector<HTMLTextAreaElement>('[data-composer-input]')?.focus(), 0);
  }, [characterId, transcript]);

  return {
    mode,
    block,
    turnsRemaining: voice?.turnsRemaining ?? null,
    recorder,
    phase,
    transcript,
    failure,
    noticeOpen: noticeOpen && !voiceNoticeAccepted,
    maxSeconds: MAX_VOICE_UTTERANCE_SECONDS,
    requestMode,
    acceptNotice,
    declineNotice: () => setNoticeOpen(false),
    startRecording,
    stopRecording,
    cancelRecording: cancelRecorder,
    stopSpeaking,
    editTranscript,
    dismissFailure: () => {
      setFailure(null);
      cancelRecorder();
    },
  };
}
