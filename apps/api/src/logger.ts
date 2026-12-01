import { pino, type DestinationStream, type Logger } from 'pino';
import type { AppConfig } from './config/env.js';

export type { Logger };

export const REDACT_PATHS = [
  'req.headers.cookie',
  '*.apiKey',
  '*.token',
  '*.text',
  '*.transcript',
  '*.dialogue',
];

export function createLogger(
  level: AppConfig['logLevel'],
  destination?: DestinationStream,
): Logger {
  return pino({ level, redact: { paths: REDACT_PATHS, censor: '[Redacted]' } }, destination);
}
