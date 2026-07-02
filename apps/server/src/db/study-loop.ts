import type { PracticeMode } from '@xqq-study/shared';
import { STUDY_PLAN_CONSTANTS } from '../constants.js';
import type {
  DailyTaskItem,
  ForgettingReminderPlan,
  GeneratedStudyPlanPreview,
  StudyBaseLevel,
  StudyCatchUpPlan,
  StudyLoopStep,
  StudyPlanIntensity,
  StudySprintPlan,
} from './repository.js';

export interface StudyLoopInput {
  dailyQuestionGoal: number;
  targetScore: number;
  remainingDays: number;
  unattemptedCount: number;
  wrongCount: number;
  todayDueCount: number;
  highFrequencyCount: number;
  highFrequencyWrongCount: number;
  cramPackCount: number;
  examCount: number;
  todayExamCount: number;
}

export interface DailyTaskBuildInput extends StudyLoopInput {
  taskDate: string;
  generatedDailyNewQuestionGoal: number;
  mockExamEveryDays: number;
  daysSinceLastExam: number | null;
  todayAnsweredCount: number;
  sprintPlan: StudySprintPlan;
  catchUpPlan: StudyCatchUpPlan;
}

export interface ForgettingReminderInput {
  todayDueCount: number;
  soonForgetCount: number;
  highFrequencyWrongStreakCount: number;
  daysSinceLastExam: number | null;
  latestExamScore: number | null;
  targetScore: number;
}

export interface GeneratedStudyPlanInput {
  examDate: string;
  totalQuestions: number;
  dailyMinutesWeekday: number;
  dailyMinutesWeekend: number;
  baseLevel: StudyBaseLevel;
  planIntensity: StudyPlanIntensity;
  secondRound: boolean;
  mockExamEnabled: boolean;
  currentDate?: Date;
}

const SPRINT_MODE_REMAINING_DAYS = 7;
const CRAM_PHASE_REMAINING_DAYS = 14;
const REVIEW_PHASE_REMAINING_DAYS = 21;
const MOCK_EXAM_REMINDER_DAYS = 5;
const DEFAULT_CATCH_UP_SPREAD_DAYS = 3;
const WEEKEND_CATCH_UP_RATIO = 0.4;
const NEW_QUESTION_REDUCTION_RATIO = 0.3;
const SPRINT_NEW_QUESTION_RATIO = 0.15;
const SPRINT_REVIEW_RATIO = 0.25;
const SPRINT_WRONG_RATIO = 0.35;
const SPRINT_HIGH_FREQUENCY_RATIO = 0.25;
const SPRINT_CRAM_PACK_RATIO = 0.25;
const SPRINT_MIN_NEW_QUESTION_LIMIT = 10;
const DAY_MILLISECONDS = 24 * 60 * 60 * 1000;
const WEEKDAY_COUNT = 5;
const WEEKEND_DAY_COUNT = 2;
const WEEK_DAY_COUNT = WEEKDAY_COUNT + WEEKEND_DAY_COUNT;
const MIN_DAILY_NEW_QUESTIONS = 5;
const NEW_QUESTION_TIME_MINUTES = 1.2;
const REVIEW_QUESTION_TIME_MINUTES = 0.75;
const WRONG_QUESTION_TIME_MINUTES = 1;
const MOCK_EXAM_SHARE_MINUTES = 20;
const BASE_LEVEL_NEW_QUESTION_MULTIPLIERS: Record<StudyBaseLevel, number> = {
  zero: 1.45,
  basic: 1.15,
  review: 0.75,
};
const PLAN_INTENSITY_MULTIPLIERS: Record<StudyPlanIntensity, number> = {
  light: 0.82,
  standard: 1.15,
  sprint: 1.45,
};
const PLAN_INTENSITY_LABELS: Record<StudyPlanIntensity, string> = {
  light: '轻松稳步',
  standard: '稳妥通过',
  sprint: '冲刺提分',
};
const PLAN_BASE_LEVEL_LABELS: Record<StudyBaseLevel, string> = {
  zero: '零基础完整刷题',
  basic: '有基础强化错题',
  review: '冲刺复习抓重点',
};
const NORMAL_NEW_QUESTION_CAP_RATIO = 0.5;
const NORMAL_REVIEW_RATIO = 0.3;
const NORMAL_WRONG_RATIO = 0.2;
const SPRINT_PLAN_NEW_QUESTION_CAP_RATIO = 0.25;
const SPRINT_PLAN_REVIEW_RATIO = 0.35;
const SPRINT_PLAN_WRONG_RATIO = 0.4;
const NEW_TASK_MINUTES_PER_QUESTION = 0.6;
const REVIEW_TASK_MINUTES_PER_QUESTION = 0.6;
const WRONG_TASK_MINUTES_PER_QUESTION = 0.8;
const MOCK_EXAM_TASK_MINUTES = 60;

