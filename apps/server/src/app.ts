import express, { type NextFunction, type Request, type Response } from 'express';
import session from 'express-session';
import cors from 'cors';
import path from 'node:path';
import { z } from 'zod';
import { MEMORY_AID_KINDS, type MemoryAidKind, type PublicAppConfig } from '@xqq-study/shared';
import { type StudyAiAssistant, type StudyPlanGenerationInput } from './ai/openai-compatible-client.js';
import { AI_USER_PROMPT_MAX_LENGTH, isSafeAiUserPrompt, sanitizeAiUserPrompt } from './ai/prompt-security.js';
import { PRACTICE_LIMITS, EXAM_CONSTANTS, STUDY_PLAN_CONSTANTS } from './constants.js';
import type { AppUser, MasteryState, PracticeMode, StudyQuestion, StudyRepository } from './db/repository.js';

interface CreateAppInput {
  repository: StudyRepository;
  sessionSecret: string;
  questionImagesDir?: string;
  aiAssistant?: StudyAiAssistant;
}

interface AuthenticatedRequest extends Request {
  user: AppUser;
}

const LOGIN_SCHEMA = z.object({
  username: z.string().min(1).max(80),
  password: z.string().min(1).max(200),
});

const CREATE_PRACTICE_SCHEMA = z.object({
  mode: z.enum(['sequential', 'random', 'chapter', 'knowledge', 'wrong', 'favorite', 'unattempted', 'highFrequency', 'highFrequencyWrong', 'reviewDue', 'cramPack', 'repeat']),
  limit: z.number().int().positive().max(PRACTICE_LIMITS.MAX_ALLOWED).optional(),
  chapter: z.string().optional(),
  knowledgePoint: z.string().optional(),
  type: z.string().optional(),
  difficulty: z.string().optional(),
  tag: z.string().optional(),
  keyword: z.string().optional(),
  skipMastered: z.boolean().optional(),
});

const SUBMIT_ANSWER_SCHEMA = z.object({
  questionId: z.number().int().positive(),
  answers: z.array(z.string()).default([]),
  elapsedSeconds: z.number().int().min(0).max(24 * 60 * 60).default(0),
});

const UPDATE_STATE_SCHEMA = z.object({
  isFavorite: z.boolean().optional(),
  isImportant: z.boolean().optional(),
  mastery: z.enum(['掌握', '模糊', '不会']).nullable().optional(),
  reviewLevel: z.number().int().min(0).max(10).optional(),
  nextReviewAt: z.string().nullable().optional(),
});

const SEARCH_QUESTIONS_SCHEMA = z.object({
  keyword: z.string().optional(),
  chapter: z.string().optional(),
  knowledgePoint: z.string().optional(),
  type: z.string().optional(),
  difficulty: z.string().optional(),
  source: z.string().optional(),
  tag: z.string().optional(),
  scope: z.enum(['wrong', 'favorite', 'unattempted', 'highFrequency', 'highFrequencyWrong', 'reviewDue', 'cramPack']).optional(),
  limit: z.coerce.number().int().positive().max(PRACTICE_LIMITS.MAX_ALLOWED).optional(),
});

const QUESTION_IMAGE_SCHEMA = z.object({
  field: z.string().regex(/^(questionHtml|answerHtml|explanationHtml|option:[A-Z0-9_-]+)$/u),
  url: z.string().url(),
  relativePath: z.string().regex(/^images\/[^/\\]+$/u),
  publicPath: z.string().regex(/^\/question-images\/[^/\\]+$/u).optional(),
}).strict();

const UPDATE_QUESTION_SCHEMA = z.object({
  question: z.string().min(1).optional(),
  questionHtml: z.string().optional(),
  options: z.array(z.object({
    key: z.string().min(1).max(20),
    text: z.string().min(1),
    html: z.string().optional(),
    isReference: z.boolean().optional(),
  })).optional(),
  images: z.array(QUESTION_IMAGE_SCHEMA).optional(),
  referenceAnswer: z.string().min(1).optional(),
  answerText: z.string().optional(),
  answerHtml: z.string().optional(),
  explanation: z.string().optional(),
  explanationHtml: z.string().optional(),
  answerConstraint: z.string().nullable().optional(),
  chapter: z.string().min(1).optional(),
  knowledgePoint: z.string().min(1).optional(),
  difficulty: z.string().min(1).optional(),
  source: z.string().min(1).optional(),
  tags: z.array(z.string().min(1)).optional(),
});

