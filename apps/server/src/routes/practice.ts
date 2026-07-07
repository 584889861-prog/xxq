import { Router } from 'express';
import type { PracticeMode } from '../db/repository.js';
import { serializeQuestion } from '../core/serializer.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody, validateParams } from '../middleware/validate.js';
import { ID_PARAM_SCHEMA } from '../schemas/common.schema.js';
import { CREATE_PRACTICE_SCHEMA, SUBMIT_ANSWER_SCHEMA } from '../schemas/practice.schema.js';
import type { RouteDependencies } from './types.js';

export function createPracticeRouter(input: RouteDependencies) {
  const router = Router();
  const auth = requireAuth(input.repository);

  router.post('/practice/sessions', auth, validateBody(CREATE_PRACTICE_SCHEMA), async (request, response) => {
    const body = request.body;
    const sessionResult = await input.repository.createPracticeSession({
      userId: request.user.id,
      mode: body.mode as PracticeMode,
      limit: body.limit,
      questionBankExamId: body.questionBankExamId,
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
    const questions = await input.repository.getPracticeQuestions(request.user.id, sessionResult.id);
    response.json({
      session: sessionResult,
      questions: questions.map((question) => serializeQuestion(question, false)),
    });
  });

  router.get('/practice/sessions/:id/questions', auth, validateParams(ID_PARAM_SCHEMA), async (request, response) => {
    const questions = await input.repository.getPracticeQuestions(request.user.id, response.locals.params.id);
    response.json({ questions: questions.map((question) => serializeQuestion(question, false)) });
  });

  router.post('/practice/sessions/:id/answers', auth, validateParams(ID_PARAM_SCHEMA), validateBody(SUBMIT_ANSWER_SCHEMA), async (request, response) => {
    const body = request.body;
    const answerResult = await input.repository.recordPracticeAnswer({
      userId: request.user.id,
      sessionId: response.locals.params.id,
      questionId: body.questionId,
      answers: body.answers,
      elapsedSeconds: body.elapsedSeconds,
    });

    response.json({
      result: answerResult.result,
      question: serializeQuestion(answerResult.question, true),
      state: answerResult.state,
    });
  });

  router.delete('/practice/progress', auth, async (request, response) => {
    await input.repository.resetPracticeProgress(request.user.id);
    response.json({ ok: true });
  });

  return router;
}
