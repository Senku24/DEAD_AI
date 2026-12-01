import { loadConfig } from './config/env.js';
import { createPrisma } from './db/client.js';
import { createApp, type AppDeps } from './app.js';
import { createLogger } from './logger.js';
import { createLlmProvider } from './providers/llm/index.js';
import { validateAllScenarios } from './scenarios/registry.js';
import { EventBus } from './services/infra/event-bus.js';
import { createKv } from './services/infra/kv.js';

/** Task 18 attaches the hourly session cleanup here. */
function startBackgroundJobs(deps: AppDeps): void {
  deps.logger.debug('no background jobs registered');
}

const config = loadConfig(process.env);
const logger = createLogger(config.logLevel);

validateAllScenarios();

const deps: AppDeps = {
  config,
  prisma: createPrisma(config.databaseUrl),
  kv: createKv(config.redisUrl, { onFallback: (message) => logger.warn(message) }),
  llm: createLlmProvider(config),
  stt: null,
  tts: null,
  bus: new EventBus(),
  logger,
  now: () => new Date(),
};

const app = createApp(deps);
startBackgroundJobs(deps);

Bun.serve({ port: config.port, fetch: app.fetch, idleTimeout: 255 });
logger.info({ port: config.port }, 'dead-air api listening');
