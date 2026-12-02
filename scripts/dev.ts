/**
 * One-command local startup (`bun run dev`).
 *
 *   1. requires `.env` (never prints its values),
 *   2. `docker compose up -d --wait` (Postgres + Redis, waits for their healthchecks),
 *   3. `prisma migrate deploy`,
 *   4. runs the API (:PORT) and the web app (:3000) side by side with prefixed output.
 *
 * Ctrl+C stops both. If either process exits, the other is stopped and the exit code is propagated.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dir, '..');
const ENV_FILE = join(ROOT, '.env');
const SHUTDOWN_GRACE_MS = 5_000;

const COLORS = { api: '\x1b[36m', web: '\x1b[35m', dev: '\x1b[33m' } as const;
const RESET = '\x1b[0m';
type Label = keyof typeof COLORS;

function log(label: Label, line: string): void {
  console.log(`${COLORS[label]}[${label}]${RESET} ${line}`);
}

/** Reads only the named variables from `.env`; values are passed on, never logged. */
function readEnvVars(names: readonly string[]): Record<string, string> {
  const wanted = new Set(names);
  const found: Record<string, string> = {};
  for (const raw of readFileSync(ENV_FILE, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 1) continue;
    const key = line.slice(0, eq).trim();
    if (!wanted.has(key)) continue;
    found[key] = line
      .slice(eq + 1)
      .trim()
      .replace(/^(['"])(.*)\1$/, '$2');
  }
  return found;
}

async function pipeLines(stream: ReadableStream<Uint8Array>, label: Label): Promise<void> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let pending = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    pending += decoder.decode(value, { stream: true });
    const lines = pending.split('\n');
    pending = lines.pop() ?? '';
    for (const line of lines) log(label, line.replace(/\r$/, ''));
  }
  if (pending) log(label, pending);
}

async function runStep(label: string, cmd: string[]): Promise<void> {
  log('dev', label);
  const proc = Bun.spawn(cmd, { cwd: ROOT, stdout: 'inherit', stderr: 'inherit' });
  const code = await proc.exited;
  if (code !== 0) {
    log('dev', `"${cmd.join(' ')}" failed with exit code ${code}`);
    process.exit(code);
  }
}

function startService(label: Label, cmd: string[], env: Record<string, string>) {
  const proc = Bun.spawn(cmd, {
    cwd: ROOT,
    env: { ...process.env, ...env },
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'pipe',
  });
  void pipeLines(proc.stdout, label);
  void pipeLines(proc.stderr, label);
  return proc;
}

async function main(): Promise<void> {
  if (!existsSync(ENV_FILE)) {
    console.error('Missing .env. Create it first:\n\n  cp .env.example .env\n');
    process.exit(1);
  }

  await runStep('starting Postgres and Redis (docker compose)...', [
    'docker',
    'compose',
    'up',
    '-d',
    '--wait',
  ]);
  await runStep('applying database migrations...', ['bunx', 'prisma', 'migrate', 'deploy']);

  // next dev only reads apps/web/.env*, so hand it what it needs. PORT is set explicitly because Bun
  // auto-loads the root .env (PORT is the API's port there) and Next would otherwise listen on it.
  const webEnv = readEnvVars(['API_URL', 'SITE_URL', 'WEB_URL']);
  webEnv.PORT = new URL(webEnv.WEB_URL ?? 'http://localhost:3000').port || '3000';
  const api = startService('api', ['bun', 'run', '--cwd', 'apps/api', 'dev'], {});
  const web = startService('web', ['bun', 'run', '--cwd', 'apps/web', 'dev'], webEnv);
  const services = { api, web };
  log('dev', 'api and web starting; press Ctrl+C to stop');

  let shuttingDown = false;
  const stopAll = (): void => {
    if (shuttingDown) return;
    shuttingDown = true;
    for (const proc of Object.values(services)) proc.kill('SIGTERM');
    setTimeout(() => {
      for (const proc of Object.values(services)) proc.kill('SIGKILL');
    }, SHUTDOWN_GRACE_MS).unref();
  };
  let interrupted = false;
  const onSignal = (): void => {
    interrupted = true;
    stopAll();
  };
  process.on('SIGINT', onSignal);
  process.on('SIGTERM', onSignal);

  const first = await Promise.race(
    (Object.entries(services) as [Label, typeof api][]).map(async ([label, proc]) => ({
      label,
      code: await proc.exited,
    })),
  );
  if (!interrupted) log('dev', `${first.label} exited with code ${first.code}; stopping the rest`);
  stopAll();
  await Promise.all(Object.values(services).map((proc) => proc.exited));
  process.exit(interrupted ? 0 : first.code || 0);
}

void main();
