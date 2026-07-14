import type { Express } from 'express';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ACTIVE_PRODUCT_CONTEXT } from '@xqq-study/shared';
import { createApp } from './app.js';
import {
  createEmptyStructuredQuestionExplanationIndex,
  loadStructuredQuestionExplanationIndex,
  setActiveStructuredQuestionExplanationIndex,
  type StructuredQuestionExplanationIndex,
} from './content/structured-question-explanation.js';
import { assertAiTrainerCompiledArtifactsCurrent } from './core/ai-trainer-content-manifest.js';
import { PROJECT_ROOT_PATH } from './core/project-root.js';
import { loadQuestionBankFromFile } from './core/question-bank.js';
import { createMemoryRepository } from './db/memory-repository.js';
import { logger } from './infra/logger.js';
import {
  AI_TRAINER_COMPILED_ARTIFACT_PATHS,
  AI_TRAINER_COMPILED_MANIFEST_FILE,
  AI_TRAINER_RAW_BANK_FILE,
  AI_TRAINER_STRUCTURED_EXPLANATIONS_FILE,
  RAW_BANK_FILE,
} from './scripts/paths.js';

const LOCAL_QA_HOST = '127.0.0.1';
const LOCAL_QA_PORT = 3001;
const LOCAL_QA_GENERATED_RANDOM_BYTES = 32;
const LOCAL_QA_LEGACY_QUESTION_IMAGES_DIRECTORY_NAME = 'images';
const LOCAL_QA_LEGACY_QUESTION_IMAGES_DIR = path.join(
  PROJECT_ROOT_PATH,
  LOCAL_QA_LEGACY_QUESTION_IMAGES_DIRECTORY_NAME,
);
const LOCAL_QA_AI_TRAINER_IMAGES_DIR = path.join(
  PROJECT_ROOT_PATH,
  'data',
  'raw',
  'images',
);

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
  const aiTrainerQuestionBank = loadQuestionBankFromFile(AI_TRAINER_RAW_BANK_FILE);
  const runtimeConfig = resolveLocalQaRuntimeConfig(options);
  setActiveStructuredQuestionExplanationIndex(loadLocalStructuredQuestionExplanationIndex());
  const repository = await createMemoryRepository({
    username: runtimeConfig.username,
    password: runtimeConfig.loginValue,
    questionBanks: [
      {
        examId: questionBank.examId,
        questions: questionBank.questions,
      },
      {
        examId: aiTrainerQuestionBank.examId,
        questions: aiTrainerQuestionBank.questions,
      },
    ],
  });

  return createApp({
    repository,
    sessionSecret: runtimeConfig.cookieValue,
    questionImageDirs: [
      LOCAL_QA_LEGACY_QUESTION_IMAGES_DIR,
      LOCAL_QA_AI_TRAINER_IMAGES_DIR,
    ],
    healthCheck: async () => ({
      status: 'ok',
      repository: 'memory',
    }),
  });
}

function loadLocalStructuredQuestionExplanationIndex(): StructuredQuestionExplanationIndex {
  const compiledFilePath = fileURLToPath(AI_TRAINER_STRUCTURED_EXPLANATIONS_FILE);
  const manifestFilePath = fileURLToPath(AI_TRAINER_COMPILED_MANIFEST_FILE);
  const compiledFileExists = existsSync(compiledFilePath);
  const manifestFileExists = existsSync(manifestFilePath);
  if (!compiledFileExists && !manifestFileExists) {
    return createEmptyStructuredQuestionExplanationIndex();
  }
  if (!compiledFileExists || !manifestFileExists) {
    throw new Error('Local QA structured explanation artifacts are incomplete');
  }
  const verifiedArtifacts = assertAiTrainerCompiledArtifactsCurrent({
    ...AI_TRAINER_COMPILED_ARTIFACT_PATHS,
    imageRootPath: LOCAL_QA_AI_TRAINER_IMAGES_DIR,
  });
  return loadStructuredQuestionExplanationIndex({
    compiledSnapshot: verifiedArtifacts.structuredIndex,
    expectedExamId: ACTIVE_PRODUCT_CONTEXT.questionBankExamId,
    questionImageDirectory: LOCAL_QA_AI_TRAINER_IMAGES_DIR,
  });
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
    username: options.username ?? requireLocalQaEnvironmentValue(
      process.env.LOCAL_QA_USERNAME,
      'LOCAL_QA_USERNAME',
    ),
  };
}

function createRandomLocalQaRuntimeValue(): string {
  return randomBytes(LOCAL_QA_GENERATED_RANDOM_BYTES).toString('hex');
}

function resolveLocalQaServerOptionsFromEnvironment(): LocalQaAppOptions {
  return {
    cookieValue: process.env.LOCAL_QA_COOKIE_VALUE ?? createRandomLocalQaRuntimeValue(),
    loginValue: requireLocalQaEnvironmentValue(
      process.env.LOCAL_QA_LOGIN_VALUE,
      'LOCAL_QA_LOGIN_VALUE',
    ),
    username: requireLocalQaEnvironmentValue(process.env.LOCAL_QA_USERNAME, 'LOCAL_QA_USERNAME'),
  };
}

function requireLocalQaEnvironmentValue(
  environmentValue: string | undefined,
  environmentName: string,
): string {
  const trimmedEnvironmentValue = environmentValue?.trim();
  if (!trimmedEnvironmentValue) {
    throw new Error(`Missing required local QA environment variable: ${environmentName}`);
  }
  return trimmedEnvironmentValue;
}

function isMainModule(): boolean {
  const entryPath = process.argv[1];
  return Boolean(entryPath && import.meta.url === pathToFileURL(entryPath).href);
}

if (isMainModule()) {
  startLocalQaServer().catch((error: unknown) => {
    logger.fatal({ error }, 'xqq-study local QA server failed to start');
    process.exitCode = 1;
  });
}
