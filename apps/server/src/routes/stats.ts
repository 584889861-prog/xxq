import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import type { RouteDependencies } from './types.js';

export function createStatsRouter(input: RouteDependencies) {
  const router = Router();

  router.get('/stats/overview', requireAuth(input.repository), async (request, response) => {
    response.json(await input.repository.getStats(request.user.id));
  });

  return router;
}
