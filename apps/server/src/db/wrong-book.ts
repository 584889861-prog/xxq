import type {
  PracticeMode,
  QuestionState,
  StudyQuestion,
  WrongBookCategory,
  WrongBookSummary,
  WrongBookSummaryCategory,
  WrongReasonType,
  WrongStatus,
} from './repository.js';

const STEM_SUMMARY_MAX_LENGTH = 86;
const HIGH_RISK_WRONG_THRESHOLD = 3;
const REPEATED_WRONG_THRESHOLD = 2;
const BASIC_MASTERED_CORRECT_STREAK = 2;
const MASTERED_CORRECT_STREAK = 3;
const FAST_WRONG_SECONDS = 8;
const SLOW_WRONG_SECONDS = 90;
const HIGH_FREQUENCY_TAG = '高频';

export const WRONG_BOOK_DEFAULT_LIMIT = 30;
export const WRONG_BOOK_MAX_LIMIT = 100;
export const WRONG_REASON_TYPES = [
  'UNKNOWN_KNOWLEDGE',
  'MEMORY_CONFUSION',
  'CARELESS',
  'MISREAD_QUESTION',
  'MULTI_SELECT_MISSING',
  'CONCEPT_MISUNDERSTOOD',
  'TIME_PRESSURE',
] as const satisfies readonly WrongReasonType[];

const WRONG_BOOK_CATEGORY_META: Record<WrongBookCategory, Omit<WrongBookSummaryCategory, 'key' | 'count'>> = {
  all: {
    title: '全部错题',
    description: '所有做错过的题，保留历史痕迹。',
    actionMode: 'wrong',
  },
  today: {
    title: '今日错题',
    description: '今天新增的错题，适合晚间复盘。',
    actionMode: 'wrong',
  },
  repeated: {
    title: '反复错题',
    description: '错过 2 次及以上，优先处理。',
    actionMode: 'wrong',
  },
  dueReview: {
    title: '待复习错题',
    description: '已经到系统安排复习时间。',
    actionMode: 'reviewDue',
  },
  mastered: {
    title: '已掌握错题',
    description: '曾经做错，后续已经稳定答对。',
  },
  highFrequency: {
    title: '高频考点错题',
    description: '高频标签下做错过的题，适合考前压缩复习。',
    actionMode: 'highFrequencyWrong',
  },
};

const WRONG_BOOK_CATEGORY_ORDER: WrongBookCategory[] = ['today', 'dueReview', 'repeated', 'highFrequency', 'mastered', 'all'];

export interface WrongBookStatusInput {
  state: Pick<QuestionState, 'mastery' | 'reviewLevel' | 'nextReviewAt' | 'wrongCount'>;
  totalWrongCount: number;
  continuousCorrectCount: number;
  now?: Date;
}

export function createWrongBookSummary(input: {
  totalWrongCount: number;
  todayWrongCount: number;
  repeatedWrongCount: number;
  dueReviewCount: number;
  masteredCount: number;
  highFrequencyWrongCount: number;
}): WrongBookSummary {
  const counts: Record<WrongBookCategory, number> = {
    all: input.totalWrongCount,
    today: input.todayWrongCount,
    repeated: input.repeatedWrongCount,
    dueReview: input.dueReviewCount,
    mastered: input.masteredCount,
    highFrequency: input.highFrequencyWrongCount,
  };

  return {
    ...input,
    categories: WRONG_BOOK_CATEGORY_ORDER.map((key) => ({
      key,
      count: counts[key],
      ...WRONG_BOOK_CATEGORY_META[key],
    })),
  };
}

export function resolveWrongStatus(input: WrongBookStatusInput): WrongStatus {
  if (input.state.mastery === '掌握' && input.state.wrongCount === 0 && input.continuousCorrectCount >= MASTERED_CORRECT_STREAK) {
    return 'mastered';
  }
  if (input.state.wrongCount === 0 && input.continuousCorrectCount >= BASIC_MASTERED_CORRECT_STREAK) {
    return 'basic_mastered';
  }
  if (input.state.wrongCount >= HIGH_RISK_WRONG_THRESHOLD || (input.totalWrongCount >= HIGH_RISK_WRONG_THRESHOLD && input.state.mastery === '不会')) {
    return 'high_risk';
  }
  if (isWrongReviewDue(input.state, input.now)) {
    return 'due_review';
  }
  if (input.totalWrongCount >= REPEATED_WRONG_THRESHOLD || input.state.wrongCount >= REPEATED_WRONG_THRESHOLD) {
    return 'repeated_wrong';
  }
  return 'new_wrong';
}

export function resolveWrongReviewPriority(status: WrongStatus): number {
  if (status === 'high_risk') {
    return 90;
  }
  if (status === 'due_review') {
    return 85;
  }
  if (status === 'repeated_wrong') {
    return 70;
  }
  if (status === 'new_wrong') {
    return 50;
  }
  if (status === 'basic_mastered') {
    return 25;
  }
  return 10;
}

