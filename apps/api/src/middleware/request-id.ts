import type { MiddlewareHandler } from 'hono';
import type { AppEnv } from '../app.js';

const VALID_REQUEST_ID = /^[A-Za-z0-9-]{8,64}$/;

/** Accepts a well-formed incoming x-request-id, otherwise generates one; echoes it on every response. */
export const requestId: MiddlewareHandler<AppEnv> = async (c, next) => {
  const incoming = c.req.header('x-request-id');
  const id = incoming && VALID_REQUEST_ID.test(incoming) ? incoming : crypto.randomUUID();
  c.set('requestId', id);
  c.header('x-request-id', id);
  await next();
};
