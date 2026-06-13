import type {
  DailyTaskItem,
  StudyCatchUpPlan,
  StudyGoalAdviceItem,
  StudyGoalProgress,
  StudyGoalScorePrediction,
  StudyGoalStageProgress,
  StudyPlan,
  StudyPlanAdjustmentSuggestion,
  StudySprintPlan,
  StudyStats,
  TodayTaskAction,
} from './repository.js';

export interface BuildStudyGoalInsightsInput {
  plan: StudyPlan;
  stats: StudyStats;
  remainingDays: number;
  todayDueCount: number;
  todayAnsweredCount: number;
  yesterdayAnsweredCount: number;
  unattemptedCount: number;
  highFrequencyWrongCount: number;
  historicalWrongQuestionCount: number;
  masteredWrongQuestionCount: number;
  examCount: number;
  latestExamScore: number | null;
  averageExamScore: number | null;
  dailyTasks: DailyTaskItem[];
  sprintPlan: StudySprintPlan;
  catchUpPlan: StudyCatchUpPlan;
}

export interface StudyGoalInsights {
  goalProgress: StudyGoalProgress;
  currentStage: StudyGoalStageProgress;
  scorePrediction: StudyGoalScorePrediction;
  achievementAdvice: StudyGoalAdviceItem[];
  adjustmentSuggestion: StudyPlanAdjustmentSuggestion;
  todayTaskProgressPercent: number;
  todayEstimatedMinutes: number;
  priorityTaskIds: string[];
  recommendedTodayAction: TodayTaskAction;
}

const FIRST_ROUND_STAGE_THRESHOLD = 60;
const WRONG_REVIEW_STAGE_THRESHOLD = 90;
const FINAL_LIGHT_REMAINING_DAYS = 1;
const SPRINT_REMAINING_DAYS = 7;
const MOCK_EXAM_REMAINING_DAYS = 14;
const LOW_COMPLETION_RATIO = 0.6;
const HIGH_PROGRESS_BUFFER_DAYS = 7;
const MIN_SCORE = 0;
const MAX_SCORE = 100;
const DEFAULT_LOW_SAMPLE_PREDICTION = 62;
const SCORE_UNCERTAINTY_LOW_SAMPLE = 10;
const SCORE_UNCERTAINTY_NORMAL = 4;
const TARGET_GAP_WARNING = 5;
const SLOW_ANSWER_SECONDS = 90;

export function buildStudyGoalInsights(input: BuildStudyGoalInsightsInput): StudyGoalInsights {
  const goalProgress = buildGoalProgress(input);
  const todayTaskProgressPercent = calculateTodayTaskProgressPercent(input.dailyTasks);
  const todayEstimatedMinutes = input.dailyTasks.reduce((sum, task) => sum + task.estimatedMinutes, 0);
  const priorityTaskIds = input.dailyTasks
    .filter((task) => task.priority === 'high' && task.status !== 'completed')
    .map((task) => task.id);

  return {
    goalProgress,
    currentStage: buildCurrentStage(input, goalProgress),
    scorePrediction: buildScorePrediction(input, goalProgress),
    achievementAdvice: buildAchievementAdvice(input, goalProgress),
    adjustmentSuggestion: buildAdjustmentSuggestion(input, goalProgress),
    todayTaskProgressPercent,
    todayEstimatedMinutes,
    priorityTaskIds,
    recommendedTodayAction: buildRecommendedTodayAction(input.dailyTasks),
  };
}

function buildGoalProgress(input: BuildStudyGoalInsightsInput): StudyGoalProgress {
  const totalQuestions = Math.max(1, input.plan.totalQuestions);
  const historicalWrongQuestionCount = input.historicalWrongQuestionCount;
  const masteredQuestionCount = input.stats.knowledgePointMastery.reduce((sum, item) => sum + item.masteredCount, 0);
  const masteredWrongQuestionCount = input.masteredWrongQuestionCount;
  const reviewCompletionRate = input.todayDueCount <= 0
    ? 100
    : calculateRate(input.todayAnsweredCount, input.todayAnsweredCount + input.todayDueCount);

  return {
    totalQuestions,
    answeredQuestionCount: input.stats.answeredQuestionCount,
    firstRoundCompletionRate: calculateRate(input.stats.answeredQuestionCount, totalQuestions),
    masteredQuestionCount,
    masteredRate: calculateRate(masteredQuestionCount, totalQuestions),
    historicalWrongQuestionCount,
    wrongMasteryRate: historicalWrongQuestionCount <= 0 ? 100 : calculateRate(masteredWrongQuestionCount, historicalWrongQuestionCount),
    reviewCompletionRate,
    mockExamCount: input.examCount,
    unresolvedWrongCount: input.stats.unresolvedWrongCount,
  };
}

