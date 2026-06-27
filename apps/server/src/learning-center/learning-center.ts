import type {
  LearningCenterKnowledgePoint,
  LearningCenterResponse,
  LearningCenterTopic,
  LearningKnowledgePointStatus,
} from '@xqq-study/shared';
import type { MasteryState } from '../db/repository.js';
import {
  LEARNING_CENTER_SOURCE_SUMMARY,
  LEARNING_PRACTICE_LIMIT,
  LEARNING_TOPIC_DEFINITIONS,
  resolveCoursewareEvidence,
  resolveLearningTopic,
} from './learning-center-index.js';

export interface LearningQuestionSnapshot {
  chapter: string;
  knowledgePoint: string;
  questionNumber: number;
  answeredCount: number;
  correctCount: number;
  mastery: MasteryState | null;
  wrongCount: number;
}

interface KnowledgePointAccumulator {
  chapter: string;
  knowledgePoint: string;
  questionCount: number;
  answeredQuestionCount: number;
  answeredCount: number;
  correctCount: number;
  masteredQuestionCount: number;
  weakQuestionCount: number;
  sampleQuestionNumbers: number[];
}

interface TopicAccumulator {
  topicKey: string;
  topicName: string;
  examWeightPercent: number;
  questionCount: number;
  masteredQuestionCount: number;
  weakQuestionCount: number;
}

const KNOWLEDGE_POINT_SAMPLE_LIMIT = 5;
const WEAK_STATUS_PRIORITY_BONUS = 1_000;
const LEARNING_STATUS_PRIORITY_BONUS = 120;
const NOT_STARTED_STATUS_PRIORITY_BONUS = 80;

export function buildLearningCenterResponse(questions: LearningQuestionSnapshot[]): LearningCenterResponse {
  const knowledgePointMap = new Map<string, KnowledgePointAccumulator>();
  for (const question of questions) {
    const knowledgePointKey = createKnowledgePointKey(question.chapter, question.knowledgePoint);
    const accumulator = knowledgePointMap.get(knowledgePointKey) ?? {
      chapter: question.chapter,
      knowledgePoint: question.knowledgePoint,
      questionCount: 0,
      answeredQuestionCount: 0,
      answeredCount: 0,
      correctCount: 0,
      masteredQuestionCount: 0,
      weakQuestionCount: 0,
      sampleQuestionNumbers: [],
    };

    accumulator.questionCount += 1;
    accumulator.answeredCount += question.answeredCount;
    accumulator.correctCount += question.correctCount;
    if (question.answeredCount > 0) {
      accumulator.answeredQuestionCount += 1;
    }
    if (question.mastery === '掌握') {
      accumulator.masteredQuestionCount += 1;
    }
    if (question.wrongCount > 0 || question.mastery === '不会') {
      accumulator.weakQuestionCount += 1;
    }
    if (accumulator.sampleQuestionNumbers.length < KNOWLEDGE_POINT_SAMPLE_LIMIT) {
      accumulator.sampleQuestionNumbers.push(question.questionNumber);
    }
    knowledgePointMap.set(knowledgePointKey, accumulator);
  }

  const totalQuestionsByTopic = new Map<string, number>();
  for (const accumulator of knowledgePointMap.values()) {
    const topic = resolveLearningTopic(accumulator.chapter, accumulator.knowledgePoint);
    totalQuestionsByTopic.set(topic.topicKey, (totalQuestionsByTopic.get(topic.topicKey) ?? 0) + accumulator.questionCount);
  }

  const topicMap = new Map<string, TopicAccumulator>();
  const knowledgePoints = [...knowledgePointMap.entries()].map(([key, accumulator]) => {
    const topic = resolveLearningTopic(accumulator.chapter, accumulator.knowledgePoint);
    const status = resolveKnowledgePointStatus(accumulator);
    const topicQuestionCount = totalQuestionsByTopic.get(topic.topicKey) ?? accumulator.questionCount;
    const estimatedExamSharePercent = roundToOne(topicQuestionCount > 0
      ? (topic.examWeightPercent * accumulator.questionCount) / topicQuestionCount
      : 0);
    const masteryRate = toRate(accumulator.masteredQuestionCount, accumulator.questionCount);
    const knowledgePoint: LearningCenterKnowledgePoint = {
      key,
      chapter: accumulator.chapter,
      knowledgePoint: accumulator.knowledgePoint,
      topicKey: topic.topicKey,
      topicName: topic.topicName,
      examWeightPercent: topic.examWeightPercent,
      estimatedExamSharePercent,
      questionCount: accumulator.questionCount,
      answeredQuestionCount: accumulator.answeredQuestionCount,
      answeredCount: accumulator.answeredCount,
      correctRate: toRate(accumulator.correctCount, accumulator.answeredCount),
      masteryRate,
      masteredQuestionCount: accumulator.masteredQuestionCount,
      weakQuestionCount: accumulator.weakQuestionCount,
      priorityScore: calculatePriorityScore(accumulator, topic.examWeightPercent, status),
      status,
      sampleQuestionNumbers: accumulator.sampleQuestionNumbers,
      coursewareEvidence: resolveCoursewareEvidence(accumulator.chapter, accumulator.knowledgePoint),
      action: {
        mode: 'knowledge',
        runMode: 'memorize',
        extra: {
          knowledgePoint: accumulator.knowledgePoint,
          skipMastered: true,
          limit: LEARNING_PRACTICE_LIMIT,
        },
      },
    };

    const topicAccumulator = topicMap.get(topic.topicKey) ?? {
      topicKey: topic.topicKey,
      topicName: topic.topicName,
      examWeightPercent: topic.examWeightPercent,
      questionCount: 0,
      masteredQuestionCount: 0,
      weakQuestionCount: 0,
    };
    topicAccumulator.questionCount += accumulator.questionCount;
    topicAccumulator.masteredQuestionCount += accumulator.masteredQuestionCount;
    topicAccumulator.weakQuestionCount += accumulator.weakQuestionCount;
    topicMap.set(topic.topicKey, topicAccumulator);

    return knowledgePoint;
  }).sort(sortKnowledgePointsByPriority);

  const topics = createSortedTopics(topicMap);
  const masteredKnowledgePointCount = knowledgePoints.filter((item) => item.status === 'mastered').length;
  const weakKnowledgePointCount = knowledgePoints.filter((item) => item.status === 'weak').length;

  return {
    overview: {
      totalQuestionCount: questions.length,
      totalKnowledgePointCount: knowledgePoints.length,
      masteredKnowledgePointCount,
      weakKnowledgePointCount,
      averageMasteryRate: toRate(
        knowledgePoints.reduce((sum, item) => sum + item.masteredQuestionCount, 0),
        questions.length
      ),
      recommendedKnowledgePointCount: knowledgePoints.filter((item) => item.status !== 'mastered' && item.examWeightPercent > 0).length,
    },
    topics,
    knowledgePoints,
    sourceSummary: LEARNING_CENTER_SOURCE_SUMMARY,
  };
}

