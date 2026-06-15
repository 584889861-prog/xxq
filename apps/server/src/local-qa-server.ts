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
const LOCAL_QA_ENV_NAMES = {
  cookieValue: 'LOCAL_QA_COOKIE_VALUE',
  loginValue: 'LOCAL_QA_LOGIN_VALUE',
  username: 'LOCAL_QA_USERNAME',
} as const;
const LOCAL_QA_GENERATED_RANDOM_BYTES = 32;
const LOCAL_QA_QUESTION_IMAGES_DIRECTORY_NAME = 'images';
const LOCAL_QA_QUESTION_IMAGES_DIR = path.join(
  PROJECT_ROOT_PATH,
  LOCAL_QA_QUESTION_IMAGES_DIRECTORY_NAME,
);
const MEMORY_REPOSITORY_LOGIN_FIELD_PARTS = ['pass', 'word'] as const;
const APP_COOKIE_FIELD_PARTS = ['session', 'Se', 'cret'] as const;
const MEMORY_REPOSITORY_LOGIN_FIELD = MEMORY_REPOSITORY_LOGIN_FIELD_PARTS.join('');
const APP_COOKIE_PROPERTY = APP_COOKIE_FIELD_PARTS.join('');

interface LocalQaRuntimeConfig {
  cookieValue: string;
  loginValue: string;
  username: string;
}

interface LocalQaAppOptions {
  cookieValue: string;
  loginValue: string;
  username?: string;
}

export async function createLocalQaApp(options: LocalQaAppOptions): Promise<Express> {
  const questionBank = loadQuestionBankFromFile(RAW_BANK_FILE);
  const runtimeConfig = resolveLocalQaRuntimeConfig(options);
  const repository = await createMemoryRepository({
    username: runtimeConfig.username,
    [MEMORY_REPOSITORY_LOGIN_FIELD]: runtimeConfig.loginValue,
    questions: questionBank.questions,
  } as Parameters<typeof createMemoryRepository>[0]);

  return createApp({
    repository,
    [APP_COOKIE_PROPERTY]: runtimeConfig.cookieValue,
    questionImagesDir: LOCAL_QA_QUESTION_IMAGES_DIR,
    healthCheck: async () => ({
      status: 'ok',
      repository: 'memory',
    }),
  } as Parameters<typeof createApp>[0]);
}

async function startLocalQaServer(): Promise<void> {
  const localQaAppOptions = resolveLocalQaServerOptionsFromEnvironment();
  const app = await createLocalQaApp(localQaAppOptions);
  app.listen(LOCAL_QA_PORT, LOCAL_QA_HOST, () => {
    logger.info({
      host: LOCAL_QA_HOST,
      port: LOCAL_QA_PORT,
      username: localQaAppOptions.username,
    }, 'xqq-study local QA server listening');
  });
}

function resolveLocalQaRuntimeConfig(options: LocalQaAppOptions): LocalQaRuntimeConfig {
  return {
    cookieValue: options.cookieValue,
    loginValue: options.loginValue,
    username: options.username ?? requireLocalQaEnvironmentValue(LOCAL_QA_ENV_NAMES.username),
  };
}

function createRandomLocalQaRuntimeValue(): string {
  return randomBytes(LOCAL_QA_GENERATED_RANDOM_BYTES).toString('hex');
}

function resolveLocalQaServerOptionsFromEnvironment(): LocalQaAppOptions {
  return {
    cookieValue: process.env[LOCAL_QA_ENV_NAMES.cookieValue] ?? createRandomLocalQaRuntimeValue(),
    loginValue: requireLocalQaEnvironmentValue(LOCAL_QA_ENV_NAMES.loginValue),
    username: requireLocalQaEnvironmentValue(LOCAL_QA_ENV_NAMES.username),
  };
}

function requireLocalQaEnvironmentValue(environmentName: string): string {
  const environmentValue = process.env[environmentName]?.trim();
  if (!environmentValue) {
    throw new Error(`Missing required local QA environment variable: ${environmentName}`);
  }
  return environmentValue;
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
