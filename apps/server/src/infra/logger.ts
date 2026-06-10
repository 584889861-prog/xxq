import path from 'node:path';
import pino, {
  type LoggerOptions,
  type TransportMultiOptions,
  type TransportSingleOptions,
  type TransportTargetOptions,
} from 'pino';

const DEVELOPMENT_ENVIRONMENT = 'development';
const TEST_ENVIRONMENT = 'test';
const DEFAULT_LOG_LEVEL = 'info';
const DEFAULT_LOG_DIRECTORY = 'logs';
const DEFAULT_LOG_FILE_NAME = 'xqq-study.log';
const LOG_TO_FILE_ENVIRONMENT_KEY = 'LOG_TO_FILE';
const LOG_FILE_PATH_ENVIRONMENT_KEY = 'LOG_FILE_PATH';
const LOG_DIRECTORY_ENVIRONMENT_KEY = 'LOG_DIR';
const LOG_FILE_NAME_ENVIRONMENT_KEY = 'LOG_FILE_NAME';
const ENABLED_ENVIRONMENT_VALUE = 'true';
const STDOUT_DESTINATION = 1;

type TransportTarget = TransportTargetOptions<Record<string, unknown>>;

const loggerTransport = createLoggerTransport();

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
  ...(loggerTransport ? { transport: loggerTransport } : {}),
});

function createLoggerTransport(): LoggerOptions['transport'] {
  const logFilePath = resolveLogFilePath();
  const transportTargets = createConsoleTransportTargets(logFilePath);

  if (logFilePath) {
    transportTargets.push({
      target: 'pino/file',
      options: {
        destination: logFilePath,
        mkdir: true,
      },
    });
  }

  if (transportTargets.length === 0) {
    return undefined;
  }

  if (transportTargets.length === 1) {
    return transportTargets[0] as TransportSingleOptions<Record<string, unknown>>;
  }

  return {
    targets: transportTargets,
  } satisfies TransportMultiOptions<Record<string, unknown>>;
}

function createConsoleTransportTargets(logFilePath: string | undefined): TransportTarget[] {
  if (process.env.NODE_ENV === DEVELOPMENT_ENVIRONMENT) {
    return [{
      target: 'pino-pretty',
      options: {
        colorize: true,
        singleLine: true,
      },
    }];
  }

  if (logFilePath) {
    return [{
      target: 'pino/file',
      options: {
        destination: STDOUT_DESTINATION,
      },
    }];
  }

  return [];
}

function resolveLogFilePath(): string | undefined {
  const configuredLogFilePath = readOptionalEnvironment(LOG_FILE_PATH_ENVIRONMENT_KEY);
  if (configuredLogFilePath) {
    return path.resolve(configuredLogFilePath);
  }

  const shouldWriteFileLog = process.env[LOG_TO_FILE_ENVIRONMENT_KEY] === ENABLED_ENVIRONMENT_VALUE
    || Boolean(readOptionalEnvironment(LOG_DIRECTORY_ENVIRONMENT_KEY))
    || Boolean(readOptionalEnvironment(LOG_FILE_NAME_ENVIRONMENT_KEY));

  if (!shouldWriteFileLog) {
    return undefined;
  }

  const logDirectory = readOptionalEnvironment(LOG_DIRECTORY_ENVIRONMENT_KEY) ?? DEFAULT_LOG_DIRECTORY;
  const logFileName = normalizeLogFileName(
    readOptionalEnvironment(LOG_FILE_NAME_ENVIRONMENT_KEY) ?? DEFAULT_LOG_FILE_NAME,
  );

  return path.resolve(logDirectory, logFileName);
}

function normalizeLogFileName(logFileName: string): string {
  return path.basename(logFileName) || DEFAULT_LOG_FILE_NAME;
}

function readOptionalEnvironment(environmentKey: string): string | undefined {
  const value = process.env[environmentKey]?.trim();
  return value || undefined;
}
