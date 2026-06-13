import type {
  PracticeActionExtra,
  PracticeMode,
  PracticeRunMode,
  ReviewQuestionStatus,
  ReviewStudyMode,
  ReviewTaskIntensity,
  ReviewTaskPackKey,
  StudyPlan,
  StudyQuestion,
  TodayReviewPlan,
  TodayReviewQuestionItem,
  TodayReviewTaskPack,
} from './repository.js';
import { createWrongQuestionStemSummary } from './wrong-book.js';

export const REVIEW_TASK_INTENSITY_VALUES = ['quick', 'standard', 'complete'] as const satisfies readonly ReviewTaskIntensity[];
export const REVIEW_STUDY_MODE_VALUES = ['answer', 'memorize', 'mixed'] as const satisfies readonly ReviewStudyMode[];

export interface ReviewPlanQuestionCandidate {
  question: StudyQuestion;
  totalWrongCount: number;
  lastWrongAt: string | null;
  lastCorrectAt: string | null;
}

export interface BuildTodayReviewPlanInput {
  plan: StudyPlan;
  remainingDays: number;
  candidates: ReviewPlanQuestionCandidate[];
  intensity?: ReviewTaskIntensity;
  mode?: ReviewStudyMode;
  currentDate?: Date;
}

interface InternalReviewQuestionItem extends TodayReviewQuestionItem {
  packKey: ReviewTaskPackKey;
}

const HIGH_FREQUENCY_TAG = '高频';
const HIGH_RISK_WRONG_THRESHOLD = 3;
const REPEATED_WRONG_THRESHOLD = 2;
const MASTERED_CHECK_AFTER_DAYS = 15;
const BASIC_MASTERED_CHECK_AFTER_DAYS = 7;
const FUZZY_CHECK_AFTER_DAYS = 3;
const QUICK_REVIEW_LIMIT = 15;
const STANDARD_REVIEW_LIMIT = 45;
const SPRINT_REVIEW_LIMIT = 30;
const REVIEW_BUDGET_RATIO = 0.4;
const REVIEW_MINUTES_PER_QUESTION = 0.75;
const REVIEW_TOP_QUESTION_LIMIT = 8;
const DAY_MILLISECONDS = 24 * 60 * 60 * 1000;
const MEMORIZE_QUESTION_TYPES = new Set(['填空', '简答', '拖拽', '连线']);
const REVIEW_PACK_ORDER: ReviewTaskPackKey[] = ['highRisk', 'overdue', 'dueToday', 'masteredCheck'];
const REVIEW_PACK_META: Record<ReviewTaskPackKey, {
  title: string;
  description: string;
  priority: TodayReviewTaskPack['priority'];
  actionMode: PracticeMode;
}> = {
  highRisk: {
    title: '高风险复习',
    description: '这些题反复出错，建议优先完成。',
    priority: 'critical',
    actionMode: 'cramPack',
  },
  overdue: {
    title: '逾期复习',
    description: '这些题已经超过最佳复习时间，建议今天处理。',
    priority: 'high',
    actionMode: 'reviewDue',
  },
  dueToday: {
    title: '今日到期',
    description: '按记忆曲线安排，今天复习效果最好。',
    priority: 'medium',
    actionMode: 'reviewDue',
  },
  masteredCheck: {
    title: '掌握抽查',
    description: '用于确认你是否真的记牢。',
    priority: 'low',
    actionMode: 'cramPack',
  },
};

