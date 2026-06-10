import { z } from 'zod';
import { EXAM_CONSTANTS } from '../constants.js';

export const CREATE_EXAM_SCHEMA = z.object({
  questionCount: z.number().int().positive().max(EXAM_CONSTANTS.MAX_QUESTION_COUNT).default(EXAM_CONSTANTS.DEFAULT_QUESTION_COUNT),
  durationMinutes: z.number().int().positive().max(EXAM_CONSTANTS.MAX_DURATION_MINUTES).default(EXAM_CONSTANTS.DEFAULT_DURATION_MINUTES),
});

export const SUBMIT_EXAM_SCHEMA = z.object({
  answers: z.array(z.object({
    questionId: z.number().int().positive(),
    answers: z.array(z.string()).default([]),
    elapsedSeconds: z.number().int().min(0).max(24 * 60 * 60).default(0),
  })),
});
