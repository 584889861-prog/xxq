import { Router } from 'express';
import type { HealthCheckResult, RouteDependencies } from './types.js';

const SERVICE_STATUS = 'ok';
const DEGRADED_STATUS = 'degraded';
const ERROR_STATUS = 'error';

export function createHealthRouter(input: Pick<RouteDependencies, 'healthCheck'>) {
  const router = Router();

  router.get('/health', (_request, response) => {
    response.json({
      status: SERVICE_STATUS,
      uptime: Math.round(process.uptime()),
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  });

  router.get('/health/db', async (_request, response) => {
    try {
      const checkResult = await input.healthCheck?.();
      const status = resolveHealthStatus(checkResult);
      response.status(status === SERVICE_STATUS ? 200 : 503).json({
        status,
        timestamp: new Date().toISOString(),
        ...(checkResult ?? {}),
      });
    } catch {
      response.status(503).json({
        status: ERROR_STATUS,
        timestamp: new Date().toISOString(),
      });
    }
  });

  return router;
}

function resolveHealthStatus(checkResult: HealthCheckResult | void): typeof SERVICE_STATUS | typeof DEGRADED_STATUS {
  if (checkResult?.status === DEGRADED_STATUS) {
    return DEGRADED_STATUS;
  }

  const pool = checkResult?.pool as { status?: string } | undefined;
  if (pool?.status === DEGRADED_STATUS) {
    return DEGRADED_STATUS;
  }

  return SERVICE_STATUS;
}