function buildCurrentStage(input: BuildStudyGoalInsightsInput, progress: StudyGoalProgress): StudyGoalStageProgress {
  if (input.remainingDays <= FINAL_LIGHT_REMAINING_DAYS) {
    return {
      key: 'final_light',
      title: '考前轻量确认',
      description: '最后一天只保留必背、高风险错题和易混点。',
      objectives: ['确认必背题', '复盘高风险错题', '避免大量新题打乱节奏'],
      progressText: `今日重点 ${input.dailyTasks.filter((task) => task.priority === 'high').reduce((sum, task) => sum + task.totalCount, 0)} 道`,
      progressPercent: Math.max(progress.reviewCompletionRate, progress.wrongMasteryRate),
      estimatedDaysToComplete: 1,
    };
  }

  if (input.sprintPlan.isActive || input.remainingDays <= SPRINT_REMAINING_DAYS) {
    return {
      key: 'sprint',
      title: '考前冲刺',
      description: '压缩普通新题，把时间留给错题、高频题和模考复盘。',
      objectives: ['高风险题每天出现', '优先高频错题', '用模拟考试校准分数'],
      progressText: `高频待攻克 ${input.highFrequencyWrongCount} 道，未做题 ${input.unattemptedCount} 道`,
      progressPercent: Math.max(progress.wrongMasteryRate, progress.reviewCompletionRate),
      estimatedDaysToComplete: input.remainingDays,
    };
  }

  if (progress.firstRoundCompletionRate < FIRST_ROUND_STAGE_THRESHOLD && input.unattemptedCount > 0) {
    return {
      key: 'first_round',
      title: '第一轮刷题',
      description: '完成题库覆盖，同时建立错题本和薄弱点数据。',
      objectives: ['完成全部新题', '建立错题本', '找出薄弱章节'],
      progressText: `${progress.answeredQuestionCount} / ${progress.totalQuestions} 题`,
      progressPercent: progress.firstRoundCompletionRate,
      estimatedDaysToComplete: calculateEstimatedDays(input.unattemptedCount, getDailyGoalCapacity(input)),
    };
  }

  if (progress.wrongMasteryRate < WRONG_REVIEW_STAGE_THRESHOLD || input.todayDueCount > 0) {
    return {
      key: 'wrong_review',
      title: '错题强化',
      description: '降低反复错题数量，完成错题二刷和到期复习。',
      objectives: ['降低反复错题数量', '完成错题二刷', '提升薄弱章节正确率'],
      progressText: `待攻克错题 ${progress.unresolvedWrongCount} 道，今日到期 ${input.todayDueCount} 道`,
      progressPercent: Math.min(progress.wrongMasteryRate, 100),
      estimatedDaysToComplete: calculateEstimatedDays(progress.unresolvedWrongCount + input.todayDueCount, Math.max(1, input.plan.generatedPlan.dailyWrongQuestions + input.plan.generatedPlan.dailyReviewQuestions)),
    };
  }

  return {
    key: 'mock_exam',
    title: '模拟考试校准',
    description: '用模拟考试和薄弱点专项验证目标分是否稳。',
    objectives: ['保持模拟考试节奏', '复盘模拟考试错题', '专项训练薄弱点'],
    progressText: `已完成 ${input.examCount} 次模拟考试`,
    progressPercent: input.examCount > 0 ? 80 : 35,
    estimatedDaysToComplete: Math.min(MOCK_EXAM_REMAINING_DAYS, input.remainingDays),
  };
}

