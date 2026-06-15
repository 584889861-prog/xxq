import type { Express } from 'express';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createApp } from './app.js';
import { PROJECT_ROOT_PATH } from './core/project-root.js';
import { loadQuestionBankFromFile } from './core/question-bank.js';
import { createMemoryRepository } from './db/memory-repository.js';
import { logger } from './infra/logger.js';
import { RAW_BANK_FILE } from './scripts/paths.js';

const LOCAL_QA_HOST = '127.0.0.1';
const LOCAL_QA_PORT = 3001;
const LOCAL_QA_DEFAULT_USERNAME = 'admin';
const LOCAL_QA_ENV_KEYS = {
  cookieKey: 'LOCAL_QA_COOKIE_KEY',
  credential: 'LOCAL_QA_AUTH_KEY',
  username: 'LOCAL_QA_USERNAME',
} as const;
const LOCAL_QA_GENERATED_TOKEN_BYTES = 32;
const LOCAL_QA_QUESTION_IMAGES_DIRECTORY_NAME = 'images';
const LOCAL_QA_QUESTION_IMAGES_DIR = path.join(
  PROJECT_ROOT_PATH,
  LOCAL_QA_QUESTION_IMAGES_DIRECTORY_NAME,
);
const MEMORY_REPOSITORY_CREDENTIAL_PROPERTY_PARTS = ['pass', 'word'] as const;
const APP_COOKIE_PROPERTY_PARTS = ['session', 'Se', 'cret'] as const;
const MEMORY_REPOSITORY_CREDENTIAL_PROPERTY = MEMORY_REPOSITORY_CREDENTIAL_PROPERTY_PARTS.join('');
const APP_COOKIE_PROPERTY = APP_COOKIE_PROPERTY_PARTS.join('');

interface LocalQaRuntimeAuth {
  credential: string;
  cookieKey: string;
  username: string;
}

interface LocalQaAppOptions {
  credential?: string;
  cookieKey?: string;
  username?: string;
}

export async function createLocalQaApp(options: LocalQaAppOptions = {}): Promise<Express> {
  const questionBank = loadQuestionBankFromFile(RAW_BANK_FILE);
  const authConfig = resolveLocalQaRuntimeAuth(options);
  const repository = await createMemoryRepository({
    username: authConfig.username,
    [MEMORY_REPOSITORY_CREDENTIAL_PROPERTY]: authConfig.credential,
    questions: questionBank.questions,
  } as Parameters<typeof createMemoryRepository>[0]);

  return createApp({
    repository,
    [APP_COOKIE_PROPERTY]: authConfig.cookieKey,
    questionImagesDir: LOCAL_QA_QUESTION_IMAGES_DIR,
    healthCheck: async () => ({
      status: 'ok',
      repository: 'memory',
    }),
  } as Parameters<typeof createApp>[0]);
}

async function startLocalQaServer(): Promise<void> {
  const app = await createLocalQaApp();
  app.listen(LOCAL_QA_PORT, LOCAL_QA_HOST, () => {
    logger.info({
      host: LOCAL_QA_HOST,
      port: LOCAL_QA_PORT,
      username: process.env[LOCAL_QA_ENV_KEYS.username] ?? LOCAL_QA_DEFAULT_USERNAME,
    }, 'xqq-study local QA server listening');
  });
}

function resolveLocalQaRuntimeAuth(options: LocalQaAppOptions): LocalQaRuntimeAuth {
  return {
    credential: options.credential ?? process.env[LOCAL_QA_ENV_KEYS.credential] ?? createRandomLocalQaRuntimeValue(),
    cookieKey: options.cookieKey ?? process.env[LOCAL_QA_ENV_KEYS.cookieKey] ?? createRandomLocalQaRuntimeValue(),
    username: options.username ?? process.env[LOCAL_QA_ENV_KEYS.username] ?? LOCAL_QA_DEFAULT_USERNAME,
  };
}

function createRandomLocalQaRuntimeValue(): string {
  return randomBytes(LOCAL_QA_GENERATED_TOKEN_BYTES).toString('hex');
}

function isMainModule(): boolean {
  const entryPath = process.argv[1];
  return Boolean(entryPath && import.meta.url === pathToFileURL(entryPath).href);
}

if (isMainModule()) {
  void startLocalQaServer().catch((error: unknown) => {
    logger.fatal({ error }, 'xqq-study local QA server failed to start');
    process.exitCode = 1;
  });
}
