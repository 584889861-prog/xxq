import { z } from 'zod';
import { STUDY_PLAN_CONSTANTS } from '../constants.js';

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
  examDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/u).refine(isValidDate, { message: '考试日期不合法' }),
  dailyGoal: z.number().int().positive().max(STUDY_PLAN_CONSTANTS.MAX_DAILY_GOAL),
  targetScore: z.number().int().positive().max(STUDY_PLAN_CONSTANTS.MAX_TARGET_SCORE).default(STUDY_PLAN_CONSTANTS.DEFAULT_TARGET_SCORE),
  reminderTime: z.string().regex(/^\d{2}:\d{2}$/u).nullable().optional(),
});

export const AI_STUDY_PLAN_SCHEMA = z.object({
  remainingDays: z.number().int().positive().max(AI_PLAN_LIMITS.MAX_REMAINING_DAYS),
  dailyHours: z.number().positive().max(AI_PLAN_LIMITS.MAX_DAILY_HOURS),
  totalQuestions: z.number().int().positive().max(AI_PLAN_LIMITS.MAX_TOTAL_QUESTIONS),
  targetScore: z.number().positive().max(AI_PLAN_LIMITS.MAX_TARGET_SCORE),
});