const STUDY_PLAN_SCHEMA = z.object({
  examDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/u),
  dailyGoal: z.number().int().positive().max(STUDY_PLAN_CONSTANTS.MAX_DAILY_GOAL),
  targetScore: z.number().int().positive().max(STUDY_PLAN_CONSTANTS.MAX_TARGET_SCORE).default(STUDY_PLAN_CONSTANTS.DEFAULT_TARGET_SCORE),
  reminderTime: z.string().regex(/^\d{2}:\d{2}$/u).nullable().optional(),
});

const CONTENT_SCHEMA = z.object({
  content: z.string().min(1).max(2000),
});

const AI_VARIANT_SEED_MAX_LENGTH = 80;
const AI_CONTEXT_LIMITS = {
  SUMMARY_QUESTIONS: 20,
  WRONG_QUESTIONS: 30,
} as const;
const AI_PLAN_LIMITS = {
  MAX_REMAINING_DAYS: 365,
  MAX_DAILY_HOURS: 12,
  MAX_TOTAL_QUESTIONS: 5000,
  MAX_TARGET_SCORE: 100,
} as const;
const SESSION_COOKIE_NAME = 'xqq.sid';
const SESSION_COOKIE_MAX_AGE_MS = 1000 * 60 * 60 * 24 * 30;
const QUESTION_IMAGE_CACHE_MAX_AGE = '30d';
const AUTH_EXPIRED_CODE = 'AUTH_EXPIRED';
const AUTH_EXPIRED_MESSAGE = '登录已过期，请重新登录';
const PUBLIC_APP_CONFIG: PublicAppConfig = {
  practice: {
    defaultBatchSize: PRACTICE_LIMITS.DEFAULT_BATCH_SIZE,
    wrongFavoriteMax: PRACTICE_LIMITS.WRONG_FAVORITE_MAX,
    cramPackMax: PRACTICE_LIMITS.CRAM_PACK_MAX,
    maxBatchSize: PRACTICE_LIMITS.MAX_ALLOWED,
  },
  exam: {
    defaultQuestionCount: EXAM_CONSTANTS.DEFAULT_QUESTION_COUNT,
    minQuestionCount: EXAM_CONSTANTS.MIN_QUESTION_COUNT,
    maxQuestionCount: EXAM_CONSTANTS.MAX_QUESTION_COUNT,
    defaultDurationMinutes: EXAM_CONSTANTS.DEFAULT_DURATION_MINUTES,
    maxDurationMinutes: EXAM_CONSTANTS.MAX_DURATION_MINUTES,
  },
  studyPlan: {
    defaultDailyGoal: STUDY_PLAN_CONSTANTS.DEFAULT_DAILY_GOAL,
    maxDailyGoal: STUDY_PLAN_CONSTANTS.MAX_DAILY_GOAL,
    defaultTargetScore: STUDY_PLAN_CONSTANTS.DEFAULT_TARGET_SCORE,
    maxTargetScore: STUDY_PLAN_CONSTANTS.MAX_TARGET_SCORE,
    defaultReminderTime: STUDY_PLAN_CONSTANTS.DEFAULT_REMINDER_TIME,
  },
  ai: {
    memoryAidKinds: MEMORY_AID_KINDS,
  },
};

const AI_EXPLAIN_PROMPT_SCHEMA = z.preprocess(
  (value) => typeof value === 'string' ? sanitizeAiUserPrompt(value) : value,
  z.string()
    .min(1)
    .max(AI_USER_PROMPT_MAX_LENGTH)
    .refine(isSafeAiUserPrompt, { message: 'AI 提问包含不支持的指令' })
    .optional()
);

const AI_VARIANT_SEED_SCHEMA = z.preprocess(
  (value) => typeof value === 'string' ? sanitizeAiUserPrompt(value, AI_VARIANT_SEED_MAX_LENGTH) : value,
  z.string()
    .min(1)
    .max(AI_VARIANT_SEED_MAX_LENGTH)
    .optional()
);

const AI_QUESTION_SCHEMA = z.object({
  questionId: z.number().int().positive(),
  variantSeed: AI_VARIANT_SEED_SCHEMA,
});

const AI_EXPLAIN_SCHEMA = AI_QUESTION_SCHEMA.extend({
  prompt: AI_EXPLAIN_PROMPT_SCHEMA,
});

const AI_MEMORY_SCHEMA = AI_QUESTION_SCHEMA.extend({
  kind: z.enum(MEMORY_AID_KINDS),
});

const AI_SUMMARY_SCHEMA = z.object({
  chapter: z.string().min(1),
});

