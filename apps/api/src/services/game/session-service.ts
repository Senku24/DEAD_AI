import {
  CharacterIdSchema,
  MAX_SESSIONS_PER_IP_PER_HOUR,
  SCENARIO_VERSION,
  TIMING,
  type ClueId,
  type CharacterId,
  type ConversationMessage,
  type CreateSessionRequest,
  type CreateSessionResponse,
  type GamePhase,
  type SessionState,
  type StartSessionResponse,
} from '@dead-air/shared';
import type { GameSession } from '../../../generated/prisma/client.js';
import type { AppDeps } from '../../app.js';
import { ApiError } from '../../middleware/errors.js';
import { createClueRepo } from '../../repositories/clue-repo.js';
import { createMessageRepo } from '../../repositories/message-repo.js';
import { createSessionRepo } from '../../repositories/session-repo.js';
import {
  publicTimeline,
  toPublicCharacter,
  toPublicClue,
} from '../../scenarios/public-projection.js';
import { getScenario } from '../../scenarios/registry.js';
import { generateToken, hashIp, hashToken } from '../infra/tokens.js';
import { computePhase } from './clock.js';
import { assertCanAct } from './phase.js';

const HOUR_MS = 3_600_000;
const NUDGE_CLUES: readonly ClueId[] = [
  'clue_medical_window',
  'clue_audio_anomaly',
  'clue_access_log',
];

type SessionDeps = Pick<AppDeps, 'prisma' | 'bus'>;

/**
 * Persists the loss-by-timeout exactly once: the conditional update only matches a session that
 * is still ACTIVE with no accusation, and the event + publish happen only if it changed a row.
 * Returns the freshly read session either way.
 */
export async function expireSession(
  deps: SessionDeps,
  session: GameSession,
  deadlineAt: Date,
): Promise<GameSession> {
  const expired = await deps.prisma.$transaction(async (tx) => {
    const changed = await createSessionRepo(tx).expire(session.id, deadlineAt);
    if (changed > 0) {
      await tx.gameEvent.create({
        data: { sessionId: session.id, type: 'session.expired', payload: {} },
      });
    }
    return changed > 0;
  });
  if (expired) deps.bus.publish(session.id, { type: 'session.expired' });
  const fresh = await createSessionRepo(deps.prisma).findById(session.id);
  if (!fresh) throw new ApiError('SESSION_NOT_FOUND');
  return fresh;
}

const PHASE_OFFSET_SECONDS: Partial<Record<GamePhase, number>> = {
  INTERROGATION: 0,
  EVIDENCE_REVIEW: TIMING.interrogationEnd,
  ACCUSATION: TIMING.evidenceReviewEnd,
};

export class SessionService {
  constructor(private readonly deps: AppDeps) {}

  private get sessions() {
    return createSessionRepo(this.deps.prisma);
  }

  /**
   * Creates a BRIEFING session. Enforces the per-IP hourly cap from `GameSession.createdAt`
   * (database, not KV) and abandons the caller's previous ACTIVE session.
   */
  async create(input: {
    ip: string;
    request: CreateSessionRequest;
    previousToken?: string | undefined;
  }): Promise<{ session: GameSession; token: string; csrf: string }> {
    const { config, now } = this.deps;
    const ipHash = hashIp(input.ip, config.sessionTokenSecret);
    const since = new Date(now().getTime() - HOUR_MS);
    const recent = await this.sessions.countCreatedSince(ipHash, since);
    if (recent >= MAX_SESSIONS_PER_IP_PER_HOUR)
      throw new ApiError('RATE_LIMITED', 'Too many sessions created, try again later');

    if (input.previousToken) {
      const previous = await this.sessions.findByTokenHash(
        hashToken(input.previousToken, config.sessionTokenSecret),
      );
      if (previous) await this.sessions.abandonActive(previous.id);
    }

    const token = generateToken();
    const session = await this.sessions.create({
      publicTokenHash: hashToken(token, config.sessionTokenSecret),
      scenarioId: input.request.scenarioId,
      scenarioVersion: SCENARIO_VERSION,
      mode: input.request.mode,
      ipHash,
      createdAt: now(),
    });
    return { session, token, csrf: generateToken() };
  }

  createResponse(session: GameSession): CreateSessionResponse {
    const scenario = getScenario(session.scenarioId, session.scenarioVersion);
    return {
      sessionId: session.id,
      scenario: { id: scenario.id, version: scenario.version, title: scenario.title },
      phase: session.phase,
      deadlineAt: session.deadlineAt ? session.deadlineAt.toISOString() : null,
      characters: scenario.characters.map(toPublicCharacter),
    };
  }

  async findByToken(token: string): Promise<GameSession | null> {
    return this.sessions.findByTokenHash(hashToken(token, this.deps.config.sessionTokenSecret));
  }

  /** Brings the stored phase in line with the clock; expires the session once past the deadline. */
  async syncPhase(session: GameSession, now: Date = this.deps.now()): Promise<GameSession> {
    const state = computePhase(session, now);
    if (state.expired) return expireSession(this.deps, session, state.deadlineAt ?? now);
    if (state.phase === session.phase) return session;

    const offset = PHASE_OFFSET_SECONDS[state.phase];
    const phaseStartedAt =
      session.startedAt && offset !== undefined
        ? new Date(session.startedAt.getTime() + offset * 1000)
        : session.phaseStartedAt;
    await this.sessions.setPhase(session.id, state.phase, phaseStartedAt, state.phaseEndsAt);
    const fresh = await this.sessions.findById(session.id);
    if (!fresh) throw new ApiError('SESSION_NOT_FOUND');
    return fresh;
  }

