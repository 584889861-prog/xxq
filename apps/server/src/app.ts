import 'express-async-errors';
import compression from 'compression';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import session from 'express-session';
import path from 'node:path';
import {
  ACTIVE_PRODUCT_CONTEXT,
  MEMORY_AID_KINDS,
  PRACTICE_LAUNCH_PROFILES,
  type PublicAppConfig,
} from '@xqq-study/shared';
import {
  DEFAULT_EXAM_QUESTION_TYPE_POINTS,
  EXAM_CONSTANTS,
  EXAM_QUESTION_TYPE_POINT_LIMITS,
  PRACTICE_LIMITS,
  QUESTION_BANK_OPTIONS,
  QUESTION_TYPE_VALUES,
  STUDY_PLAN_CONSTANTS,
} from './constants.js';
import { handleError } from './middleware/error-handler.js';
import { requestLogger } from './middleware/request-logger.js';
import { globalRateLimiter } from './middleware/rate-limiters.js';
import { SESSION_COOKIE_MAX_AGE_MS, SESSION_COOKIE_NAME } from './middleware/auth.js';
import { createAiRouter } from './routes/ai.js';
import { createAuthRouter } from './routes/auth.js';
import { createConfigRouter } from './routes/config.js';
import { createDocsRouter } from './routes/docs.js';
import { createExamRouter } from './routes/exam.js';
import { createGptRouter } from './routes/gpt.js';
import { createHealthRouter } from './routes/health.js';
import { createLearningCenterRouter } from './routes/learning-center.js';
import { createPracticeRouter } from './routes/practice.js';
import { createProfileSettingsRouter } from './routes/profile-settings.js';
import { createQuestionsRouter } from './routes/questions.js';
import { createStatsRouter } from './routes/stats.js';
import { createStudyPlanRouter } from './routes/study-plan.js';
import { createWrongBookRouter } from './routes/wrong-book.js';
import type { CreateAppInput } from './routes/types.js';

export type { CreateAppInput } from './routes/types.js';

const JSON_BODY_LIMIT = '1mb';
const QUESTION_IMAGE_CACHE_MAX_AGE = '30d';
const PRIVATE_API_CACHE_CONTROL = 'no-store, max-age=0';
const PUBLIC_APP_CONFIG: PublicAppConfig = {
  product: ACTIVE_PRODUCT_CONTEXT,
  practice: {
    totalQuestions: ACTIVE_PRODUCT_CONTEXT.totalQuestions,
    questionBanks: QUESTION_BANK_OPTIONS,
    defaultBatchSize: PRACTICE_LIMITS.DEFAULT_BATCH_SIZE,
    wrongFavoriteMax: PRACTICE_LIMITS.WRONG_FAVORITE_MAX,
    cramPackMax: PRACTICE_LIMITS.CRAM_PACK_MAX,
    maxBatchSize: PRACTICE_LIMITS.MAX_ALLOWED,
    modes: PRACTICE_LAUNCH_PROFILES,
  },
  exam: {
    defaultQuestionCount: EXAM_CONSTANTS.DEFAULT_QUESTION_COUNT,
    minQuestionCount: EXAM_CONSTANTS.MIN_QUESTION_COUNT,
    maxQuestionCount: EXAM_CONSTANTS.MAX_QUESTION_COUNT,
    defaultDurationMinutes: EXAM_CONSTANTS.DEFAULT_DURATION_MINUTES,
    maxDurationMinutes: EXAM_CONSTANTS.MAX_DURATION_MINUTES,
    questionTypes: QUESTION_TYPE_VALUES,
    defaultQuestionTypePoints: DEFAULT_EXAM_QUESTION_TYPE_POINTS,
    minQuestionTypePoint: EXAM_QUESTION_TYPE_POINT_LIMITS.MIN,
    maxQuestionTypePoint: EXAM_QUESTION_TYPE_POINT_LIMITS.MAX,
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

export function createApp(input: CreateAppInput): express.Express {
  const app = express();

  if (input.trustProxy !== undefined) {
    app.set('trust proxy', input.trustProxy);
  }

  app.disable('x-powered-by');
  app.set('etag', false);
  app.use(requestLogger);
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        baseUri: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
        imgSrc: ["'self'", 'data:', 'https:'],
      },
    },
    crossOriginResourcePolicy: { policy: 'same-site' },
  }));
  app.use(cors({ origin: false }));
  app.use(compression());
  app.use(createDocsRouter());
  app.use(express.json({ limit: JSON_BODY_LIMIT }));
  app.use(session({
    name: SESSION_COOKIE_NAME,
    secret: input.sessionSecret,
    store: input.sessionStore,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: input.secureCookies ?? false,
      maxAge: SESSION_COOKIE_MAX_AGE_MS,
    },
  }));

  const questionImageDirectories = input.questionImageDirs
    ?? (input.questionImagesDir ? [input.questionImagesDir] : []);
  for (const questionImageDirectory of questionImageDirectories) {
    app.use('/question-images', express.static(path.resolve(questionImageDirectory), {
      index: false,
      immutable: true,
      maxAge: QUESTION_IMAGE_CACHE_MAX_AGE,
    }));
  }

  const routeDependencies = {
    repository: input.repository,
    aiAssistant: input.aiAssistant,
    healthCheck: input.healthCheck,
  };

  app.use(createHealthRouter(routeDependencies));
  app.use('/api', globalRateLimiter);
  app.use('/api', createConfigRouter({ publicConfig: PUBLIC_APP_CONFIG }));
  app.use('/api', (_request, response, next) => {
    response.setHeader('Cache-Control', PRIVATE_API_CACHE_CONTROL);
    next();
  });
  app.use('/api/gpt', createGptRouter(routeDependencies));
  app.use('/api/auth', createAuthRouter(routeDependencies));
  app.use('/api', createQuestionsRouter(routeDependencies));
  app.use('/api', createLearningCenterRouter(routeDependencies));
  app.use('/api', createPracticeRouter(routeDependencies));
  app.use('/api', createProfileSettingsRouter(routeDependencies));
  app.use('/api', createWrongBookRouter(routeDependencies));
  app.use('/api', createExamRouter(routeDependencies));
  app.use('/api', createStatsRouter(routeDependencies));
  app.use('/api', createStudyPlanRouter(routeDependencies));
  app.use('/api/ai', createAiRouter(routeDependencies));
  app.use(handleError);

  return app;
}
