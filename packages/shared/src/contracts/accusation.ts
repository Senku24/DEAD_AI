import { z } from 'zod';
import { CharacterIdSchema } from '../schemas/scenario';
import { GamePhaseSchema, PublicTimelineEntrySchema } from './sessions';

export const AccusationRequestSchema = z.object({ suspectId: CharacterIdSchema });
export type AccusationRequest = z.infer<typeof AccusationRequestSchema>;

export const CaseReportSchema = z.object({
  outcome: z.enum(['CASE_CLOSED', 'CASE_UNSOLVED']),
  selectedSuspectId: CharacterIdSchema.nullable(),
  murdererId: CharacterIdSchema,
  cluesFound: z.number().int().nonnegative(),
  cluesTotal: z.number().int().nonnegative(),
  supportingFound: z.number().int().nonnegative(),
  supportingTotal: z.number().int().nonnegative(),
  suspectsQuestioned: z.number().int().nonnegative(),
  durationSeconds: z.number().nonnegative(),
  recap: z.array(z.string()),
  timeline: z.array(PublicTimelineEntrySchema),
});
export type CaseReport = z.infer<typeof CaseReportSchema>;

export const AccusationResponseSchema = z.object({
  correct: z.boolean(),
  selectedSuspectId: CharacterIdSchema.nullable(),
  phase: GamePhaseSchema,
  result: z.enum(['CASE_CLOSED', 'CASE_UNSOLVED']),
  reveal: z.object({ sections: z.array(z.string()) }),
  report: CaseReportSchema,
});
export type AccusationResponse = z.infer<typeof AccusationResponseSchema>;
