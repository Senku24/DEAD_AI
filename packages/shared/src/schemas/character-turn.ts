import { z } from 'zod';

export const EMOTIONS = ['calm', 'nervous', 'angry', 'defensive', 'sad', 'curious'] as const;
export const DELIVERIES = ['normal', 'quiet', 'measured', 'quick', 'strained'] as const;

export const CharacterTurnSchema = z
  .object({
    dialogue: z.string().min(1).max(900),
    emotion: z.enum(EMOTIONS),
    delivery: z.enum(DELIVERIES),
    assertedFactIds: z.array(z.string()).max(8),
    candidateClueIds: z.array(z.string()).max(4),
    disclosureIds: z.array(z.string()).max(4),
    memoryUpdate: z
      .object({
        learnedClaims: z.array(z.string()).max(3),
        emotionalShift: z.number().min(-1).max(1),
        currentStance: z.string().max(160),
      })
      .strict(),
  })
  .strict();
export type CharacterTurn = z.infer<typeof CharacterTurnSchema>;

/**
 * Hand-written JSON Schema for OpenAI strict structured outputs: every property is
 * required and every object sets additionalProperties:false. Length/range limits are
 * omitted because strict mode may reject them; CharacterTurnSchema stays the authority.
 */
export const characterTurnJsonSchema = {
  type: 'object',
  additionalProperties: false,
  required: [
    'dialogue',
    'emotion',
    'delivery',
    'assertedFactIds',
    'candidateClueIds',
    'disclosureIds',
    'memoryUpdate',
  ],
  properties: {
    dialogue: { type: 'string' },
    emotion: { type: 'string', enum: [...EMOTIONS] },
    delivery: { type: 'string', enum: [...DELIVERIES] },
    assertedFactIds: { type: 'array', items: { type: 'string' } },
    candidateClueIds: { type: 'array', items: { type: 'string' } },
    disclosureIds: { type: 'array', items: { type: 'string' } },
    memoryUpdate: {
      type: 'object',
      additionalProperties: false,
      required: ['learnedClaims', 'emotionalShift', 'currentStance'],
      properties: {
        learnedClaims: { type: 'array', items: { type: 'string' } },
        emotionalShift: { type: 'number' },
        currentStance: { type: 'string' },
      },
    },
  },
} as const;