export function buildTodayReviewPlan(input: BuildTodayReviewPlanInput): TodayReviewPlan {
  const currentDate = input.currentDate ?? new Date();
  const intensity = input.intensity ?? 'standard';
  const mode = input.mode ?? 'answer';
  const reviewQuestionItems = input.candidates
    .map((candidate) => createReviewQuestionItem(candidate, input.remainingDays, mode, currentDate))
    .filter(isInternalReviewQuestionItem)
    .sort(compareReviewQuestionItems);
  const totalReviewCount = reviewQuestionItems.length;
  const quickReviewCount = Math.min(QUICK_REVIEW_LIMIT, totalReviewCount);
  const completeReviewCount = totalReviewCount;
  const selectedReviewCount = resolveSelectedReviewCount({
    intensity,
    plan: input.plan,
    remainingDays: input.remainingDays,
    totalReviewCount,
    quickReviewCount,
  });
  const selectedQuestionItems = reviewQuestionItems.slice(0, selectedReviewCount);
  const selectedQuestionIds = selectedQuestionItems.map((item) => item.questionId);
  const selectedQuestionIdSet = new Set(selectedQuestionIds);
  const actionRunMode = resolvePlanRunMode(mode, selectedQuestionItems);
  const packs = REVIEW_PACK_ORDER.map((packKey) => createReviewTaskPack({
    packKey,
    mode,
    actionRunMode,
    allQuestionItems: reviewQuestionItems,
    selectedQuestionIdSet,
  }));
  const compressionNotice = totalReviewCount > selectedReviewCount
    ? `你有 ${totalReviewCount} 道待复习，系统已为你优先筛选 ${selectedReviewCount} 道最重要的题。`
    : null;

  return {
    examName: input.plan.examName,
    targetScore: input.plan.targetScore,
    remainingDays: input.remainingDays,
    intensity,
    mode,
    totalReviewCount,
    selectedReviewCount,
    quickReviewCount,
    completeReviewCount,
    estimatedMinutes: estimateReviewMinutes(selectedReviewCount),
    compressionNotice,
    summary: createTodayReviewSummary(input.remainingDays, totalReviewCount, selectedReviewCount, packs),
    suggestedMode: mode,
    recommendedActionMode: 'cramPack',
    recommendedActionRunMode: actionRunMode,
    recommendedActionExtra: createPracticeActionExtra(selectedQuestionIds),
    packs,
    topQuestions: selectedQuestionItems.slice(0, REVIEW_TOP_QUESTION_LIMIT).map(removeInternalPackKey),
  };
}

function createReviewQuestionItem(
  candidate: ReviewPlanQuestionCandidate,
  remainingDays: number,
  mode: ReviewStudyMode,
  currentDate: Date,
): InternalReviewQuestionItem | null {
  const packKey = resolveReviewPackKey(candidate, remainingDays, currentDate);
  if (!packKey) {
    return null;
  }

  const question = candidate.question;
  const reviewStatus = resolveReviewStatus(packKey);
  const priority = calculateReviewPriority(candidate, packKey, remainingDays, currentDate);
  return {
    packKey,
    questionId: question.id,
    questionNumber: question.questionNumber,
    stemSummary: createWrongQuestionStemSummary(question),
    questionType: question.type,
    chapterName: question.chapter,
    knowledgePointName: question.knowledgePoint,
    tags: question.tags,
    mastery: question.state.mastery,
    reviewLevel: question.state.reviewLevel,
    wrongCount: question.state.wrongCount,
    totalWrongCount: candidate.totalWrongCount,
    reviewStatus,
    priority,
    reason: createReviewReason(candidate, packKey, remainingDays, currentDate),
    nextReviewAt: question.state.nextReviewAt,
    lastAnsweredAt: question.state.lastAnsweredAt,
    lastWrongAt: candidate.lastWrongAt,
    suggestedRunMode: resolveQuestionRunMode(mode, question),
  };
}

function resolveReviewPackKey(
  candidate: ReviewPlanQuestionCandidate,
  remainingDays: number,
  currentDate: Date,
): ReviewTaskPackKey | null {
  if (isHighRiskReviewQuestion(candidate, remainingDays)) {
    return 'highRisk';
  }
  if (isOverdueReviewQuestion(candidate.question, currentDate)) {
    return 'overdue';
  }
  if (isDueTodayReviewQuestion(candidate.question, currentDate) || isFuzzyStaleQuestion(candidate.question, currentDate)) {
    return 'dueToday';
  }
  if (isMasteredCheckQuestion(candidate.question, remainingDays, currentDate)) {
    return 'masteredCheck';
  }
  return null;
}