export function buildGeneratedStudyPlanPreview(input: GeneratedStudyPlanInput): GeneratedStudyPlanPreview {
  const remainingDays = calculateRemainingDays(input.examDate, input.currentDate ?? new Date());
  const totalQuestions = Math.max(1, input.totalQuestions);
  const effectiveQuestionTotal = input.secondRound ? totalQuestions * 2 : totalQuestions;
  const averageDailyMinutes = calculateAverageDailyMinutes(input.dailyMinutesWeekday, input.dailyMinutesWeekend);
  const totalDailyQuestionBudget = clampNumber(
    Math.floor(averageDailyMinutes / NEW_QUESTION_TIME_MINUTES),
    MIN_DAILY_NEW_QUESTIONS,
    STUDY_PLAN_CONSTANTS.MAX_DAILY_GOAL
  );
  const isSprintStrategy = input.planIntensity === 'sprint' || isSprintMode(remainingDays);
  const newQuestionCapRatio = isSprintStrategy ? SPRINT_PLAN_NEW_QUESTION_CAP_RATIO : NORMAL_NEW_QUESTION_CAP_RATIO;
  const reviewRatio = isSprintStrategy ? SPRINT_PLAN_REVIEW_RATIO : NORMAL_REVIEW_RATIO;
  const wrongRatio = isSprintStrategy ? SPRINT_PLAN_WRONG_RATIO : NORMAL_WRONG_RATIO;
  const scheduleNewQuestionCount = Math.ceil(
    (effectiveQuestionTotal / remainingDays)
    * BASE_LEVEL_NEW_QUESTION_MULTIPLIERS[input.baseLevel]
    * PLAN_INTENSITY_MULTIPLIERS[input.planIntensity]
  );
  const dailyNewQuestions = clampNumber(
    scheduleNewQuestionCount,
    MIN_DAILY_NEW_QUESTIONS,
    Math.max(MIN_DAILY_NEW_QUESTIONS, Math.floor(totalDailyQuestionBudget * newQuestionCapRatio))
  );
  const remainingBudgetAfterNewQuestions = Math.max(0, totalDailyQuestionBudget - dailyNewQuestions);
  const dailyReviewQuestions = Math.min(
    remainingBudgetAfterNewQuestions,
    Math.ceil(totalDailyQuestionBudget * reviewRatio)
  );
  const dailyWrongQuestions = Math.min(
    Math.max(0, remainingBudgetAfterNewQuestions - dailyReviewQuestions),
    Math.ceil(totalDailyQuestionBudget * wrongRatio)
  );
  const mockExamEveryDays = resolveMockExamEveryDays(remainingDays, input.mockExamEnabled);
  const estimatedMinutes = Math.ceil(
    dailyNewQuestions * NEW_QUESTION_TIME_MINUTES
    + dailyReviewQuestions * REVIEW_QUESTION_TIME_MINUTES
    + dailyWrongQuestions * WRONG_QUESTION_TIME_MINUTES
    + (mockExamEveryDays > 0 ? MOCK_EXAM_SHARE_MINUTES / mockExamEveryDays : 0)
  );

  return {
    remainingDays,
    totalQuestions,
    dailyNewQuestions,
    dailyReviewQuestions,
    dailyWrongQuestions,
    mockExamEveryDays,
    estimatedMinutes,
    strategyLabel: `${PLAN_BASE_LEVEL_LABELS[input.baseLevel]} · ${PLAN_INTENSITY_LABELS[input.planIntensity]}`,
    phaseSummary: buildGeneratedPlanPhases(remainingDays),
  };
}

