import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { safeStorage } from './safe-storage';

export interface SettingsValues {
  /** Volume buses, 0..1. Sound is on by default but low (PRD §6.4). */
  master: number;
  ambience: number;
  effects: number;
  voice: number;
  /** Background music / ambience muted from the top-corner toggle (keeps the ambience level). */
  musicMuted: boolean;
  narration: 'read' | 'listen';
  reducedMotion: boolean;
  textSize: 'standard' | 'large';
  micDeviceId: string | null;
  voiceNoticeAccepted: boolean;
}

export interface SettingsState extends SettingsValues {
  set: (patch: Partial<SettingsValues>) => void;
  reset: () => void;
}

export const DEFAULT_SETTINGS: SettingsValues = {
  master: 0.6,
  ambience: 0.4,
  effects: 0.7,
  voice: 0.9,
  musicMuted: false,
  narration: 'read',
  reducedMotion: false,
  textSize: 'standard',
  micDeviceId: null,
  voiceNoticeAccepted: false,
};

const clamp01 = (n: number) => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0);

function normalize(patch: Partial<SettingsValues>): Partial<SettingsValues> {
  const next = { ...patch };
  for (const key of ['master', 'ambience', 'effects', 'voice'] as const) {
    const value = next[key];
    if (value !== undefined) next[key] = clamp01(value);
  }
  return next;
}

/** Keeps only well-typed persisted fields so corrupt or stale storage can't poison state. */
function sanitize(raw: unknown): Partial<SettingsValues> {
  if (typeof raw !== 'object' || raw === null) return {};
  const r = raw as Record<string, unknown>;
  const out: Partial<SettingsValues> = {};
  for (const key of ['master', 'ambience', 'effects', 'voice'] as const) {
    if (typeof r[key] === 'number') out[key] = r[key];
  }
  if (typeof r.musicMuted === 'boolean') out.musicMuted = r.musicMuted;
  if (r.narration === 'read' || r.narration === 'listen') out.narration = r.narration;
  if (typeof r.reducedMotion === 'boolean') out.reducedMotion = r.reducedMotion;
  if (r.textSize === 'standard' || r.textSize === 'large') out.textSize = r.textSize;
  if (typeof r.micDeviceId === 'string' || r.micDeviceId === null) out.micDeviceId = r.micDeviceId;
  if (typeof r.voiceNoticeAccepted === 'boolean') out.voiceNoticeAccepted = r.voiceNoticeAccepted;
  return normalize(out);
}

export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
      ...DEFAULT_SETTINGS,
      set: (patch) => set(normalize(patch)),
      reset: () => set({ ...DEFAULT_SETTINGS }),
    }),
    {
      name: 'dead-air:settings',
      version: 1,
      storage: createJSONStorage(() => safeStorage),
      merge: (persisted, current) => ({
        ...current,
        ...sanitize(persisted),
      }),
      partialize: (s): SettingsValues => ({
        master: s.master,
        ambience: s.ambience,
        effects: s.effects,
        voice: s.voice,
        musicMuted: s.musicMuted,
        narration: s.narration,
        reducedMotion: s.reducedMotion,
        textSize: s.textSize,
        micDeviceId: s.micDeviceId,
        voiceNoticeAccepted: s.voiceNoticeAccepted,
      }),
    },
  ),
);
