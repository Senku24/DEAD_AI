import { z } from 'zod';

export const ERROR_CODES = [
  'SESSION_NOT_FOUND',
  'SESSION_EXPIRED',
  'INVALID_PHASE',
  'RATE_LIMITED',
  'INVALID_CHARACTER',
  'INVALID_CLUE',
  'INVALID_REQUEST',
  'AI_UNAVAILABLE',
  'VOICE_UNAVAILABLE',
  'TRANSCRIPTION_FAILED',
  'SPEECH_FAILED',
  'INTERNAL_ERROR',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export const ApiErrorSchema = z.object({
  error: z.object({
    code: z.enum(ERROR_CODES),
    message: z.string(),
    requestId: z.string(),
    retryable: z.boolean(),
  }),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;