export function buildStudyLoopSteps(input: StudyLoopInput): StudyLoopStep[] {
  const shouldSprint = isSprintMode(input.remainingDays);
  const shouldCram = shouldSprint || input.remainingDays <= CRAM_PHASE_REMAINING_DAYS || input.cramPackCount > 0;
  const shouldExam = shouldSprint || input.examCount === 0 || input.remainingDays <= REVIEW_PHASE_REMAINING_DAYS;

  return [
    {
      key: 'goal',
      title: '设定目标',
      description: '确认考试日期、目标分和每日新题目标。',
      status: 'done',
      metric: `每日新题 ${input.dailyQuestionGoal} 题`,
      actionLabel: '调整目标',
      actionTarget: 'plan',
    },
    createPracticeStep({
      key: 'assign',
      title: '分配任务',
      description: shouldSprint ? '压缩普通新题，把时间让给错题、高频和模考。' : '把题库拆成每日未做题任务。',
      count: input.unattemptedCount,
      metric: `未做 ${input.unattemptedCount} 题`,
      actionLabel: '今日任务',
      actionMode: 'unattempted',
    }),
    createPracticeStep({
      key: 'practice',
      title: '刷题',
      description: shouldSprint ? '少量查漏新题，不再大量刷新题。' : '先完成当日任务，再进入薄弱知识点。',
      count: input.unattemptedCount,
      metric: shouldSprint ? `新题压缩到 ${calculateSprintNewQuestionGoal(input)} 题` : `建议 ${input.dailyQuestionGoal} 题`,
      actionLabel: '开始刷题',
      actionMode: 'unattempted',
    }),
    createPracticeStep({
      key: 'mistakes',
      title: '记录错题',
      description: '答错后自动进入待攻克队列。',
      count: input.wrongCount,
      metric: `待攻克 ${input.wrongCount} 题`,
      actionLabel: '复盘错题',
      actionMode: 'wrong',
    }),
    createPracticeStep({
      key: 'mastery',
      title: '判断熟练度',
      description: shouldSprint ? '高频题和高频错题优先进入冲刺队列。' : '根据连续答对和手动标记更新掌握状态。',
      count: input.highFrequencyWrongCount || input.highFrequencyCount,
      metric: input.highFrequencyWrongCount > 0 ? `高频待攻克 ${input.highFrequencyWrongCount} 题` : `高频题 ${input.highFrequencyCount} 题`,
      actionLabel: '强化熟练度',
      actionMode: input.highFrequencyWrongCount > 0 ? 'highFrequencyWrong' : 'highFrequency',
    }),
    createPracticeStep({
      key: 'review',
      title: '自动复习',
      description: '按复习到期时间推进艾宾浩斯复习。',
      count: input.todayDueCount,
      metric: `今日待复习 ${input.todayDueCount} 题`,
      actionLabel: '做待复习题',
      actionMode: 'reviewDue',
    }),
    {
      key: 'exam',
      title: '模拟考试',
      description: shouldSprint ? '冲刺期每天至少完成一次模拟考试。' : '用模拟考试检验真实掌握度。',
      status: shouldExam && (!shouldSprint || input.todayExamCount === 0) ? 'active' : 'upcoming',
      metric: shouldSprint ? `今日已模考 ${input.todayExamCount} 次` : `已完成 ${input.examCount} 次`,
      actionLabel: '开始模考',
      actionTarget: 'exam',
    },
    {
      key: 'adjust',
      title: '调整计划',
      description: '根据考试趋势和错题压力调整每日新题目标。',
      status: input.examCount > 0 ? 'active' : 'upcoming',
      metric: input.examCount > 0 ? '已有考试反馈' : '等待模考反馈',
      actionLabel: '调整计划',
      actionTarget: 'plan',
    },
    {
      key: 'cram',
      title: '考前冲刺',
      description: shouldSprint ? '自动切换为错题、高频、模考、必背优先。' : '集中处理必背、高频、错题和待复习题。',
      status: shouldCram ? 'active' : 'upcoming',
      metric: `必背包 ${input.cramPackCount} 题`,
      actionLabel: '进入冲刺',
      actionMode: 'cramPack',
    },
  ];
}

