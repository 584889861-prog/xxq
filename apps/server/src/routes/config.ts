import { Router } from 'express';
import type { ConfigRouteDependencies } from './types.js';

const PUBLIC_CONFIG_CACHE_CONTROL = 'public, max-age=300, stale-while-revalidate=600';

export function createConfigRouter(input: ConfigRouteDependencies) {
  const router = Router();

  router.get('/config', (_request, response) => {
    response.setHeader('Cache-Control', PUBLIC_CONFIG_CACHE_CONTROL);
    response.json(input.publicConfig);
  });

  return router;
}
