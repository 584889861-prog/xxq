import { Router } from 'express';
import { ACTIVE_PRODUCT_CONTEXT } from '@xqq-study/shared';
import { NotFoundError } from '../core/errors.js';
import type { QuestionBankScope, WrongBookCategory, WrongReasonType } from '../db/repository.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody, validateParams, validateQuery } from '../middleware/validate.js';
import { ID_PARAM_SCHEMA } from '../schemas/common.schema.js';
import { LIST_WRONG_BOOK_QUERY_SCHEMA, MARK_WRONG_REASON_SCHEMA } from '../schemas/wrong-book.schema.js';
import type { RouteDependencies } from './types.js';

const ACTIVE_QUESTION_BANK_SCOPE = {
  questionBankExamId: ACTIVE_PRODUCT_CONTEXT.questionBankExamId,
} satisfies QuestionBankScope;

export function createWrongBookRouter(input: RouteDependencies) {
  const router = Router();
  const auth = requireAuth(input.repository);

  router.get('/wrong-book/summary', auth, async (request, response) => {
    response.json(await input.repository.getWrongBookSummary(request.user.id, ACTIVE_QUESTION_BANK_SCOPE));
  });

  router.get('/wrong-book/questions', auth, validateQuery(LIST_WRONG_BOOK_QUERY_SCHEMA), async (request, response) => {
    const query = response.locals.query;
    const questions = await input.repository.listWrongBookQuestions({
      userId: request.user.id,
      ...ACTIVE_QUESTION_BANK_SCOPE,
      category: query.category as WrongBookCategory,
      limit: query.limit,
      offset: query.offset,
    });
    response.json({ questions });
  });

  router.get('/wrong-book/questions/:id', auth, validateParams(ID_PARAM_SCHEMA), async (request, response) => {
    const detail = await input.repository.getWrongBookQuestionDetail(
      request.user.id,
      response.locals.params.id,
      ACTIVE_QUESTION_BANK_SCOPE
    );
    if (!detail) {
      throw new NotFoundError('错题不存在');
    }
    response.json({ detail });
  });

  router.post('/wrong-book/questions/:id/reasons', auth, validateParams(ID_PARAM_SCHEMA), validateBody(MARK_WRONG_REASON_SCHEMA), async (request, response) => {
    const record = await input.repository.markWrongReason({
      userId: request.user.id,
      questionId: response.locals.params.id,
      ...ACTIVE_QUESTION_BANK_SCOPE,
      attemptId: request.body.attemptId,
      reasonType: request.body.reasonType as WrongReasonType,
    });
    response.json({ record });
  });

  return router;
}
