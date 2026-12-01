import type { AppDeps } from '../app.js';
import { CleanupService } from '../services/game/cleanup-service.js';

const DEFAULT_INTERVAL_MS = 3_600_000;

/** Schedules hourly session retention and stale briefing cleanup. */
export function startCleanupJob(
  deps: Pick<AppDeps, 'prisma' | 'config' | 'logger' | 'now'>,
  intervalMs = DEFAULT_INTERVAL_MS,
): () => void {
  const service = new CleanupService({ prisma: deps.prisma, config: deps.config });
  let running = false;

  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const result = await service.run(deps.now());
      deps.logger.info(result, 'session cleanup completed');
    } catch (err) {
      deps.logger.warn({ err }, 'session cleanup failed');
    } finally {
      running = false;
    }
  };

  const timer = setInterval(() => void tick(), intervalMs);
  timer.unref?.();
  return () => clearInterval(timer);
}
