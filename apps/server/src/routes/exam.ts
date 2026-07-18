import { Router } from 'express';
import { ACTIVE_PRODUCT_CONTEXT } from '@xqq-study/shared';
import type { QuestionBankScope } from '../db/repository.js';
import { serializeQuestion } from '../core/serializer.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody, validateParams } from '../middleware/validate.js';
import { ID_PARAM_SCHEMA } from '../schemas/common.schema.js';
import { CREATE_EXAM_SCHEMA, SUBMIT_EXAM_SCHEMA } from '../schemas/exam.schema.js';
import type { RouteDependencies } from './types.js';

const ACTIVE_QUESTION_BANK_SCOPE = {
  questionBankExamId: ACTIVE_PRODUCT_CONTEXT.questionBankExamId,
} satisfies QuestionBankScope;

export function createExamRouter(input: RouteDependencies) {
  const router = Router();
  const auth = requireAuth(input.repository);

  router.post('/exams', auth, validateBody(CREATE_EXAM_SCHEMA), async (request, response) => {
    const body = request.body;
    const exam = await input.repository.createExam({
      userId: request.user.id,
      ...ACTIVE_QUESTION_BANK_SCOPE,
      questionCount: body.questionCount,
      durationMinutes: body.durationMinutes,
      questionTypes: body.questionTypes,
      questionTypePoints: body.questionTypePoints,
    });
    const questions = await input.repository.getExamQuestions(request.user.id, exam.id, ACTIVE_QUESTION_BANK_SCOPE);
    response.json({ exam, questions: questions.map((question) => serializeQuestion(question, false)) });
  });

  router.get('/exams/:id/questions', auth, validateParams(ID_PARAM_SCHEMA), async (request, response) => {
    const questions = await input.repository.getExamQuestions(request.user.id, response.locals.params.id, ACTIVE_QUESTION_BANK_SCOPE);
    response.json({ questions: questions.map((question) => serializeQuestion(question, false)) });
  });

  router.post('/exams/:id/submit', auth, validateParams(ID_PARAM_SCHEMA), validateBody(SUBMIT_EXAM_SCHEMA), async (request, response) => {
    const report = await input.repository.submitExam({
      userId: request.user.id,
      examId: response.locals.params.id,
      ...ACTIVE_QUESTION_BANK_SCOPE,
      answers: request.body.answers,
    });
    response.json({ report });
  });

  return router;
}
