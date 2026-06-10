import type { Server } from 'node:http';
import type { Logger } from 'pino';

interface RegisterGracefulShutdownInput {
  server: Server;
  logger: Logger;
  cleanupTasks: Array<() => Promise<void>>;
  timeoutMs?: number;
}

const DEFAULT_SHUTDOWN_TIMEOUT_MS = 10_000;
const SHUTDOWN_SIGNALS: NodeJS.Signals[] = ['SIGTERM', 'SIGINT'];

export function registerGracefulShutdown(input: RegisterGracefulShutdownInput): void {
  let shutdownStarted = false;

  const shutdown = async (signal: NodeJS.Signals) => {
    if (shutdownStarted) {
      return;
    }
    shutdownStarted = true;
    input.logger.info({ signal }, 'server shutdown started');

    const forceExitTimer = setTimeout(() => {
      input.logger.error({ signal }, 'server shutdown timed out');
      process.exitCode = 1;
      process.exit();
    }, input.timeoutMs ?? DEFAULT_SHUTDOWN_TIMEOUT_MS);
    forceExitTimer.unref();

    try {
      await closeServer(input.server);
      await Promise.all(input.cleanupTasks.map((cleanupTask) => cleanupTask()));
      clearTimeout(forceExitTimer);
      input.logger.info({ signal }, 'server shutdown completed');
      process.exitCode = 0;
    } catch (error) {
      clearTimeout(forceExitTimer);
      input.logger.error({ error, signal }, 'server shutdown failed');
      process.exitCode = 1;
    }
  };

  for (const signal of SHUTDOWN_SIGNALS) {
    process.once(signal, () => {
      void shutdown(signal);
    });
  }
}

function closeServer(server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    server.close((error) => {
      if (error) {
        reject(error);
        return;
      }

      resolve();
    });
  });
}
