import { Router } from 'express';
import type { RouteDependencies } from './types.js';

const SERVICE_STATUS = 'ok';

export function createHealthRouter(input: Pick<RouteDependencies, 'healthCheck'>) {
  const router = Router();

  router.get('/health', (_request, response) => {
    response.json({
      status: SERVICE_STATUS,
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  });

  router.get('/health/db', async (_request, response) => {
    if (input.healthCheck) {
      await input.healthCheck();
    }

    response.json({
      status: SERVICE_STATUS,
      timestamp: new Date().toISOString(),
    });
  });

  return router;
}
