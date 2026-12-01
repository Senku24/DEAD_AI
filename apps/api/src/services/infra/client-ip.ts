import type { Context } from 'hono';
import type { AppConfig } from '../../config/env.js';

export type ClientIpResolver = (c: Context) => string | null | undefined;

export const UNKNOWN_IP = 'unknown';

/**
 * First `x-forwarded-for` hop only when the deployment trusts its proxy; otherwise the
 * connection address from the injected resolver (runtime specific), else "unknown".
 */
export function resolveClientIp(
  c: Context,
  config: Pick<AppConfig, 'trustProxy'>,
  connectionIp?: ClientIpResolver,
): string {
  if (config.trustProxy) {
    const first = c.req.header('x-forwarded-for')?.split(',')[0]?.trim();
    if (first) return first;
  }
  return connectionIp?.(c) || UNKNOWN_IP;
}