function isHighRiskReviewQuestion(candidate: ReviewPlanQuestionCandidate, remainingDays: number): boolean {
  const state = candidate.question.state;
  const isWrongQuestion = state.wrongCount > 0 || candidate.totalWrongCount > 0 || state.mastery === '不会';
  return Boolean(
    state.wrongCount >= HIGH_RISK_WRONG_THRESHOLD
    || candidate.totalWrongCount >= HIGH_RISK_WRONG_THRESHOLD
    || (candidate.question.tags.includes(HIGH_FREQUENCY_TAG) && isWrongQuestion)
    || (remainingDays <= 7 && isWrongQuestion)
    || (state.mastery === '不会' && state.wrongCount >= REPEATED_WRONG_THRESHOLD)
  );
}

function isOverdueReviewQuestion(question: StudyQuestion, currentDate: Date): boolean {
  const nextReviewTime = parseDateTime(question.state.nextReviewAt);
  return Boolean(
    nextReviewTime !== null
    && nextReviewTime < startOfLocalDay(currentDate).getTime()
    && question.state.mastery !== '掌握'
  );
}

function isDueTodayReviewQuestion(question: StudyQuestion, currentDate: Date): boolean {
  const nextReviewTime = parseDateTime(question.state.nextReviewAt);
  const todayStart = startOfLocalDay(currentDate).getTime();
  const tomorrowStart = todayStart + DAY_MILLISECONDS;
  return Boolean(
    nextReviewTime !== null
    && nextReviewTime >= todayStart
    && nextReviewTime < tomorrowStart
    && question.state.mastery !== '掌握'
  );
}

function isFuzzyStaleQuestion(question: StudyQuestion, currentDate: Date): boolean {
  return question.state.mastery === '模糊' && calculateDaysSince(question.state.lastAnsweredAt, currentDate) >= FUZZY_CHECK_AFTER_DAYS;
}

function isMasteredCheckQuestion(question: StudyQuestion, remainingDays: number, currentDate: Date): boolean {
  const daysSinceLastAnswer = calculateDaysSince(question.state.lastAnsweredAt, currentDate);
  if (question.state.mastery === '掌握') {
    return daysSinceLastAnswer >= MASTERED_CHECK_AFTER_DAYS
      || (question.tags.includes(HIGH_FREQUENCY_TAG) && remainingDays <= 14);
  }
  if (question.state.wrongCount === 0 && question.state.correctCount >= REPEATED_WRONG_THRESHOLD) {
    return daysSinceLastAnswer >= BASIC_MASTERED_CHECK_AFTER_DAYS;
  }
  return false;
}

function calculateReviewPriority(
  candidate: ReviewPlanQuestionCandidate,
  packKey: ReviewTaskPackKey,
  remainingDays: number,
  currentDate: Date,
): number {
  const question = candidate.question;
  const packBasePriority: Record<ReviewTaskPackKey, number> = {
    highRisk: 100,
    overdue: 85,
    dueToday: 70,
    masteredCheck: 35,
  };
  const nextReviewTime = parseDateTime(question.state.nextReviewAt);
  const overdueDays = nextReviewTime === null
    ? 0
    : Math.max(0, Math.floor((startOfLocalDay(currentDate).getTime() - nextReviewTime) / DAY_MILLISECONDS));

  return packBasePriority[packKey]
    + Math.min(30, question.state.wrongCount * 8)
    + Math.min(24, candidate.totalWrongCount * 6)
    + (question.tags.includes(HIGH_FREQUENCY_TAG) ? 14 : 0)
    + (question.state.isImportant ? 12 : 0)
    + Math.min(12, overdueDays * 2)
    + (remainingDays <= 3 && packKey !== 'masteredCheck' ? 10 : 0);
}

