import { Router, type Response } from 'express';
import { ACTIVE_PRODUCT_CONTEXT, type MemoryAidKind } from '@xqq-study/shared';
import {
  resolveAiTutorRole,
  type StudyPlanGenerationInput,
} from '../ai/openai-compatible-client.js';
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
import type { QuestionBankScope, StudyQuestion } from '../db/repository.js';
import { logger } from '../infra/logger.js';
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

const SSE_CHUNK_SIZE = 64;
const SSE_DONE_EVENT = 'done';
const SSE_CHUNK_EVENT = 'chunk';
const SSE_ERROR_EVENT = 'error';
const SSE_CONTENT_TYPE = 'text/event-stream; charset=utf-8';
const ACTIVE_QUESTION_BANK_SCOPE = {
  questionBankExamId: ACTIVE_PRODUCT_CONTEXT.questionBankExamId,
} satisfies QuestionBankScope;

export function createAiRouter(input: RouteDependencies) {
  const router = Router();
  const auth = requireAuth(input.repository);

  router.use(aiRateLimiter);
  router.use(auth);

  router.post('/explain', validateBody(AI_EXPLAIN_SCHEMA), async (request, response) => {
    const body = request.body;
    const question = await input.repository.getQuestion(request.user.id, body.questionId, ACTIVE_QUESTION_BANK_SCOPE);
    if (!question) {
      throw new NotFoundError('题目不存在');
    }
    assertActiveAiQuestionScope(question);

    const content = await runAiAssistant(
      () => input.aiAssistant?.explainQuestion(question, body.prompt),
      () => buildLocalExplanation(question, body.prompt),
      'explain question'
    );
    response.json({ content });
  });

  router.post('/explain/stream', validateBody(AI_EXPLAIN_SCHEMA), async (request, response) => {
    const body = request.body;
    const question = await input.repository.getQuestion(request.user.id, body.questionId, ACTIVE_QUESTION_BANK_SCOPE);
    if (!question) {
      throw new NotFoundError('题目不存在');
    }
    assertActiveAiQuestionScope(question);

    await streamAiTextResponse(response, {
      taskName: 'stream explain question',
      streamCall: () => input.aiAssistant?.streamExplainQuestion?.(question, body.prompt),
      textCall: () => input.aiAssistant?.explainQuestion(question, body.prompt),
      fallback: () => buildLocalExplanation(question, body.prompt),
    });
  });

  router.post('/similar', validateBody(AI_QUESTION_SCHEMA), async (request, response) => {
    const body = request.body;
    const question = await input.repository.getQuestion(request.user.id, body.questionId, ACTIVE_QUESTION_BANK_SCOPE);
    if (!question) {
      throw new NotFoundError('题目不存在');
    }
    assertActiveAiQuestionScope(question);

    const similarQuestion = await runAiAssistant(
      () => input.aiAssistant?.createSimilarQuestion(question, body.variantSeed),
      () => buildSimilarQuestion(question, body.variantSeed),
      'create similar question'
    );
    response.json({ question: similarQuestion });
  });

  router.post('/memory', validateBody(AI_MEMORY_SCHEMA), async (request, response) => {
    const body = request.body;
    const question = await input.repository.getQuestion(request.user.id, body.questionId, ACTIVE_QUESTION_BANK_SCOPE);
    if (!question) {
      throw new NotFoundError('题目不存在');
    }
    assertActiveAiQuestionScope(question);

    const memoryAidKind = body.kind as MemoryAidKind;
    const content = await runAiAssistant(
      () => input.aiAssistant?.createMemoryAid?.(question, memoryAidKind),
      () => buildMemoryAid(question, memoryAidKind),
      'create memory aid'
    );
    response.json({ content });
  });

  router.post('/memory/stream', validateBody(AI_MEMORY_SCHEMA), async (request, response) => {
    const body = request.body;
    const question = await input.repository.getQuestion(request.user.id, body.questionId, ACTIVE_QUESTION_BANK_SCOPE);
    if (!question) {
      throw new NotFoundError('题目不存在');
    }
    assertActiveAiQuestionScope(question);

    const memoryAidKind = body.kind as MemoryAidKind;
    await streamAiTextResponse(response, {
      taskName: 'stream create memory aid',
      streamCall: () => input.aiAssistant?.streamCreateMemoryAid?.(question, memoryAidKind),
      textCall: () => input.aiAssistant?.createMemoryAid?.(question, memoryAidKind),
      fallback: () => buildMemoryAid(question, memoryAidKind),
    });
  });

  router.post('/summary', validateBody(AI_SUMMARY_SCHEMA), async (request, response) => {
    const body = request.body;
    const questions = await input.repository.searchQuestions({
      userId: request.user.id,
      ...ACTIVE_QUESTION_BANK_SCOPE,
      chapter: body.chapter,
      limit: AI_CONTEXT_LIMITS.SUMMARY_QUESTIONS,
    });
    assertActiveAiQuestionCollectionScope(questions);
    const content = await runAiAssistant(
      () => input.aiAssistant?.summarizeChapter(
        body.chapter,
        questions,
        ACTIVE_PRODUCT_CONTEXT.questionBankExamId,
      ),
      () => buildChapterSummary(body.chapter, questions),
      'summarize chapter'
    );
    response.json({ content });
  });

  router.post('/summary/stream', validateBody(AI_SUMMARY_SCHEMA), async (request, response) => {
    const body = request.body;
    const questions = await input.repository.searchQuestions({
      userId: request.user.id,
      ...ACTIVE_QUESTION_BANK_SCOPE,
      chapter: body.chapter,
      limit: AI_CONTEXT_LIMITS.SUMMARY_QUESTIONS,
    });
    assertActiveAiQuestionCollectionScope(questions);
    await streamAiTextResponse(response, {
      taskName: 'stream summarize chapter',
      streamCall: () => input.aiAssistant?.streamSummarizeChapter?.(
        body.chapter,
        questions,
        ACTIVE_PRODUCT_CONTEXT.questionBankExamId,
      ),
      textCall: () => input.aiAssistant?.summarizeChapter(
        body.chapter,
        questions,
        ACTIVE_PRODUCT_CONTEXT.questionBankExamId,
      ),
      fallback: () => buildChapterSummary(body.chapter, questions),
    });
  });

  router.post('/mistakes', async (request, response) => {
    const userId = request.user.id;
    const [stats, wrongQuestions] = await Promise.all([
      input.repository.getStats(userId, ACTIVE_QUESTION_BANK_SCOPE),
      input.repository.searchQuestions({ userId, ...ACTIVE_QUESTION_BANK_SCOPE, scope: 'wrong', limit: AI_CONTEXT_LIMITS.WRONG_QUESTIONS }),
    ]);
    assertActiveAiQuestionCollectionScope(wrongQuestions);
    const mistakeAnalysisInput = {
      questionBankExamId: ACTIVE_PRODUCT_CONTEXT.questionBankExamId,
      stats,
      wrongQuestions,
    };
    const content = await runAiAssistant(
      () => input.aiAssistant?.analyzeMistakes?.(mistakeAnalysisInput),
      () => buildMistakeAnalysis(stats, wrongQuestions),
      'analyze mistakes'
    );
    response.json({ content });
  });

  router.post('/mistakes/stream', async (request, response) => {
    const userId = request.user.id;
    const [stats, wrongQuestions] = await Promise.all([
      input.repository.getStats(userId, ACTIVE_QUESTION_BANK_SCOPE),
      input.repository.searchQuestions({ userId, ...ACTIVE_QUESTION_BANK_SCOPE, scope: 'wrong', limit: AI_CONTEXT_LIMITS.WRONG_QUESTIONS }),
    ]);
    assertActiveAiQuestionCollectionScope(wrongQuestions);
    const mistakeAnalysisInput = {
      questionBankExamId: ACTIVE_PRODUCT_CONTEXT.questionBankExamId,
      stats,
      wrongQuestions,
    };
    await streamAiTextResponse(response, {
      taskName: 'stream analyze mistakes',
      streamCall: () => input.aiAssistant?.streamAnalyzeMistakes?.(mistakeAnalysisInput),
      textCall: () => input.aiAssistant?.analyzeMistakes?.(mistakeAnalysisInput),
      fallback: () => buildMistakeAnalysis(stats, wrongQuestions),
    });
  });

  router.post('/study-plan', validateBody(AI_STUDY_PLAN_SCHEMA), async (request, response) => {
    const userId = request.user.id;
    const [stats, todayTask] = await Promise.all([
      input.repository.getStats(userId, ACTIVE_QUESTION_BANK_SCOPE),
      input.repository.getTodayStudyTask(userId, ACTIVE_QUESTION_BANK_SCOPE),
    ]);
    const planInput: StudyPlanGenerationInput = {
      ...request.body,
      questionBankExamId: ACTIVE_PRODUCT_CONTEXT.questionBankExamId,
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

  router.post('/study-plan/stream', validateBody(AI_STUDY_PLAN_SCHEMA), async (request, response) => {
    const userId = request.user.id;
    const [stats, todayTask] = await Promise.all([
      input.repository.getStats(userId, ACTIVE_QUESTION_BANK_SCOPE),
      input.repository.getTodayStudyTask(userId, ACTIVE_QUESTION_BANK_SCOPE),
    ]);
    const planInput: StudyPlanGenerationInput = {
      ...request.body,
      questionBankExamId: ACTIVE_PRODUCT_CONTEXT.questionBankExamId,
      stats,
      todayTask,
    };
    await streamAiTextResponse(response, {
      taskName: 'stream generate study plan',
      streamCall: () => input.aiAssistant?.streamGenerateStudyPlan?.(planInput),
      textCall: () => input.aiAssistant?.generateStudyPlan?.(planInput),
      fallback: () => buildAiStudyPlan(planInput),
    });
  });

  return router;
}

function assertActiveAiQuestionScope(question: StudyQuestion): void {
  try {
    resolveAiTutorRole(question.questionBankExamId);
  } catch {
    throw new NotFoundError('题目不存在');
  }
}

function assertActiveAiQuestionCollectionScope(questions: readonly StudyQuestion[]): void {
  try {
    resolveAiTutorRole(ACTIVE_PRODUCT_CONTEXT.questionBankExamId);
    for (const question of questions) {
      resolveAiTutorRole(question.questionBankExamId);
    }
  } catch {
    throw new NotFoundError('题目不存在');
  }
}

async function streamAiTextResponse(
  response: Response,
  input: {
    taskName: string;
    streamCall: () => AsyncIterable<string> | undefined;
    textCall: () => Promise<string> | undefined;
    fallback: () => string;
  }
): Promise<void> {
  const startedAt = Date.now();
  startSseResponse(response);
  let hasSentChunk = false;
  let chunkCount = 0;
  let interrupted = false;

  try {
    const streamResult = input.streamCall();
    if (streamResult) {
      for await (const chunk of streamResult) {
        if (!chunk) {
          continue;
        }
        hasSentChunk = true;
        chunkCount += 1;
        writeSseEvent(response, SSE_CHUNK_EVENT, { content: chunk });
      }
      writeSseEvent(response, SSE_DONE_EVENT, {});
      return;
    }

    const content = await runAiAssistant(input.textCall, input.fallback, input.taskName);
    chunkCount += writeTextAsSseChunks(response, content);
    writeSseEvent(response, SSE_DONE_EVENT, {});
  } catch (error) {
    logger.warn({ error, taskName: input.taskName }, 'AI assistant stream fallback used');
    if (hasSentChunk) {
      interrupted = true;
      writeSseEvent(response, SSE_ERROR_EVENT, { message: 'AI 生成中断，请重试' });
      return;
    }

    chunkCount += writeTextAsSseChunks(response, input.fallback());
    writeSseEvent(response, SSE_DONE_EVENT, {});
  } finally {
    logger.info({
      taskName: input.taskName,
      chunkCount,
      durationMs: Date.now() - startedAt,
      interrupted,
    }, 'AI assistant stream completed');
    response.end();
  }
}

function startSseResponse(response: Response): void {
  response.status(200);
  response.setHeader('Content-Type', SSE_CONTENT_TYPE);
  response.setHeader('Cache-Control', 'no-cache, no-transform');
  response.setHeader('Connection', 'keep-alive');
  response.setHeader('X-Accel-Buffering', 'no');
  response.flushHeaders?.();
}

function writeTextAsSseChunks(response: Response, content: string): number {
  let chunkCount = 0;
  for (let index = 0; index < content.length; index += SSE_CHUNK_SIZE) {
    chunkCount += 1;
    writeSseEvent(response, SSE_CHUNK_EVENT, { content: content.slice(index, index + SSE_CHUNK_SIZE) });
  }
  return chunkCount;
}

function writeSseEvent(response: Response, eventName: string, data: unknown): void {
  response.write(`event: ${eventName}\n`);
  response.write(`data: ${JSON.stringify(data)}\n\n`);
}
