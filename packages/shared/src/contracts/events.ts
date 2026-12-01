import { z } from 'zod';
import { GamePhaseSchema, PublicClueSchema } from './sessions';

const isoDate = z.iso.datetime();

export const SessionEventSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('session.clock'),
    serverNow: isoDate,
    phase: GamePhaseSchema,
    phaseEndsAt: isoDate.nullable(),
    deadlineAt: isoDate.nullable(),
    remainingSeconds: z.number(),
  }),
  z.object({ type: z.literal('phase.changed'), phase: GamePhaseSchema }),
  z.object({ type: z.literal('clue.discovered'), clue: PublicClueSchema }),
  z.object({ type: z.literal('session.expired') }),
]);
export type SessionEvent = z.infer<typeof SessionEventSchema>;
