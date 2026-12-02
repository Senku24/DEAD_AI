import { randomUUID } from 'node:crypto';
import {
  MAX_TURNS_PER_SESSION,
  MAX_TURNS_PER_WINDOW,
  TURN_RATE_WINDOW_SECONDS,
  type CharacterDefinition,
  type CharacterId,
  type CharacterTurn,
  type ClueId,
  type GamePhase,
  type PublicClue,
  type ScenarioDefinition,
  type SessionMode,
  type TurnRequest,
  type TurnResponse,
} from '@dead-air/shared';
import type { GameSession } from '../../../generated/prisma/client.js';
import type { AppDeps } from '../../app.js';
import { ApiError } from '../../middleware/errors.js';
import { createClueRepo } from '../../repositories/clue-repo.js';
import { createEventRepo } from '../../repositories/event-repo.js';
import { createMemoryRepo } from '../../repositories/memory-repo.js';
import { createMessageRepo } from '../../repositories/message-repo.js';
import { toPublicClue } from '../../scenarios/public-projection.js';
import { getScenario } from '../../scenarios/registry.js';
import { classifyTopics } from '../evidence/topic-classifier.js';
import { evaluateDisclosures, evaluateUnlocks, type RuleContext } from '../evidence/rule-engine.js';
import { computePhase } from '../game/clock.js';
import { assertCanAct } from '../game/phase.js';
import { withLock } from '../infra/lock.js';
import { rateLimit } from '../infra/rate-limiter.js';
import { verifyTranscriptToken } from '../voice/transcript-token.js';
import { buildContext, type CharacterMemoryRow } from './context-builder.js';
import { checkTurn } from './guardrail.js';
import { MemoryService } from './memory-service.js';
import { renderContext, renderSystemPrompt } from './prompt.js';

const TURN_LOCK_TTL_MS = 35_000;
const MAX_OUTPUT_TOKENS = 400;

type GenerationOutcome =
  | { kind: 'ok'; turn: CharacterTurn }
  | { kind: 'fallback'; reason: 'provider_error' | 'guardrail_failed'; detail: string[] };

export class TurnService {
  private readonly memoryService = new MemoryService();

  constructor(private readonly deps: AppDeps) {}

  async run(
    session: GameSession,
    characterId: string,
    req: TurnRequest,
    mode: SessionMode = req.mode,
  ): Promise<TurnResponse> {
    if (req.text.trim().length === 0) {
      throw new ApiError('INVALID_REQUEST', 'Turn text cannot be empty');
    }

    const scenario = getScenario(session.scenarioId, session.scenarioVersion);
    const character = scenario.characters.find((c) => c.id === characterId);
    if (!character) throw new ApiError('INVALID_CHARACTER', 'Unknown character');

    // Deadline and phase are checked at entry so an in-flight turn started before expiry finishes.
    const entryNow = this.deps.now();
    const clock = computePhase(session, entryNow);
    assertCanAct('turn', clock.phase);

    return withLock(this.deps.kv, `turn:${session.id}`, TURN_LOCK_TTL_MS, () =>
      this.runLocked({ session, scenario, character, req, mode, entryNow, phase: clock.phase, remainingSeconds: clock.remainingSeconds }),
    );
  }