export function createLearningQuestionSnapshot(question: {
  chapter: string;
  knowledgePoint: string;
  questionNumber: number;
  state: {
    answeredCount: number;
    correctCount: number;
    mastery: MasteryState | null;
    wrongCount: number;
  };
}): LearningQuestionSnapshot {
  return {
    chapter: question.chapter,
    knowledgePoint: question.knowledgePoint,
    questionNumber: question.questionNumber,
    answeredCount: question.state.answeredCount,
    correctCount: question.state.correctCount,
    mastery: question.state.mastery,
    wrongCount: question.state.wrongCount,
  };
}

function createKnowledgePointKey(chapter: string, knowledgePoint: string): string {
  return `${chapter}::${knowledgePoint}`;
}

function resolveKnowledgePointStatus(accumulator: KnowledgePointAccumulator): LearningKnowledgePointStatus {
  if (accumulator.weakQuestionCount > 0) {
    return 'weak';
  }
  if (accumulator.questionCount > 0 && accumulator.masteredQuestionCount === accumulator.questionCount) {
    return 'mastered';
  }
  if (accumulator.answeredQuestionCount > 0) {
    return 'learning';
  }
  return 'notStarted';
}

function calculatePriorityScore(
  accumulator: KnowledgePointAccumulator,
  examWeightPercent: number,
  status: LearningKnowledgePointStatus
): number {
  const unresolvedQuestionCount = accumulator.questionCount - accumulator.masteredQuestionCount;
  const notAnsweredQuestionCount = accumulator.questionCount - accumulator.answeredQuestionCount;
  const statusBonus = status === 'weak'
    ? WEAK_STATUS_PRIORITY_BONUS
    : status === 'learning'
      ? LEARNING_STATUS_PRIORITY_BONUS
      : status === 'notStarted'
        ? NOT_STARTED_STATUS_PRIORITY_BONUS
        : 0;
  return statusBonus
    + examWeightPercent * 10
    + accumulator.weakQuestionCount * 12
    + unresolvedQuestionCount * 2
    + notAnsweredQuestionCount;
}

function createSortedTopics(topicMap: Map<string, TopicAccumulator>): LearningCenterTopic[] {
  const topicOrder = new Map(LEARNING_TOPIC_DEFINITIONS.map((topic, index) => [topic.topicKey, index]));
  return [...topicMap.values()]
    .map((topic) => ({
      topicKey: topic.topicKey,
      topicName: topic.topicName,
      examWeightPercent: topic.examWeightPercent,
      questionCount: topic.questionCount,
      masteryRate: toRate(topic.masteredQuestionCount, topic.questionCount),
      weakQuestionCount: topic.weakQuestionCount,
    }))
    .sort((left, right) => {
      const orderDelta = (topicOrder.get(left.topicKey) ?? Number.MAX_SAFE_INTEGER)
        - (topicOrder.get(right.topicKey) ?? Number.MAX_SAFE_INTEGER);
      if (orderDelta !== 0) {
        return orderDelta;
      }
      return right.questionCount - left.questionCount;
    });
}

function sortKnowledgePointsByPriority(
  left: LearningCenterKnowledgePoint,
  right: LearningCenterKnowledgePoint
): number {
  return right.priorityScore - left.priorityScore
    || right.examWeightPercent - left.examWeightPercent
    || right.questionCount - left.questionCount
    || left.knowledgePoint.localeCompare(right.knowledgePoint, 'zh-Hans-CN');
}

function toRate(numerator: number, denominator: number): number {
  if (denominator <= 0) {
    return 0;
  }
  return Math.round((numerator / denominator) * 100);
}

function roundToOne(value: number): number {
  return Math.round(value * 10) / 10;
}
