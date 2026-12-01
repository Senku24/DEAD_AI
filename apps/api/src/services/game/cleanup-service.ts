import { TIMING } from '@dead-air/shared';
import type { AppConfig } from '../../config/env.js';
import type { PrismaClient } from '../../db/client.js';
import { createSessionRepo } from '../../repositories/session-repo.js';

const HOUR_MS = 3_600_000;

export interface CleanupDeps {
  prisma: PrismaClient;
  config: Pick<AppConfig, 'retentionHours'>;
}

export class CleanupService {
  constructor(private readonly deps: CleanupDeps) {}

  /** Removes sessions past retention and marks unstarted stale briefings abandoned. */
  async run(now: Date): Promise<{ deleted: number; abandoned: number }> {
    const sessions = createSessionRepo(this.deps.prisma);
    const retentionCutoff = new Date(now.getTime() - this.deps.config.retentionHours * HOUR_MS);
    const briefingCutoff = new Date(now.getTime() - TIMING.briefingAbandonSeconds * 1000);
    const deleted = await sessions.deleteOlderThan(retentionCutoff);
    const abandoned = await sessions.abandonStaleBriefings(briefingCutoff);
    return { deleted, abandoned };
  }
}