  private async runLocked(input: {
    session: GameSession;
    scenario: ScenarioDefinition;
    character: CharacterDefinition;
    req: TurnRequest;
    mode: SessionMode;
    entryNow: Date;
    phase: GamePhase;
    remainingSeconds: number;
  }): Promise<TurnResponse> {
    const { session, scenario, character, req, mode, entryNow, phase, remainingSeconds } = input;
    const { config, prisma, kv, llm, bus, logger } = this.deps;

    await rateLimit(kv, `turn:${session.id}`, MAX_TURNS_PER_WINDOW, TURN_RATE_WINDOW_SECONDS);

    const messagesRepo = createMessageRepo(prisma);
    const userTurns = await messagesRepo.countUserTurns(session.id);
    if (userTurns >= MAX_TURNS_PER_SESSION) {
      throw new ApiError('RATE_LIMITED', 'Session turn limit reached');
    }

    if (mode === 'VOICE') {
      const voiceTurns = await messagesRepo.countVoiceTurns(session.id);
      if (voiceTurns >= config.voice.maxTurns) {
        throw new ApiError('RATE_LIMITED', 'Voice turn limit reached');
      }
      if (
        !req.transcriptToken ||
        !verifyTranscriptToken(
          req.transcriptToken,
          session.id,
          req.text,
          config.sessionTokenSecret,
          entryNow,
        )
      ) {
        throw new ApiError('INVALID_REQUEST', 'Invalid or expired transcript token');
      }
    }

    const discoveredRows = await createClueRepo(prisma).listDiscovered(session.id);
    const discoveredIds = discoveredRows.map((row) => row.clueId as ClueId);
    const discoveredSet = new Set<string>(discoveredIds);
    const requestedPresented = [...new Set(req.presentedClueIds ?? [])];
    for (const clueId of requestedPresented) {
      if (!discoveredSet.has(clueId)) {
        throw new ApiError('INVALID_CLUE', 'Clue has not been discovered in this session');
      }
    }

    const memory = await createMemoryRepo(prisma).getOrCreate(session.id, character.id);
    const history = await messagesRepo.listForCharacter(session.id, character.id);

    const presentedToCharacter = [
      ...new Set([...memory.presentedClueIds, ...requestedPresented]),
    ] as ClueId[];
    const newlyPresented = requestedPresented.filter(
      (id) => !memory.presentedClueIds.includes(id),
    );
    const elapsedSeconds = session.startedAt
      ? Math.max(0, (entryNow.getTime() - session.startedAt.getTime()) / 1000)
      : 0;

    const ruleCtx: RuleContext = {
      characterId: character.id,
      topics: classifyTopics(req.text, scenario.topics),
      presentedToCharacter,
      discovered: discoveredIds,
      characterFactIds: character.knownFactIds,
      elapsedSeconds,
    };

    const allowedSecretIds = evaluateDisclosures(character, ruleCtx);
    const postGameOnlyIds = new Set(
      character.secrets.filter((s) => s.postGameOnly).map((s) => s.id),
    );
    const guardrailAllowedSecrets = [
      ...new Set([...allowedSecretIds, ...memory.revealedSecretIds]),
    ].filter((id) => !postGameOnlyIds.has(id));

    const pkg = buildContext({
      scenario,
      characterId: character.id,
      memory,
      history: history.map((row) => ({
        role: row.role === 'USER' ? 'USER' : 'CHARACTER',
        content: row.content,
      })),
      presentedClueIds: presentedToCharacter,
      allowedSecretIds,
      phase,
      remainingSeconds,
    });

    const outcome = await this.generateValidatedTurn({
      system: renderSystemPrompt(pkg),
      context: renderContext(pkg),
      messages: [...pkg.recentMessages, { role: 'user', content: req.text }],
      scenario,
      character,
      presentedToCharacter,
      guardrailAllowedSecrets,
      phase,
    });

    if (outcome.kind === 'fallback') {
      logger.warn(
        { sessionId: session.id, characterId: character.id, reason: outcome.reason, detail: outcome.detail },
        'character turn fallback',
      );
      await this.persistFallback(session.id, character.id, req.text, mode, entryNow, outcome, requestedPresented as ClueId[]);
      const dialogue = pickFallback(character, memory);
      return {
        turnId: randomUUID(),
        characterId: character.id,
        dialogue,
        emotion: 'calm',
        delivery: 'measured',
        newClues: [],
        remainingSeconds,
        fallback: true,
        demo: llm.kind === 'demo',
      };
    }

    const newClueIds = evaluateUnlocks(scenario, ruleCtx);
    const charMsg = await this.persistSuccess({
      sessionId: session.id,
      characterId: character.id,
      userText: req.text,
      mode,
      entryNow,
      turn: outcome.turn,
      memory,
      newlyPresented,
      presentedWithQuestion: requestedPresented as ClueId[],
      newClueIds,
      presentedCount: presentedToCharacter.length,
    });

    const newClues: PublicClue[] = [];
    for (const clueId of newClueIds) {
      const def = scenario.clues.find((c) => c.id === clueId);
      if (!def) continue;
      const pub = toPublicClue(def, entryNow);
      newClues.push(pub);
      bus.publish(session.id, { type: 'clue.discovered', clue: pub });
    }

    return {
      turnId: charMsg.id,
      characterId: character.id,
      dialogue: outcome.turn.dialogue,
      emotion: outcome.turn.emotion,
      delivery: outcome.turn.delivery,
      newClues,
      remainingSeconds,
      fallback: false,
      demo: llm.kind === 'demo',
    };
  }