function buildScorePrediction(input: BuildStudyGoalInsightsInput, progress: StudyGoalProgress): StudyGoalScorePrediction {
  const sampleConfidence = input.stats.totalAnswered >= Math.max(30, input.plan.totalQuestions * 0.1) ? '样本较稳定' : '样本较少';
  const baseScore = input.latestExamScore !== null
    ? Math.round((input.latestExamScore * 0.6) + (input.stats.correctRate * 0.25) + (progress.firstRoundCompletionRate * 0.1) + (progress.wrongMasteryRate * 0.05))
    : input.stats.totalAnswered > 0
      ? Math.round((input.stats.correctRate * 0.65) + (progress.firstRoundCompletionRate * 0.2) + (progress.wrongMasteryRate * 0.15))
      : DEFAULT_LOW_SAMPLE_PREDICTION;
  const uncertainty = sampleConfidence === '样本较少' ? SCORE_UNCERTAINTY_LOW_SAMPLE : SCORE_UNCERTAINTY_NORMAL;
  const lowerScore = clampScore(baseScore - uncertainty);
  const upperScore = clampScore(baseScore + uncertainty);
  const targetGapLow = Math.max(0, input.plan.targetScore - upperScore);
  const targetGapHigh = Math.max(0, input.plan.targetScore - lowerScore);

  return {
    lowerScore,
    upperScore,
    targetScore: input.plan.targetScore,
    gapText: targetGapHigh <= 0 ? '当前预测区间已覆盖目标分' : `约 ${targetGapLow}-${targetGapHigh} 分`,
    confidenceLabel: sampleConfidence,
    factors: buildPredictionFactors(input, progress, lowerScore, upperScore),
  };
}

function buildPredictionFactors(
  input: BuildStudyGoalInsightsInput,
  progress: StudyGoalProgress,
  lowerScore: number,
  upperScore: number,
): string[] {
  const factors: string[] = [];
  if (upperScore + TARGET_GAP_WARNING < input.plan.targetScore) {
    factors.push(`当前预测区间距离目标 ${input.plan.targetScore} 分仍有差距。`);
  }
  if (input.stats.correctRate > 0 && input.stats.correctRate + TARGET_GAP_WARNING < input.plan.targetScore) {
    factors.push(`当前刷题正确率 ${input.stats.correctRate}% 低于目标水平。`);
  }
  if (progress.unresolvedWrongCount > 0) {
    factors.push(`仍有 ${progress.unresolvedWrongCount} 道待攻克错题。`);
  }
  if (input.highFrequencyWrongCount > 0) {
    factors.push(`高频错题还有 ${input.highFrequencyWrongCount} 道没有解决。`);
  }
  if (input.examCount === 0) {
    factors.push('还没有模拟考试成绩，预测区间会更保守。');
  }
  if (input.latestExamScore !== null && input.latestExamScore < input.plan.targetScore) {
    factors.push(`最近模考 ${input.latestExamScore} 分，仍低于目标分。`);
  }
  if (input.stats.averageElapsedSeconds >= SLOW_ANSWER_SECONDS) {
    factors.push('平均答题耗时偏长，建议增加限时训练。');
  }
  if (factors.length === 0) {
    factors.push(`当前表现预计在 ${lowerScore}-${upperScore} 分区间，继续保持复习和模考节奏。`);
  }
  return factors.slice(0, 4);
}

