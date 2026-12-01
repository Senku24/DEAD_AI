import type { Context } from 'hono';
import type { AppConfig } from '../../config/env.js';

export type ClientIpResolver = (c: Context) => string | null | undefined;

export const UNKNOWN_IP = 'unknown';

/**
 * Behind trusted proxies, the client IP is the `x-forwarded-for` entry added by the outermost
 * trusted proxy: `trustProxyHops` entries from the right. Leftmost entries are client-supplied
 * and ignored. With too few entries (or no trust) the connection address is used, else "unknown".
 */
export function resolveClientIp(
  c: Context,
  config: Pick<AppConfig, 'trustProxy' | 'trustProxyHops'>,
  connectionIp?: ClientIpResolver,
): string {
  if (config.trustProxy) {
    const entries = (c.req.header('x-forwarded-for') ?? '')
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean);
    const picked = entries[entries.length - config.trustProxyHops];
    if (picked && entries.length >= config.trustProxyHops) return picked;
  }
  return connectionIp?.(c) || UNKNOWN_IP;
}
