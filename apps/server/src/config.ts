import dotenv from 'dotenv';
import path from 'node:path';
import { z } from 'zod';
import { PROJECT_ROOT_PATH } from './core/project-root.js';

dotenv.config();
dotenv.config({ path: '.env.local', override: true });

const AI_REASONING_EFFORT_VALUES = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh'] as const;

type AiReasoningEffort = typeof AI_REASONING_EFFORT_VALUES[number];

export interface AppConfig {
  port: number;
  host: string;
  sessionSecret: string;
  database: {
    host: string;
    port: number;
    user: string;
    password: string;
    database: string;
  };
  admin: {
    username: string;
    password: string;
  };
  questionImagesDir: string;
  structuredQuestionExplanationFilePath: string;
  ai?: {
    baseUrl: string;
    apiKey: string;
    model: string;
    reasoningEffort: AiReasoningEffort;
    timeoutMs: number;
    maxOutputTokens: number;
    store: boolean;
  };
}

const DEFAULT_AI_BASE_URL = 'https://api.185101.xyz/v1';
const DEFAULT_AI_MODEL = 'gpt-5.5';
const DEFAULT_AI_REASONING_EFFORT = 'low';
const DEFAULT_AI_TIMEOUT_MS = 45_000;
const DEFAULT_AI_MAX_OUTPUT_TOKENS = 4096;
const DEFAULT_STRUCTURED_QUESTION_EXPLANATION_FILE_PATH = 'data/compiled/ai-trainer-structured-explanations.json';

const CONFIG_SCHEMA = z.object({
  PORT: z.coerce.number().int().positive().default(3001),
  HOST: z.string().default('127.0.0.1'),
  SESSION_SECRET: z.string().min(16),
  DB_HOST: z.string().default('127.0.0.1'),
  DB_PORT: z.coerce.number().int().positive().default(3306),
  DB_USER: z.string().min(1),
  DB_PASSWORD: z.string(),
  DB_NAME: z.string().min(1),
  ADMIN_USERNAME: z.string().min(1).default('admin'),
  ADMIN_PASSWORD: z.string().min(1),
  QUESTION_IMAGES_DIR: z.string().min(1).default('images'),
  AI_TRAINER_STRUCTURED_EXPLANATIONS_FILE: z.string()
    .min(1)
    .default(DEFAULT_STRUCTURED_QUESTION_EXPLANATION_FILE_PATH),
  AI_OPENAI_BASE_URL: z.string().url().optional(),
  OPENAI_BASE_URL: z.string().url().optional(),
  AI_OPENAI_API_KEY: z.string().optional(),
  OPENAI_API_KEY: z.string().optional(),
  AI_OPENAI_MODEL: z.string().min(1).default(DEFAULT_AI_MODEL),
  AI_OPENAI_REASONING_EFFORT: z.enum(AI_REASONING_EFFORT_VALUES).default(DEFAULT_AI_REASONING_EFFORT),
  AI_OPENAI_TIMEOUT_MS: z.coerce.number().int().positive().default(DEFAULT_AI_TIMEOUT_MS),
  AI_OPENAI_MAX_OUTPUT_TOKENS: z.coerce.number().int().positive().default(DEFAULT_AI_MAX_OUTPUT_TOKENS),
  AI_OPENAI_STORE: z.enum(['true', 'false']).default('false'),
}).passthrough();

type ParsedEnvironment = z.infer<typeof CONFIG_SCHEMA>;

export function loadConfig(): AppConfig {
  const environment = parseEnvironment();
  return {
    port: environment.PORT,
    host: environment.HOST,
    sessionSecret: environment.SESSION_SECRET,
    database: {
      host: environment.DB_HOST,
      port: environment.DB_PORT,
      user: environment.DB_USER,
      password: environment.DB_PASSWORD,
      database: environment.DB_NAME,
    },
    admin: {
      username: environment.ADMIN_USERNAME,
      password: environment.ADMIN_PASSWORD,
    },
    questionImagesDir: resolveProjectPath(environment.QUESTION_IMAGES_DIR),
    structuredQuestionExplanationFilePath: resolveProjectPath(
      environment.AI_TRAINER_STRUCTURED_EXPLANATIONS_FILE,
    ),
    ai: loadAiConfig(environment),
  };
}

function resolveProjectPath(configuredPath: string): string {
  return path.isAbsolute(configuredPath)
    ? path.normalize(configuredPath)
    : path.resolve(PROJECT_ROOT_PATH, configuredPath);
}

function parseEnvironment(): ParsedEnvironment {
  const result = CONFIG_SCHEMA.safeParse(process.env);
  if (result.success) {
    return result.data;
  }

  const issueSummary = result.error.issues
    .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
    .join('; ');
  throw new Error(`Invalid environment configuration: ${issueSummary}`);
}

function loadAiConfig(environment: ParsedEnvironment): AppConfig['ai'] {
  const apiKey = environment.AI_OPENAI_API_KEY ?? environment.OPENAI_API_KEY;
  if (!apiKey) {
    return undefined;
  }

  return {
    baseUrl: environment.AI_OPENAI_BASE_URL ?? environment.OPENAI_BASE_URL ?? DEFAULT_AI_BASE_URL,
    apiKey,
    model: environment.AI_OPENAI_MODEL,
    reasoningEffort: environment.AI_OPENAI_REASONING_EFFORT,
    timeoutMs: environment.AI_OPENAI_TIMEOUT_MS,
    maxOutputTokens: environment.AI_OPENAI_MAX_OUTPUT_TOKENS,
    store: environment.AI_OPENAI_STORE === 'true',
  };
}