export function buildDailyTaskItems(input: DailyTaskBuildInput): DailyTaskItem[] {
  const newQuestionGoal = input.sprintPlan.isActive
    ? input.sprintPlan.adjustedNewQuestionGoal
    : input.catchUpPlan.adjustedNewQuestionGoal;
  const reviewQuestionGoal = Math.max(input.todayDueCount, input.catchUpPlan.priorityReviewCount, input.sprintPlan.reviewQuestionGoal);
  const wrongQuestionGoal = Math.max(input.catchUpPlan.retainedHighFrequencyWrongCount, input.sprintPlan.wrongQuestionGoal, Math.min(input.wrongCount, Math.ceil(input.dailyQuestionGoal * 0.35)));
  const mockExamGoal = input.todayExamCount > 0
    ? 0
    : input.sprintPlan.mockExamGoal > 0 || (input.mockExamEveryDays > 0 && (input.daysSinceLastExam === null || input.daysSinceLastExam >= input.mockExamEveryDays)) ? 1 : 0;
  const taskSeeds = [
    {
      taskType: 'REVIEW',
      title: '今日复习',
      description: reviewQuestionGoal > 0 ? '先处理到期复习和快遗忘题。' : '今天没有必须复习题。',
      totalCount: reviewQuestionGoal,
      estimatedMinutes: estimateTaskMinutes(reviewQuestionGoal, REVIEW_TASK_MINUTES_PER_QUESTION),
      priority: reviewQuestionGoal > 0 ? 'high' : 'medium',
      actionMode: 'reviewDue',
    },
    {
      taskType: 'WRONG_RETRY',
      title: '错题重刷',
      description: wrongQuestionGoal > 0 ? '高频错题和连续错题优先。' : '暂无待攻克错题。',
      totalCount: wrongQuestionGoal,
      estimatedMinutes: estimateTaskMinutes(wrongQuestionGoal, WRONG_TASK_MINUTES_PER_QUESTION),
      priority: wrongQuestionGoal > 0 ? 'high' : 'medium',
      actionMode: input.highFrequencyWrongCount > 0 ? 'highFrequencyWrong' : 'wrong',
    },
    {
      taskType: 'NEW_QUESTION',
      title: '新题练习',
      description: input.sprintPlan.isActive ? '冲刺期压缩普通新题。' : '按计划推进题库覆盖。',
      totalCount: Math.min(input.unattemptedCount, Math.max(0, newQuestionGoal || input.generatedDailyNewQuestionGoal)),
      estimatedMinutes: estimateTaskMinutes(Math.max(0, newQuestionGoal || input.generatedDailyNewQuestionGoal), NEW_TASK_MINUTES_PER_QUESTION),
      priority: input.sprintPlan.isActive ? 'low' : 'medium',
      actionMode: 'unattempted',
    },
    {
      taskType: 'MOCK_EXAM',
      title: '模拟考试',
      description: input.sprintPlan.isActive ? '冲刺期每天用模考校准分数。' : '用模考检查真实掌握度。',
      totalCount: mockExamGoal,
      estimatedMinutes: mockExamGoal > 0 ? MOCK_EXAM_TASK_MINUTES : 0,
      priority: input.sprintPlan.isActive ? 'high' : 'medium',
      actionTarget: 'exam',
    },
  ] satisfies Array<Omit<DailyTaskItem, 'id' | 'taskDate' | 'completedCount' | 'status' | 'actionExtra'> & { actionMode?: PracticeMode; actionTarget?: 'exam' }>;
  const answerCompletedAllocator = createAnswerCompletedAllocator(input.todayAnsweredCount, taskSeeds.map((task) => task.totalCount));

  return taskSeeds.map((taskSeed, taskIndex) => {
    const completedCount = taskSeed.taskType === 'MOCK_EXAM'
      ? Math.min(input.todayExamCount, taskSeed.totalCount)
      : answerCompletedAllocator(taskIndex);
    return {
      ...taskSeed,
      id: `${input.taskDate}-${taskSeed.taskType}`,
      taskDate: input.taskDate,
      completedCount,
      status: resolveDailyTaskStatus(taskSeed.totalCount, completedCount),
      actionExtra: taskSeed.actionMode ? createDailyTaskActionExtra(taskSeed.totalCount) : undefined,
    };
  });
}

