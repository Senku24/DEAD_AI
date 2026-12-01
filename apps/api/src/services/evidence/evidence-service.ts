import type { CharacterId, ClueId } from '@dead-air/shared';
import type { GameSession } from '../../../generated/prisma/client.js';
import type { AppDeps } from '../../app.js';
import { ApiError } from '../../middleware/errors.js';
import { createClueRepo } from '../../repositories/clue-repo.js';
import { createMemoryRepo } from '../../repositories/memory-repo.js';
import { getScenario } from '../../scenarios/registry.js';
import { computePhase } from '../game/clock.js';
import { assertCanAct } from '../game/phase.js';
import { withLock } from '../infra/lock.js';

const LOCK_TTL_MS = 15_000;

export interface DiscoveredClueRecord {
  clueId: ClueId;
  discoveredAt: Date;
  sourceCharacterId: CharacterId | null;
}

export class EvidenceService {
  constructor(private readonly deps: Pick<AppDeps, 'prisma' | 'kv' | 'now'>) {}

  async discovered(sessionId: string): Promise<DiscoveredClueRecord[]> {
    const rows = await createClueRepo(this.deps.prisma).listDiscovered(sessionId);
    return rows.map((row) => ({
      clueId: row.clueId as ClueId,
      discoveredAt: row.discoveredAt,
      sourceCharacterId: (row.sourceCharacterId as CharacterId | null) ?? null,
    }));
  }

  /**
   * Records that a discovered clue has been shown to `characterId` only.
   * Shares the per-session turn lock so memory updates never race with a turn.
   */
  async presentClue(
    session: GameSession,
    characterId: string,
    clueId: ClueId,
  ): Promise<{ ok: true; characterId: CharacterId; clueId: ClueId; presentedClueIds: string[] }> {
    const scenario = getScenario(session.scenarioId, session.scenarioVersion);
    const character = scenario.characters.find((c) => c.id === characterId);
    if (!character) throw new ApiError('INVALID_CHARACTER', 'Unknown character');

    const clock = computePhase(session, this.deps.now());
    assertCanAct('present', clock.phase);

    return withLock(this.deps.kv, `turn:${session.id}`, LOCK_TTL_MS, async () => {
      const discovered = await createClueRepo(this.deps.prisma).listDiscovered(session.id);
      if (!discovered.some((row) => row.clueId === clueId)) {
        throw new ApiError('INVALID_CLUE', 'Clue has not been discovered in this session');
      }
      const memoryRepo = createMemoryRepo(this.deps.prisma);
      const memory = await memoryRepo.getOrCreate(session.id, character.id);
      if (memory.presentedClueIds.includes(clueId)) {
        return {
          ok: true as const,
          characterId: character.id,
          clueId,
          presentedClueIds: memory.presentedClueIds,
        };
      }
      const saved = await memoryRepo.save({
        ...memory,
        presentedClueIds: [...memory.presentedClueIds, clueId],
      });
      return {
        ok: true as const,
        characterId: character.id,
        clueId,
        presentedClueIds: saved.presentedClueIds,
      };
    });
  }
}
