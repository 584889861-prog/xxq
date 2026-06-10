/**
 * 题库相关常量
 */
export const QUESTION_BANK_CONSTANTS = {
  TOTAL_QUESTIONS: 910,
} as const;

/**
 * 练习模式限制
 */
export const PRACTICE_LIMITS = {
  DEFAULT_BATCH_SIZE: 20,
  WRONG_FAVORITE_MAX: 200,
  CRAM_PACK_MAX: 100,
} as const;

/**
 * 考试相关常量
 */
export const EXAM_CONSTANTS = {
  DEFAULT_QUESTION_COUNT: 60,
  MIN_QUESTION_COUNT: 10,
  MAX_QUESTION_COUNT: QUESTION_BANK_CONSTANTS.TOTAL_QUESTIONS,
  DEFAULT_DURATION_MINUTES: 90,
  MAX_DURATION_MINUTES: 600,
} as const;

/**
 * 学习计划相关常量
 */
export const STUDY_PLAN_CONSTANTS = {
  DEFAULT_DAILY_GOAL: 60,
  MAX_DAILY_GOAL: 500,
  DEFAULT_TARGET_SCORE: 85,
  MAX_TARGET_SCORE: 100,
  DEFAULT_REMINDER_TIME: '20:30',
} as const;

/**
 * AI 记忆辅助类型
 */
export const AI_MEMORY_KINDS = ['mnemonic', 'analogy', 'speed', 'knowledgeSummary', 'cheatSheet'] as const;

export type AiMemoryKind = (typeof AI_MEMORY_KINDS)[number];
