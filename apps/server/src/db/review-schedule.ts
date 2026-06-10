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

export function nextReviewDateForMastery(mastery: MasteryState, reviewLevel: number): string {
  const scheduleLevel = Math.max(reviewLevel, REVIEW_LEVEL_LIMITS.MIN_SCHEDULE_LEVEL_BY_MASTERY[mastery]);
  return nextReviewDateForLevel(scheduleLevel);
}

export function nextReviewDateForLevel(reviewLevel: number, now = new Date()): string {
  const intervalDays = REVIEW_SCHEDULE_DAYS[clampReviewLevel(reviewLevel)] ?? 1;
  return new Date(now.getTime() + intervalDays * DAY_IN_MILLISECONDS).toISOString();
}

function clampReviewLevel(reviewLevel: number): number {
  return Math.min(REVIEW_LEVEL_LIMITS.MAX_REVIEW_LEVEL, Math.max(0, reviewLevel));
}