  private async generateValidatedTurn(input: {
    system: string;
    context: string;
    messages: { role: 'user' | 'assistant'; content: string }[];
    scenario: ScenarioDefinition;
    character: CharacterDefinition;
    presentedToCharacter: ClueId[];
    guardrailAllowedSecrets: string[];
    phase: GamePhase;
  }): Promise<GenerationOutcome> {
    const checkCtx = {
      scenario: input.scenario,
      character: input.character,
      presentedClueIds: input.presentedToCharacter,
      allowedSecretIds: input.guardrailAllowedSecrets,
      phase: input.phase,
    };

    let firstRaw: unknown;
    try {
      const res = await this.deps.llm.generateCharacterTurn({
        system: input.system,
        context: input.context,
        messages: input.messages,
        maxOutputTokens: MAX_OUTPUT_TOKENS,
      });
      firstRaw = res.raw;
    } catch (err) {
      return {
        kind: 'fallback',
        reason: 'provider_error',
        detail: [err instanceof Error ? err.message : String(err)],
      };
    }

    const firstCheck = checkTurn(firstRaw, checkCtx);
    if (firstCheck.ok) return { kind: 'ok', turn: firstCheck.turn };

    const repairSystem = `${input.system}\n\n## REPAIR NOTE\nYour previous response failed server validation for: ${firstCheck.reasons.join(', ')}. Fix every issue, stay strictly inside your known facts and allowed disclosures, and return valid JSON.`;
    let secondRaw: unknown;
    try {
      const repairRes = await this.deps.llm.generateCharacterTurn({
        system: repairSystem,
        context: input.context,
        messages: input.messages,
        maxOutputTokens: MAX_OUTPUT_TOKENS,
      });
      secondRaw = repairRes.raw;
    } catch (err) {
      return {
        kind: 'fallback',
        reason: 'provider_error',
        detail: [err instanceof Error ? err.message : String(err)],
      };
    }

    const secondCheck = checkTurn(secondRaw, checkCtx);
    if (secondCheck.ok) return { kind: 'ok', turn: secondCheck.turn };

    return { kind: 'fallback', reason: 'guardrail_failed', detail: secondCheck.reasons };
  }

  private async persistFallback(
    sessionId: string,
    characterId: CharacterId,
    userText: string,
    mode: SessionMode,
    entryNow: Date,
    outcome: Extract<GenerationOutcome, { kind: 'fallback' }>,
    presentedWithQuestion: ClueId[],
  ): Promise<void> {
    await this.deps.prisma.$transaction(async (tx) => {
      await createMessageRepo(tx).insert({
        sessionId,
        characterId,
        role: 'USER',
        content: userText,
        interactionMode: mode,
        metadata: presentedWithQuestion.length > 0 ? { presentedClueIds: presentedWithQuestion } : {},
        createdAt: entryNow,
      });
      await createEventRepo(tx).append(sessionId, 'turn.fallback', {
        characterId,
        reason: outcome.reason,
        detail: outcome.detail,
      });
    });
  }

  private async persistSuccess(input: {
    sessionId: string;
    characterId: CharacterId;
    userText: string;
    mode: SessionMode;
    entryNow: Date;
    turn: CharacterTurn;
    memory: CharacterMemoryRow;
    newlyPresented: ClueId[];
    /** Evidence the player attached to this question (shown with it in the transcript). */
    presentedWithQuestion: ClueId[];
    newClueIds: ClueId[];
    presentedCount: number;
  }) {
    return this.deps.prisma.$transaction(async (tx) => {
      const msgs = createMessageRepo(tx);
      await msgs.insert({
        sessionId: input.sessionId,
        characterId: input.characterId,
        role: 'USER',
        content: input.userText,
        interactionMode: input.mode,
        metadata:
          input.presentedWithQuestion.length > 0 ? { presentedClueIds: input.presentedWithQuestion } : {},
        createdAt: input.entryNow,
      });
      const charMsg = await msgs.insert({
        sessionId: input.sessionId,
        characterId: input.characterId,
        role: 'CHARACTER',
        content: input.turn.dialogue,
        interactionMode: input.mode,
        metadata: {
          emotion: input.turn.emotion,
          delivery: input.turn.delivery,
          assertedFactIds: input.turn.assertedFactIds,
        },
        createdAt: new Date(input.entryNow.getTime() + 1),
      });

      const nextMemory = this.memoryService.apply(
        input.memory,
        input.turn,
        input.newlyPresented,
        input.turn.disclosureIds,
      );
      await createMemoryRepo(tx).save(nextMemory);

      if (input.newClueIds.length > 0) {
        await createClueRepo(tx).insertMany(
          input.newClueIds.map((clueId) => ({
            sessionId: input.sessionId,
            clueId,
            discoveredAt: input.entryNow,
            sourceCharacterId: input.characterId,
            discoveryMethod: input.presentedCount > 0 ? 'presented_clue' : 'interrogation',
          })),
        );
      }

      return charMsg;
    });
  }
}

function pickFallback(character: CharacterDefinition, memory: CharacterMemoryRow): string {
  const lines = character.fallbackLines;
  return lines[memory.turnCount % lines.length] ?? lines[0] ?? 'The line is unstable.';
}
