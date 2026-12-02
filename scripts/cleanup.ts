import { loadConfig } from '../apps/api/src/config/env.js';
import { createPrisma } from '../apps/api/src/db/client.js';
import { createLogger } from '../apps/api/src/logger.js';
import { CleanupService } from '../apps/api/src/services/game/cleanup-service.js';

async function main(): Promise<void> {
  const config = loadConfig(process.env);
  const logger = createLogger(config.logLevel);
  const prisma = createPrisma(config.databaseUrl);
  try {
    const result = await new CleanupService({ prisma, config }).run(new Date());
    logger.info(result, 'cleanup job finished');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err: unknown) => {
  console.error('cleanup job failed', err);
  process.exit(1);
});