function createReviewReason(
  candidate: ReviewPlanQuestionCandidate,
  packKey: ReviewTaskPackKey,
  remainingDays: number,
  currentDate: Date,
): string {
  const question = candidate.question;
  if (packKey === 'highRisk') {
    if (question.state.wrongCount >= HIGH_RISK_WRONG_THRESHOLD || candidate.totalWrongCount >= HIGH_RISK_WRONG_THRESHOLD) {
      return `因为这题已经错过 ${Math.max(question.state.wrongCount, candidate.totalWrongCount)} 次。`;
    }
    if (question.tags.includes(HIGH_FREQUENCY_TAG)) {
      return '因为这题是高频考点，而且你还没有稳定掌握。';
    }
    if (remainingDays <= 7) {
      return `因为距离考试还有 ${remainingDays} 天，这题仍不稳定。`;
    }
    return '因为你把这题标记为不会，需要优先巩固。';
  }
  if (packKey === 'overdue') {
    return '因为这题已经超过系统安排的最佳复习时间。';
  }
  if (packKey === 'dueToday') {
    if (question.state.mastery === '模糊' && isFuzzyStaleQuestion(question, currentDate)) {
      return '因为这题处于模糊状态，已经超过 3 天没有复习。';
    }
    return '因为这题今天到达记忆曲线复习点。';
  }
  if (question.tags.includes(HIGH_FREQUENCY_TAG) && remainingDays <= 14) {
    return `因为距离考试还有 ${remainingDays} 天，高频题需要考前抽查。`;
  }
  return '因为这题已经较久没有复习，需要确认是否真的记牢。';
}

function resolveReviewStatus(packKey: ReviewTaskPackKey): ReviewQuestionStatus {
  if (packKey === 'highRisk') {
    return 'high_risk';
  }
  if (packKey === 'overdue') {
    return 'overdue';
  }
  if (packKey === 'dueToday') {
    return 'due_today';
  }
  return 'mastered_check';
}

function resolveSelectedReviewCount(input: {
  intensity: ReviewTaskIntensity;
  plan: StudyPlan;
  remainingDays: number;
  totalReviewCount: number;
  quickReviewCount: number;
}): number {
  if (input.intensity === 'complete') {
    return input.totalReviewCount;
  }
  if (input.intensity === 'quick') {
    return input.quickReviewCount;
  }

  const averageDailyMinutes = calculateAverageDailyMinutes(input.plan.dailyMinutesWeekday, input.plan.dailyMinutesWeekend);
  const budgetCount = Math.ceil((averageDailyMinutes * REVIEW_BUDGET_RATIO) / REVIEW_MINUTES_PER_QUESTION);
  const maxReviewLimit = input.remainingDays <= 3 ? SPRINT_REVIEW_LIMIT : STANDARD_REVIEW_LIMIT;
  return Math.min(
    input.totalReviewCount,
    Math.max(input.quickReviewCount, Math.min(maxReviewLimit, budgetCount))
  );
}

function createReviewTaskPack(input: {
  packKey: ReviewTaskPackKey;
  mode: ReviewStudyMode;
  actionRunMode: PracticeRunMode;
  allQuestionItems: InternalReviewQuestionItem[];
  selectedQuestionIdSet: Set<number>;
}): TodayReviewTaskPack {
  const allPackQuestionItems = input.allQuestionItems.filter((item) => item.packKey === input.packKey);
  const selectedPackQuestionItems = allPackQuestionItems.filter((item) => input.selectedQuestionIdSet.has(item.questionId));
  const selectedQuestionIds = selectedPackQuestionItems.map((item) => item.questionId);
  const packMeta = REVIEW_PACK_META[input.packKey];
  const packRunMode = input.mode === 'mixed'
    ? resolvePlanRunMode(input.mode, selectedPackQuestionItems)
    : input.actionRunMode;

  return {
    key: input.packKey,
    title: packMeta.title,
    description: packMeta.description,
    totalCount: allPackQuestionItems.length,
    selectedCount: selectedPackQuestionItems.length,
    estimatedMinutes: estimateReviewMinutes(selectedPackQuestionItems.length),
    priority: packMeta.priority,
    actionMode: packMeta.actionMode,
    actionRunMode: packRunMode,
    actionExtra: createPracticeActionExtra(selectedQuestionIds),
    questions: selectedPackQuestionItems.map(removeInternalPackKey),
  };
}

