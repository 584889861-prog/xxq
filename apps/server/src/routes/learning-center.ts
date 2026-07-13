import { Router } from 'express';
import { ACTIVE_PRODUCT_CONTEXT } from '@xqq-study/shared';
import type { QuestionBankScope } from '../db/repository.js';
import { requireAuth } from '../middleware/auth.js';
import type { RouteDependencies } from './types.js';

const ACTIVE_QUESTION_BANK_SCOPE = {
  questionBankExamId: ACTIVE_PRODUCT_CONTEXT.questionBankExamId,
} satisfies QuestionBankScope;

export function createLearningCenterRouter(input: RouteDependencies) {
  const router = Router();
  const auth = requireAuth(input.repository);

  router.get('/learning-center', auth, async (request, response) => {
    response.json(await input.repository.getLearningCenter(request.user.id, ACTIVE_QUESTION_BANK_SCOPE));
  });

  return router;
}