const AI_STUDY_PLAN_SCHEMA = z.object({
  remainingDays: z.number().int().positive().max(AI_PLAN_LIMITS.MAX_REMAINING_DAYS),
  dailyHours: z.number().positive().max(AI_PLAN_LIMITS.MAX_DAILY_HOURS),
  totalQuestions: z.number().int().positive().max(AI_PLAN_LIMITS.MAX_TOTAL_QUESTIONS),
  targetScore: z.number().positive().max(AI_PLAN_LIMITS.MAX_TARGET_SCORE),
});

const CREATE_EXAM_SCHEMA = z.object({
  questionCount: z.number().int().positive().max(EXAM_CONSTANTS.MAX_QUESTION_COUNT).default(EXAM_CONSTANTS.DEFAULT_QUESTION_COUNT),
  durationMinutes: z.number().int().positive().max(EXAM_CONSTANTS.MAX_DURATION_MINUTES).default(EXAM_CONSTANTS.DEFAULT_DURATION_MINUTES),
});

const SUBMIT_EXAM_SCHEMA = z.object({
  answers: z.array(z.object({
    questionId: z.number().int().positive(),
    answers: z.array(z.string()).default([]),
    elapsedSeconds: z.number().int().min(0).max(24 * 60 * 60).default(0),
  })),
});

