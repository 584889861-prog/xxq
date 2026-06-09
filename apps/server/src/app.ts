import express, { type NextFunction, type Request, type Response } from 'express';
import session from 'express-session';
import cors from 'cors';
import path from 'node:path';
import { z } from 'zod';
import type { AppUser, MasteryState, PracticeMode, StudyQuestion, StudyRepository } from './db/repository.js';

interface CreateAppInput {
  repository: StudyRepository;
  sessionSecret: string;
  questionImagesDir?: string;
}

interface AuthenticatedRequest extends Request {
  user: AppUser;
}

const LOGIN_SCHEMA = z.object({
  username: z.string().min(1).max(80),
  password: z.string().min(1).max(200)
});

const CREATE_PRACTICE_SCHEMA = z.object({
  mode: z.enum(['sequential', 'random', 'chapter', 'wrong', 'favorite']),
  limit: z.number().int().positive().max(910).optional(),
  chapter: z.string().optional(),
  type: z.string().optional(),
  difficulty: z.string().optional()
});

const SUBMIT_ANSWER_SCHEMA = z.object({
  questionId: z.number().int().positive(),
  answers: z.array(z.string()).default([]),
  elapsedSeconds: z.number().int().min(0).max(24 * 60 * 60).default(0)
});

const UPDATE_STATE_SCHEMA = z.object({
  isFavorite: z.boolean().optional(),
  mastery: z.enum(['掌握', '模糊', '不会']).nullable().optional()
});

const CREATE_EXAM_SCHEMA = z.object({
  questionCount: z.number().int().positive().max(910).default(60),
  durationMinutes: z.number().int().positive().max(600).default(90)
});

const SUBMIT_EXAM_SCHEMA = z.object({
  answers: z.array(z.object({
    questionId: z.number().int().positive(),
    answers: z.array(z.string()).default([]),
    elapsedSeconds: z.number().int().min(0).max(24 * 60 * 60).default(0)
  }))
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
      maxAge: 1000 * 60 * 60 * 24 * 30
    }
  }));

  if (input.questionImagesDir) {
    app.use('/question-images', express.static(path.resolve(input.questionImagesDir), {
      index: false,
      immutable: true,
      maxAge: '30d'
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

  app.post('/api/practice/sessions', requireAuth(input.repository), async (request, response, next) => {
    try {
      const body = CREATE_PRACTICE_SCHEMA.parse(request.body);
      const sessionResult = await input.repository.createPracticeSession({
        userId: (request as AuthenticatedRequest).user.id,
        mode: body.mode as PracticeMode,
        limit: body.limit,
        chapter: body.chapter,
        type: body.type,
        difficulty: body.difficulty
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
        mastery: body.mastery as MasteryState | null | undefined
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
    state: question.state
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
    explanationHtml: question.explanationHtml
  };
}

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
