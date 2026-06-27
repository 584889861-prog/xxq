import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import type { RouteDependencies } from './types.js';

export function createLearningCenterRouter(input: RouteDependencies) {
  const router = Router();
  const auth = requireAuth(input.repository);

  router.get('/learning-center', auth, async (request, response) => {
    response.json(await input.repository.getLearningCenter(request.user.id));
  });

  return router;
}