export function buildStudySprintPlan(input: StudyLoopInput): StudySprintPlan {
  if (!isSprintMode(input.remainingDays)) {
    return {
      isActive: false,
      remainingDays: input.remainingDays,
      adjustedNewQuestionGoal: input.dailyQuestionGoal,
      wrongQuestionGoal: 0,
      highFrequencyQuestionGoal: 0,
      reviewQuestionGoal: 0,
      cramPackGoal: 0,
      mockExamGoal: 0,
      compressedLowValueCount: 0,
      summary: `距离考试还有 ${input.remainingDays} 天，目标 ${input.targetScore} 分，暂未进入考前 7 天冲刺模式。`,
      items: [],
    };
  }

  const adjustedNewQuestionGoal = calculateSprintNewQuestionGoal(input);
  const reviewQuestionGoal = Math.min(input.todayDueCount, Math.ceil(input.dailyQuestionGoal * SPRINT_REVIEW_RATIO));
  const wrongQuestionGoal = Math.min(input.wrongCount, Math.ceil(input.dailyQuestionGoal * SPRINT_WRONG_RATIO));
  const highFrequencyQuestionCount = input.highFrequencyWrongCount > 0 ? input.highFrequencyWrongCount : input.highFrequencyCount;
  const highFrequencyQuestionGoal = Math.min(highFrequencyQuestionCount, Math.ceil(input.dailyQuestionGoal * SPRINT_HIGH_FREQUENCY_RATIO));
  const cramPackGoal = Math.min(input.cramPackCount, Math.ceil(input.dailyQuestionGoal * SPRINT_CRAM_PACK_RATIO));
  const mockExamGoal = input.todayExamCount > 0 ? 0 : 1;
  const compressedLowValueCount = Math.max(0, input.dailyQuestionGoal - adjustedNewQuestionGoal);

  return {
    isActive: true,
    remainingDays: input.remainingDays,
    adjustedNewQuestionGoal,
    wrongQuestionGoal,
    highFrequencyQuestionGoal,
    reviewQuestionGoal,
    cramPackGoal,
    mockExamGoal,
    compressedLowValueCount,
    summary: `距离考试 ${input.remainingDays} 天，目标 ${input.targetScore} 分，已自动进入冲刺模式：压缩普通新题到 ${adjustedNewQuestionGoal} 道，优先错题、高频、模考和必背题。`,
    items: [
      {
        key: 'sprint-wrong',
        title: '优先刷错题',
        description: wrongQuestionGoal > 0 ? '当前错题优先处理，先解决会直接丢分的问题。' : '暂无待攻克错题，保持复盘节奏。',
        count: wrongQuestionGoal,
        priority: 'high',
        actionMode: 'wrong',
      },
      {
        key: 'sprint-high-frequency',
        title: '优先刷高频题',
        description: highFrequencyQuestionGoal > 0 ? '高频题优先于普通随机题，先抓考试收益更高的题。' : '暂无高频题压力，可转入必背题包。',
        count: highFrequencyQuestionGoal,
        priority: 'high',
        actionMode: input.highFrequencyWrongCount > 0 ? 'highFrequencyWrong' : 'highFrequency',
      },
      {
        key: 'sprint-mock-exam',
        title: '每天模拟考试',
        description: mockExamGoal > 0 ? '今天还没有模考，建议完成 1 次后再继续刷题。' : '今天已完成模考，继续复盘错题。',
        count: mockExamGoal,
        priority: 'high',
        actionTarget: 'exam',
      },
      {
        key: 'sprint-review-wrong',
        title: '每天复盘错题',
        description: reviewQuestionGoal > 0 ? '先清理到期复习题，再回到错题本复盘。' : '暂无到期复习题，直接进入错题复盘。',
        count: reviewQuestionGoal,
        priority: 'high',
        actionMode: reviewQuestionGoal > 0 ? 'reviewDue' : 'wrong',
      },
      {
        key: 'sprint-cram-pack',
        title: '每天背必背题',
        description: cramPackGoal > 0 ? '用背题模式看必背题包，重点看答案和解析。' : '必背题包暂无压力。',
        count: cramPackGoal,
        priority: 'medium',
        actionMode: 'cramPack',
        actionRunMode: 'memorize',
      },
      {
        key: 'sprint-new-question-compression',
        title: '压缩低价值题目',
        description: '普通新题和低价值随机题顺延，避免冲刺期被大量新题打散。',
        count: compressedLowValueCount,
        priority: 'low',
        actionMode: adjustedNewQuestionGoal > 0 ? 'unattempted' : undefined,
      },
    ],
  };
}

export function buildForgettingReminderPlan(input: ForgettingReminderInput): ForgettingReminderPlan {
  const targetScoreGap = input.latestExamScore === null ? 0 : Math.max(0, input.targetScore - input.latestExamScore);
  const mockExamReminderCount = input.daysSinceLastExam === null
    ? 1
    : input.daysSinceLastExam >= MOCK_EXAM_REMINDER_DAYS ? input.daysSinceLastExam : 0;
  const items = [
    {
      key: 'due-review',
      title: '今日必须复习',
      description: input.todayDueCount > 0 ? `你有 ${input.todayDueCount} 道题今天必须复习。` : '今天没有必须复习题。',
      count: input.todayDueCount,
      priority: 'critical',
      actionMode: 'reviewDue',
    },
    {
      key: 'high-frequency-wrong-streak',
      title: '高频错题连续错',
      description: input.highFrequencyWrongStreakCount > 0
        ? `你有 ${input.highFrequencyWrongStreakCount} 道高频错题连续错了 3 次。`
        : '暂无连续错 3 次的高频错题。',
      count: input.highFrequencyWrongStreakCount,
      priority: 'critical',
      actionMode: 'highFrequencyWrong',
    },
    {
      key: 'mock-exam-gap',
      title: '模拟考试提醒',
      description: input.daysSinceLastExam === null
        ? '你还没有做过模拟考试，建议先完成一次模考建立基线。'
        : mockExamReminderCount > 0
          ? `你已经 ${input.daysSinceLastExam} 天没做模拟考试。`
          : `距离上次模拟考试 ${input.daysSinceLastExam} 天，节奏正常。`,
      count: mockExamReminderCount,
      priority: mockExamReminderCount > 0 ? 'high' : 'low',
      actionTarget: 'exam',
    },
    {
      key: 'target-score-gap',
      title: '目标分差',
      description: targetScoreGap > 0
        ? `你距离目标分还差 ${targetScoreGap} 分。`
        : input.latestExamScore === null
          ? '还没有模考成绩，完成模考后会计算目标分差。'
          : '最近模考已达到目标分。',
      count: targetScoreGap,
      priority: targetScoreGap > 0 ? 'high' : 'low',
      actionTarget: targetScoreGap > 0 || input.latestExamScore === null ? 'exam' : undefined,
    },
    {
      key: 'soon-forget',
      title: '快要遗忘',
      description: input.soonForgetCount > 0
        ? `你有 ${input.soonForgetCount} 道题快要遗忘。`
        : '未来 24 小时内暂无快到期复习题。',
      count: input.soonForgetCount,
      priority: input.soonForgetCount > 0 ? 'high' : 'low',
      actionMode: 'reviewSoon',
    },
  ] satisfies ForgettingReminderPlan['items'];
  const activeItems = items.filter((item) => item.count > 0);
  const urgentCount = activeItems.filter((item) => item.priority === 'critical' || item.priority === 'high').length;

  return {
    summary: activeItems.length > 0
      ? `今日有 ${activeItems.length} 条防遗忘提醒，先处理必须复习、连续错题和快遗忘题。`
      : '今日暂无防遗忘压力，保持当前复习节奏。',
    urgentCount,
    items,
  };
}