function buildAchievementAdvice(input: BuildStudyGoalInsightsInput, progress: StudyGoalProgress): StudyGoalAdviceItem[] {
  const wrongReviewTarget = Math.max(10, Math.min(40, Math.ceil(Math.max(1, progress.unresolvedWrongCount) * 0.4)));
  const weakPoint = input.stats.weakKnowledgePoints[0];
  const adviceItems: StudyGoalAdviceItem[] = [
    {
      key: 'review-due',
      title: `每天完成 ${Math.max(input.todayDueCount, input.plan.generatedPlan.dailyReviewQuestions)} 道复习题`,
      description: '优先清理到期复习和快遗忘题，避免记忆曲线断档。',
      actionMode: 'reviewDue',
      actionExtra: { limit: Math.max(1, input.todayDueCount || input.plan.generatedPlan.dailyReviewQuestions) },
    },
    {
      key: 'wrong-retry',
      title: `本周把错题复盘稳定到每天 ${wrongReviewTarget} 道`,
      description: `优先把待攻克错题从 ${progress.unresolvedWrongCount} 道降下来。`,
      actionMode: input.highFrequencyWrongCount > 0 ? 'highFrequencyWrong' : 'wrong',
      actionExtra: { limit: wrongReviewTarget },
    },
  ];

  if (weakPoint) {
    adviceItems.push({
      key: 'weak-point',
      title: `专项训练 ${weakPoint.knowledgePoint}`,
      description: `该知识点历史错答 ${weakPoint.wrongCount} 次，建议先做 20-30 道同类题。`,
      actionMode: 'knowledge',
      actionExtra: { knowledgePoint: weakPoint.knowledgePoint, limit: 30 },
    });
  }

  adviceItems.push({
    key: 'mock-exam',
    title: input.remainingDays <= SPRINT_REMAINING_DAYS ? '每天完成一次小测或模考复盘' : '每 3-7 天完成一次模拟考试',
    description: '用考试分数校准目标差距，模考后优先复盘错题。',
    actionTarget: 'exam',
  });

  if (input.highFrequencyWrongCount > 0) {
    adviceItems.push({
      key: 'high-frequency',
      title: `高频错题至少复习 2 轮`,
      description: `当前还有 ${input.highFrequencyWrongCount} 道高频错题，会直接影响目标分稳定性。`,
      actionMode: 'highFrequencyWrong',
      actionExtra: { limit: input.highFrequencyWrongCount },
    });
  }

  return adviceItems.slice(0, 4);
}

function buildAdjustmentSuggestion(
  input: BuildStudyGoalInsightsInput,
  progress: StudyGoalProgress,
): StudyPlanAdjustmentSuggestion {
  if (input.catchUpPlan.missedQuestionCount > 0 && input.yesterdayAnsweredCount < input.plan.dailyGoal * LOW_COMPLETION_RATIO) {
    return {
      isActive: true,
      key: 'light-recovery',
      title: '建议切换为轻量恢复',
      summary: '最近任务完成偏低，今天先完成高价值任务，普通新题分散到后续计划。',
      reason: `昨日完成 ${input.yesterdayAnsweredCount}/${input.plan.dailyGoal}，系统已优先保留复习和错题。`,
      priority: 'high',
      changes: [
        { label: '每日新题', before: `${input.plan.dailyGoal} 道`, after: `${input.catchUpPlan.adjustedNewQuestionGoal} 道` },
        { label: '优先复习', before: `${input.todayDueCount} 道`, after: `${input.catchUpPlan.priorityReviewCount} 道` },
        { label: '延期任务', before: '全部堆叠', after: `${input.catchUpPlan.deferredLowPriorityCount} 道低优先级顺延` },
      ],
      actions: [
        { key: 'accept-light', label: '采用轻量恢复', actionType: 'light' },
        { key: 'keep-plan', label: '保持原计划', actionType: 'keep' },
      ],
    };
  }

  if (input.remainingDays <= SPRINT_REMAINING_DAYS && input.unattemptedCount > input.plan.dailyGoal * input.remainingDays) {
    return {
      isActive: true,
      key: 'sprint-focus',
      title: '建议进入冲刺取舍',
      summary: '剩余时间不适合继续追求完整刷完，建议优先高频、错题和模考复盘。',
      reason: `距离考试还有 ${input.remainingDays} 天，未做题仍有 ${input.unattemptedCount} 道。`,
      priority: 'high',
      changes: [
        { label: '普通新题', before: `${input.plan.dailyGoal} 道`, after: `${input.sprintPlan.adjustedNewQuestionGoal} 道` },
        { label: '错题重刷', before: `${input.plan.generatedPlan.dailyWrongQuestions} 道`, after: `${input.sprintPlan.wrongQuestionGoal} 道` },
        { label: '必背题包', before: '按需', after: `${input.sprintPlan.cramPackGoal} 道` },
      ],
      actions: [
        { key: 'accept-sprint', label: '采用冲刺策略', actionType: 'sprint' },
        { key: 'reset-goal', label: '重新规划', actionType: 'reset' },
      ],
    };
  }

  if (input.stats.totalAnswered >= 50 && input.stats.correctRate + 20 < input.plan.targetScore) {
    return {
      isActive: true,
      key: 'accuracy-first',
      title: '建议减少盲刷新题',
      summary: '当前正确率低于目标水平，建议增加解析学习、错题复盘和薄弱点训练。',
      reason: `当前正确率 ${input.stats.correctRate}%，目标分 ${input.plan.targetScore} 分。`,
      priority: 'medium',
      changes: [
        { label: '新题练习', before: `${input.plan.generatedPlan.dailyNewQuestions} 道`, after: `${Math.max(10, Math.floor(input.plan.generatedPlan.dailyNewQuestions * 0.6))} 道` },
        { label: '错题复盘', before: `${input.plan.generatedPlan.dailyWrongQuestions} 道`, after: `${Math.max(20, input.plan.generatedPlan.dailyWrongQuestions + 10)} 道` },
      ],
      actions: [
        { key: 'accept-light', label: '先稳正确率', actionType: 'light' },
        { key: 'keep-plan', label: '保持原计划', actionType: 'keep' },
      ],
    };
  }

  if (progress.firstRoundCompletionRate >= 80 && input.unattemptedCount <= Math.max(1, input.remainingDays - HIGH_PROGRESS_BUFFER_DAYS) * input.plan.dailyGoal) {
    return {
      isActive: true,
      key: 'ahead',
      title: '可以提前进入强化',
      summary: '当前进度快于计划，建议增加模拟考试和薄弱点训练。',
      reason: `第一轮完成率 ${progress.firstRoundCompletionRate}%，未做题压力较低。`,
      priority: 'low',
      changes: [
        { label: '重复新题', before: '按原计划', after: '适当减少' },
        { label: '模拟考试', before: '按周期', after: '适当增加' },
      ],
      actions: [
        { key: 'accept-sprint', label: '提前强化', actionType: 'sprint' },
        { key: 'keep-plan', label: '保持原计划', actionType: 'keep' },
      ],
    };
  }

  return {
    isActive: false,
    key: 'steady',
    title: '计划节奏稳定',
    summary: '当前任务没有明显堆积，继续按今日任务推进。',
    reason: '系统会持续根据复习、错题和模考表现调整优先级。',
    priority: 'low',
    changes: [],
    actions: [
      { key: 'keep-plan', label: '保持当前计划', actionType: 'keep' },
    ],
  };
}

