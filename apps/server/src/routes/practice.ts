import { Router } from 'express';
import { ACTIVE_PRODUCT_CONTEXT } from '@xqq-study/shared';
import { BadRequestError, NotFoundError } from '../core/errors.js';
import type { PracticeMode, QuestionBankScope, StudyQuestion } from '../db/repository.js';
import { serializeQuestion } from '../core/serializer.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody, validateParams } from '../middleware/validate.js';
import { ID_PARAM_SCHEMA } from '../schemas/common.schema.js';
import { CREATE_PRACTICE_SCHEMA, SUBMIT_ANSWER_SCHEMA } from '../schemas/practice.schema.js';
import type { RouteDependencies } from './types.js';

const ACTIVE_QUESTION_BANK_SCOPE = {
  questionBankExamId: ACTIVE_PRODUCT_CONTEXT.questionBankExamId,
} satisfies QuestionBankScope;
const INACTIVE_QUESTION_BANK_ERROR_MESSAGE = '当前仅支持人工智能训练师题库';
const QUESTION_NOT_IN_PRACTICE_ERROR_MESSAGE = 'Question is not part of this practice session';

export function createPracticeRouter(input: RouteDependencies) {
  const router = Router();
  const auth = requireAuth(input.repository);

  router.post('/practice/sessions', auth, validateBody(CREATE_PRACTICE_SCHEMA), async (request, response) => {
    const body = request.body;
    assertActiveQuestionBank(body.questionBankExamId);
    const sessionResult = await input.repository.createPracticeSession({
      userId: request.user.id,
      mode: body.mode as PracticeMode,
      limit: body.limit,
      ...ACTIVE_QUESTION_BANK_SCOPE,
      questionId: body.questionId,
      questionNumber: body.questionNumber,
      questionIds: body.questionIds,
      chapter: body.chapter,
      knowledgePoint: body.knowledgePoint,
      type: body.type,
      difficulty: body.difficulty,
      tag: body.tag,
      keyword: body.keyword,
      skipMastered: body.skipMastered,
    });
    const questions = await getActivePracticeQuestions(input, request.user.id, sessionResult.id);
    response.json({
      session: sessionResult,
      questions: questions.map((question) => serializeQuestion(question, false)),
    });
  });

  router.get('/practice/sessions/:id/questions', auth, validateParams(ID_PARAM_SCHEMA), async (request, response) => {
    const questions = await getActivePracticeQuestions(input, request.user.id, response.locals.params.id);
    response.json({ questions: questions.map((question) => serializeQuestion(question, false)) });
  });

  router.post('/practice/sessions/:id/answers', auth, validateParams(ID_PARAM_SCHEMA), validateBody(SUBMIT_ANSWER_SCHEMA), async (request, response) => {
    const body = request.body;
    const questions = await input.repository.getPracticeQuestions(
      request.user.id,
      response.locals.params.id,
      ACTIVE_QUESTION_BANK_SCOPE
    );
    if (!questions.some((question) => question.id === body.questionId)) {
      throw new BadRequestError(QUESTION_NOT_IN_PRACTICE_ERROR_MESSAGE);
    }
    const answerResult = await input.repository.recordPracticeAnswer({
      userId: request.user.id,
      sessionId: response.locals.params.id,
      questionId: body.questionId,
      answers: body.answers,
      elapsedSeconds: body.elapsedSeconds,
      ...ACTIVE_QUESTION_BANK_SCOPE,
    });

    response.json({
      result: answerResult.result,
      question: serializeQuestion(answerResult.question, true),
      state: answerResult.state,
    });
  });

  router.delete('/practice/progress', auth, async (request, response) => {
    await input.repository.resetPracticeProgress(request.user.id, ACTIVE_QUESTION_BANK_SCOPE);
    response.json({ ok: true });
  });

  return router;
}

function assertActiveQuestionBank(requestedQuestionBankExamId: number | undefined): void {
  if (requestedQuestionBankExamId !== undefined && requestedQuestionBankExamId !== ACTIVE_QUESTION_BANK_SCOPE.questionBankExamId) {
    throw new BadRequestError(INACTIVE_QUESTION_BANK_ERROR_MESSAGE);
  }
}

async function getActivePracticeQuestions(
  input: RouteDependencies,
  userId: number,
  sessionId: number
): Promise<StudyQuestion[]> {
  const session = await input.repository.getPracticeSession(userId, sessionId, ACTIVE_QUESTION_BANK_SCOPE);
  if (!session) {
    throw new NotFoundError('练习不存在');
  }
  const questions = await input.repository.getPracticeQuestions(userId, sessionId, ACTIVE_QUESTION_BANK_SCOPE);
  if (questions.some((question) => question.questionBankExamId !== ACTIVE_QUESTION_BANK_SCOPE.questionBankExamId)) {
    throw new NotFoundError('练习不存在');
  }
  return questions;
}