export function createApp(input: CreateAppInput): express.Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(cors({ origin: false }));
  app.use(express.json({ limit: '1mb' }));
  app.use(session({
    name: SESSION_COOKIE_NAME,
    secret: input.sessionSecret,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: false,
      maxAge: SESSION_COOKIE_MAX_AGE_MS,
    }
  }));

  if (input.questionImagesDir) {
    app.use('/question-images', express.static(path.resolve(input.questionImagesDir), {
      index: false,
      immutable: true,
      maxAge: QUESTION_IMAGE_CACHE_MAX_AGE,
    }));
  }

  app.get('/api/config', (_request, response) => {
    response.json(PUBLIC_APP_CONFIG);
  });

  app.post('/api/auth/login', async (request, response, next) => {
    try {
      const body = LOGIN_SCHEMA.parse(request.body);
      const user = await input.repository.verifyLogin(body.username, body.password);
      if (!user) {
        response.status(401).json({ message: '用户名或密码错误' });
        return;
      }

      request.session.userId = user.id;
      response.json({ user });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/auth/logout', requireAuth(input.repository), (request, response) => {
    request.session.destroy(() => {
      response.clearCookie(SESSION_COOKIE_NAME);
      response.json({ ok: true });
    });
  });

  app.get('/api/auth/me', requireAuth(input.repository), (request, response) => {
    response.json({ user: (request as AuthenticatedRequest).user });
  });

  app.get('/api/banks/:bankId/categories', requireAuth(input.repository), async (request, response, next) => {
    try {
      response.json(await input.repository.getCategories((request as AuthenticatedRequest).user.id));
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/questions', requireAuth(input.repository), async (request, response, next) => {
    try {
      const query = SEARCH_QUESTIONS_SCHEMA.parse(request.query);
      const questions = await input.repository.searchQuestions({
        userId: (request as AuthenticatedRequest).user.id,
        ...query
      });
      response.json({ questions: questions.map((question) => serializeQuestion(question, false)) });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/questions/:id', requireAuth(input.repository), async (request, response, next) => {
    try {
      const question = await input.repository.getQuestion((request as AuthenticatedRequest).user.id, Number(request.params.id));
      if (!question) {
        response.status(404).json({ message: '题目不存在' });
        return;
      }
      response.json({ question: serializeQuestion(question, true) });
    } catch (error) {
      next(error);
    }
  });

  app.patch('/api/questions/:id', requireAuth(input.repository), async (request, response, next) => {
    try {
      const body = UPDATE_QUESTION_SCHEMA.parse(request.body);
      const question = await input.repository.updateQuestion({
        questionId: Number(request.params.id),
        ...body
      });
      response.json({ question: serializeQuestion(question, true) });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/practice/sessions', requireAuth(input.repository), async (request, response, next) => {
    try {
      const body = CREATE_PRACTICE_SCHEMA.parse(request.body);
      const sessionResult = await input.repository.createPracticeSession({
        userId: (request as AuthenticatedRequest).user.id,
        mode: body.mode as PracticeMode,
        limit: body.limit,
        chapter: body.chapter,
        knowledgePoint: body.knowledgePoint,
        type: body.type,
        difficulty: body.difficulty,
        tag: body.tag,
        keyword: body.keyword,
        skipMastered: body.skipMastered
      });
      response.json({ session: sessionResult });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/practice/sessions/:id/questions', requireAuth(input.repository), async (request, response, next) => {
    try {
      const sessionId = Number(request.params.id);
      const questions = await input.repository.getPracticeQuestions((request as AuthenticatedRequest).user.id, sessionId);
      response.json({ questions: questions.map((question) => serializeQuestion(question, false)) });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/practice/sessions/:id/answers', requireAuth(input.repository), async (request, response, next) => {
    try {
      const sessionId = Number(request.params.id);
      const body = SUBMIT_ANSWER_SCHEMA.parse(request.body);
      const answerResult = await input.repository.recordPracticeAnswer({
        userId: (request as AuthenticatedRequest).user.id,
        sessionId,
        questionId: body.questionId,
        answers: body.answers,
        elapsedSeconds: body.elapsedSeconds
      });

      response.json({
        result: answerResult.result,
        question: serializeQuestion(answerResult.question, true),
        state: answerResult.state
      });
    } catch (error) {
      next(error);
    }
  });

  app.patch('/api/questions/:id/state', requireAuth(input.repository), async (request, response, next) => {
    try {
      const body = UPDATE_STATE_SCHEMA.parse(request.body);
      const state = await input.repository.updateQuestionState({
        userId: (request as AuthenticatedRequest).user.id,
        questionId: Number(request.params.id),
        isFavorite: body.isFavorite,
        isImportant: body.isImportant,
        mastery: body.mastery as MasteryState | null | undefined,
        reviewLevel: body.reviewLevel,
        nextReviewAt: body.nextReviewAt
      });
      response.json({ state });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/exams', requireAuth(input.repository), async (request, response, next) => {
    try {
      const body = CREATE_EXAM_SCHEMA.parse(request.body);
      const exam = await input.repository.createExam({
        userId: (request as AuthenticatedRequest).user.id,
        questionCount: body.questionCount,
        durationMinutes: body.durationMinutes
      });
      const questions = await input.repository.getExamQuestions((request as AuthenticatedRequest).user.id, exam.id);
      response.json({ exam, questions: questions.map((question) => serializeQuestion(question, false)) });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/exams/:id/questions', requireAuth(input.repository), async (request, response, next) => {
    try {
      const questions = await input.repository.getExamQuestions(
        (request as AuthenticatedRequest).user.id,
        Number(request.params.id)
      );
      response.json({ questions: questions.map((question) => serializeQuestion(question, false)) });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/exams/:id/submit', requireAuth(input.repository), async (request, response, next) => {
    try {
      const body = SUBMIT_EXAM_SCHEMA.parse(request.body);
      const report = await input.repository.submitExam({
        userId: (request as AuthenticatedRequest).user.id,
        examId: Number(request.params.id),
        answers: body.answers
      });
      response.json({ report });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/stats/overview', requireAuth(input.repository), async (request, response, next) => {
    try {
      response.json(await input.repository.getStats((request as AuthenticatedRequest).user.id));
    } catch (error) {
      next(error);
    }
  });

  app.put('/api/study-plan', requireAuth(input.repository), async (request, response, next) => {
    try {
      const body = STUDY_PLAN_SCHEMA.parse(request.body);
      const plan = await input.repository.upsertStudyPlan((request as AuthenticatedRequest).user.id, body);
      response.json({ plan });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/study-plan', requireAuth(input.repository), async (request, response, next) => {
    try {
      const plan = await input.repository.getStudyPlan((request as AuthenticatedRequest).user.id);
      response.json({ plan });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/study-plan/today', requireAuth(input.repository), async (request, response, next) => {
    try {
      const task = await input.repository.getTodayStudyTask((request as AuthenticatedRequest).user.id);
      response.json({ task });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/questions/:id/notes', requireAuth(input.repository), async (request, response, next) => {
    try {
      const body = CONTENT_SCHEMA.parse(request.body);
      const note = await input.repository.addQuestionNote({
        userId: (request as AuthenticatedRequest).user.id,
        questionId: Number(request.params.id),
        content: body.content
      });
      response.json({ note });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/questions/:id/feedback', requireAuth(input.repository), async (request, response, next) => {
    try {
      const body = CONTENT_SCHEMA.parse(request.body);
      const feedback = await input.repository.addQuestionFeedback({
        userId: (request as AuthenticatedRequest).user.id,
        questionId: Number(request.params.id),
        content: body.content
      });
      response.json({ feedback });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/questions/:id/comments', requireAuth(input.repository), async (request, response, next) => {
    try {
      const body = CONTENT_SCHEMA.parse(request.body);
      const comment = await input.repository.addQuestionComment({
        userId: (request as AuthenticatedRequest).user.id,
        questionId: Number(request.params.id),
        content: body.content
      });
      response.json({ comment });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/questions/:id/interactions', requireAuth(input.repository), async (request, response, next) => {
    try {
      response.json(await input.repository.getQuestionInteractions(
        (request as AuthenticatedRequest).user.id,
        Number(request.params.id)
      ));
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/ai/explain', requireAuth(input.repository), async (request, response, next) => {
    try {
      const body = AI_EXPLAIN_SCHEMA.parse(request.body);
      const question = await input.repository.getQuestion((request as AuthenticatedRequest).user.id, body.questionId);
      if (!question) {
        response.status(404).json({ message: '题目不存在' });
        return;
      }
      const content = await runAiAssistant(
        () => input.aiAssistant?.explainQuestion(question, body.prompt),
        () => buildLocalExplanation(question, body.prompt),
        'explain question'
      );
      response.json({ content });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/ai/similar', requireAuth(input.repository), async (request, response, next) => {
    try {
      const body = AI_QUESTION_SCHEMA.parse(request.body);
      const question = await input.repository.getQuestion((request as AuthenticatedRequest).user.id, body.questionId);
      if (!question) {
        response.status(404).json({ message: '题目不存在' });
        return;
      }
      const similarQuestion = await runAiAssistant(
        () => input.aiAssistant?.createSimilarQuestion(question, body.variantSeed),
        () => buildSimilarQuestion(question, body.variantSeed),
        'create similar question'
      );
      response.json({ question: similarQuestion });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/ai/memory', requireAuth(input.repository), async (request, response, next) => {
    try {
      const body = AI_MEMORY_SCHEMA.parse(request.body);
      const question = await input.repository.getQuestion((request as AuthenticatedRequest).user.id, body.questionId);
      if (!question) {
        response.status(404).json({ message: '题目不存在' });
        return;
      }
      const content = await runAiAssistant(
        () => input.aiAssistant?.createMemoryAid?.(question, body.kind as MemoryAidKind),
        () => buildMemoryAid(question, body.kind as MemoryAidKind),
        'create memory aid'
      );
      response.json({ content });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/ai/summary', requireAuth(input.repository), async (request, response, next) => {
    try {
      const body = AI_SUMMARY_SCHEMA.parse(request.body);
      const questions = await input.repository.searchQuestions({
        userId: (request as AuthenticatedRequest).user.id,
        chapter: body.chapter,
        limit: AI_CONTEXT_LIMITS.SUMMARY_QUESTIONS
      });
      const content = await runAiAssistant(
        () => input.aiAssistant?.summarizeChapter(body.chapter, questions),
        () => buildChapterSummary(body.chapter, questions),
        'summarize chapter'
      );
      response.json({ content });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/ai/mistakes', requireAuth(input.repository), async (request, response, next) => {
    try {
      const userId = (request as AuthenticatedRequest).user.id;
      const [stats, wrongQuestions] = await Promise.all([
        input.repository.getStats(userId),
        input.repository.searchQuestions({ userId, scope: 'wrong', limit: AI_CONTEXT_LIMITS.WRONG_QUESTIONS })
      ]);
      const content = await runAiAssistant(
        () => input.aiAssistant?.analyzeMistakes?.({ stats, wrongQuestions }),
        () => buildMistakeAnalysis(stats, wrongQuestions),
        'analyze mistakes'
      );
      response.json({ content });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/ai/study-plan', requireAuth(input.repository), async (request, response, next) => {
    try {
      const body = AI_STUDY_PLAN_SCHEMA.parse(request.body);
      const userId = (request as AuthenticatedRequest).user.id;
      const [stats, todayTask] = await Promise.all([
        input.repository.getStats(userId),
        input.repository.getTodayStudyTask(userId)
      ]);
      const planInput: StudyPlanGenerationInput = {
        ...body,
        stats,
        todayTask,
      };
      const content = await runAiAssistant(
        () => input.aiAssistant?.generateStudyPlan?.(planInput),
        () => buildAiStudyPlan(planInput),
        'generate study plan'
      );
      response.json({ content });
    } catch (error) {
      next(error);
    }
  });

  app.use(handleError);

  return app;
}

function requireAuth(repository: StudyRepository) {
  return async (request: Request, response: Response, next: NextFunction) => {
    try {
      const userId = request.session.userId;
      if (!userId) {
        response.status(401).json({ code: AUTH_EXPIRED_CODE, message: AUTH_EXPIRED_MESSAGE });
        return;
      }

      const user = await repository.getUserById(userId);
      if (!user) {
        response.status(401).json({ code: AUTH_EXPIRED_CODE, message: AUTH_EXPIRED_MESSAGE });
        return;
      }

      (request as AuthenticatedRequest).user = user;
      next();
    } catch (error) {
      next(error);
    }
  };
}

function serializeQuestion(question: StudyQuestion, includeAnswer: boolean) {
  const baseQuestion = {
    id: question.id,
    questionNumber: question.questionNumber,
    type: question.type,
    question: question.question,
    questionHtml: question.questionHtml,
    options: question.options,
    answerConstraint: question.answerConstraint,
    images: question.images,
    chapter: question.chapter,
    knowledgePoint: question.knowledgePoint,
    difficulty: question.difficulty,
    tags: question.tags,
    source: question.source,
    state: question.state,
  };

  if (!includeAnswer) {
    return baseQuestion;
  }

  return {
    ...baseQuestion,
    referenceAnswer: question.referenceAnswer,
    answerText: question.answerText,
    answerHtml: question.answerHtml,
    explanation: question.explanation,
    explanationHtml: question.explanationHtml,
  };
}

function buildLocalExplanation(question: StudyQuestion, prompt?: string): string {
  const explanation = question.explanation || question.answerText || '当前题目没有文本解析，可先结合参考答案和题干关键词记忆。';
  return [
    prompt ? `你的问题：${prompt}` : 'AI 讲题',
    `本题考点：${question.knowledgePoint}`,
    `章节：${question.chapter}`,
    `参考答案：${question.referenceAnswer}`,
    `讲解：${explanation}`,
    `记忆提示：把“${question.knowledgePoint}”和适用场景、默认行为、易混边界一起记。`,
  ].join('\n');
}

function buildSimilarQuestion(question: StudyQuestion, variantSeed = '') {
  const similarQuestionVariants = [
    {
      scene: '实际部署前检查配置边界',
      ask: '哪项说法最符合该知识点的正确处理方式',
      right: '先确认适用场景，再匹配策略或协议行为',
      wrongOptions: ['只看设备型号即可判断', '忽略已有会话或路由状态', '把相邻模块的默认行为直接套用'],
      explanation: '这类题通常考适用场景和边界条件，先定位对象，再排除偷换场景的选项。',
    },
    {
      scene: '故障排查时定位业务不通原因',
      ask: '优先排查哪一类因素最合理',
      right: '检查流量是否命中对应策略、路由或隧道条件',
      wrongOptions: ['直接认定是物理链路故障', '先删除全部安全策略', '默认所有高频题答案都相同'],
      explanation: '排障题要按流量路径思考，关注命中条件、转发路径和安全处理动作。',
    },
    {
      scene: '考前复盘易混概念',
      ask: '下面哪项最不容易和其他概念混淆',
      right: '把对象、动作、前提条件三者同时核对',
      wrongOptions: ['只背关键词不看题干限定', '把判断题结论直接迁移到单选题', '忽略题目中的例外条件'],
      explanation: '复盘题重点是防止关键词误导，要把对象、动作和条件一起看。',
    },
    {
      scene: '管理员调整安全策略后验证结果',
      ask: '哪项验证方法更符合规范',
      right: '结合策略命中、日志记录和业务流量结果一起验证',
      wrongOptions: ['只看界面是否保存成功', '只验证一条无关流量', '关闭日志以避免干扰判断'],
      explanation: '配置类题不能只看是否保存，要结合命中、日志和实际业务结果综合判断。',
    },
  ] as const;
  const seedSource = `${question.id}:${question.questionNumber}:${variantSeed}:${Date.now()}`;
  const variantIndex = Math.abs(hashText(seedSource)) % similarQuestionVariants.length;
  const variant = similarQuestionVariants[variantIndex] ?? similarQuestionVariants[0];

  if (question.type === '判断') {
    const shouldUsePositiveAnswer = variantIndex % 2 === 0;
    return {
      question: `类似题（变体${variantIndex + 1}）：在${variant.scene}时，关于${question.knowledgePoint}，${shouldUsePositiveAnswer ? variant.right : variant.wrongOptions[0]}。判断对错。`,
      type: '判断',
      options: ['对', '错'],
      referenceAnswer: shouldUsePositiveAnswer ? '对' : '错',
      explanation: `${variant.explanation} 本题围绕 ${question.knowledgePoint}，重点检查是否准确识别原题同类边界。`,
    };
  }

  const options = [variant.right, ...variant.wrongOptions];
  const answerIndex = variantIndex % options.length;
  const rotatedOptions = [...options.slice(answerIndex), ...options.slice(0, answerIndex)];
  const referenceAnswer = String.fromCharCode('A'.charCodeAt(0) + rotatedOptions.indexOf(variant.right));

  return {
    question: `类似题（变体${variantIndex + 1}）：${variant.scene}时，围绕 ${question.knowledgePoint}，${variant.ask}？`,
    type: '单选',
    options: rotatedOptions,
    referenceAnswer,
    explanation: `${variant.explanation} 正确选项需要同时符合 ${question.knowledgePoint} 的场景、对象和处理动作。`,
  };
}

function hashText(value: string): number {
  let hashValue = 0;
  for (const character of value) {
    hashValue = ((hashValue << 5) - hashValue + character.charCodeAt(0)) | 0;
  }
  return hashValue;
}

function buildChapterSummary(chapter: string, questions: StudyQuestion[]): string {
  const knowledgePoints = [...new Set(questions.map((question) => question.knowledgePoint))].slice(0, 8);
  return `${chapter} 知识点总结：重点关注 ${knowledgePoints.join('、') || '当前章节核心概念'}。建议先刷未做题，再复刷错题和高频题，最后用模拟考试检验掌握情况。`;
}

function buildMemoryAid(question: StudyQuestion, kind: MemoryAidKind): string {
  const memoryAidTitleMap: Record<MemoryAidKind, string> = {
    mnemonic: '口诀',
    analogy: '类比',
    speed: '速记法',
    knowledgeSummary: '知识点总结',
    cheatSheet: '考前小抄',
  };
  const title = memoryAidTitleMap[kind];
  const coreText = `${question.knowledgePoint}：先看定义，再看适用场景，最后排除和它边界相反的说法。`;
  const trapHint = buildQuestionTrapHint(question);

  if (kind === 'mnemonic') {
    return `${title}：定义场景先对齐，对象动作再排雷。\n用法：看到 ${question.knowledgePoint}，先问“它解决什么问题”，再核对参考答案 ${question.referenceAnswer}。\n易错点：${trapHint}`;
  }

  if (kind === 'analogy') {
    return `${title}：把 ${question.knowledgePoint} 当成安全体系里的“规则开关”，题目问的就是开关何时打开、打开后保护什么。\n${coreText}\n边界：${trapHint}`;
  }

  if (kind === 'speed') {
    return `${title}：题型 ${question.type}，先圈关键词“${question.knowledgePoint}”，再看选项是否偷换对象、场景或默认行为。\n答案锚点：${question.referenceAnswer}。`;
  }

  if (kind === 'cheatSheet') {
    return `${title}：\n1. 考点：${question.knowledgePoint}\n2. 章节：${question.chapter}\n3. 参考答案：${question.referenceAnswer}\n4. 易错：${trapHint}`;
  }

  return `${title}：${coreText}\n本题参考答案：${question.referenceAnswer}。\n复盘重点：${trapHint}`;
}

function buildMistakeAnalysis(stats: Awaited<ReturnType<StudyRepository['getStats']>>, wrongQuestions: StudyQuestion[]): string {
  if (wrongQuestions.length === 0) {
    return '当前错题样本不足，暂时没有明显错因。建议先完成一组随机题或模拟考试，再生成错因分析。';
  }

  const wrongTypeCounts = new Map<string, number>();
  for (const question of wrongQuestions) {
    wrongTypeCounts.set(question.type, (wrongTypeCounts.get(question.type) ?? 0) + question.state.wrongCount);
  }
  const topWrongType = [...wrongTypeCounts.entries()].sort((left, right) => right[1] - left[1])[0];
  const topWeakPoint = stats.weakKnowledgePoints[0];
  const weakestChapter = stats.chapterAccuracy
    .filter((item) => item.answered > 0)
    .sort((left, right) => left.correctRate - right.correctRate)[0];
  const wrongQuestionPreview = wrongQuestions
    .slice(0, 5)
    .map((question) => `#${question.questionNumber} ${question.type}/${question.knowledgePoint}`)
    .join('；');
  const typeAdvice = topWrongType?.[0] === '多选'
    ? '你多选题失分更集中，建议开启“多选专项训练”，重点练漏选和干扰项排除。'
    : `你在${topWrongType?.[0] ?? '当前题型'}上失分较多，建议先做同题型专项，再回到混合训练。`;

  return [
    `错题样本：本次纳入 ${wrongQuestions.length} 道，${wrongQuestionPreview || '暂无可展示题号'}。`,
    `错因判断：${typeAdvice}`,
    topWeakPoint ? `薄弱知识点：${topWeakPoint.knowledgePoint}，错 ${topWeakPoint.wrongCount} 次，已做 ${topWeakPoint.answered} 次。` : '薄弱知识点：当前样本有限，先扩大答题样本。',
    weakestChapter ? `薄弱章节：${weakestChapter.chapter}，当前正确率 ${weakestChapter.correctRate}%，建议先复盘该章节高频错题。` : '薄弱章节：当前章节样本有限，先完成至少一轮章节练习。',
    `总体表现：累计答题 ${stats.totalAnswered}，正确率 ${stats.correctRate}%，错题 ${stats.wrongCount} 道。`,
    '训练建议：先复盘错题解析，再做 10-20 道同题型专项，最后用随机题验证是否还会漏选或误判。',
  ].join('\n');
}

function buildAiStudyPlan(input: StudyPlanGenerationInput): string {
  const dailyQuestionTarget = Math.max(20, Math.ceil(input.totalQuestions / input.remainingDays));
  const reviewQuestionTarget = Math.ceil(dailyQuestionTarget * 0.4);
  const newQuestionTarget = Math.max(0, dailyQuestionTarget - reviewQuestionTarget);
  const mockExamCount = Math.max(1, Math.floor(input.remainingDays / 7));
  const weakPointText = input.stats.weakKnowledgePoints
    .slice(0, 3)
    .map((item) => `${item.knowledgePoint}(${item.wrongCount}错)`)
    .join('、') || '当前暂无明显薄弱点';
  const accuracyGap = Math.max(0, input.targetScore - input.stats.correctRate);

  return [
    `每日任务：每天 ${input.dailyHours} 小时，完成新题 ${newQuestionTarget} 道、错题/复习题 ${reviewQuestionTarget} 道，先处理 ${input.todayTask.todayDueCount} 道到期复习题。`,
    `每周目标：每周至少完成 ${dailyQuestionTarget * 6} 道题，当前正确率 ${input.stats.correctRate}%，距离目标约 ${accuracyGap} 分。`,
    `模拟考试安排：未来 ${input.remainingDays} 天安排 ${mockExamCount} 次模拟考试，最后 3 天只做复盘和高频题。`,
    `错题复习安排：优先处理 ${weakPointText}，每次复盘记录“错因、正确边界、下次识别关键词”。`,
    `考前冲刺安排：最后阶段集中看高频题、错题、口诀和考前小抄，避免继续大量开新题。`,
  ].join('\n');
}

function buildQuestionTrapHint(question: StudyQuestion): string {
  if (question.type === '多选') {
    return '重点防漏选，逐个选项判断是否同时满足题干限定。';
  }

  if (question.type === '判断') {
    return '重点看绝对化表述和默认行为，遇到“必须、只能、所有”要回到定义核对。';
  }

  if (question.type === '填空') {
    return question.answerConstraint ? `注意答案格式：${question.answerConstraint}。` : '注意标准术语、大小写和缩写形式。';
  }

  return '重点排除偷换对象、场景或处理动作的干扰项。';
}

async function runAiAssistant<T>(assistantCall: () => Promise<T> | undefined, fallback: () => T, taskName: string): Promise<T> {
  try {
    const assistantResult = assistantCall();
    if (!assistantResult) {
      return fallback();
    }

    return await assistantResult;
  } catch (error) {
    console.error(`AI assistant failed to ${taskName}:`, error instanceof Error ? error.message : error);
    return fallback();
  }
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars -- Express error handler signature requires 4 parameters
function handleError(error: unknown, _request: Request, response: Response, _next: NextFunction): void {
  if (error instanceof z.ZodError) {
    response.status(400).json({ message: '请求参数不合法', issues: error.issues });
    return;
  }

  if (error instanceof Error && error.name === 'ConflictError') {
    response.status(409).json({ message: error.message });
    return;
  }

  if (error instanceof Error) {
    response.status(400).json({ message: error.message });
    return;
  }

  response.status(500).json({ message: '服务器内部错误' });
}
