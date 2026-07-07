import { z } from 'zod';
import { PRACTICE_MODE_VALUES } from '@xqq-study/shared';
import { PRACTICE_LIMITS } from '../constants.js';

const PRACTICE_KEYWORD_MAX_LENGTH = 200;

export const CREATE_PRACTICE_SCHEMA = z.object({
  mode: z.enum(PRACTICE_MODE_VALUES),
  limit: z.number().int().positive().max(PRACTICE_LIMITS.MAX_ALLOWED).optional(),
  questionBankExamId: z.number().int().positive().optional(),
  questionId: z.number().int().positive().optional(),
  questionNumber: z.number().int().positive().optional(),
  questionIds: z.array(z.number().int().positive()).max(PRACTICE_LIMITS.MAX_ALLOWED).optional(),
  chapter: z.string().optional(),
  knowledgePoint: z.string().optional(),
  type: z.string().optional(),
  difficulty: z.string().optional(),
  tag: z.string().optional(),
  keyword: z.string().max(PRACTICE_KEYWORD_MAX_LENGTH).optional(),
  skipMastered: z.boolean().optional(),
});

export const SUBMIT_ANSWER_SCHEMA = z.object({
  questionId: z.number().int().positive(),
  answers: z.array(z.string()).default([]),
  elapsedSeconds: z.number().int().min(0).max(24 * 60 * 60).default(0),
});