function buildRecommendedTodayAction(dailyTasks: DailyTaskItem[]): TodayTaskAction {
  const nextTask = dailyTasks.find((task) => task.priority === 'high' && task.status !== 'completed')
    ?? dailyTasks.find((task) => task.status !== 'completed')
    ?? dailyTasks[0];
  if (!nextTask) {
    return { title: '今日任务' };
  }
  return {
    title: nextTask.title,
    actionMode: nextTask.actionMode,
    actionTarget: nextTask.actionTarget,
    actionExtra: nextTask.actionExtra,
  };
}

function calculateTodayTaskProgressPercent(dailyTasks: DailyTaskItem[]): number {
  const totalCount = dailyTasks.reduce((sum, task) => sum + task.totalCount, 0);
  const completedCount = dailyTasks.reduce((sum, task) => sum + task.completedCount, 0);
  return calculateRate(completedCount, totalCount);
}

function calculateEstimatedDays(count: number, dailyCapacity: number): number {
  if (count <= 0) {
    return 0;
  }
  return Math.max(1, Math.ceil(count / Math.max(1, dailyCapacity)));
}

function getDailyGoalCapacity(input: BuildStudyGoalInsightsInput): number {
  return Math.max(1, input.plan.dailyGoal, input.plan.generatedPlan.dailyNewQuestions, input.catchUpPlan.adjustedNewQuestionGoal);
}

function calculateRate(value: number, total: number): number {
  if (total <= 0) {
    return 0;
  }
  return Math.max(0, Math.min(100, Math.round((value / total) * 100)));
}

function clampScore(value: number): number {
  return Math.max(MIN_SCORE, Math.min(MAX_SCORE, value));
}
