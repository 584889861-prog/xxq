import type { PublicAppConfig } from '@xqq-study/shared';
import type { Store } from 'express-session';
import type { StudyAiAssistant } from '../ai/openai-compatible-client.js';
import type { StudyRepository } from '../db/repository.js';

export interface HealthCheckResult {
  status?: 'ok' | 'degraded';
  [key: string]: unknown;
}

export interface CreateAppInput {
  repository: StudyRepository;
  sessionSecret: string;
  questionImagesDir?: string;
  questionImageDirs?: readonly string[];
  aiAssistant?: StudyAiAssistant;
  sessionStore?: Store;
  secureCookies?: boolean;
  trustProxy?: boolean | number | string;
  healthCheck?: () => Promise<HealthCheckResult | void>;
}

export interface RouteDependencies {
  repository: StudyRepository;
  aiAssistant?: StudyAiAssistant;
  healthCheck?: () => Promise<HealthCheckResult | void>;
}

export interface ConfigRouteDependencies {
  publicConfig: PublicAppConfig;
}
