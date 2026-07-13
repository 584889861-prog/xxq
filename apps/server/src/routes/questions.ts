import { Router } from 'express';
import { ACTIVE_PRODUCT_CONTEXT } from '@xqq-study/shared';
import type { MasteryState, QuestionBankScope } from '../db/repository.js';
import { NotFoundError } from '../core/errors.js';
import { serializeQuestion } from '../core/serializer.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody, validateParams, validateQuery } from '../middleware/validate.js';
import { CONTENT_SCHEMA, ID_PARAM_SCHEMA } from '../schemas/common.schema.js';
import { SEARCH_QUESTIONS_SCHEMA, UPDATE_QUESTION_SCHEMA, UPDATE_STATE_SCHEMA } from '../schemas/question.schema.js';
import type { RouteDependencies } from './types.js';

const ACTIVE_QUESTION_BANK_SCOPE = {
  questionBankExamId: ACTIVE_PRODUCT_CONTEXT.questionBankExamId,
} satisfies QuestionBankScope;

export function createQuestionsRouter(input: RouteDependencies) {
  const router = Router();
  const auth = requireAuth(input.repository);

  router.get('/banks/:bankId/categories', auth, async (request, response) => {
    response.json(await input.repository.getCategories(request.user.id, ACTIVE_QUESTION_BANK_SCOPE));
  });

  router.get('/questions', auth, validateQuery(SEARCH_QUESTIONS_SCHEMA), async (request, response) => {
    const { includeAnswer, ...searchQuery } = response.locals.query;
    const questions = await input.repository.searchQuestions({
      userId: request.user.id,
      ...searchQuery,
      ...ACTIVE_QUESTION_BANK_SCOPE,
    });
    response.json({ questions: questions.map((question) => serializeQuestion(question, includeAnswer === 'true')) });
  });

  router.get('/questions/:id', auth, validateParams(ID_PARAM_SCHEMA), async (request, response) => {
    const question = await input.repository.getQuestion(request.user.id, response.locals.params.id, ACTIVE_QUESTION_BANK_SCOPE);
    if (!question) {
      throw new NotFoundError('题目不存在');
    }

    response.json({ question: serializeQuestion(question, true) });
  });

  router.patch('/questions/:id', auth, validateParams(ID_PARAM_SCHEMA), validateBody(UPDATE_QUESTION_SCHEMA), async (_request, response) => {
    await requireActiveQuestion(input, _request.user.id, response.locals.params.id);
    const question = await input.repository.updateQuestion({
      questionId: response.locals.params.id,
      ...response.locals.body,
    });
    response.json({ question: serializeQuestion(question, true) });
  });

  router.patch('/questions/:id/state', auth, validateParams(ID_PARAM_SCHEMA), validateBody(UPDATE_STATE_SCHEMA), async (request, response) => {
    const body = request.body;
    const state = await input.repository.updateQuestionState({
      userId: request.user.id,
      questionId: response.locals.params.id,
      ...ACTIVE_QUESTION_BANK_SCOPE,
      isFavorite: body.isFavorite,
      isImportant: body.isImportant,
      mastery: body.mastery as MasteryState | null | undefined,
      reviewLevel: body.reviewLevel,
      nextReviewAt: body.nextReviewAt,
    });
    response.json({ state });
  });

  router.post('/questions/:id/notes', auth, validateParams(ID_PARAM_SCHEMA), validateBody(CONTENT_SCHEMA), async (request, response) => {
    await requireActiveQuestion(input, request.user.id, response.locals.params.id);
    const note = await input.repository.addQuestionNote({
      userId: request.user.id,
      questionId: response.locals.params.id,
      content: request.body.content,
    });
    response.json({ note });
  });

  router.post('/questions/:id/feedback', auth, validateParams(ID_PARAM_SCHEMA), validateBody(CONTENT_SCHEMA), async (request, response) => {
    await requireActiveQuestion(input, request.user.id, response.locals.params.id);
    const feedback = await input.repository.addQuestionFeedback({
      userId: request.user.id,
      questionId: response.locals.params.id,
      content: request.body.content,
    });
    response.json({ feedback });
  });

  router.post('/questions/:id/comments', auth, validateParams(ID_PARAM_SCHEMA), validateBody(CONTENT_SCHEMA), async (request, response) => {
    await requireActiveQuestion(input, request.user.id, response.locals.params.id);
    const comment = await input.repository.addQuestionComment({
      userId: request.user.id,
      questionId: response.locals.params.id,
      content: request.body.content,
    });
    response.json({ comment });
  });

  router.get('/questions/:id/interactions', auth, validateParams(ID_PARAM_SCHEMA), async (request, response) => {
    await requireActiveQuestion(input, request.user.id, response.locals.params.id);
    response.json(await input.repository.getQuestionInteractions(request.user.id, response.locals.params.id));
  });

  return router;
}

async function requireActiveQuestion(input: RouteDependencies, userId: number, questionId: number): Promise<void> {
  const question = await input.repository.getQuestion(userId, questionId, ACTIVE_QUESTION_BANK_SCOPE);
  if (!question) {
    throw new NotFoundError('题目不存在');
  }
}
