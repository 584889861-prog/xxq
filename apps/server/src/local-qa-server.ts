import type { Express } from 'express';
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
const LOCAL_QA_USERNAME = 'admin';
const LOCAL_QA_PASSWORD = 'secret-pass';
const LOCAL_QA_SESSION_SECRET = 'local-qa-session-secret';
const LOCAL_QA_QUESTION_IMAGES_DIRECTORY_NAME = 'images';
const LOCAL_QA_QUESTION_IMAGES_DIR = path.join(
  PROJECT_ROOT_PATH,
  LOCAL_QA_QUESTION_IMAGES_DIRECTORY_NAME,
);

interface LocalQaAppOptions {
  questionImagesDir?: string;
}

export async function createLocalQaApp(options: LocalQaAppOptions = {}): Promise<Express> {
  const questionBank = loadQuestionBankFromFile(RAW_BANK_FILE);
  const repository = await createMemoryRepository({
    username: LOCAL_QA_USERNAME,
    password: LOCAL_QA_PASSWORD,
    questions: questionBank.questions,
  });
  const questionImagesDir = options.questionImagesDir ?? LOCAL_QA_QUESTION_IMAGES_DIR;

  return createApp({
    repository,
    sessionSecret: LOCAL_QA_SESSION_SECRET,
    questionImagesDir,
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
      username: LOCAL_QA_USERNAME,
    }, 'xqq-study local QA server listening');
  });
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
