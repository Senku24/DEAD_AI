import type {
  CharacterDefinition,
  CharacterId,
  ClueDefinition,
  ClueId,
  FactDefinition,
  GamePhase,
  ScenarioDefinition,
  SecretDefinition,
} from '@dead-air/shared';

/** Plain mirror of the Prisma `CharacterMemory` row, with its JSON arrays parsed. */
export interface CharacterMemoryRow {
  sessionId: string;
  characterId: string;
  turnCount: number;
  emotionalState: number;
  currentStance: string;
  recentSummary: string;
  /** Always stored as "Detective claimed: …" — never canonical facts. */
  playerClaims: string[];
  presentedClueIds: string[];
  revealedSecretIds: string[];
}

export interface ChatHistoryEntry {
  role: 'USER' | 'CHARACTER';
  content: string;
}

export interface LlmMessage {
  role: 'user' | 'assistant';
  content: string;
}

export type PromptFact = Pick<FactDefinition, 'id' | 'text'>;
export type PresentedEvidence = Pick<ClueDefinition, 'id' | 'title' | 'description'>;
export interface PromptSecret {
  id: string;
  content: string;
  truthType: SecretDefinition['truthType'];
  mayDisclose: boolean;
}

/** PRD §11.2. Holds only the selected character's own data; never the solution. */
export interface CharacterContextPackage {
  scenario: { id: string; version: string; publicContext: string };
  character: {
    id: CharacterId;
    name: string;
    role: string;
    age: number;
    location: string;
    personality: string[];
    voiceExamples: string[];
    publicStory: string;
    privateKnowledge: string[];
    knownFacts: PromptFact[];
    /** Count only: unknown facts are never named, because their ids alone would leak canon. */
    unknownFactCount: number;
    secrets: PromptSecret[];
    suspicions: CharacterDefinition['suspicions'];
    voiceDirection: string;
  };
  memory: CharacterMemoryRow;
  recentMessages: LlmMessage[];
  presentedEvidence: PresentedEvidence[];
  game: { phase: GamePhase; remainingSeconds: number; currentPlayerClaims: string[] };
}

export interface BuildContextInput {
  scenario: ScenarioDefinition;
  characterId: CharacterId;
  memory: CharacterMemoryRow;
  /** This character's own transcript only, oldest first. */
  history: ChatHistoryEntry[];
  /** Clues presented to this character (this turn and/or earlier). */
  presentedClueIds: ClueId[];
  /** Secret ids the rule engine allows this character to disclose now. */
  allowedSecretIds: string[];
  phase: GamePhase;
  remainingSeconds: number;
}

/** PRD §5.8: only the latest 8 turns (16 messages) are sent to the model. */
export const RECENT_MESSAGE_LIMIT = 16;

const VOICE_EXAMPLE = /^(Signature|Boundary) line:/;

export function toLlmMessages(history: ChatHistoryEntry[]): LlmMessage[] {
  return history.slice(-RECENT_MESSAGE_LIMIT).map((m) => ({
    role: m.role === 'USER' ? 'user' : 'assistant',
    content: m.content,
  }));
}

export function buildContext(input: BuildContextInput): CharacterContextPackage {
  const { scenario, memory } = input;
  const character = scenario.characters.find((c) => c.id === input.characterId);
  if (!character) throw new Error(`Unknown character: ${input.characterId}`);

  const known = new Set(character.knownFactIds);
  const knownFacts = scenario.publicFacts
    .filter((f) => known.has(f.id))
    .map(({ id, text }) => ({ id, text }));

  const disclosable = new Set([...input.allowedSecretIds, ...memory.revealedSecretIds]);
  const secrets = character.secrets.map((s) => ({
    id: s.id,
    content: s.content,
    truthType: s.truthType,
    // postGameOnly secrets are never disclosable during live play, whatever the caller says.
    mayDisclose: !s.postGameOnly && disclosable.has(s.id),
  }));

  const presented = new Set<string>([...memory.presentedClueIds, ...input.presentedClueIds]);
  const presentedEvidence = scenario.clues
    .filter((c) => presented.has(c.id))
    .map(({ id, title, description }) => ({ id, title, description }));

  return {
    scenario: {
      id: scenario.id,
      version: scenario.version,
      publicContext: `${scenario.title}. ${scenario.location}, cut off by a storm.`,
    },
    character: {
      id: character.id,
      name: character.name,
      role: character.role,
      age: character.age,
      location: character.location,
      personality: character.personality.filter((p) => !VOICE_EXAMPLE.test(p)),
      voiceExamples: character.personality.filter((p) => VOICE_EXAMPLE.test(p)),
      publicStory: character.publicStory,
      privateKnowledge: [...character.privateKnowledge],
      knownFacts,
      unknownFactCount: character.unknownFactIds.length,
      secrets,
      suspicions: character.suspicions.map((s) => ({ ...s })),
      voiceDirection: character.voice.instructions,
    },
    memory,
    recentMessages: toLlmMessages(input.history),
    presentedEvidence,
    game: {
      phase: input.phase,
      remainingSeconds: Math.max(0, Math.floor(input.remainingSeconds)),
      currentPlayerClaims: [...memory.playerClaims],
    },
  };
}
