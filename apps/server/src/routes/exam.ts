import { Router } from 'express';
import { serializeQuestion } from '../core/serializer.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody, validateParams } from '../middleware/validate.js';
import { ID_PARAM_SCHEMA } from '../schemas/common.schema.js';
import { CREATE_EXAM_SCHEMA, SUBMIT_EXAM_SCHEMA } from '../schemas/exam.schema.js';
import type { RouteDependencies } from './types.js';

export function createExamRouter(input: RouteDependencies) {
  const router = Router();
  const auth = requireAuth(input.repository);

  router.post('/exams', auth, validateBody(CREATE_EXAM_SCHEMA), async (request, response) => {
    const body = request.body;
    const exam = await input.repository.createExam({
      userId: request.user.id,
      questionCount: body.questionCount,
      durationMinutes: body.durationMinutes,
      questionTypes: body.questionTypes,
      questionTypePoints: body.questionTypePoints,
    });
    const questions = await input.repository.getExamQuestions(request.user.id, exam.id);
    response.json({ exam, questions: questions.map((question) => serializeQuestion(question, false)) });
  });

  router.get('/exams/:id/questions', auth, validateParams(ID_PARAM_SCHEMA), async (request, response) => {
    const questions = await input.repository.getExamQuestions(request.user.id, response.locals.params.id);
    response.json({ questions: questions.map((question) => serializeQuestion(question, false)) });
  });

  router.post('/exams/:id/submit', auth, validateParams(ID_PARAM_SCHEMA), validateBody(SUBMIT_EXAM_SCHEMA), async (request, response) => {
    const report = await input.repository.submitExam({
      userId: request.user.id,
      examId: response.locals.params.id,
      answers: request.body.answers,
    });
    response.json({ report });
  });

  return router;
}
