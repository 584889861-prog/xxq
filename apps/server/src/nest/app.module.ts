import { Inject, MiddlewareConsumer, Module, NestModule, RequestMethod } from '@nestjs/common';
import type { Express, NextFunction, Request, Response } from 'express';
import type { Pool } from 'mysql2/promise';
import { createApp } from '../app.js';
import { createOpenAiCompatibleAssistant, type StudyAiAssistant } from '../ai/openai-compatible-client.js';
import { loadConfig, type AppConfig } from '../config.js';
import {
  createMySqlPool,
  createMySqlSessionStore,
  getMySqlPoolMetrics,
  type ClosableSessionStore,
} from '../db/connection.js';
import { createMySqlRepository } from '../db/mysql-repository.js';
import type { StudyRepository } from '../db/repository.js';
import { SESSION_COOKIE_MAX_AGE_MS } from '../middleware/auth.js';
import type { HealthCheckResult } from '../routes/types.js';
import { InfrastructureLifecycleService } from './infrastructure-lifecycle.service.js';
import {
  AI_ASSISTANT,
  APP_CONFIG,
  HEALTH_CHECK,
  LEGACY_EXPRESS_APP,
  MYSQL_POOL,
  SESSION_STORE,
  STUDY_REPOSITORY,
} from './tokens.js';

const LOOPBACK_TRUST_PROXY = 'loopback';
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);
const PRODUCTION_ENVIRONMENT = 'production';

type HealthCheckProvider = () => Promise<HealthCheckResult | void>;

@Module({
  providers: [
    {
      provide: APP_CONFIG,
      useFactory: loadConfig,
    },
    {
      provide: MYSQL_POOL,
      useFactory: (config: AppConfig) => createMySqlPool(config.database),
      inject: [APP_CONFIG],
    },
    {
      provide: STUDY_REPOSITORY,
      useFactory: (pool: Pool) => createMySqlRepository(pool),
      inject: [MYSQL_POOL],
    },
    {
      provide: SESSION_STORE,
      useFactory: (pool: Pool) => createMySqlSessionStore(pool, SESSION_COOKIE_MAX_AGE_MS),
      inject: [MYSQL_POOL],
    },
    {
      provide: AI_ASSISTANT,
      useFactory: (config: AppConfig): StudyAiAssistant | undefined => {
        return config.ai ? createOpenAiCompatibleAssistant(config.ai) : undefined;
      },
      inject: [APP_CONFIG],
    },
    {
      provide: HEALTH_CHECK,
      useFactory: (pool: Pool): HealthCheckProvider => {
        return async () => {
          await pool.query('SELECT 1');
          return {
            pool: getMySqlPoolMetrics(pool),
          };
        };
      },
      inject: [MYSQL_POOL],
    },
    {
      provide: LEGACY_EXPRESS_APP,
      useFactory: (
        config: AppConfig,
        repository: StudyRepository,
        sessionStore: ClosableSessionStore,
        aiAssistant: StudyAiAssistant | undefined,
        healthCheck: HealthCheckProvider,
      ) => {
        const shouldTrustLoopbackProxy = LOOPBACK_HOSTS.has(config.host);
        return createApp({
          repository,
          sessionSecret: config.sessionSecret,
          questionImagesDir: config.questionImagesDir,
          aiAssistant,
          sessionStore,
          secureCookies: process.env.NODE_ENV === PRODUCTION_ENVIRONMENT,
          trustProxy: shouldTrustLoopbackProxy ? LOOPBACK_TRUST_PROXY : undefined,
          healthCheck,
        });
      },
      inject: [APP_CONFIG, STUDY_REPOSITORY, SESSION_STORE, AI_ASSISTANT, HEALTH_CHECK],
    },
    InfrastructureLifecycleService,
  ],
})
export class AppModule implements NestModule {
  constructor(@Inject(LEGACY_EXPRESS_APP) private readonly legacyExpressApp: Express) {}

  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply((request: Request, response: Response, next: NextFunction) => {
        this.legacyExpressApp(request, response, next);
      })
      .forRoutes({ path: '*', method: RequestMethod.ALL });
  }
}
