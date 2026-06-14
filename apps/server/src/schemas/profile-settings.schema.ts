import { z } from 'zod';
import { EXAM_CONSTANTS, PRACTICE_LIMITS, USER_PROFILE_CONSTANTS } from '../constants.js';

export const USER_PROFILE_PRACTICE_MODE_VALUES = ['sequential', 'random', 'unattempted', 'cramPack', 'repeat'] as const;
export const PRACTICE_RUN_MODE_VALUES = ['normal', 'memorize', 'speed'] as const;
export const PROFILE_REVIEW_TASK_INTENSITY_VALUES = ['quick', 'standard', 'complete'] as const;
export const PROFILE_REVIEW_STUDY_MODE_VALUES = ['answer', 'memorize', 'mixed'] as const;

export const PROFILE_SETTINGS_SCHEMA = z.object({
  displayName: z.string().trim().max(USER_PROFILE_CONSTANTS.MAX_DISPLAY_NAME_LENGTH).default(''),
  bio: z.string().trim().max(USER_PROFILE_CONSTANTS.MAX_BIO_LENGTH).default(''),
  defaultPracticeMode: z.enum(USER_PROFILE_PRACTICE_MODE_VALUES).default('sequential'),
  defaultPracticeRunMode: z.enum(PRACTICE_RUN_MODE_VALUES).default('normal'),
  defaultBatchSize: z.number().int().min(1).max(PRACTICE_LIMITS.MAX_ALLOWED).default(PRACTICE_LIMITS.DEFAULT_BATCH_SIZE),
  skipMasteredByDefault: z.boolean().default(false),
  autoAdvanceOnCorrect: z.boolean().default(false),
  revealAnswerOnWrong: z.boolean().default(true),
  dailyStudyMinutes: z.number().int()
    .min(USER_PROFILE_CONSTANTS.MIN_DAILY_STUDY_MINUTES)
    .max(USER_PROFILE_CONSTANTS.MAX_DAILY_STUDY_MINUTES)
    .default(USER_PROFILE_CONSTANTS.DEFAULT_DAILY_STUDY_MINUTES),
  reviewTaskIntensity: z.enum(PROFILE_REVIEW_TASK_INTENSITY_VALUES).default('standard'),
  reviewStudyMode: z.enum(PROFILE_REVIEW_STUDY_MODE_VALUES).default('answer'),
  defaultExamQuestionCount: z.number().int()
    .min(EXAM_CONSTANTS.MIN_QUESTION_COUNT)
    .max(EXAM_CONSTANTS.MAX_QUESTION_COUNT)
    .default(EXAM_CONSTANTS.DEFAULT_QUESTION_COUNT),
  defaultExamDurationMinutes: z.number().int()
    .min(1)
    .max(EXAM_CONSTANTS.MAX_DURATION_MINUTES)
    .default(EXAM_CONSTANTS.DEFAULT_DURATION_MINUTES),
  enableDailyReminder: z.boolean().default(true),
});
