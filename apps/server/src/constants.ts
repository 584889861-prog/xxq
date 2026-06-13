/**
 * 题库相关常量
 */
export const QUESTION_BANK_CONSTANTS = {
  TOTAL_QUESTIONS: 910,
  EXAM_ID: 1337,
  SOURCE_URL: 'https://www.xiaoqiqiao.com/new_yun/#/examPage?type=practice&exam_id=1337',
  BANK_TITLE: '安全HCIP_V4.0（H12-725）练习题（2025）',
} as const;

/**
 * 题型数量统计
 */
export const QUESTION_TYPE_COUNTS = {
  '判断': 271,
  '单选': 271,
  '多选': 273,
  '填空': 50,
  '拖拽': 31,
  '连线': 14,
} as const;

/**
 * 练习模式限制
 */
export const PRACTICE_LIMITS = {
  DEFAULT_BATCH_SIZE: 20,
  WRONG_FAVORITE_MAX: 200,
  CRAM_PACK_MAX: 100,
  MAX_ALLOWED: QUESTION_BANK_CONSTANTS.TOTAL_QUESTIONS,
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
  DEFAULT_EXAM_NAME: 'HCIP-Security',
  DEFAULT_QUESTION_BANK_ID: 1,
  DEFAULT_DAILY_MINUTES_WEEKDAY: 120,
  DEFAULT_DAILY_MINUTES_WEEKEND: 180,
  MIN_DAILY_MINUTES: 15,
  MAX_DAILY_MINUTES: 720,
  MAX_TOTAL_QUESTIONS: 5000,
} as const;

/**
 * 艾宾浩斯复习间隔,单位为天
 */
export const REVIEW_SCHEDULE_DAYS = [0, 1, 3, 7, 15, 30] as const;
