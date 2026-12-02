/** Milliseconds to add to the client clock to get server time. */
export function serverOffset(serverNow: string, clientNow: number): number {
  const server = Date.parse(serverNow);
  return Number.isNaN(server) ? 0 : server - clientNow;
}

/**
 * Whole seconds left until `deadline`, measured on the server clock (client now + offset).
 * Partial seconds round up so the display never shows 0 before the deadline; never negative.
 */
export function remaining(deadline: string | number, offset: number, now: number): number {
  const end = typeof deadline === 'number' ? deadline : Date.parse(deadline);
  if (Number.isNaN(end)) return 0;
  return Math.max(0, Math.ceil((end - (now + offset)) / 1000));
}
