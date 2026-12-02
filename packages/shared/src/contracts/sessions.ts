import { z } from 'zod';
import { GAME_PHASES, SCENARIO_ID } from '../constants/ids';
import { CharacterIdSchema, ClueIdSchema } from '../schemas/scenario';

export const SESSION_STATUSES = ['ACTIVE', 'COMPLETED', 'EXPIRED', 'ABANDONED'] as const;
export const SessionStatusSchema = z.enum(SESSION_STATUSES);
export type SessionStatus = z.infer<typeof SessionStatusSchema>;

export const SessionModeSchema = z.enum(['TEXT', 'VOICE']);
export type SessionMode = z.infer<typeof SessionModeSchema>;
export const GamePhaseSchema = z.enum(GAME_PHASES);
const isoDate = z.iso.datetime();

export const PublicCharacterSchema = z.object({
  id: CharacterIdSchema,
  name: z.string(),
  role: z.string(),
  portrait: z.string(),
  location: z.string(),
  introduction: z.string(),
});
export type PublicCharacter = z.infer<typeof PublicCharacterSchema>;

export const CreateSessionRequestSchema = z.object({
  scenarioId: z.literal(SCENARIO_ID),
  mode: SessionModeSchema,
  locale: z.string().min(2).max(10),
});
export type CreateSessionRequest = z.infer<typeof CreateSessionRequestSchema>;

export const CreateSessionResponseSchema = z.object({
  sessionId: z.string(),
  scenario: z.object({ id: z.string(), version: z.string(), title: z.string() }),
  phase: GamePhaseSchema,
  deadlineAt: isoDate.nullable(),
  characters: z.array(PublicCharacterSchema),
});
export type CreateSessionResponse = z.infer<typeof CreateSessionResponseSchema>;

export const StartSessionResponseSchema = z.object({
  phase: GamePhaseSchema,
  serverNow: isoDate,
  phaseEndsAt: isoDate.nullable(),
  deadlineAt: isoDate.nullable(),
});
export type StartSessionResponse = z.infer<typeof StartSessionResponseSchema>;

export const PublicClueSchema = z.object({
  id: ClueIdSchema,
  title: z.string(),
  description: z.string(),
  sourceCharacterId: CharacterIdSchema.nullable(),
  annotation: z.string(),
  image: z.string().nullable(),
  alwaysAvailable: z.boolean(),
  discoveredAt: isoDate.nullable(),
});
export type PublicClue = z.infer<typeof PublicClueSchema>;

export const PublicTimelineEntrySchema = z.object({
  id: z.string(),
  time: z.string(),
  label: z.string(),
  range: z.boolean(),
});
export type PublicTimelineEntry = z.infer<typeof PublicTimelineEntrySchema>;

export const SessionStateSchema = z.object({
  sessionId: z.string(),
  status: SessionStatusSchema,
  phase: GamePhaseSchema,
  mode: SessionModeSchema,
  serverNow: isoDate,
  startedAt: isoDate.nullable(),
  phaseEndsAt: isoDate.nullable(),
  deadlineAt: isoDate.nullable(),
  remainingSeconds: z.number().nullable(),
  characters: z.array(PublicCharacterSchema),
  clues: z.array(PublicClueSchema),
  timeline: z.array(PublicTimelineEntrySchema),
  interrogatedCharacterIds: z.array(CharacterIdSchema),
  evidenceSourceCharacterIds: z.array(CharacterIdSchema),
  nudge: z.string().nullable(),
  accusation: z.object({ suspectId: CharacterIdSchema.nullable() }).nullable(),
  demoMode: z.boolean(),
  voice: z.object({
    enabled: z.boolean(),
    sttAvailable: z.boolean(),
    ttsAvailable: z.boolean(),
    narratorAvailable: z.boolean(),
    turnsRemaining: z.number().int().nonnegative(),
  }),
});
export type SessionState = z.infer<typeof SessionStateSchema>;

export const CurrentSessionResponseSchema = z.object({
  sessionId: z.string(),
  phase: GamePhaseSchema,
});
export type CurrentSessionResponse = z.infer<typeof CurrentSessionResponseSchema>;
