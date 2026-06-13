import { z } from 'zod';
import { STUDY_PLAN_CONSTANTS } from '../constants.js';
import { REVIEW_STUDY_MODE_VALUES, REVIEW_TASK_INTENSITY_VALUES } from '../db/review-plan.js';

const AI_PLAN_LIMITS = {
  MAX_REMAINING_DAYS: 365,
  MAX_DAILY_HOURS: 12,
  MAX_TOTAL_QUESTIONS: 5000,
  MAX_TARGET_SCORE: 100,
} as const;

function isValidDate(value: string): boolean {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp);
}

export const STUDY_PLAN_SCHEMA = z.object({
  examName: z.string().trim().min(1).max(120).default(STUDY_PLAN_CONSTANTS.DEFAULT_EXAM_NAME),
  questionBankId: z.number().int().positive().default(STUDY_PLAN_CONSTANTS.DEFAULT_QUESTION_BANK_ID),
  examDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/u).refine(isValidDate, { message: '考试日期不合法' }),
  dailyGoal: z.number().int().positive().max(STUDY_PLAN_CONSTANTS.MAX_DAILY_GOAL).optional(),
  targetScore: z.number().int().positive().max(STUDY_PLAN_CONSTANTS.MAX_TARGET_SCORE).default(STUDY_PLAN_CONSTANTS.DEFAULT_TARGET_SCORE),
  reminderTime: z.string().regex(/^\d{2}:\d{2}$/u).nullable().optional(),
  totalQuestions: z.number().int().positive().max(STUDY_PLAN_CONSTANTS.MAX_TOTAL_QUESTIONS).optional(),
  dailyMinutesWeekday: z.number().int().min(STUDY_PLAN_CONSTANTS.MIN_DAILY_MINUTES).max(STUDY_PLAN_CONSTANTS.MAX_DAILY_MINUTES).default(STUDY_PLAN_CONSTANTS.DEFAULT_DAILY_MINUTES_WEEKDAY),
  dailyMinutesWeekend: z.number().int().min(STUDY_PLAN_CONSTANTS.MIN_DAILY_MINUTES).max(STUDY_PLAN_CONSTANTS.MAX_DAILY_MINUTES).default(STUDY_PLAN_CONSTANTS.DEFAULT_DAILY_MINUTES_WEEKEND),
  baseLevel: z.enum(['zero', 'basic', 'review']).default('zero'),
  planIntensity: z.enum(['light', 'standard', 'sprint']).default('standard'),
  secondRound: z.boolean().default(false),
  mockExamEnabled: z.boolean().default(true),
});

export const AI_STUDY_PLAN_SCHEMA = z.object({
  remainingDays: z.number().int().positive().max(AI_PLAN_LIMITS.MAX_REMAINING_DAYS),
  dailyHours: z.number().positive().max(AI_PLAN_LIMITS.MAX_DAILY_HOURS),
  totalQuestions: z.number().int().positive().max(AI_PLAN_LIMITS.MAX_TOTAL_QUESTIONS),
  targetScore: z.number().positive().max(AI_PLAN_LIMITS.MAX_TARGET_SCORE),
});

export const TODAY_REVIEW_QUERY_SCHEMA = z.object({
  intensity: z.enum(REVIEW_TASK_INTENSITY_VALUES).default('standard'),
  mode: z.enum(REVIEW_STUDY_MODE_VALUES).default('answer'),
});