function createPracticeActionExtra(questionIds: number[]): PracticeActionExtra {
  return {
    limit: Math.max(1, questionIds.length),
    questionIds,
  };
}

function resolvePlanRunMode(mode: ReviewStudyMode, questionItems: readonly TodayReviewQuestionItem[]): PracticeRunMode {
  if (mode === 'memorize') {
    return 'memorize';
  }
  if (mode === 'mixed' && questionItems.length > 0) {
    const memorizeQuestionCount = questionItems.filter((item) => item.suggestedRunMode === 'memorize').length;
    return memorizeQuestionCount > questionItems.length / 2 ? 'memorize' : 'normal';
  }
  return 'normal';
}

function resolveQuestionRunMode(mode: ReviewStudyMode, question: StudyQuestion): PracticeRunMode {
  if (mode === 'memorize') {
    return 'memorize';
  }
  if (mode === 'mixed' && MEMORIZE_QUESTION_TYPES.has(question.type)) {
    return 'memorize';
  }
  return 'normal';
}

function createTodayReviewSummary(
  remainingDays: number,
  totalReviewCount: number,
  selectedReviewCount: number,
  packs: TodayReviewTaskPack[],
): string {
  const highRiskCount = packs.find((pack) => pack.key === 'highRisk')?.selectedCount ?? 0;
  const overdueCount = packs.find((pack) => pack.key === 'overdue')?.selectedCount ?? 0;
  if (totalReviewCount === 0) {
    return '今天暂无必须复习题，可以继续推进新题或做一次轻量抽查。';
  }
  if (remainingDays <= 3) {
    return `距离考试 ${remainingDays} 天，今天只保留 ${selectedReviewCount} 道高价值复习题，先看高风险和逾期题。`;
  }
  return `今天建议复习 ${selectedReviewCount} 道题，其中高风险 ${highRiskCount} 道、逾期 ${overdueCount} 道。`;
}

function compareReviewQuestionItems(leftItem: InternalReviewQuestionItem, rightItem: InternalReviewQuestionItem): number {
  const priorityDifference = rightItem.priority - leftItem.priority;
  if (priorityDifference !== 0) {
    return priorityDifference;
  }
  return leftItem.questionNumber - rightItem.questionNumber;
}

function isInternalReviewQuestionItem(item: InternalReviewQuestionItem | null): item is InternalReviewQuestionItem {
  return item !== null;
}

function removeInternalPackKey(item: InternalReviewQuestionItem): TodayReviewQuestionItem {
  const { packKey: _packKey, ...questionItem } = item;
  return questionItem;
}

function estimateReviewMinutes(questionCount: number): number {
  if (questionCount <= 0) {
    return 0;
  }
  return Math.max(1, Math.ceil(questionCount * REVIEW_MINUTES_PER_QUESTION));
}

function calculateAverageDailyMinutes(dailyMinutesWeekday: number, dailyMinutesWeekend: number): number {
  return Math.round(((dailyMinutesWeekday * 5) + (dailyMinutesWeekend * 2)) / 7);
}

function calculateDaysSince(value: string | null, currentDate: Date): number {
  const timestamp = parseDateTime(value);
  if (timestamp === null) {
    return Number.POSITIVE_INFINITY;
  }
  return Math.max(0, Math.floor((startOfLocalDay(currentDate).getTime() - startOfLocalDay(new Date(timestamp)).getTime()) / DAY_MILLISECONDS));
}

function parseDateTime(value: string | null): number | null {
  if (!value) {
    return null;
  }
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : null;
}

function startOfLocalDay(date: Date): Date {
  const startDate = new Date(date);
  startDate.setHours(0, 0, 0, 0);
  return startDate;
}
