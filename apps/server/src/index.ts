import { createApp } from './app.js';
import { createOpenAiCompatibleAssistant } from './ai/openai-compatible-client.js';
import { loadConfig } from './config.js';
import { createMySqlPool, createMySqlSessionStore, getMySqlPoolMetrics } from './db/connection.js';
import { createMySqlRepository } from './db/mysql-repository.js';
import { logger } from './infra/logger.js';
import { registerGracefulShutdown } from './infra/shutdown.js';
import { SESSION_COOKIE_MAX_AGE_MS } from './middleware/auth.js';

const config = loadConfig();
const pool = createMySqlPool(config.database);
const repository = createMySqlRepository(pool);
const sessionStore = createMySqlSessionStore(pool, SESSION_COOKIE_MAX_AGE_MS);
const aiAssistant = config.ai ? createOpenAiCompatibleAssistant(config.ai) : undefined;
const app = createApp({
  repository,
  sessionSecret: config.sessionSecret,
  questionImagesDir: config.questionImagesDir,
  aiAssistant,
  sessionStore,
  secureCookies: process.env.NODE_ENV === 'production',
  trustProxy: process.env.NODE_ENV === 'production' ? 1 : undefined,
  healthCheck: async () => {
    await pool.query('SELECT 1');
    return {
      pool: getMySqlPoolMetrics(pool),
    };
  },
});

const server = app.listen(config.port, config.host, () => {
  logger.info({ host: config.host, port: config.port }, 'xqq-study server listening');
});

registerGracefulShutdown({
  server,
  logger,
  cleanupTasks: [
    async () => {
      await sessionStore.close?.();
    },
    async () => {
      await pool.end();
    },
  ],
});
