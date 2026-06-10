import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import type { Pool } from 'mysql2/promise';
import type { ClosableSessionStore } from '../db/connection.js';
import { logger } from '../infra/logger.js';
import { MYSQL_POOL, SESSION_STORE } from './tokens.js';

@Injectable()
export class InfrastructureLifecycleService implements OnApplicationShutdown {
  private cleanupStarted = false;

  constructor(
    @Inject(MYSQL_POOL) private readonly pool: Pool,
    @Inject(SESSION_STORE) private readonly sessionStore: ClosableSessionStore,
  ) {}

  async onApplicationShutdown(signal?: string): Promise<void> {
    if (this.cleanupStarted) {
      return;
    }
    this.cleanupStarted = true;

    logger.info({ signal }, 'NestJS infrastructure shutdown started');
    await Promise.all([
      this.closeSessionStore(),
      this.pool.end(),
    ]);
    logger.info({ signal }, 'NestJS infrastructure shutdown completed');
  }

  private async closeSessionStore(): Promise<void> {
    await this.sessionStore.close?.();
  }
}
