import { z } from 'zod';
import { CharacterIdSchema } from '../schemas/scenario';

export const TranscriptionResponseSchema = z.object({
  transcript: z.string(),
  transcriptToken: z.string(),
  expiresAt: z.iso.datetime(),
});
export type TranscriptionResponse = z.infer<typeof TranscriptionResponseSchema>;

export const SpeechRequestSchema = z.object({
  characterId: CharacterIdSchema,
  turnId: z.string().min(1),
});
export type SpeechRequest = z.infer<typeof SpeechRequestSchema>;

export const NarrationRequestSchema = z.object({ script: z.enum(['opening', 'reveal']) });
export type NarrationRequest = z.infer<typeof NarrationRequestSchema>;
