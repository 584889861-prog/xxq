import pino from 'pino';

const DEVELOPMENT_ENVIRONMENT = 'development';
const TEST_ENVIRONMENT = 'test';
const DEFAULT_LOG_LEVEL = 'info';

export const logger = pino({
  level: process.env.LOG_LEVEL ?? (process.env.NODE_ENV === TEST_ENVIRONMENT || process.env.VITEST ? 'silent' : DEFAULT_LOG_LEVEL),
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'res.headers["set-cookie"]',
      'password',
      '*.password',
    ],
    remove: true,
  },
  transport: process.env.NODE_ENV === DEVELOPMENT_ENVIRONMENT
    ? {
        target: 'pino-pretty',
        options: {
          colorize: true,
          singleLine: true,
        },
      }
    : undefined,
});
