import { Router } from 'express';
import type { ConfigRouteDependencies } from './types.js';

export function createConfigRouter(input: ConfigRouteDependencies) {
  const router = Router();

  router.get('/config', (_request, response) => {
    response.json(input.publicConfig);
  });

  return router;
}
