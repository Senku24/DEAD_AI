import { z } from 'zod';
import { MAX_INPUT_CHARS, MAX_PRESENTED_CLUES } from '../constants/limits';
import { CharacterIdSchema, ClueIdSchema } from '../schemas/ids';
import { DELIVERIES, EMOTIONS } from '../schemas/character-turn';
import { PublicClueSchema, SessionModeSchema } from './sessions';

export const ConversationMessageSchema = z.object({
  id: z.string(),
  role: z.enum(['USER', 'CHARACTER']),
  content: z.string(),
  createdAt: z.iso.datetime(),
  mode: SessionModeSchema,
  /** USER only: evidence presented with this question. */
  presentedClueIds: z.array(ClueIdSchema).optional(),
});
export type ConversationMessage = z.infer<typeof ConversationMessageSchema>;

export const TurnRequestSchema = z.object({
  text: z.string().min(1).max(MAX_INPUT_CHARS),
  mode: SessionModeSchema,
  presentedClueIds: z.array(ClueIdSchema).max(MAX_PRESENTED_CLUES).optional(),
  transcriptToken: z.string().optional(),
});
export type TurnRequest = z.infer<typeof TurnRequestSchema>;

export const TurnResponseSchema = z.object({
  turnId: z.string(),
  characterId: CharacterIdSchema,
  dialogue: z.string(),
  emotion: z.enum(EMOTIONS),
  delivery: z.enum(DELIVERIES),
  newClues: z.array(PublicClueSchema),
  remainingSeconds: z.number(),
  fallback: z.boolean(),
  demo: z.boolean(),
});
export type TurnResponse = z.infer<typeof TurnResponseSchema>;

export const PresentClueRequestSchema = z.object({ clueId: ClueIdSchema });
export type PresentClueRequest = z.infer<typeof PresentClueRequestSchema>;

export const PresentClueResponseSchema = z.object({
  ok: z.literal(true),
  characterId: CharacterIdSchema,
  clueId: ClueIdSchema,
  presentedClueIds: z.array(z.string()),
});
export type PresentClueResponse = z.infer<typeof PresentClueResponseSchema>;
