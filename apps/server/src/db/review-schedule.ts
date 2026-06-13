import { REVIEW_SCHEDULE_DAYS } from '../constants.js';
import type { MasteryState } from './repository.js';

const DAY_IN_MILLISECONDS = 24 * 60 * 60 * 1000;

export const REVIEW_SCHEDULE_INTERVAL_DAYS = REVIEW_SCHEDULE_DAYS;

export const REVIEW_LEVEL_LIMITS = {
  MIN_STORED_LEVEL_BY_MASTERY: {
    掌握: 2,
    模糊: 1,
    不会: 0,
  },
  MIN_SCHEDULE_LEVEL_BY_MASTERY: {
    掌握: 3,
    模糊: 1,
    不会: 0,
  },
  MAX_REVIEW_LEVEL: REVIEW_SCHEDULE_DAYS.length - 1,
} as const satisfies {
  MIN_STORED_LEVEL_BY_MASTERY: Record<MasteryState, number>;
  MIN_SCHEDULE_LEVEL_BY_MASTERY: Record<MasteryState, number>;
  MAX_REVIEW_LEVEL: number;
};

export interface ReviewStateSnapshot {
  mastery: MasteryState | null;
  reviewLevel: number;
  nextReviewAt: string | null;
  wrongCount: number;
  isImportant: boolean;
}

export type ReviewStateTransition = Pick<ReviewStateSnapshot, 'mastery' | 'reviewLevel' | 'nextReviewAt' | 'isImportant'>
  & Partial<Pick<ReviewStateSnapshot, 'wrongCount'>>;

export function calculateReviewLevelForMastery(mastery: MasteryState | null, currentReviewLevel: number): number {
  if (!mastery) {
    return 0;
  }

  return clampReviewLevel(Math.max(currentReviewLevel, REVIEW_LEVEL_LIMITS.MIN_STORED_LEVEL_BY_MASTERY[mastery]));
}

export function calculateReviewLevelAfterCorrectStreak(currentReviewLevel: number): number {
  return clampReviewLevel(Math.max(currentReviewLevel + 1, REVIEW_LEVEL_LIMITS.MIN_SCHEDULE_LEVEL_BY_MASTERY.掌握));
}

export function calculateReviewLevelAfterCorrectAnswer(currentReviewLevel: number): number {
  return clampReviewLevel(currentReviewLevel + 1);
}

export function resolveReviewStateForManualMastery(
  currentState: ReviewStateSnapshot,
  mastery: MasteryState | null,
  now = new Date()
): ReviewStateTransition {
  const reviewLevel = calculateReviewLevelForMastery(mastery, currentState.reviewLevel);
  return {
    mastery,
    reviewLevel,
    nextReviewAt: mastery ? nextReviewDateForMastery(mastery, reviewLevel, now) : currentState.nextReviewAt,
    isImportant: mastery === '不会' ? true : currentState.isImportant,
    wrongCount: mastery === '掌握' ? 0 : currentState.wrongCount,
  };
}

export function resolveReviewStateAfterAnswer(input: {
  currentState: ReviewStateSnapshot;
  recentAnswerCorrectnessNewestFirst: readonly boolean[];
  masteredCorrectStreak: number;
  importantWrongThreshold: number;
  now?: Date;
}): ReviewStateTransition {
  const recentAnswerCorrectness = input.recentAnswerCorrectnessNewestFirst.slice(0, input.masteredCorrectStreak);
  if (recentAnswerCorrectness.length === 0) {
    return {
      mastery: input.currentState.mastery,
      reviewLevel: input.currentState.reviewLevel,
      nextReviewAt: input.currentState.nextReviewAt,
      isImportant: input.currentState.isImportant,
    };
  }

  const correctStreak = recentAnswerCorrectness.length === input.masteredCorrectStreak
    && recentAnswerCorrectness.every(Boolean);
  const latestAnswerIsCorrect = recentAnswerCorrectness[0] ?? false;

  if (correctStreak) {
    const reviewLevel = calculateReviewLevelAfterCorrectStreak(input.currentState.reviewLevel);
    return {
      mastery: '掌握',
      reviewLevel,
      nextReviewAt: nextReviewDateForLevel(reviewLevel, input.now),
      isImportant: input.currentState.isImportant,
    };
  }

  if (!latestAnswerIsCorrect) {
    const mastery = input.currentState.wrongCount >= input.importantWrongThreshold ? '不会' : '模糊';
    return {
      mastery,
      reviewLevel: 0,
      nextReviewAt: nextReviewDateForLevel(0, input.now),
      isImportant: input.currentState.isImportant || input.currentState.wrongCount >= input.importantWrongThreshold,
    };
  }

  const reviewLevel = calculateReviewLevelAfterCorrectAnswer(input.currentState.reviewLevel);
  return {
    mastery: input.currentState.mastery ?? '模糊',
    reviewLevel,
    nextReviewAt: nextReviewDateForLevel(reviewLevel, input.now),
    isImportant: input.currentState.isImportant,
  };
}

export function nextReviewDateForMastery(mastery: MasteryState, reviewLevel: number, now = new Date()): string {
  const scheduleLevel = Math.max(reviewLevel, REVIEW_LEVEL_LIMITS.MIN_SCHEDULE_LEVEL_BY_MASTERY[mastery]);
  return nextReviewDateForLevel(scheduleLevel, now);
}

export function nextReviewDateForLevel(reviewLevel: number, now = new Date()): string {
  const intervalDays = REVIEW_SCHEDULE_DAYS[clampReviewLevel(reviewLevel)] ?? 1;
  return new Date(now.getTime() + intervalDays * DAY_IN_MILLISECONDS).toISOString();
}

function clampReviewLevel(reviewLevel: number): number {
  return Math.min(REVIEW_LEVEL_LIMITS.MAX_REVIEW_LEVEL, Math.max(0, reviewLevel));
}
