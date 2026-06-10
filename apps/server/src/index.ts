import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { AppConfig } from './config.js';
import { logger } from './infra/logger.js';
import { AppModule } from './nest/app.module.js';
import { APP_CONFIG } from './nest/tokens.js';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { logger: false });
  app.enableShutdownHooks();

  const config = app.get<AppConfig>(APP_CONFIG);
  await app.listen(config.port, config.host);

  logger.info({ host: config.host, port: config.port }, 'xqq-study NestJS server listening');
}

void bootstrap().catch((error: unknown) => {
  logger.fatal({ error }, 'xqq-study NestJS server failed to start');
  process.exitCode = 1;
});
