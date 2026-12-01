import {
  CHARACTER_IDS,
  CharacterIdSchema,
  type AccusationResponse,
  type CaseReport,
  type CharacterId,
  type ClueId,
  type ConversationMessage,
  type ScenarioDefinition,
} from '@dead-air/shared';
import type { GameSession } from '../../../generated/prisma/client.js';
import type { AppDeps } from '../../app.js';
import { ApiError } from '../../middleware/errors.js';
import { createClueRepo } from '../../repositories/clue-repo.js';
import { createEventRepo } from '../../repositories/event-repo.js';
import { createMessageRepo } from '../../repositories/message-repo.js';
import { createSessionRepo } from '../../repositories/session-repo.js';
import { getScenario } from '../../scenarios/registry.js';
import { computePhase } from './clock.js';
import { assertCanAct } from './phase.js';
import { buildReport, revealSections } from './scoring.js';

export type AccusationDeps = Pick<AppDeps, 'prisma' | 'bus' | 'now'>;

const asCharacterId = (id: string | null): CharacterId | null => {
  const parsed = CharacterIdSchema.safeParse(id);
  return parsed.success ? parsed.data : null;
};

export class AccusationService {
  constructor(private readonly deps: AccusationDeps) {}

  /**
   * Idempotently records an accusation (`suspectId !== null`) or timeout loss (`suspectId === null`).
   * Concurrent calls race on `updateMany where accusedAt null, status ACTIVE`; both re-read and
   * return the exact same stored result.
   */
  async accuse(session: GameSession, suspectId: CharacterId | null): Promise<AccusationResponse> {
    const now = this.deps.now();
    const scenario = getScenario(session.scenarioId, session.scenarioVersion);

    if (suspectId !== null && !scenario.characters.some((c) => c.id === suspectId)) {
      throw new ApiError('INVALID_CHARACTER', 'Unknown suspect');
    }

    if (session.accusedAt === null) {
      const clock = computePhase(session, now);
      const isTimeout = suspectId === null || clock.expired;

      if (!isTimeout) {
        assertCanAct('accuse', clock.phase);
      }

      const effectiveSuspect = isTimeout ? null : suspectId;
      const effectiveAt = isTimeout ? (clock.deadlineAt ?? now) : now;
      const isCorrect = effectiveSuspect === scenario.solution.murdererId;

      const changed = await this.deps.prisma.$transaction(async (tx) => {
        const count = await createSessionRepo(tx).recordAccusation(session.id, {
          accusedSuspectId: effectiveSuspect,
          isCorrect,
          accusedAt: effectiveAt,
          phase: isTimeout ? 'EXPIRED' : 'REVEAL',
          status: isTimeout ? 'EXPIRED' : 'ACTIVE',
        });
        if (count > 0) {
          await createEventRepo(tx).append(
            session.id,
            isTimeout ? 'session.expired' : 'accusation.submitted',
            isTimeout ? {} : { suspectId: effectiveSuspect, correct: isCorrect },
          );
        }
        return count > 0;
      });

      if (changed) {
        this.deps.bus.publish(
          session.id,
          isTimeout ? { type: 'session.expired' } : { type: 'phase.changed', phase: 'REVEAL' },
        );
      }
    }

    const fresh = await createSessionRepo(this.deps.prisma).findById(session.id);
    if (!fresh) throw new ApiError('SESSION_NOT_FOUND');
    return this.buildAccusationResponse(fresh, scenario, now);
  }

  async getReveal(session: GameSession): Promise<AccusationResponse> {
    if (!session.accusedAt) {
      throw new ApiError('INVALID_PHASE', 'Reveal is not available before accusation or expiry');
    }
    const scenario = getScenario(session.scenarioId, session.scenarioVersion);
    return this.buildAccusationResponse(session, scenario, this.deps.now());
  }

  async complete(session: GameSession): Promise<CaseReport> {
    const now = this.deps.now();
    const clock = computePhase(session, now);
    assertCanAct('complete', clock.phase);

    if (!session.completedAt) {
      await this.deps.prisma.$transaction(async (tx) => {
        const count = await createSessionRepo(tx).markCompleted(session.id, now);
        if (count > 0) {
          await createEventRepo(tx).append(session.id, 'session.completed', {});
        }
      });
    }

    const fresh = await createSessionRepo(this.deps.prisma).findById(session.id);
    if (!fresh) throw new ApiError('SESSION_NOT_FOUND');
    const scenario = getScenario(fresh.scenarioId, fresh.scenarioVersion);
    return this.buildSessionReport(fresh, scenario, now);
  }

  async transcripts(session: GameSession): Promise<Record<CharacterId, ConversationMessage[]>> {
    const clock = computePhase(session, this.deps.now());
    const allowed = clock.phase === 'REVEAL' || clock.phase === 'COMPLETED' || clock.phase === 'EXPIRED';
    if (!allowed || !session.accusedAt) {
      throw new ApiError('INVALID_PHASE', 'Transcripts are only available after accusation or expiry');
    }

    const grouped = Object.fromEntries(
      CHARACTER_IDS.map((id) => [id, [] as ConversationMessage[]]),
    ) as Record<CharacterId, ConversationMessage[]>;

    const rows = await createMessageRepo(this.deps.prisma).listAllForSession(session.id);
    for (const row of rows) {
      const cid = asCharacterId(row.characterId);
      if (!cid) continue;
      grouped[cid].push({
        id: row.id,
        role: row.role === 'USER' ? 'USER' : 'CHARACTER',
        content: row.content,
        createdAt: row.createdAt.toISOString(),
        mode: row.interactionMode,
      });
    }
    return grouped;
  }

  private async buildSessionReport(
    session: GameSession,
    scenario: ScenarioDefinition,
    now: Date,
  ): Promise<CaseReport> {
    const [discoveredRows, questioned] = await Promise.all([
      createClueRepo(this.deps.prisma).listDiscovered(session.id),
      createMessageRepo(this.deps.prisma).interrogatedCharacterIds(session.id),
    ]);
    return buildReport({
      scenario,
      selectedSuspectId: asCharacterId(session.accusedSuspectId),
      discovered: discoveredRows.map((row) => row.clueId as ClueId),
      questioned: questioned.map(asCharacterId).filter((id): id is CharacterId => id !== null),
      startedAt: session.startedAt ?? session.createdAt,
      endedAt: session.accusedAt ?? now,
    });
  }

  private async buildAccusationResponse(
    session: GameSession,
    scenario: ScenarioDefinition,
    now: Date,
  ): Promise<AccusationResponse> {
    const report = await this.buildSessionReport(session, scenario, now);
    const correct = session.isCorrect === true;
    const phase = computePhase(session, now).phase;
    return {
      correct,
      selectedSuspectId: report.selectedSuspectId,
      phase,
      result: correct ? 'CASE_CLOSED' : 'CASE_UNSOLVED',
      reveal: { sections: revealSections(scenario, correct) },
      report,
    };
  }
}
