'use client';

import { useMemo } from 'react';
import {
  audioEngine,
  type AmbienceName,
  type SfxName,
  type StreamHandle,
} from '@/lib/audio-engine';

export interface UseAudio {
  /** Call from a user gesture (e.g. "Begin investigation"). Safe to call repeatedly. */
  unlock: () => Promise<void>;
  playSfx: (name: SfxName) => void;
  startAmbience: (name: AmbienceName) => void;
  stopAmbience: () => void;
  playStream: (input: string | Response) => StreamHandle;
}

/** SSR-safe handle to the shared Web Audio engine; no AudioContext exists until `unlock()`. */
export function useAudio(): UseAudio {
  return useMemo<UseAudio>(
    () => ({
      unlock: () => audioEngine.unlock(),
      playSfx: (name) => void audioEngine.playSfx(name),
      startAmbience: (name) => void audioEngine.startAmbience(name),
      stopAmbience: () => audioEngine.stopAmbience(),
      playStream: (input) => audioEngine.playStream(input),
    }),
    [],
  );
}
