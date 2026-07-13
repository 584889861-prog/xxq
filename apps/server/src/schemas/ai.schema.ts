import { z } from 'zod';
import { MEMORY_AID_KINDS } from '@xqq-study/shared';
import { AI_USER_PROMPT_MAX_LENGTH, isSafeAiUserPrompt, sanitizeAiUserPrompt } from '../ai/prompt-security.js';
import { isAiTrainerLearningChapterName } from '../learning-center/ai-trainer-learning-center-index.js';

const AI_VARIANT_SEED_MAX_LENGTH = 80;
const AI_CHAPTER_MAX_LENGTH = 160;
const AI_CONTEXT_INSTRUCTION_ERROR_MESSAGE = 'AI 学习上下文包含不支持的指令';
const AI_CHAPTER_CATALOG_ERROR_MESSAGE = 'AI 章节不属于当前活动题库';

export const AI_CONTEXT_LIMITS = {
  SUMMARY_QUESTIONS: 20,
  WRONG_QUESTIONS: 30,
} as const;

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
    .refine(isSafeAiUserPrompt, { message: AI_CONTEXT_INSTRUCTION_ERROR_MESSAGE })
    .optional()
);

const AI_CHAPTER_SCHEMA = z.preprocess(
  (value) => typeof value === 'string' ? sanitizeAiUserPrompt(value, AI_CHAPTER_MAX_LENGTH) : value,
  z.string()
    .min(1)
    .max(AI_CHAPTER_MAX_LENGTH)
    .refine(isSafeAiUserPrompt, { message: AI_CONTEXT_INSTRUCTION_ERROR_MESSAGE })
    .refine(isAiTrainerLearningChapterName, { message: AI_CHAPTER_CATALOG_ERROR_MESSAGE })
);

export const AI_QUESTION_SCHEMA = z.object({
  questionId: z.number().int().positive(),
  variantSeed: AI_VARIANT_SEED_SCHEMA,
});

export const AI_EXPLAIN_SCHEMA = AI_QUESTION_SCHEMA.extend({
  prompt: AI_EXPLAIN_PROMPT_SCHEMA,
});

export const AI_MEMORY_SCHEMA = AI_QUESTION_SCHEMA.extend({
  kind: z.enum(MEMORY_AID_KINDS),
});

export const AI_SUMMARY_SCHEMA = z.object({
  chapter: AI_CHAPTER_SCHEMA,
});
