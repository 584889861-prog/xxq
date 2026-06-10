import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { STUDY_PLAN_SCHEMA } from '../schemas/study-plan.schema.js';
import type { RouteDependencies } from './types.js';

export function createStudyPlanRouter(input: RouteDependencies) {
  const router = Router();
  const auth = requireAuth(input.repository);

  router.put('/study-plan', auth, validateBody(STUDY_PLAN_SCHEMA), async (request, response) => {
    const plan = await input.repository.upsertStudyPlan(request.user.id, request.body);
    response.json({ plan });
  });

  router.get('/study-plan', auth, async (request, response) => {
    const plan = await input.repository.getStudyPlan(request.user.id);
    response.json({ plan });
  });

  router.get('/study-plan/today', auth, async (request, response) => {
    const task = await input.repository.getTodayStudyTask(request.user.id);
    response.json({ task });
  });

  return router;
}
