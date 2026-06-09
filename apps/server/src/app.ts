import express, { type NextFunction, type Request, type Response } from 'express';
import session from 'express-session';
import cors from 'cors';
import path from 'node:path';
import { z } from 'zod';
import type { StudyAiAssistant } from './ai/openai-compatible-client.js';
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
  mode: z.enum(['sequential', 'random', 'chapter', 'knowledge', 'wrong', 'favorite', 'unattempted', 'highFrequency', 'reviewDue', 'repeat']),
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
  scope: z.enum(['wrong', 'favorite', 'unattempted', 'highFrequency', 'reviewDue']).optional(),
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
  reminderTime: z.string().regex(/^\d{2}:\d{2}$/u).nullable().optional(),
});

const CONTENT_SCHEMA = z.object({
  content: z.string().min(1).max(2000),
});

const AI_QUESTION_SCHEMA = z.object({
  questionId: z.number().int().positive(),
});

const AI_SUMMARY_SCHEMA = z.object({
  chapter: z.string().min(1),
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
    name: 'xqq.sid',
    secret: input.sessionSecret,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: false,
      maxAge: 1000 * 60 * 60 * 24 * 30,
    }
  }));

  if (input.questionImagesDir) {
    app.use('/question-images', express.static(path.resolve(input.questionImagesDir), {
      index: false,
      immutable: true,
      maxAge: '30d',
    }));
  }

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
      response.clearCookie('xqq.sid');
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
      const body = AI_QUESTION_SCHEMA.parse(request.body);
      const question = await input.repository.getQuestion((request as AuthenticatedRequest).user.id, body.questionId);
      if (!question) {
        response.status(404).json({ message: '题目不存在' });
        return;
      }
      const content = await runAiAssistant(
        () => input.aiAssistant?.explainQuestion(question),
        () => buildLocalExplanation(question),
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
        () => input.aiAssistant?.createSimilarQuestion(question),
        () => buildSimilarQuestion(question),
        'create similar question'
      );
      response.json({ question: similarQuestion });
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
        limit: 20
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

  app.use(handleError);

  return app;
}

function requireAuth(repository: StudyRepository) {
  return async (request: Request, response: Response, next: NextFunction) => {
    try {
      const userId = request.session.userId;
      if (!userId) {
        response.status(401).json({ message: '请先登录' });
        return;
      }

      const user = await repository.getUserById(userId);
      if (!user) {
        response.status(401).json({ message: '登录已失效' });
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

function buildLocalExplanation(question: StudyQuestion): string {
  const explanation = question.explanation || question.answerText || '当前题目没有文本解析，可先结合参考答案和题干关键词记忆。';
  return `本题考点：${question.knowledgePoint}。章节：${question.chapter}。参考答案：${question.referenceAnswer}。讲解：${explanation}`;
}

function buildSimilarQuestion(question: StudyQuestion) {
  return {
    question: `类似题：以下关于 ${question.knowledgePoint} 的描述，正确的是哪项？`,
    type: question.type === '判断' ? '判断' : '单选',
    options: question.type === '判断'
      ? ['对', '错']
      : ['概念边界描述正确', '忽略部署前提', '混淆相近协议', '把默认行为说反'],
    referenceAnswer: question.type === '判断' ? '对' : 'A',
    explanation: `围绕 ${question.knowledgePoint} 复习定义、适用场景、默认行为和易混边界。`
  };
}

function buildChapterSummary(chapter: string, questions: StudyQuestion[]): string {
  const knowledgePoints = [...new Set(questions.map((question) => question.knowledgePoint))].slice(0, 8);
  return `${chapter} 知识点总结：重点关注 ${knowledgePoints.join('、') || '当前章节核心概念'}。建议先刷未做题，再复刷错题和高频题，最后用模拟考试检验掌握情况。`;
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
