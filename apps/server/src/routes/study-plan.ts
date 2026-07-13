import { Router } from 'express';
import { ACTIVE_PRODUCT_CONTEXT } from '@xqq-study/shared';
import type { QuestionBankScope } from '../db/repository.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody, validateQuery } from '../middleware/validate.js';
import { STUDY_PLAN_SCHEMA, TODAY_REVIEW_QUERY_SCHEMA } from '../schemas/study-plan.schema.js';
import type { RouteDependencies } from './types.js';

const ACTIVE_QUESTION_BANK_SCOPE = {
  questionBankExamId: ACTIVE_PRODUCT_CONTEXT.questionBankExamId,
} satisfies QuestionBankScope;

export function createStudyPlanRouter(input: RouteDependencies) {
  const router = Router();
  const auth = requireAuth(input.repository);

  router.put('/study-plan', auth, validateBody(STUDY_PLAN_SCHEMA), async (request, response) => {
    const plan = await input.repository.upsertStudyPlan(request.user.id, request.body, ACTIVE_QUESTION_BANK_SCOPE);
    response.json({ plan });
  });

  router.get('/study-plan', auth, async (request, response) => {
    const plan = await input.repository.getStudyPlan(request.user.id, ACTIVE_QUESTION_BANK_SCOPE);
    response.json({ plan });
  });

  router.get('/study-plan/today', auth, async (request, response) => {
    const task = await input.repository.getTodayStudyTask(request.user.id, ACTIVE_QUESTION_BANK_SCOPE);
    response.json({ task });
  });

  router.get('/study-plan/review-today', auth, validateQuery(TODAY_REVIEW_QUERY_SCHEMA), async (request, response) => {
    const query = response.locals.query;
    const plan = await input.repository.getTodayReviewPlan({
      userId: request.user.id,
      ...ACTIVE_QUESTION_BANK_SCOPE,
      intensity: query.intensity,
      mode: query.mode,
    });
    response.json({ plan });
  });

  return router;
}
