import { Router } from 'express';
import { ACTIVE_PRODUCT_CONTEXT } from '@xqq-study/shared';
import type { QuestionBankScope } from '../db/repository.js';
import { requireAuth } from '../middleware/auth.js';
import type { RouteDependencies } from './types.js';

const ACTIVE_QUESTION_BANK_SCOPE = {
  questionBankExamId: ACTIVE_PRODUCT_CONTEXT.questionBankExamId,
} satisfies QuestionBankScope;

export function createStatsRouter(input: RouteDependencies) {
  const router = Router();

  router.get('/stats/overview', requireAuth(input.repository), async (request, response) => {
    response.json(await input.repository.getStats(request.user.id, ACTIVE_QUESTION_BANK_SCOPE));
  });

  return router;
}
