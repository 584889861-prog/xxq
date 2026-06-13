import { z } from 'zod';
import { WRONG_BOOK_MAX_LIMIT, WRONG_REASON_TYPES } from '../db/wrong-book.js';

export const WRONG_BOOK_CATEGORY_VALUES = ['all', 'today', 'repeated', 'dueReview', 'mastered', 'highFrequency'] as const;

export const LIST_WRONG_BOOK_QUERY_SCHEMA = z.object({
  category: z.enum(WRONG_BOOK_CATEGORY_VALUES).default('all'),
  limit: z.coerce.number().int().positive().max(WRONG_BOOK_MAX_LIMIT).optional(),
  offset: z.coerce.number().int().min(0).optional(),
});

export const MARK_WRONG_REASON_SCHEMA = z.object({
  attemptId: z.number().int().positive().nullable().optional(),
  reasonType: z.enum(WRONG_REASON_TYPES),
});
