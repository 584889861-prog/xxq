import { Router } from 'express';
import type { MemoryAidKind } from '@xqq-study/shared';
import type { StudyPlanGenerationInput } from '../ai/openai-compatible-client.js';
import {
  buildAiStudyPlan,
  buildChapterSummary,
  buildLocalExplanation,
  buildMemoryAid,
  buildMistakeAnalysis,
  buildSimilarQuestion,
  runAiAssistant,
} from '../ai/fallbacks.js';
import { NotFoundError } from '../core/errors.js';
import { requireAuth } from '../middleware/auth.js';
import { aiRateLimiter } from '../middleware/rate-limiters.js';
import { validateBody } from '../middleware/validate.js';
import {
  AI_CONTEXT_LIMITS,
  AI_EXPLAIN_SCHEMA,
  AI_MEMORY_SCHEMA,
  AI_QUESTION_SCHEMA,
  AI_SUMMARY_SCHEMA,
} from '../schemas/ai.schema.js';
import { AI_STUDY_PLAN_SCHEMA } from '../schemas/study-plan.schema.js';
import type { RouteDependencies } from './types.js';

export function createAiRouter(input: RouteDependencies) {
  const router = Router();
  const auth = requireAuth(input.repository);

  router.use(aiRateLimiter);
  router.use(auth);

  router.post('/explain', validateBody(AI_EXPLAIN_SCHEMA), async (request, response) => {
    const body = request.body;
    const question = await input.repository.getQuestion(request.user.id, body.questionId);
    if (!question) {
      throw new NotFoundError('题目不存在');
    }

    const content = await runAiAssistant(
      () => input.aiAssistant?.explainQuestion(question, body.prompt),
      () => buildLocalExplanation(question, body.prompt),
      'explain question'
    );
    response.json({ content });
  });

  router.post('/similar', validateBody(AI_QUESTION_SCHEMA), async (request, response) => {
    const body = request.body;
    const question = await input.repository.getQuestion(request.user.id, body.questionId);
    if (!question) {
      throw new NotFoundError('题目不存在');
    }

    const similarQuestion = await runAiAssistant(
      () => input.aiAssistant?.createSimilarQuestion(question, body.variantSeed),
      () => buildSimilarQuestion(question, body.variantSeed),
      'create similar question'
    );
    response.json({ question: similarQuestion });
  });

  router.post('/memory', validateBody(AI_MEMORY_SCHEMA), async (request, response) => {
    const body = request.body;
    const question = await input.repository.getQuestion(request.user.id, body.questionId);
    if (!question) {
      throw new NotFoundError('题目不存在');
    }

    const memoryAidKind = body.kind as MemoryAidKind;
    const content = await runAiAssistant(
      () => input.aiAssistant?.createMemoryAid?.(question, memoryAidKind),
      () => buildMemoryAid(question, memoryAidKind),
      'create memory aid'
    );
    response.json({ content });
  });

  router.post('/summary', validateBody(AI_SUMMARY_SCHEMA), async (request, response) => {
    const body = request.body;
    const questions = await input.repository.searchQuestions({
      userId: request.user.id,
      chapter: body.chapter,
      limit: AI_CONTEXT_LIMITS.SUMMARY_QUESTIONS,
    });
    const content = await runAiAssistant(
      () => input.aiAssistant?.summarizeChapter(body.chapter, questions),
      () => buildChapterSummary(body.chapter, questions),
      'summarize chapter'
    );
    response.json({ content });
  });

  router.post('/mistakes', async (request, response) => {
    const userId = request.user.id;
    const [stats, wrongQuestions] = await Promise.all([
      input.repository.getStats(userId),
      input.repository.searchQuestions({ userId, scope: 'wrong', limit: AI_CONTEXT_LIMITS.WRONG_QUESTIONS }),
    ]);
    const content = await runAiAssistant(
      () => input.aiAssistant?.analyzeMistakes?.({ stats, wrongQuestions }),
      () => buildMistakeAnalysis(stats, wrongQuestions),
      'analyze mistakes'
    );
    response.json({ content });
  });

  router.post('/study-plan', validateBody(AI_STUDY_PLAN_SCHEMA), async (request, response) => {
    const userId = request.user.id;
    const [stats, todayTask] = await Promise.all([
      input.repository.getStats(userId),
      input.repository.getTodayStudyTask(userId),
    ]);
    const planInput: StudyPlanGenerationInput = {
      ...request.body,
      stats,
      todayTask,
    };
    const content = await runAiAssistant(
      () => input.aiAssistant?.generateStudyPlan?.(planInput),
      () => buildAiStudyPlan(planInput),
      'generate study plan'
    );
    response.json({ content });
  });

  return router;
}
