import { ACTIVE_PRODUCT_CONTEXT, resolveActiveQuestionBankId } from '@xqq-study/shared';

/**
 * 历史 HCIP 题库常量，仅用于兼容仍待迁移的历史数据链路。
 */
export const HISTORICAL_HCIP_QUESTION_BANK_CONSTANTS = {
  TOTAL_QUESTIONS: 910,
  EXAM_ID: 1337,
  SOURCE_URL: 'https://www.xiaoqiqiao.com/new_yun/#/examPage?type=practice&exam_id=1337',
  BANK_TITLE: '安全HCIP_V4.0（H12-725）练习题（2025）',
} as const;

export const QUESTION_BANK_CONSTANTS = HISTORICAL_HCIP_QUESTION_BANK_CONSTANTS;

export const AI_TRAINER_QUESTION_BANK_CONSTANTS = {
  TOTAL_QUESTIONS: ACTIVE_PRODUCT_CONTEXT.totalQuestions,
  EXAM_ID: ACTIVE_PRODUCT_CONTEXT.questionBankExamId,
  SOURCE_URL: 'local-pdf:人工智能训练师初赛理论500题库.pdf',
  BANK_TITLE: '人工智能训练师初赛理论500题库',
} as const;

export const QUESTION_BANK_OPTIONS = [
  {
    id: 2,
    examId: AI_TRAINER_QUESTION_BANK_CONSTANTS.EXAM_ID,
    title: AI_TRAINER_QUESTION_BANK_CONSTANTS.BANK_TITLE,
    totalQuestions: AI_TRAINER_QUESTION_BANK_CONSTANTS.TOTAL_QUESTIONS,
    description: '从人工智能训练师初赛理论 PDF 解析生成。',
  },
] as const;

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

export const AI_TRAINER_QUESTION_TYPE_COUNTS = {
  '判断': 130,
  '单选': 300,
  '多选': 70,
  '填空': 0,
  '拖拽': 0,
  '连线': 0,
} as const;

export const QUESTION_TYPE_VALUES = ['判断', '单选', '多选', '填空', '拖拽', '连线'] as const;

export const DEFAULT_EXAM_QUESTION_TYPE_POINTS = {
  '判断': 1,
  '单选': 1,
  '多选': 1,
  '填空': 1,
  '拖拽': 1,
  '连线': 1,
} as const;

export const EXAM_QUESTION_TYPE_POINT_LIMITS = {
  MIN: 1,
  MAX: 20,
} as const;

/**
 * 练习模式限制
 */
export const PRACTICE_LIMITS = {
  DEFAULT_BATCH_SIZE: 20,
  WRONG_FAVORITE_MAX: 200,
  CRAM_PACK_MAX: 100,
  MAX_ALLOWED: ACTIVE_PRODUCT_CONTEXT.totalQuestions,
} as const;

/**
 * 考试相关常量
 */
export const EXAM_CONSTANTS = {
  DEFAULT_QUESTION_COUNT: 60,
  MIN_QUESTION_COUNT: 10,
  MAX_QUESTION_COUNT: ACTIVE_PRODUCT_CONTEXT.totalQuestions,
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
  DEFAULT_EXAM_NAME: ACTIVE_PRODUCT_CONTEXT.examName,
  DEFAULT_QUESTION_BANK_ID: resolveActiveQuestionBankId(QUESTION_BANK_OPTIONS),
  DEFAULT_EXAM_DATE_OFFSET_DAYS: 30,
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

/**
 * 个人设置相关常量
 */
export const USER_PROFILE_CONSTANTS = {
  MAX_DISPLAY_NAME_LENGTH: 80,
  MAX_BIO_LENGTH: 200,
  DEFAULT_DAILY_STUDY_MINUTES: STUDY_PLAN_CONSTANTS.DEFAULT_DAILY_MINUTES_WEEKDAY,
  MIN_DAILY_STUDY_MINUTES: STUDY_PLAN_CONSTANTS.MIN_DAILY_MINUTES,
  MAX_DAILY_STUDY_MINUTES: STUDY_PLAN_CONSTANTS.MAX_DAILY_MINUTES,
} as const;
