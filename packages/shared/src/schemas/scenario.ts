import { z } from 'zod';
import { CHARACTER_IDS, CLUE_IDS, SCENARIO_ID, SCENARIO_VERSION } from '../constants/ids';

export const CharacterIdSchema = z.enum(CHARACTER_IDS);
export const ClueIdSchema = z.enum(CLUE_IDS);

export const FactDefinitionSchema = z.object({
  id: z.string().min(1),
  text: z.string().min(1),
  visibility: z.enum(['public', 'character_private', 'developer_only']),
  allowedCharacterIds: z.array(CharacterIdSchema),
});
export type FactDefinition = z.infer<typeof FactDefinitionSchema>;

export const UnlockRuleSchema = z
  .object({
    type: z.enum([
      'topic_match',
      'question_intent',
      'presented_clue',
      'fact_known',
      'phase_elapsed',
    ]),
    characterId: CharacterIdSchema.optional(),
    triggerIds: z.array(z.string()).optional(),
    requiredClueIds: z.array(ClueIdSchema).optional(),
    requiredFactIds: z.array(z.string()).optional(),
    minElapsedSeconds: z.number().nonnegative().optional(),
  })
  .superRefine((rule, ctx) => {
    const require = (ok: boolean, path: string, message: string) => {
      if (!ok) ctx.addIssue({ code: 'custom', path: [path], message });
    };
    switch (rule.type) {
      case 'topic_match':
      case 'question_intent':
        require(rule.characterId !== undefined, 'characterId', `${rule.type} requires characterId`);
        require((rule.triggerIds?.length ?? 0) >
          0, 'triggerIds', `${rule.type} requires triggerIds`);
        break;
      case 'presented_clue':
        require(rule.characterId !==
          undefined, 'characterId', 'presented_clue requires characterId');
        require((rule.requiredClueIds?.length ?? 0) >
          0, 'requiredClueIds', 'presented_clue requires requiredClueIds');
        break;
      case 'fact_known':
        require((rule.requiredFactIds?.length ?? 0) >
          0, 'requiredFactIds', 'fact_known requires requiredFactIds');
        break;
      case 'phase_elapsed':
        require(rule.minElapsedSeconds !==
          undefined, 'minElapsedSeconds', 'phase_elapsed requires minElapsedSeconds');
        break;
    }
  });
export type UnlockRule = z.infer<typeof UnlockRuleSchema>;

export const DisclosureRuleSchema = UnlockRuleSchema;
export type DisclosureRule = UnlockRule;

export const SecretDefinitionSchema = z.object({
  id: z.string().min(1),
  content: z.string().min(1),
  truthType: z.enum(['canonical', 'belief']),
  concealByDefault: z.boolean(),
  disclosureRules: z.array(DisclosureRuleSchema),
  postGameOnly: z.boolean().optional(),
});
export type SecretDefinition = z.infer<typeof SecretDefinitionSchema>;

export const CharacterDefinitionSchema = z.object({
  id: CharacterIdSchema,
  name: z.string().min(1),
  role: z.string().min(1),
  portrait: z.string().min(1),
  location: z.string().min(1),
  age: z.number().int().positive(),
  background: z.string().optional(),
  voice: z.object({
    providerVoice: z.string(),
    instructions: z.string(),
    speed: z.number().optional(),
  }),
  personality: z.array(z.string()),
  publicStory: z.string(),
  privateKnowledge: z.array(z.string()),
  knownFactIds: z.array(z.string()),
  unknownFactIds: z.array(z.string()),
  secrets: z.array(SecretDefinitionSchema),
  suspicions: z.array(
    z.object({
      targetId: z.string(),
      belief: z.string(),
      confidence: z.number().min(0).max(1),
    }),
  ),
  introduction: z.string(),
  fallbackLines: z.array(z.string().min(1)).min(3),
  promptVersion: z.string(),
});
export type CharacterDefinition = z.infer<typeof CharacterDefinitionSchema>;

export const ClueDefinitionSchema = z.object({
  id: ClueIdSchema,
  title: z.string().min(1),
  description: z.string().min(1),
  sourceCharacterId: CharacterIdSchema.optional(),
  significance: z.string(),
  annotation: z.string(),
  image: z.string().optional(),
  unlockRules: z.array(UnlockRuleSchema),
  alwaysAvailable: z.boolean().optional(),
});
export type ClueDefinition = z.infer<typeof ClueDefinitionSchema>;

export const TimelineEventSchema = z.object({
  id: z.string().min(1),
  time: z.string().min(1),
  label: z.string().min(1),
  publicFromStart: z.boolean(),
  revealedByClueId: ClueIdSchema.optional(),
  range: z.boolean().optional(),
});
export type TimelineEvent = z.infer<typeof TimelineEventSchema>;

export const TopicDefinitionSchema = z.object({
  id: z.string().min(1),
  /** Regex sources, matched case-insensitively. */
  patterns: z.array(z.string().min(1)),
});
export type TopicDefinition = z.infer<typeof TopicDefinitionSchema>;

export const PhaseDefinitionSchema = z.object({
  id: z.enum(['BRIEFING', 'INTERROGATION', 'EVIDENCE_REVIEW', 'ACCUSATION', 'REVEAL']),
  startSeconds: z.number().nonnegative(),
  endSeconds: z.number().nonnegative().nullable(),
});
export type PhaseDefinition = z.infer<typeof PhaseDefinitionSchema>;

export const ScenarioDefinitionSchema = z.object({
  id: z.literal(SCENARIO_ID),
  version: z.literal(SCENARIO_VERSION),
  title: z.literal('The Last Recording'),
  location: z.literal('Vesper House'),
  durationSeconds: z.number().int().positive(),
  phases: z.array(PhaseDefinitionSchema),
  publicFacts: z.array(FactDefinitionSchema),
  characters: z.array(CharacterDefinitionSchema),
  clues: z.array(ClueDefinitionSchema),
  timeline: z.array(TimelineEventSchema),
  topics: z.array(TopicDefinitionSchema),
  nudge: z.string(),
  recap: z.record(ClueIdSchema, z.string()),
  solution: z.object({
    murdererId: CharacterIdSchema,
    revealCorrect: z.array(z.string()),
    revealIncorrect: z.array(z.string()),
  }),
});
export type ScenarioDefinition = z.infer<typeof ScenarioDefinitionSchema>;
