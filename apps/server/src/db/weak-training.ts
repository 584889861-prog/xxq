import type { PracticeMode } from '@xqq-study/shared';
import type {
  WeakTrainingRecommendation,
  WeakTrainingRecommendationKind,
} from './repository.js';

export interface WeakTrainingSourceStats {
  kind: WeakTrainingRecommendationKind;
  target: string;
  answeredCount: number;
  correctCount: number;
  wrongCount: number;
  wrongQuestionCount?: number;
}

const WEAK_TRAINING_RECOMMENDATION_KIND_ORDER: WeakTrainingRecommendationKind[] = [
  'chapter',
  'type',
  'knowledgePoint',
  'wrongReview',
];
const WEAK_TRAINING_TARGET_CORRECT_RATE = 80;
const WEAK_TRAINING_MIN_RECOMMENDED_COUNT = 20;
const WEAK_TRAINING_MAX_RECOMMENDED_COUNT = 80;
const WEAK_TRAINING_WRONG_REVIEW_TARGET = '错题本';

export function buildWeakTrainingRecommendations(
  sourceStats: WeakTrainingSourceStats[]
): WeakTrainingRecommendation[] {
  const bestRecommendationByKind = new Map<WeakTrainingRecommendationKind, WeakTrainingRecommendation>();

  for (const sourceStat of sourceStats) {
    const recommendation = createWeakTrainingRecommendation(sourceStat);
    if (!recommendation) {
      continue;
    }
    const existingRecommendation = bestRecommendationByKind.get(recommendation.kind);
    if (!existingRecommendation || compareWeakTrainingPriority(recommendation, existingRecommendation) < 0) {
      bestRecommendationByKind.set(recommendation.kind, recommendation);
    }
  }

  return WEAK_TRAINING_RECOMMENDATION_KIND_ORDER
    .map((kind) => bestRecommendationByKind.get(kind))
    .filter(isWeakTrainingRecommendation);
}

function createWeakTrainingRecommendation(
  sourceStat: WeakTrainingSourceStats
): WeakTrainingRecommendation | null {
  if (sourceStat.kind === 'wrongReview') {
    return createWrongReviewRecommendation(sourceStat);
  }

  const correctRate = calculateRate(sourceStat.correctCount, sourceStat.answeredCount);
  if (sourceStat.wrongCount <= 0 || correctRate >= WEAK_TRAINING_TARGET_CORRECT_RATE) {
    return null;
  }

  const recommendedCount = calculateRecommendedCount({
    correctRate,
    wrongCount: sourceStat.wrongCount,
    wrongQuestionCount: sourceStat.wrongQuestionCount,
  });
  return {
    key: `${sourceStat.kind}:${sourceStat.target}`,
    kind: sourceStat.kind,
    title: createRecommendationTitle(sourceStat.kind, sourceStat.target),
    target: sourceStat.target,
    correctRate,
    wrongCount: sourceStat.wrongCount,
    answeredCount: sourceStat.answeredCount,
    recommendedCount,
    reason: `你在“${sourceStat.target}”正确率只有 ${correctRate}%，建议专项训练 ${recommendedCount} 道。`,
    actionMode: resolveActionMode(sourceStat.kind),
    actionExtra: createActionExtra(sourceStat.kind, sourceStat.target, recommendedCount),
  };
}

function createWrongReviewRecommendation(sourceStat: WeakTrainingSourceStats): WeakTrainingRecommendation | null {
  const unresolvedWrongQuestionCount = sourceStat.wrongQuestionCount ?? sourceStat.wrongCount;
  if (unresolvedWrongQuestionCount <= 0) {
    return null;
  }

  const recommendedCount = clampInteger(
    Math.ceil(unresolvedWrongQuestionCount * 2),
    WEAK_TRAINING_MIN_RECOMMENDED_COUNT,
    WEAK_TRAINING_MAX_RECOMMENDED_COUNT
  );
  return {
    key: 'wrongReview:unresolved',
    kind: 'wrongReview',
    title: '薄弱错题复盘',
    target: WEAK_TRAINING_WRONG_REVIEW_TARGET,
    correctRate: 0,
    wrongCount: unresolvedWrongQuestionCount,
    answeredCount: sourceStat.answeredCount,
    recommendedCount,
    reason: `当前还有 ${unresolvedWrongQuestionCount} 道错题待复盘，建议先重做 ${recommendedCount} 道。`,
    actionMode: 'wrong',
    actionExtra: {
      limit: recommendedCount,
    },
  };
}

function calculateRecommendedCount(input: {
  correctRate: number;
  wrongCount: number;
  wrongQuestionCount?: number;
}): number {
  const correctRateGap = Math.max(0, WEAK_TRAINING_TARGET_CORRECT_RATE - input.correctRate);
  const wrongPressure = Math.max(input.wrongCount, input.wrongQuestionCount ?? 0);
  const rawRecommendedCount = Math.ceil(wrongPressure * 2 + correctRateGap);
  return clampInteger(
    rawRecommendedCount,
    WEAK_TRAINING_MIN_RECOMMENDED_COUNT,
    WEAK_TRAINING_MAX_RECOMMENDED_COUNT
  );
}

function createRecommendationTitle(kind: WeakTrainingRecommendationKind, target: string): string {
  if (kind === 'chapter') {
    return `${target}章节训练`;
  }
  if (kind === 'type') {
    return `${target}题型训练`;
  }
  return `${target}知识点训练`;
}

function resolveActionMode(kind: WeakTrainingRecommendationKind): PracticeMode {
  if (kind === 'chapter') {
    return 'chapter';
  }
  if (kind === 'knowledgePoint') {
    return 'knowledge';
  }
  return 'random';
}

function createActionExtra(
  kind: WeakTrainingRecommendationKind,
  target: string,
  recommendedCount: number
): Record<string, string | number | boolean> {
  const baseExtra = {
    limit: recommendedCount,
    skipMastered: true,
  };
  if (kind === 'chapter') {
    return { ...baseExtra, chapter: target };
  }
  if (kind === 'knowledgePoint') {
    return { ...baseExtra, knowledgePoint: target };
  }
  return { ...baseExtra, type: target };
}

function compareWeakTrainingPriority(
  leftRecommendation: WeakTrainingRecommendation,
  rightRecommendation: WeakTrainingRecommendation
): number {
  const leftWeaknessScore = calculateWeaknessScore(leftRecommendation);
  const rightWeaknessScore = calculateWeaknessScore(rightRecommendation);
  return rightWeaknessScore - leftWeaknessScore;
}

function calculateWeaknessScore(recommendation: WeakTrainingRecommendation): number {
  if (recommendation.kind === 'wrongReview') {
    return recommendation.wrongCount * 100;
  }
  return (WEAK_TRAINING_TARGET_CORRECT_RATE - recommendation.correctRate) * 10 + recommendation.wrongCount;
}

function calculateRate(correctCount: number, totalCount: number): number {
  if (totalCount <= 0) {
    return 0;
  }
  return Math.round((correctCount / totalCount) * 100);
}

function clampInteger(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function isWeakTrainingRecommendation(
  recommendation: WeakTrainingRecommendation | undefined
): recommendation is WeakTrainingRecommendation {
  return Boolean(recommendation);
}
