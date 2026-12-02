import { getConnInfo } from 'hono/bun';
import { loadConfig } from './config/env.js';
import { createPrisma } from './db/client.js';
import { createApp, type AppDeps } from './app.js';
import { createLogger } from './logger.js';
import { createLlmProvider } from './providers/llm/index.js';
import { OpenAiTranscriptionProvider } from './providers/speech-to-text/openai-transcription.js';
import { ElevenLabsTtsProvider } from './providers/text-to-speech/elevenlabs.js';
import { validateAllScenarios } from './scenarios/registry.js';
import { startCleanupJob } from './jobs/cleanup.js';
import { EventBus } from './services/infra/event-bus.js';
import { createKv } from './services/infra/kv.js';

function startBackgroundJobs(deps: AppDeps): void {
  startCleanupJob(deps);
}

const config = loadConfig(process.env);
const logger = createLogger(config.logLevel);

validateAllScenarios();

const deps: AppDeps = {
  config,
  prisma: createPrisma(config.databaseUrl),
  kv: createKv(config.redisUrl, { onFallback: (message) => logger.warn(message) }),
  llm: createLlmProvider(config),
  stt:
    config.flags.voice && config.ai.apiKey && config.stt.provider === 'openai'
      ? new OpenAiTranscriptionProvider({
          apiKey: config.ai.apiKey,
          model: config.stt.model,
          timeoutMs: config.stt.timeoutMs,
        })
      : null,
  tts:
    config.flags.voice && config.tts.apiKey
      ? new ElevenLabsTtsProvider({ apiKey: config.tts.apiKey, timeoutMs: config.tts.timeoutMs })
      : null,
  bus: new EventBus(),
  logger,
  now: () => new Date(),
  getClientIp: (c) => getConnInfo(c).remote.address,
};

const app = createApp(deps);
startBackgroundJobs(deps);

Bun.serve({
  port: config.port,
  fetch: (req, server) => app.fetch(req, { server }),
  idleTimeout: 255,
});
logger.info({ port: config.port }, 'dead-air api listening');