  /** Starts the clock. Idempotent: a second call returns the stored timestamps. */
  async start(session: GameSession): Promise<StartSessionResponse> {
    const now = this.deps.now();
    const current = computePhase(session, now);
    assertCanAct('start', current.phase);

    let latest = session;
    if (!session.startedAt) {
      const scenario = getScenario(session.scenarioId, session.scenarioVersion);
      const deadlineAt = new Date(now.getTime() + TIMING.accusationEnd * 1000);
      const phaseEndsAt = new Date(now.getTime() + TIMING.interrogationEnd * 1000);
      await this.deps.prisma.$transaction(async (tx) => {
        const changed = await createSessionRepo(tx).markStarted(session.id, {
          startedAt: now,
          phaseStartedAt: now,
          phaseEndsAt,
          deadlineAt,
        });
        if (changed === 0) return;
        await createClueRepo(tx).insertMany(
          scenario.clues
            .filter((clue) => clue.alwaysAvailable)
            .map((clue) => ({
              sessionId: session.id,
              clueId: clue.id,
              discoveredAt: now,
              sourceCharacterId: null,
              discoveryMethod: 'briefing',
            })),
        );
      });
      const fresh = await this.sessions.findById(session.id);
      if (!fresh) throw new ApiError('SESSION_NOT_FOUND');
      latest = fresh;
    }

    const state = computePhase(latest, now);
    return {
      phase: state.phase,
      serverNow: now.toISOString(),
      phaseEndsAt: state.phaseEndsAt ? state.phaseEndsAt.toISOString() : null,
      deadlineAt: state.deadlineAt ? state.deadlineAt.toISOString() : null,
    };
  }

  async getState(session: GameSession): Promise<SessionState> {
    const { config, prisma, now, stt, tts } = this.deps;
    const serverNow = now();
    const scenario = getScenario(session.scenarioId, session.scenarioVersion);
    const clock = computePhase(session, serverNow);
    const messages = createMessageRepo(prisma);

    const [discovered, interrogated, voiceTurns] = await Promise.all([
      createClueRepo(prisma).listDiscovered(session.id),
      messages.interrogatedCharacterIds(session.id),
      messages.countVoiceTurns(session.id),
    ]);

    const discoveredAt = new Map(discovered.map((row) => [row.clueId, row.discoveredAt]));
    const clues = scenario.clues
      .filter((clue) => discoveredAt.has(clue.id))
      .map((clue) => toPublicClue(clue, discoveredAt.get(clue.id) ?? null));
    const discoveredIds = scenario.clues.map((c) => c.id).filter((id) => discoveredAt.has(id));

    const characterIds = scenario.characters.map((c) => c.id);
    const sources = new Set(discovered.map((row) => row.sourceCharacterId));
    const talked = new Set(interrogated);

    const sttAvailable = stt !== null && config.flags.voice;
    const ttsAvailable = tts !== null && config.flags.voice;
    const nudge =
      clock.phase === 'EVIDENCE_REVIEW' && NUDGE_CLUES.some((id) => !discoveredAt.has(id))
        ? scenario.nudge
        : null;

    return {
      sessionId: session.id,
      status: session.status,
      phase: clock.phase,
      mode: session.mode,
      serverNow: serverNow.toISOString(),
      startedAt: session.startedAt ? session.startedAt.toISOString() : null,
      phaseEndsAt: clock.phaseEndsAt ? clock.phaseEndsAt.toISOString() : null,
      deadlineAt: clock.deadlineAt ? clock.deadlineAt.toISOString() : null,
      remainingSeconds: clock.remainingSeconds,
      characters: scenario.characters.map(toPublicCharacter),
      clues,
      timeline: publicTimeline(scenario, discoveredIds),
      interrogatedCharacterIds: characterIds.filter((id) => talked.has(id)),
      evidenceSourceCharacterIds: characterIds.filter((id: CharacterId) => sources.has(id)),
      nudge,
      accusation: session.accusedAt ? { suspectId: asCharacterId(session.accusedSuspectId) } : null,
      demoMode: config.flags.demoMode,
      voice: {
        enabled: config.flags.voice,
        sttAvailable,
        ttsAvailable,
        narratorAvailable: ttsAvailable && config.tts.voiceIds.narrator !== null,
        turnsRemaining: Math.max(0, config.voice.maxTurns - voiceTurns),
      },
    };
  }

  async listMessages(session: GameSession, characterId: string): Promise<ConversationMessage[]> {
    const scenario = getScenario(session.scenarioId, session.scenarioVersion);
    const character = scenario.characters.find((c) => c.id === characterId);
    if (!character) throw new ApiError('INVALID_CHARACTER', 'Unknown character');
    const rows = await createMessageRepo(this.deps.prisma).listForCharacter(
      session.id,
      character.id,
    );
    return rows.map((row) => ({
      id: row.id,
      role: row.role === 'USER' ? 'USER' : 'CHARACTER',
      content: row.content,
      createdAt: row.createdAt.toISOString(),
      mode: row.interactionMode,
    }));
  }

  async delete(session: GameSession): Promise<void> {
    await this.sessions.delete(session.id);
  }
}

function asCharacterId(id: string | null): CharacterId | null {
  const parsed = CharacterIdSchema.safeParse(id);
  return parsed.success ? parsed.data : null;
}
