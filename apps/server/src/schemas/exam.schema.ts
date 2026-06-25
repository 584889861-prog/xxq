import { z } from 'zod';
import { EXAM_CONSTANTS, EXAM_QUESTION_TYPE_POINT_LIMITS, QUESTION_TYPE_VALUES } from '../constants.js';

const QUESTION_TYPE_SCHEMA = z.enum(QUESTION_TYPE_VALUES);

export const CREATE_EXAM_SCHEMA = z.object({
  questionCount: z.number().int().positive().max(EXAM_CONSTANTS.MAX_QUESTION_COUNT).default(EXAM_CONSTANTS.DEFAULT_QUESTION_COUNT),
  durationMinutes: z.number().int().positive().max(EXAM_CONSTANTS.MAX_DURATION_MINUTES).default(EXAM_CONSTANTS.DEFAULT_DURATION_MINUTES),
  questionTypes: z.array(QUESTION_TYPE_SCHEMA).min(1).max(QUESTION_TYPE_VALUES.length).optional(),
  questionTypePoints: z.record(
    QUESTION_TYPE_SCHEMA,
    z.number().int().min(EXAM_QUESTION_TYPE_POINT_LIMITS.MIN).max(EXAM_QUESTION_TYPE_POINT_LIMITS.MAX),
  ).optional(),
});

export const SUBMIT_EXAM_SCHEMA = z.object({
  answers: z.array(z.object({
    questionId: z.number().int().positive(),
    answers: z.array(z.string()).default([]),
    elapsedSeconds: z.number().int().min(0).max(24 * 60 * 60).default(0),
  })),
});