export function buildStudyCatchUpPlan(input: {
  dailyQuestionGoal: number;
  remainingDays: number;
  todayDueCount: number;
  yesterdayAnsweredCount: number;
  unattemptedCount: number;
  highFrequencyWrongCount: number;
  sourceDate: string;
  isTodayWeekend: boolean;
}): StudyCatchUpPlan {
  const missedQuestionCount = Math.max(0, input.dailyQuestionGoal - input.yesterdayAnsweredCount);
  const spreadDays = missedQuestionCount > 0 ? Math.max(1, Math.min(DEFAULT_CATCH_UP_SPREAD_DAYS, input.remainingDays)) : 0;
  const extraPerDay = spreadDays > 0 ? Math.ceil(missedQuestionCount / spreadDays) : 0;
  const priorityReviewCount = Math.min(input.todayDueCount, input.dailyQuestionGoal);
  const retainedHighFrequencyWrongCount = Math.min(input.highFrequencyWrongCount, input.dailyQuestionGoal);
  const reducedNewQuestionCount = Math.ceil(extraPerDay * NEW_QUESTION_REDUCTION_RATIO);
  const adjustedNewQuestionGoal = Math.max(
    0,
    Math.min(input.unattemptedCount, input.dailyQuestionGoal - priorityReviewCount - retainedHighFrequencyWrongCount - reducedNewQuestionCount)
  );
  const deferredLowPriorityCount = Math.max(0, input.dailyQuestionGoal - adjustedNewQuestionGoal - priorityReviewCount - retainedHighFrequencyWrongCount);
  const weekendCatchUpCount = input.isTodayWeekend ? Math.ceil(missedQuestionCount * WEEKEND_CATCH_UP_RATIO) : 0;
  const summary = missedQuestionCount > 0
    ? `昨天少完成 ${missedQuestionCount} 道题，已拆分到未来 ${spreadDays} 天，每天额外 ${extraPerDay} 道；逾期复习和高频错题优先，新题目标调整为 ${adjustedNewQuestionGoal} 道。`
    : `昨天已完成 ${input.yesterdayAnsweredCount}/${input.dailyQuestionGoal}，今天按计划优先处理 ${priorityReviewCount} 道逾期复习和 ${retainedHighFrequencyWrongCount} 道高频错题。`;

  return {
    missedQuestionCount,
    sourceDate: input.sourceDate,
    spreadDays,
    extraPerDay,
    adjustedNewQuestionGoal,
    deferredLowPriorityCount,
    priorityReviewCount,
    retainedHighFrequencyWrongCount,
    weekendCatchUpCount,
    summary,
    items: [
      {
        key: 'overdue-review',
        title: '逾期复习优先',
        description: priorityReviewCount > 0 ? '先清理到期复习题，防止遗忘继续扩大。' : '暂无逾期复习题，保持正常节奏。',
        count: priorityReviewCount,
        priority: 'high',
        actionMode: 'reviewDue',
      },
      {
        key: 'high-frequency-wrong',
        title: '高频错题保留',
        description: retainedHighFrequencyWrongCount > 0 ? '高频错题不延期，继续保留在今日高优先级任务。' : '暂无高频错题压力。',
        count: retainedHighFrequencyWrongCount,
        priority: 'high',
        actionMode: 'highFrequencyWrong',
      },
      {
        key: 'catch-up-spread',
        title: '拆分补做',
        description: extraPerDay > 0 ? `把 ${input.sourceDate} 的欠账拆到未来 ${spreadDays} 天，不一次性压到今天。` : '暂无欠账需要拆分。',
        count: extraPerDay,
        priority: 'medium',
        actionMode: extraPerDay > 0 ? 'repeat' : undefined,
      },
      {
        key: 'new-question-adjust',
        title: '新题量适当减少',
        description: adjustedNewQuestionGoal < input.dailyQuestionGoal ? '为补任务腾出时间，今天减少低优先级新题。' : '新题量保持原计划。',
        count: adjustedNewQuestionGoal,
        priority: 'medium',
        actionMode: 'unattempted',
      },
      {
        key: 'low-priority-delay',
        title: '低优先级任务延期',
        description: deferredLowPriorityCount > 0 ? '普通随机题和已掌握题顺延，不挤占复习与错题。' : '暂无需要延期的低优先级任务。',
        count: deferredLowPriorityCount,
        priority: 'low',
      },
      {
        key: 'weekend-catch-up',
        title: '周末自动补课',
        description: weekendCatchUpCount > 0 ? '今天是周末，额外承接一部分欠账。' : '非周末时只做轻量拆分，避免任务堆积。',
        count: weekendCatchUpCount,
        priority: 'medium',
        actionMode: weekendCatchUpCount > 0 ? 'repeat' : undefined,
      },
    ],
  };
}

