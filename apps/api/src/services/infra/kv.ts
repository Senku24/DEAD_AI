import { Redis } from 'ioredis';

export interface Kv {
  incrWithTtl(key: string, ttlSec: number): Promise<number>;
  setNx(key: string, val: string, ttlMs: number): Promise<boolean>;
  /** Delete only if the stored value equals `val` (compare-and-delete). */
  delIfEquals(key: string, val: string): Promise<boolean>;
  del(key: string): Promise<void>;
  get(key: string): Promise<string | null>;
  set(key: string, val: string, ttlSec: number): Promise<void>;
  healthy(): Promise<boolean>;
  close?(): Promise<void>;
}

const SWEEP_EVERY = 100;

interface Entry {
  value: string;
  expiresAt: number;
}

/** Process-local KV with TTLs driven by an injectable clock. Expired entries are purged lazily. */
export class MemoryKv implements Kv {
  private readonly store = new Map<string, Entry>();
  private writes = 0;

  constructor(private readonly now: () => number = Date.now) {}

  /** Every SWEEP_EVERY writes, drop all expired entries so untouched keys cannot grow unbounded. */
  private sweepIfDue(): void {
    if (++this.writes % SWEEP_EVERY !== 0) return;
    const t = this.now();
    for (const [k, e] of this.store) if (e.expiresAt <= t) this.store.delete(k);
  }

  private live(key: string): Entry | undefined {
    const entry = this.store.get(key);
    if (entry && entry.expiresAt <= this.now()) {
      this.store.delete(key);
      return undefined;
    }
    return entry;
  }

  async incrWithTtl(key: string, ttlSec: number): Promise<number> {
    this.sweepIfDue();
    const entry = this.live(key);
    if (!entry) {
      this.store.set(key, { value: '1', expiresAt: this.now() + ttlSec * 1000 });
      return 1;
    }
    const next = Number(entry.value) + 1;
    entry.value = String(next);
    return next;
  }

  async setNx(key: string, val: string, ttlMs: number): Promise<boolean> {
    this.sweepIfDue();
    if (this.live(key)) return false;
    this.store.set(key, { value: val, expiresAt: this.now() + ttlMs });
    return true;
  }

  async delIfEquals(key: string, val: string): Promise<boolean> {
    if (this.live(key)?.value !== val) return false;
    this.store.delete(key);
    return true;
  }

  async del(key: string): Promise<void> {
    this.store.delete(key);
  }

  async get(key: string): Promise<string | null> {
    return this.live(key)?.value ?? null;
  }

  async set(key: string, val: string, ttlSec: number): Promise<void> {
    this.sweepIfDue();
    this.store.set(key, { value: val, expiresAt: this.now() + ttlSec * 1000 });
  }

  async healthy(): Promise<boolean> {
    return true;
  }
}

export interface CreateKvOptions {
  /** Called once, the first time a Redis error forces a fallback to the in-memory store. */
  onFallback?: (message: string) => void;
  now?: () => number;
}

const PREFIX = 'da:';
const COMMAND_TIMEOUT_MS = 500;
// Atomic fixed-window counter: TTL is set on the first increment, and a TTL-less key is healed.
const INCR_LUA =
  'local n = redis.call("incr", KEYS[1]) if n == 1 or redis.call("ttl", KEYS[1]) == -1 then redis.call("expire", KEYS[1], ARGV[1]) end return n';
const RELEASE_LUA =
  'if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) else return 0 end';

/** Redis-backed KV (falls back per call to a process-local MemoryKv when Redis errors). */
export function createKv(redisUrl: string | null, opts: CreateKvOptions = {}): Kv {
  const memory = new MemoryKv(opts.now);
  if (!redisUrl) return memory;

  const redis = new Redis(redisUrl, {
    lazyConnect: true,
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
    commandTimeout: COMMAND_TIMEOUT_MS,
    connectTimeout: COMMAND_TIMEOUT_MS,
    retryStrategy: (times) => Math.min(times * 200, 2000),
  });
  let logged = false;
  redis.on('error', () => {
    // Errors surface through command rejections; this listener prevents unhandled 'error' events.
  });

  let connecting: Promise<void> | null = null;
  function ensureConnected(): Promise<void> {
    if (connecting) return connecting;
    if (redis.status !== 'wait' && redis.status !== 'end') return Promise.resolve();
    connecting = redis.connect().finally(() => {
      connecting = null;
    });
    return connecting;
  }

  async function run<T>(op: () => Promise<T>, fallback: () => Promise<T>): Promise<T> {
    try {
      await ensureConnected();
      return await op();
    } catch (err) {
      if (!logged) {
        logged = true;
        opts.onFallback?.(
          `Redis unavailable, using in-memory fallback: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
      return fallback();
    }
  }

  return {
    incrWithTtl: (key, ttlSec) =>
      run(
        async () => Number(await redis.eval(INCR_LUA, 1, PREFIX + key, ttlSec)),
        () => memory.incrWithTtl(key, ttlSec),
      ),
    setNx: (key, val, ttlMs) =>
      run(
        async () => (await redis.set(PREFIX + key, val, 'PX', ttlMs, 'NX')) === 'OK',
        () => memory.setNx(key, val, ttlMs),
      ),
    delIfEquals: (key, val) =>
      run(
        async () => (await redis.eval(RELEASE_LUA, 1, PREFIX + key, val)) === 1,
        () => memory.delIfEquals(key, val),
      ),
    del: (key) =>
      run(
        async () => {
          await redis.del(PREFIX + key);
        },
        () => memory.del(key),
      ),
    get: (key) =>
      run(
        () => redis.get(PREFIX + key),
        () => memory.get(key),
      ),
    set: (key, val, ttlSec) =>
      run(
        async () => {
          await redis.set(PREFIX + key, val, 'EX', ttlSec);
        },
        () => memory.set(key, val, ttlSec),
      ),
    async healthy() {
      try {
        await ensureConnected();
        return (await redis.ping()) === 'PONG';
      } catch {
        return false;
      }
    },
    async close() {
      redis.disconnect();
    },
  };
}
