import dotenv from 'dotenv';

dotenv.config();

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
}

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
      database: requiredEnv('DB_NAME')
    },
    admin: {
      username: process.env.ADMIN_USERNAME ?? 'admin',
      password: requiredEnv('ADMIN_PASSWORD')
    },
    questionImagesDir: process.env.QUESTION_IMAGES_DIR ?? 'data/raw/images'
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
