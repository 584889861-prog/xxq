import { z } from 'zod';
import { QUESTION_SCOPE_VALUES } from '@xqq-study/shared';
import { PRACTICE_LIMITS } from '../constants.js';

const SEARCH_KEYWORD_MAX_LENGTH = 200;
const QUESTION_HTML_MAX_LENGTH = 500_000;

export const SEARCH_QUESTIONS_SCHEMA = z.object({
  keyword: z.string().max(SEARCH_KEYWORD_MAX_LENGTH).optional(),
  chapter: z.string().optional(),
  knowledgePoint: z.string().optional(),
  type: z.string().optional(),
  difficulty: z.string().optional(),
  source: z.string().optional(),
  tag: z.string().optional(),
  scope: z.enum(QUESTION_SCOPE_VALUES).optional(),
  includeAnswer: z.enum(['true', 'false']).optional(),
  limit: z.coerce.number().int().positive().max(PRACTICE_LIMITS.MAX_ALLOWED).optional(),
  offset: z.coerce.number().int().min(0).optional(),
});

export const GPT_QUESTION_IMAGES_QUERY_SCHEMA = z.object({
  questionId: z.coerce.number().int().positive(),
});

export const QUESTION_IMAGE_SCHEMA = z.object({
  field: z.string().regex(/^(questionHtml|answerHtml|explanationHtml|option:[A-Z0-9_-]+)$/u),
  url: z.string().url(),
  relativePath: z.string().regex(/^images\/[^/\\]+$/u),
  publicPath: z.string().regex(/^\/question-images\/[^/\\]+$/u).optional(),
}).strict();

export const UPDATE_QUESTION_SCHEMA = z.object({
  question: z.string().min(1).optional(),
  questionHtml: z.string().max(QUESTION_HTML_MAX_LENGTH).optional(),
  options: z.array(z.object({
    key: z.string().min(1).max(20),
    text: z.string().min(1),
    html: z.string().optional(),
    isReference: z.boolean().optional(),
  })).optional(),
  images: z.array(QUESTION_IMAGE_SCHEMA).optional(),
  referenceAnswer: z.string().min(1).optional(),
  answerText: z.string().optional(),
  answerHtml: z.string().max(QUESTION_HTML_MAX_LENGTH).optional(),
  explanation: z.string().optional(),
  explanationHtml: z.string().max(QUESTION_HTML_MAX_LENGTH).optional(),
  answerConstraint: z.string().nullable().optional(),
  chapter: z.string().min(1).optional(),
  knowledgePoint: z.string().min(1).optional(),
  difficulty: z.string().min(1).optional(),
  source: z.string().min(1).optional(),
  tags: z.array(z.string().min(1)).optional(),
});

export const UPDATE_STATE_SCHEMA = z.object({
  isFavorite: z.boolean().optional(),
  isImportant: z.boolean().optional(),
  mastery: z.enum(['掌握', '模糊', '不会']).nullable().optional(),
  reviewLevel: z.number().int().min(0).max(10).optional(),
  nextReviewAt: z.string().nullable().optional(),
});
