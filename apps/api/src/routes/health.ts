import { Hono } from 'hono';
import type { AppEnv } from '../app.js';

const DB_TIMEOUT_MS = 1000;

async function checkDb(query: () => Promise<unknown>): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<false>((resolve) => {
    timer = setTimeout(() => resolve(false), DB_TIMEOUT_MS);
  });
  try {
    return await Promise.race([query().then(() => true as const), timeout]);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export const healthRoutes = new Hono<AppEnv>().get('/health', async (c) => {
  const { prisma, kv, config, stt, tts } = c.get('deps');
  const [db, redis] = await Promise.all([
    checkDb(() => prisma.$queryRaw`SELECT 1`),
    config.redisUrl === null ? Promise.resolve(null) : kv.healthy().catch(() => false),
  ]);
  return c.json({
    status: db ? 'ok' : 'degraded',
    db,
    redis,
    ai: config.flags.demoMode ? 'demo' : 'live',
    voice: { stt: stt !== null, tts: tts !== null },
  });
});
