import dotenv from 'dotenv';

dotenv.config();
dotenv.config({ path: '.env.local', override: true });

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
  ai?: {
    baseUrl: string;
    apiKey: string;
    model: string;
    timeoutMs: number;
    maxOutputTokens: number;
    store: boolean;
  };
}

const DEFAULT_AI_BASE_URL = 'https://api.185101.xyz/v1';
const DEFAULT_AI_MODEL = 'gpt-5.4-mini';
const DEFAULT_AI_TIMEOUT_MS = 45_000;
const DEFAULT_AI_MAX_OUTPUT_TOKENS = 4096;

export function loadConfig(): AppConfig {
  return {
    port: numberFromEnv('PORT', 3001),
    host: process.env.HOST ?? '127.0.0.1',
    sessionSecret: requiredEnv('SESSION_SECRET'),
    database: {
      host: process.env.DB_HOST ?? '127.0.0.1',
      port: numberFromEnv('DB_PORT', 3306),
      user: requiredEnv('DB_USER'),
      password: requiredEnv('DB_PASSWORD'),
      database: requiredEnv('DB_NAME'),
    },
    admin: {
      username: process.env.ADMIN_USERNAME ?? 'admin',
      password: requiredEnv('ADMIN_PASSWORD'),
    },
    questionImagesDir: process.env.QUESTION_IMAGES_DIR ?? 'images',
    ai: loadAiConfig(),
  };
}

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable ${name}`);
  }
  return value;
}

function numberFromEnv(name: string, defaultValue: number): number {
  const value = process.env[name];
  if (!value) {
    return defaultValue;
  }

  const parsedValue = Number(value);
  if (!Number.isFinite(parsedValue)) {
    throw new Error(`Invalid numeric environment variable ${name}`);
  }
  return parsedValue;
}

function booleanFromEnv(name: string, defaultValue: boolean): boolean {
  const value = process.env[name];
  if (!value) {
    return defaultValue;
  }

  if (value === 'true') {
    return true;
  }

  if (value === 'false') {
    return false;
  }

  throw new Error(`Invalid boolean environment variable ${name}`);
}

function loadAiConfig(): AppConfig['ai'] {
  const apiKey = process.env.AI_OPENAI_API_KEY ?? process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return undefined;
  }

  return {
    baseUrl: process.env.AI_OPENAI_BASE_URL ?? process.env.OPENAI_BASE_URL ?? DEFAULT_AI_BASE_URL,
    apiKey,
    model: process.env.AI_OPENAI_MODEL ?? DEFAULT_AI_MODEL,
    timeoutMs: numberFromEnv('AI_OPENAI_TIMEOUT_MS', DEFAULT_AI_TIMEOUT_MS),
    maxOutputTokens: numberFromEnv('AI_OPENAI_MAX_OUTPUT_TOKENS', DEFAULT_AI_MAX_OUTPUT_TOKENS),
    store: booleanFromEnv('AI_OPENAI_STORE', false),
  };
}