export function isWrongBookQuestionInCategory(input: {
  category: WrongBookCategory;
  question: StudyQuestion;
  totalWrongCount: number;
  continuousCorrectCount: number;
  lastWrongAt: string | null;
  todayKey?: string;
}): boolean {
  if (input.totalWrongCount <= 0) {
    return false;
  }

  if (input.category === 'all') {
    return true;
  }
  if (input.category === 'today') {
    return Boolean(input.lastWrongAt?.startsWith(input.todayKey ?? createLocalDateKey(new Date())));
  }
  if (input.category === 'repeated') {
    return input.totalWrongCount >= REPEATED_WRONG_THRESHOLD || input.question.state.wrongCount >= REPEATED_WRONG_THRESHOLD;
  }
  if (input.category === 'dueReview') {
    return isWrongReviewDue(input.question.state);
  }
  if (input.category === 'mastered') {
    return input.question.state.mastery === '掌握' && input.question.state.wrongCount === 0;
  }
  return input.question.tags.includes(HIGH_FREQUENCY_TAG);
}

export function createWrongQuestionStemSummary(question: StudyQuestion): string {
  const plainText = stripHtml(question.question || question.questionHtml).replace(/\s+/gu, ' ').trim();
  if (plainText.length <= STEM_SUMMARY_MAX_LENGTH) {
    return plainText;
  }
  return `${plainText.slice(0, STEM_SUMMARY_MAX_LENGTH)}...`;
}

export function createWrongBookRecommendation(status: WrongStatus, nextReviewAt: string | null): string {
  if (status === 'high_risk') {
    return '这题已经进入高风险区，建议今天优先重做，并在答题后补充错因。';
  }
  if (status === 'due_review') {
    return '这题已经到复习时间，建议放入今日错题复习队列。';
  }
  if (status === 'repeated_wrong') {
    return '这题出现反复错误，建议先看解析再重做，确认不是固定误区。';
  }
  if (status === 'basic_mastered') {
    return '这题最近答对，但还没有完全稳定，可以在下一轮复习中再确认一次。';
  }
  if (status === 'mastered') {
    return '这题已经稳定答对，保留在已掌握错题中供考前快速回看。';
  }
  return nextReviewAt ? '这题已进入错题本，按系统安排的下次复习时间处理。' : '这题已进入错题本，建议完成一次重做来建立复习节奏。';
}

export function inferWrongReasonType(input: {
  questionType: string;
  submittedAnswers: readonly string[];
  correctAnswers: readonly string[];
  elapsedSeconds: number;
  repeatedSameWrongAnswer: boolean;
}): WrongReasonType {
  if (input.questionType === '多选' && input.submittedAnswers.length > 0 && input.submittedAnswers.length < input.correctAnswers.length) {
    return 'MULTI_SELECT_MISSING';
  }
  if (input.repeatedSameWrongAnswer) {
    return 'MEMORY_CONFUSION';
  }
  if (input.elapsedSeconds <= FAST_WRONG_SECONDS) {
    return 'CARELESS';
  }
  if (input.elapsedSeconds >= SLOW_WRONG_SECONDS) {
    return 'UNKNOWN_KNOWLEDGE';
  }
  return 'CONCEPT_MISUNDERSTOOD';
}

export function normalizeWrongBookLimit(limit: number | undefined): number {
  if (!Number.isFinite(limit)) {
    return WRONG_BOOK_DEFAULT_LIMIT;
  }
  return Math.max(1, Math.min(WRONG_BOOK_MAX_LIMIT, Math.trunc(limit ?? WRONG_BOOK_DEFAULT_LIMIT)));
}

export function normalizeWrongBookOffset(offset: number | undefined): number {
  if (!Number.isFinite(offset)) {
    return 0;
  }
  return Math.max(0, Math.trunc(offset ?? 0));
}

export function countContinuousCorrectFromNewestFirst(answerCorrectnessNewestFirst: readonly boolean[]): number {
  let continuousCorrectCount = 0;
  for (const isCorrect of answerCorrectnessNewestFirst) {
    if (!isCorrect) {
      break;
    }
    continuousCorrectCount += 1;
  }
  return continuousCorrectCount;
}

export function answersHaveSameValues(leftAnswers: readonly string[], rightAnswers: readonly string[]): boolean {
  return leftAnswers.join('\u001f') === rightAnswers.join('\u001f');
}

export function createLocalDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function isWrongReviewDue(state: Pick<QuestionState, 'mastery' | 'nextReviewAt'>, now = new Date()): boolean {
  return Boolean(
    state.nextReviewAt
    && state.mastery !== '掌握'
    && Date.parse(state.nextReviewAt) <= now.getTime()
  );
}

function stripHtml(value: string): string {
  return value.replace(/<[^>]+>/gu, ' ');
}
