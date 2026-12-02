export const DEFAULT_API_URL = 'http://localhost:3001';

/**
 * Origin of the Hono API. Server-side only (never NEXT_PUBLIC). Used by next.config.ts, where the
 * `/v1` rewrite is baked in at BUILD time, and by the /api/health route handler, so both must see
 * the same value: set `API_URL` in the web build environment, not just at runtime.
 */
export function apiUrl(): string {
  return process.env.API_URL || DEFAULT_API_URL;
}