export function buildStudyPhases(
  remainingDays: number,
  unattemptedCount: number,
  wrongCount: number,
  todayDueCount: number,
  examCount: number,
  sprintPlan?: StudySprintPlan,
  catchUpPlan?: StudyCatchUpPlan,
): string[] {
  const catchUpPhase = catchUpPlan && catchUpPlan.missedQuestionCount > 0
    ? [`补任务：${catchUpPlan.summary}`]
    : [];

  if (sprintPlan?.isActive) {
    return [
      sprintPlan.summary,
      ...catchUpPhase,
      `错题与复习：优先处理 ${wrongCount} 道待攻克错题和 ${todayDueCount} 道到期复习题`,
      '模拟考试：每天至少完成 1 次，并用报告回看错题',
      '必背与高频：每天背必背题包，滚动高频题和高频错题',
      `收束新题：普通新题压缩到 ${sprintPlan.adjustedNewQuestionGoal} 道，低价值任务顺延`,
    ];
  }

  if (remainingDays <= CRAM_PHASE_REMAINING_DAYS) {
    return [
      ...catchUpPhase,
      `考前强化：优先处理 ${wrongCount} 道待攻克错题和 ${todayDueCount} 道到期复习题`,
      `模拟考试：保持每周至少 1 次，当前已完成 ${examCount} 次`,
      '收束新题：减少随机开新题，集中看高频、必背和错因',
    ];
  }

  if (unattemptedCount > 0) {
    return [
      ...catchUpPhase,
      `第一轮推进：每天完成未做题，当前剩余 ${unattemptedCount} 道`,
      `第二轮巩固：同步清理 ${wrongCount} 道待攻克错题`,
      '第三轮验证：用模拟考试检查薄弱章节并调整计划',
    ];
  }

  return [
    ...catchUpPhase,
    `复习强化：今日到期 ${todayDueCount} 道，优先处理模糊和不会`,
    `模拟考试：当前已完成 ${examCount} 次，用分数趋势校准目标`,
    '考前冲刺：保持必背题包和高频错题滚动复盘',
  ];
}

export function isSprintMode(remainingDays: number): boolean {
  return remainingDays <= SPRINT_MODE_REMAINING_DAYS;
}

export function calculateRemainingDays(examDate: string, currentDate = new Date()): number {
  const targetDateUtc = parseDateKeyToUtcStart(examDate);
  if (targetDateUtc === null) {
    return 1;
  }
  const currentDateUtc = Date.UTC(currentDate.getFullYear(), currentDate.getMonth(), currentDate.getDate());
  return Math.max(1, Math.ceil((targetDateUtc - currentDateUtc) / DAY_MILLISECONDS));
}

export function createFutureLocalDateKey(daysFromToday: number, currentDate = new Date()): string {
  const futureDate = new Date(currentDate.getTime());
  futureDate.setHours(0, 0, 0, 0);
  futureDate.setDate(futureDate.getDate() + daysFromToday);
  return formatLocalDateKey(futureDate);
}

function parseDateKeyToUtcStart(dateKey: string): number | null {
  const dateKeyMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateKey);
  if (!dateKeyMatch) {
    return null;
  }

  const year = Number(dateKeyMatch[1]);
  const month = Number(dateKeyMatch[2]);
  const day = Number(dateKeyMatch[3]);
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) {
    return null;
  }
  return Date.UTC(year, month - 1, day);
}

function formatLocalDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function calculateAverageDailyMinutes(dailyMinutesWeekday: number, dailyMinutesWeekend: number): number {
  return Math.max(
    STUDY_PLAN_CONSTANTS.MIN_DAILY_MINUTES,
    Math.round(((dailyMinutesWeekday * WEEKDAY_COUNT) + (dailyMinutesWeekend * WEEKEND_DAY_COUNT)) / WEEK_DAY_COUNT)
  );
}

function resolveMockExamEveryDays(remainingDays: number, mockExamEnabled: boolean): number {
  if (!mockExamEnabled) {
    return 0;
  }
  if (remainingDays <= SPRINT_MODE_REMAINING_DAYS) {
    return 1;
  }
  if (remainingDays <= REVIEW_PHASE_REMAINING_DAYS) {
    return 3;
  }
  return 7;
}

function buildGeneratedPlanPhases(remainingDays: number): GeneratedStudyPlanPreview['phaseSummary'] {
  const firstPhaseEnd = Math.max(1, Math.ceil(remainingDays * 0.5));
  const secondPhaseEnd = Math.max(firstPhaseEnd, Math.min(remainingDays, firstPhaseEnd + Math.ceil(remainingDays * 0.3)));

  return [
    {
      key: 'new-question',
      title: '前期主刷新题',
      dayRange: createPhaseDayRange(1, firstPhaseEnd),
      focus: '完成新题覆盖，同时把错题自动沉淀到复习队列。',
    },
    {
      key: 'wrong-review',
      title: '中期错题二刷',
      dayRange: createPhaseDayRange(Math.min(remainingDays, firstPhaseEnd + 1), secondPhaseEnd),
      focus: '错题、模糊题和到期复习优先，降低盲目开新题。',
    },
    {
      key: 'mock-cram',
      title: '后期模考冲刺',
      dayRange: createPhaseDayRange(Math.min(remainingDays, secondPhaseEnd + 1), remainingDays),
      focus: '模拟考试、必背题包和高频错题优先，压缩低价值任务。',
    },
  ];
}

function createPhaseDayRange(startDay: number, endDay: number): string {
  const normalizedStartDay = Math.max(1, Math.min(startDay, endDay));
  return `第 ${normalizedStartDay}-${endDay} 天`;
}

function clampNumber(value: number, minValue: number, maxValue: number): number {
  return Math.min(maxValue, Math.max(minValue, value));
}

function estimateTaskMinutes(questionCount: number, minutesPerQuestion: number): number {
  if (questionCount <= 0) {
    return 0;
  }
  return Math.max(1, Math.ceil(questionCount * minutesPerQuestion));
}

function resolveDailyTaskStatus(totalCount: number, completedCount: number): DailyTaskItem['status'] {
  if (totalCount <= 0 || completedCount >= totalCount) {
    return 'completed';
  }
  if (completedCount > 0) {
    return 'in_progress';
  }
  return 'pending';
}

function createAnswerCompletedAllocator(todayAnsweredCount: number, taskTotals: number[]): (taskIndex: number) => number {
  let remainingAnsweredCount = Math.max(0, todayAnsweredCount);
  return (taskIndex: number) => {
    const taskTotal = Math.max(0, taskTotals[taskIndex] ?? 0);
    const completedCount = Math.min(taskTotal, remainingAnsweredCount);
    remainingAnsweredCount = Math.max(0, remainingAnsweredCount - completedCount);
    return completedCount;
  };
}

function createDailyTaskActionExtra(totalCount: number): Record<string, number> {
  return {
    limit: Math.max(1, totalCount),
  };
}

function calculateSprintNewQuestionGoal(input: StudyLoopInput): number {
  if (input.unattemptedCount <= 0) {
    return 0;
  }
  const sprintNewQuestionLimit = Math.max(SPRINT_MIN_NEW_QUESTION_LIMIT, Math.floor(input.dailyQuestionGoal * SPRINT_NEW_QUESTION_RATIO));
  const priorityPressure = input.todayDueCount + input.wrongCount + input.highFrequencyWrongCount + input.cramPackCount;
  if (priorityPressure >= input.dailyQuestionGoal) {
    return Math.min(input.unattemptedCount, Math.floor(sprintNewQuestionLimit / 2));
  }
  return Math.min(input.unattemptedCount, sprintNewQuestionLimit);
}

function createPracticeStep({
  key,
  title,
  description,
  count,
  metric,
  actionLabel,
  actionMode,
}: {
  key: string;
  title: string;
  description: string;
  count: number;
  metric: string;
  actionLabel: string;
  actionMode: PracticeMode;
}): StudyLoopStep {
  return {
    key,
    title,
    description,
    status: count > 0 ? 'active' : 'done',
    metric,
    actionLabel,
    actionMode,
  };
}
