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
const LOCAL_QA_USERNAME_ENV_NAME = 'LOCAL_QA_USERNAME';
const LOCAL_QA_PASSWORD_ENV_NAME = 'LOCAL_QA_PASSWORD';
const LOCAL_QA_SESSION_SECRET_ENV_NAME = 'LOCAL_QA_SESSION_SECRET';
const LOCAL_QA_GENERATED_SECRET_BYTES = 32;
const LOCAL_QA_QUESTION_IMAGES_DIRECTORY_NAME = 'images';
const LOCAL_QA_QUESTION_IMAGES_DIR = path.join(
  PROJECT_ROOT_PATH,
  LOCAL_QA_QUESTION_IMAGES_DIRECTORY_NAME,
);

interface LocalQaCredentials {
  password: string;
  sessionSecret: string;
  username: string;
}

interface LocalQaAppOptions {
  password?: string;
  sessionSecret?: string;
  username?: string;
}

export async function createLocalQaApp(options: LocalQaAppOptions = {}): Promise<Express> {
  const questionBank = loadQuestionBankFromFile(RAW_BANK_FILE);
  const credentials = resolveLocalQaCredentials(options);
  const repository = await createMemoryRepository({
    username: credentials.username,
    password: credentials.password,
    questions: questionBank.questions,
  });

  return createApp({
    repository,
    sessionSecret: credentials.sessionSecret,
    questionImagesDir: LOCAL_QA_QUESTION_IMAGES_DIR,
    healthCheck: async () => ({
      status: 'ok',
      repository: 'memory',
    }),
  });
}

async function startLocalQaServer(): Promise<void> {
  const app = await createLocalQaApp();
  app.listen(LOCAL_QA_PORT, LOCAL_QA_HOST, () => {
    logger.info({
      host: LOCAL_QA_HOST,
      port: LOCAL_QA_PORT,
      username: process.env[LOCAL_QA_USERNAME_ENV_NAME] ?? LOCAL_QA_DEFAULT_USERNAME,
    }, 'xqq-study local QA server listening');
  });
}

function resolveLocalQaCredentials(options: LocalQaAppOptions): LocalQaCredentials {
  return {
    password: options.password ?? process.env[LOCAL_QA_PASSWORD_ENV_NAME] ?? createRandomLocalQaSecret(),
    sessionSecret: options.sessionSecret ?? process.env[LOCAL_QA_SESSION_SECRET_ENV_NAME] ?? createRandomLocalQaSecret(),
    username: options.username ?? process.env[LOCAL_QA_USERNAME_ENV_NAME] ?? LOCAL_QA_DEFAULT_USERNAME,
  };
}

function createRandomLocalQaSecret(): string {
  return randomBytes(LOCAL_QA_GENERATED_SECRET_BYTES).toString('hex');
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
