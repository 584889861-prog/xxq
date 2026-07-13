
import { useEffect, useState } from 'react';
import {
  AimOutlined,
  CalendarOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  ExclamationCircleOutlined,
  FlagOutlined,
  PlayCircleOutlined,
  ReloadOutlined,
  RobotOutlined,
  StarOutlined,
} from '@ant-design/icons';
import { Button as AntdButton, Collapse, DatePicker, Form, Input, InputNumber, List, Progress, Radio, Segmented, Spin, Switch, Tag, TimePicker, Tooltip } from 'antd';
import type { RuleObject } from 'antd/es/form';
import dayjs, { type Dayjs } from 'dayjs';
import { apiRequest, apiStreamText, type DailyTaskItem, type ForgettingReminderItem, type GeneratedStudyPlanPreview, type PublicAppConfig, type StudyBaseLevel, type StudyGoalAdviceItem, type StudyLoopStep, type StudyPlan, type StudyPlanIntensity, type StudySprintPlanItem, type TodayStudyTask } from '../api/client';
import {
  DATE_FORMAT,
  DEFAULT_AI_PLAN_DAILY_HOURS,
  DEFAULT_AI_PLAN_REMAINING_DAYS,
  DEFAULT_STUDY_PLAN_EXAM_DATE,
  TIME_FORMAT,
  TIME_PICKER_BASE_DATE,
} from '../appConstants';
import { STUDY_PLAN_CONSTANTS } from '../constants';
import { AiResult } from '../components/AiResult';
import { PageHeader } from '../components/PageHeader';
import { useAppFeedback } from '../hooks/useAppFeedback';
import { MotionList } from '../motion';
import type { PracticeMode, PracticeRunMode } from '../types';
import { getDailyTaskPracticeLaunchTitle, getTodayActionPracticeLaunchTitle } from '../utils/practiceLaunch';
import { resolveDefaultQuestionBank, resolveDefaultQuestionBankId } from '../utils/productConfig';
import {
  canSaveStudyPlan,
  createStudyPlanQuickEditPayload,
  resolveStudyPlanMaximumTotalQuestions,
  type StudyPlanLoadState,
} from '../utils/studyPlanQuickEdit';
import {
  createDailyTaskActionExtra,
  createDailyTaskWorkloadPlan,
  getDailyTaskRemainingPercent,
  getDailyTaskStartCount,
  getDailyTaskWorkloadItem,
  type DailyTaskWorkloadPlan,
} from '../utils/todayTaskWorkload';

interface StudyPlanFormValues {
  examName: string;
  questionBankId: number;
  examDate: Dayjs;
  totalQuestions: number;
  targetScore: number;
  dailyMinutesWeekday: number;
  dailyMinutesWeekend: number;
  baseLevel: StudyBaseLevel;
  planIntensity: StudyPlanIntensity;
  secondRound: boolean;
  mockExamEnabled: boolean;
  reminderTime: Dayjs | null;
}

interface AiStudyPlanFormValues {
  remainingDays: number;
  dailyHours: number;
  totalQuestions: number;
  targetScore: number;
}

interface StudyPlanPreviewInput {
  examDate: string;
  totalQuestions: number;
  dailyMinutesWeekday: number;
  dailyMinutesWeekend: number;
  baseLevel: StudyBaseLevel;
  planIntensity: StudyPlanIntensity;
  secondRound: boolean;
  mockExamEnabled: boolean;
}

type StudyPlanViewMode = 'overview' | 'goal' | 'generate';
interface StudyPlanProgressView {
  totalQuestions: number;
  answeredQuestionCount: number;
  remainingQuestionCount: number;
  dailyQuestionGoal: number;
  estimatedCompletionDays: number;
  firstRoundCompletionRate: number;
  masteredQuestionCount: number;
  sprintCramPackGoal: number;
}

const STUDY_PLAN_VIEW_MODE_OPTIONS: Array<{ label: string; value: StudyPlanViewMode }> = [
  { label: '计划概览', value: 'overview' },
  { label: '调整目标', value: 'goal' },
  { label: '生成计划', value: 'generate' },
];
const GOAL_STEP_OPTIONS = [
  { label: '考试', value: 0 },
  { label: '策略', value: 1 },
  { label: '确认', value: 2 },
];
const BASE_LEVEL_OPTIONS = [
  { label: '零基础', value: 'zero' },
  { label: '有基础', value: 'basic' },
  { label: '冲刺中', value: 'review' },
] satisfies Array<{ label: string; value: StudyBaseLevel }>;
const PLAN_INTENSITY_OPTIONS = [
  { label: '轻松', value: 'light' },
  { label: '标准', value: 'standard' },
  { label: '冲刺', value: 'sprint' },
] satisfies Array<{ label: string; value: StudyPlanIntensity }>;
const GOAL_STEP_LAST_INDEX = 2;
const GOAL_STEP_COUNT = GOAL_STEP_LAST_INDEX + 1;
const DAY_MILLISECONDS = 24 * 60 * 60 * 1000;
const WEEKDAY_COUNT = 5;
const WEEKEND_DAY_COUNT = 2;
const WEEK_DAY_COUNT = WEEKDAY_COUNT + WEEKEND_DAY_COUNT;
const MIN_DAILY_NEW_QUESTIONS = 5;
const NEW_QUESTION_TIME_MINUTES = 1.2;
const REVIEW_QUESTION_TIME_MINUTES = 0.75;
const WRONG_QUESTION_TIME_MINUTES = 1;
const MOCK_EXAM_SHARE_MINUTES = 20;
const NORMAL_NEW_QUESTION_CAP_RATIO = 0.5;
const NORMAL_REVIEW_RATIO = 0.3;
const NORMAL_WRONG_RATIO = 0.2;
const SPRINT_PLAN_NEW_QUESTION_CAP_RATIO = 0.25;
const SPRINT_PLAN_REVIEW_RATIO = 0.35;
const SPRINT_PLAN_WRONG_RATIO = 0.4;
const MOCK_EXAM_DAILY_TASK_TYPE: DailyTaskItem['taskType'] = 'MOCK_EXAM';
const DAILY_TASK_TYPE_LABELS: Record<DailyTaskItem['taskType'], string> = {
  NEW_QUESTION: '新题',
  REVIEW: '复习',
  WRONG_RETRY: '错题',
  MOCK_EXAM: '模考',
  WEAK_POINT: '薄弱点',
  FAVORITE: '收藏题',
};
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
const BASE_LEVEL_LABELS: Record<StudyBaseLevel, string> = {
  zero: '零基础完整刷题',
  basic: '有基础强化错题',
  review: '冲刺复习抓重点',
};
const PLAN_INTENSITY_LABELS: Record<StudyPlanIntensity, string> = {
  light: '轻松稳步',
  standard: '稳妥通过',
  sprint: '冲刺提分',
};
const INVALID_REMINDER_TIME_MESSAGE = '请选择有效的提醒时间';

export async function validateStudyPlanReminderTime(
  _rule: RuleObject,
  reminderTime: unknown,
): Promise<void> {
  if (reminderTime === null || reminderTime === undefined) {
    return;
  }
  if (!dayjs.isDayjs(reminderTime) || !reminderTime.isValid()) {
    throw new Error(INVALID_REMINDER_TIME_MESSAGE);
  }
}

export function StudyPlanPanel({
  publicConfig,
  onStartPractice,
  onStartExam,
  onError
}: {
  publicConfig: PublicAppConfig;
  onStartPractice: (mode: PracticeMode, title: string, extra?: Record<string, unknown>, runMode?: PracticeRunMode) => Promise<void>;
  onStartExam: () => Promise<void>;
  onError: (message: string) => void;
}) {
  const activeQuestionBank = resolveDefaultQuestionBank(publicConfig);
  const defaultQuestionBankId = resolveDefaultQuestionBankId(publicConfig);
  const questionBankTotalQuestions = activeQuestionBank.totalQuestions;
  const { message, notification } = useAppFeedback();
  const [planForm] = Form.useForm<StudyPlanFormValues>();
  const [aiPlanForm] = Form.useForm<AiStudyPlanFormValues>();
  const [task, setTask] = useState<TodayStudyTask | null>(null);
  const [currentPlan, setCurrentPlan] = useState<StudyPlan | null>(null);
  const [goalStep, setGoalStep] = useState(0);
  const [examName, setExamName] = useState<string>(publicConfig.product.examName);
  const [questionBankId, setQuestionBankId] = useState<number>(defaultQuestionBankId);
  const [examDate, setExamDate] = useState(DEFAULT_STUDY_PLAN_EXAM_DATE);
  const [totalQuestions, setTotalQuestions] = useState(questionBankTotalQuestions);
  const [targetScore, setTargetScore] = useState<number>(STUDY_PLAN_CONSTANTS.DEFAULT_TARGET_SCORE);
  const [dailyMinutesWeekday, setDailyMinutesWeekday] = useState<number>(STUDY_PLAN_CONSTANTS.DEFAULT_DAILY_MINUTES_WEEKDAY);
  const [dailyMinutesWeekend, setDailyMinutesWeekend] = useState<number>(STUDY_PLAN_CONSTANTS.DEFAULT_DAILY_MINUTES_WEEKEND);
  const [baseLevel, setBaseLevel] = useState<StudyBaseLevel>('zero');
  const [planIntensity, setPlanIntensity] = useState<StudyPlanIntensity>('standard');
  const [secondRound, setSecondRound] = useState(false);
  const [mockExamEnabled, setMockExamEnabled] = useState(true);
  const [reminderTime, setReminderTime] = useState<string | null>(STUDY_PLAN_CONSTANTS.DEFAULT_REMINDER_TIME);
  const [aiRemainingDays, setAiRemainingDays] = useState(DEFAULT_AI_PLAN_REMAINING_DAYS);
  const [aiDailyHours, setAiDailyHours] = useState(DEFAULT_AI_PLAN_DAILY_HOURS);
  const [aiTotalQuestions, setAiTotalQuestions] = useState(questionBankTotalQuestions);
  const [aiTargetScore, setAiTargetScore] = useState<number>(STUDY_PLAN_CONSTANTS.DEFAULT_TARGET_SCORE);
  const [aiPlanContent, setAiPlanContent] = useState('');
  const [isAiPlanLoading, setIsAiPlanLoading] = useState(false);
  const [isPlanLoading, setIsPlanLoading] = useState(true);
  const [planLoadErrorMessage, setPlanLoadErrorMessage] = useState('');
  const [planMode, setPlanMode] = useState<StudyPlanViewMode>('overview');
  const studyPlanLoadState: StudyPlanLoadState = isPlanLoading
    ? { status: 'loading' }
    : planLoadErrorMessage
      ? { status: 'error', errorMessage: planLoadErrorMessage }
      : { status: 'ready', plan: currentPlan };
  const {
    maximumEditableTotalQuestions,
    generatedPlanPreview,
    planProgressView,
  } = createStudyPlanPanelDerivedState({
    currentPlan,
    publicConfig,
    task,
    previewInput: {
      examDate,
      totalQuestions,
      dailyMinutesWeekday,
      dailyMinutesWeekend,
      baseLevel,
      planIntensity,
      secondRound,
      mockExamEnabled,
    },
  });
  const generatedDailyGoal = generatedPlanPreview.dailyNewQuestions + generatedPlanPreview.dailyReviewQuestions + generatedPlanPreview.dailyWrongQuestions;
  const adjustedNewQuestionGoal = task?.sprintPlan.isActive
    ? task.sprintPlan.adjustedNewQuestionGoal
    : task?.catchUpPlan.adjustedNewQuestionGoal ?? generatedDailyGoal;
  const dailyTaskWorkloadPlan = task ? createDailyTaskWorkloadPlan(task.dailyTasks) : null;

  async function loadPlan(): Promise<boolean> {
    setIsPlanLoading(true);
    setPlanLoadErrorMessage('');
    try {
      const [planResponse, taskResponse] = await Promise.all([
        apiRequest<{ plan: StudyPlan | null }>('/api/study-plan'),
        apiRequest<{ task: TodayStudyTask }>('/api/study-plan/today'),
      ]);
      const nextRemainingDays = taskResponse.task.remainingDays || DEFAULT_AI_PLAN_REMAINING_DAYS;
      const nextTotalQuestions = planResponse.plan?.totalQuestions ?? questionBankTotalQuestions;
      setCurrentPlan(planResponse.plan);
      setTask(taskResponse.task);
      setAiRemainingDays(nextRemainingDays);
      setAiTotalQuestions(nextTotalQuestions);
      if (planMode === 'generate') {
        aiPlanForm.setFieldsValue({
          remainingDays: nextRemainingDays,
          dailyHours: aiDailyHours,
          totalQuestions: nextTotalQuestions,
          targetScore: aiTargetScore,
        });
      }
      if (planResponse.plan) {
        setExamName(planResponse.plan.examName);
        setQuestionBankId(planResponse.plan.questionBankId);
        setExamDate(planResponse.plan.examDate);
        setTotalQuestions(planResponse.plan.totalQuestions);
        setTargetScore(planResponse.plan.targetScore);
        setDailyMinutesWeekday(planResponse.plan.dailyMinutesWeekday);
        setDailyMinutesWeekend(planResponse.plan.dailyMinutesWeekend);
        setBaseLevel(planResponse.plan.baseLevel);
        setPlanIntensity(planResponse.plan.planIntensity);
        setSecondRound(planResponse.plan.secondRound);
        setMockExamEnabled(planResponse.plan.mockExamEnabled);
        setAiTargetScore(planResponse.plan.targetScore);
        setReminderTime(planResponse.plan.reminderTime);
        if (planMode === 'goal') {
          planForm.setFieldsValue(createStudyPlanFormValues(planResponse.plan));
        }
        if (planMode === 'generate') {
          aiPlanForm.setFieldValue('targetScore', planResponse.plan.targetScore);
        }
      } else {
        setExamName(publicConfig.product.examName);
        setQuestionBankId(defaultQuestionBankId);
        setTotalQuestions(questionBankTotalQuestions);
        setReminderTime(publicConfig.studyPlan.defaultReminderTime);
      }
      return true;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '学习计划加载失败';
      setPlanLoadErrorMessage(errorMessage);
      message.error(errorMessage);
      onError(errorMessage);
      return false;
    } finally {
      setIsPlanLoading(false);
    }
  }

  async function savePlan(values: StudyPlanFormValues) {
    if (!canSaveStudyPlan(studyPlanLoadState)) {
      message.error('学习计划尚未加载完成，请重新加载后再保存');
      return;
    }
    const nextExamDate = values.examDate.format(DATE_FORMAT);
    const nextReminderTime = values.reminderTime?.format(TIME_FORMAT) ?? null;
    try {
      await apiRequest<{ plan: StudyPlan }>('/api/study-plan', {
        method: 'PUT',
        body: JSON.stringify(createStudyPlanQuickEditPayload({
          examName: values.examName,
          questionBankId: values.questionBankId,
          examDate: nextExamDate,
          totalQuestions: values.totalQuestions,
          targetScore: values.targetScore,
          dailyMinutesWeekday: values.dailyMinutesWeekday,
          dailyMinutesWeekend: values.dailyMinutesWeekend,
          baseLevel: values.baseLevel,
          planIntensity: values.planIntensity,
          secondRound: values.secondRound,
          mockExamEnabled: values.mockExamEnabled,
          reminderTime: nextReminderTime,
        }, currentPlan, publicConfig)),
      });
      const didReloadPlan = await loadPlan();
      if (!didReloadPlan) {
        return;
      }
      setPlanMode('overview');
      message.success('学习计划已保存');
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '保存计划失败';
      message.error(errorMessage);
      onError(errorMessage);
    }
  }

  async function generateAiStudyPlan(values: AiStudyPlanFormValues) {
    setIsAiPlanLoading(true);
    setAiPlanContent('');
    try {
      const content = await apiStreamText('/api/ai/study-plan/stream', {
        method: 'POST',
        body: JSON.stringify({
          remainingDays: values.remainingDays,
          dailyHours: values.dailyHours,
          totalQuestions: normalizeStudyPlanTotalQuestions(values.totalQuestions, maximumEditableTotalQuestions),
          targetScore: values.targetScore,
        }),
      }, setAiPlanContent);
      setAiPlanContent(content);
      notification.success({
        message: 'AI 复习计划已生成',
        description: '可在学习计划页查看生成内容。',
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '生成计划失败';
      setAiPlanContent(errorMessage);
      notification.error({ message: 'AI 复习计划生成失败', description: errorMessage });
      onError(errorMessage);
    } finally {
      setIsAiPlanLoading(false);
    }
  }

  function syncStudyPlanFormValues(values: Partial<StudyPlanFormValues>) {
    if (typeof values.examName === 'string') {
      setExamName(values.examName);
    }
    if (typeof values.questionBankId === 'number') {
      setQuestionBankId(values.questionBankId);
    }
    if (values.examDate) {
      setExamDate(values.examDate.format(DATE_FORMAT));
    }
    if (typeof values.totalQuestions === 'number') {
      setTotalQuestions(normalizeStudyPlanTotalQuestions(values.totalQuestions, maximumEditableTotalQuestions));
    }
    if (typeof values.targetScore === 'number') {
      setTargetScore(values.targetScore);
    }
    if (typeof values.dailyMinutesWeekday === 'number') {
      setDailyMinutesWeekday(values.dailyMinutesWeekday);
    }
    if (typeof values.dailyMinutesWeekend === 'number') {
      setDailyMinutesWeekend(values.dailyMinutesWeekend);
    }
    if (values.baseLevel) {
      setBaseLevel(values.baseLevel);
    }
    if (values.planIntensity) {
      setPlanIntensity(values.planIntensity);
    }
    if (typeof values.secondRound === 'boolean') {
      setSecondRound(values.secondRound);
    }
    if (typeof values.mockExamEnabled === 'boolean') {
      setMockExamEnabled(values.mockExamEnabled);
    }
    if ('reminderTime' in values) {
      setReminderTime(values.reminderTime?.format(TIME_FORMAT) ?? null);
    }
  }

  function syncAiPlanFormValues(values: Partial<AiStudyPlanFormValues>) {
    if (typeof values.remainingDays === 'number') {
      setAiRemainingDays(values.remainingDays);
    }
    if (typeof values.dailyHours === 'number') {
      setAiDailyHours(values.dailyHours);
    }
    if (typeof values.totalQuestions === 'number') {
      setAiTotalQuestions(normalizeStudyPlanTotalQuestions(values.totalQuestions, maximumEditableTotalQuestions));
    }
    if (typeof values.targetScore === 'number') {
      setAiTargetScore(values.targetScore);
    }
  }

  async function runStudyLoopStep(step: StudyLoopStep) {
    try {
      if (step.actionTarget === 'exam') {
        await onStartExam();
        return;
      }

      if (step.actionMode) {
        await onStartPractice(step.actionMode, step.title, getStudyLoopStepExtra(step, generatedDailyGoal));
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '启动学习任务失败';
      message.error(errorMessage);
      onError(errorMessage);
    }
  }

  async function runCatchUpItem(actionMode: PracticeMode | undefined) {
    if (!actionMode) {
      return;
    }
    try {
      await onStartPractice(actionMode, '补任务专项', getCatchUpActionExtra(actionMode, task?.catchUpPlan.adjustedNewQuestionGoal ?? generatedDailyGoal));
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '启动补任务失败';
      message.error(errorMessage);
      onError(errorMessage);
    }
  }

  async function runSprintItem(item: StudySprintPlanItem) {
    try {
      if (item.actionTarget === 'exam') {
        await onStartExam();
        return;
      }

      if (item.actionMode) {
        await onStartPractice(
          item.actionMode,
          item.title,
          getSprintActionExtra(
            item,
            task?.sprintPlan.adjustedNewQuestionGoal ?? generatedDailyGoal,
            questionBankTotalQuestions,
          ),
          item.actionRunMode,
        );
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '启动冲刺任务失败';
      message.error(errorMessage);
      onError(errorMessage);
    }
  }

  async function runForgettingReminderItem(item: ForgettingReminderItem) {
    try {
      if (item.actionTarget === 'exam') {
        await onStartExam();
        return;
      }

      if (item.actionMode) {
        await onStartPractice(item.actionMode, item.title, getForgettingReminderActionExtra(item), item.actionRunMode);
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '启动防遗忘任务失败';
      message.error(errorMessage);
      onError(errorMessage);
    }
  }

  async function runRecommendedTodayTask() {
    if (!task?.recommendedTodayAction) {
      return;
    }
    const action = task.recommendedTodayAction;
    try {
      if (action.actionTarget === 'exam') {
        await onStartExam();
        return;
      }
      if (action.actionMode) {
        const matchedTaskItem = task.dailyTasks.find((taskItem) => taskItem.title === action.title && taskItem.actionMode === action.actionMode);
        const matchedWorkloadItem = matchedTaskItem && dailyTaskWorkloadPlan
          ? getDailyTaskWorkloadItem(dailyTaskWorkloadPlan, matchedTaskItem)
          : null;
        await onStartPractice(
          action.actionMode,
          getTodayActionPracticeLaunchTitle(action),
          matchedTaskItem && matchedWorkloadItem
            ? createDailyTaskActionExtra(matchedTaskItem, getDailyTaskStartCount(matchedWorkloadItem))
            : action.actionExtra,
          action.actionRunMode
        );
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '启动今日任务失败';
      message.error(errorMessage);
      onError(errorMessage);
    }
  }

  async function runDailyTask(taskItem: DailyTaskItem, startCount?: number) {
    try {
      if (taskItem.actionTarget === 'exam') {
        await onStartExam();
        return;
      }
      if (taskItem.actionMode) {
        await onStartPractice(
          taskItem.actionMode,
          getDailyTaskPracticeLaunchTitle(taskItem),
          typeof startCount === 'number' ? createDailyTaskActionExtra(taskItem, startCount) : taskItem.actionExtra
        );
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '启动任务失败';
      message.error(errorMessage);
      onError(errorMessage);
    }
  }

  async function runAdviceItem(adviceItem: StudyGoalAdviceItem) {
    try {
      if (adviceItem.actionTarget === 'exam') {
        await onStartExam();
        return;
      }
      if (adviceItem.actionMode) {
        await onStartPractice(adviceItem.actionMode, adviceItem.title, adviceItem.actionExtra);
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '启动达成建议失败';
      message.error(errorMessage);
      onError(errorMessage);
    }
  }

  useEffect(() => {
    void loadPlan();
  }, []);

  useEffect(() => {
    if (planMode !== 'goal') {
      return;
    }

    planForm.setFieldsValue({
      examName,
      questionBankId,
      examDate: dayjs(examDate),
      totalQuestions,
      targetScore,
      dailyMinutesWeekday,
      dailyMinutesWeekend,
      baseLevel,
      planIntensity,
      secondRound,
      mockExamEnabled,
      reminderTime: parseReminderTime(reminderTime),
    });
  }, [
    baseLevel,
    dailyMinutesWeekday,
    dailyMinutesWeekend,
    examDate,
    examName,
    mockExamEnabled,
    planForm,
    planIntensity,
    planMode,
    questionBankId,
    reminderTime,
    secondRound,
    targetScore,
    totalQuestions,
  ]);

  useEffect(() => {
    if (planMode !== 'generate') {
      return;
    }

    aiPlanForm.setFieldsValue({
      remainingDays: aiRemainingDays,
      dailyHours: aiDailyHours,
      totalQuestions: aiTotalQuestions,
      targetScore: aiTargetScore,
    });
  }, [aiDailyHours, aiPlanForm, aiRemainingDays, aiTargetScore, aiTotalQuestions, planMode]);

  const shouldShowPlanOverviewLoading = planMode === 'overview' && isPlanLoading && !task;
  const shouldShowPlanOverviewError = planMode === 'overview' && !isPlanLoading && !task && Boolean(planLoadErrorMessage);

  return (
    <section>
      <Spin fullscreen spinning={isAiPlanLoading} tip="AI 复习计划生成中" />
      <PageHeader
        title="学习计划"
        subtitle={task?.summary}
        action={(
          <AntdButton icon={<CalendarOutlined />} onClick={() => setPlanMode('goal')}>
            {task ? '调整目标' : '新建计划'}
          </AntdButton>
        )}
      />
      <Radio.Group
        className="studyPlanModeTabs studyPlanModeRadioGroup"
        value={planMode}
        options={STUDY_PLAN_VIEW_MODE_OPTIONS}
        optionType="button"
        buttonStyle="solid"
        aria-label="学习计划视图"
        onChange={(event) => setPlanMode(event.target.value as StudyPlanViewMode)}
      />
      {shouldShowPlanOverviewLoading && (
        <div className="planLoadingPanel">
          <Spin />
          <strong>正在加载真实计划数据</strong>
          <span>加载完成前不会展示默认计划口径。</span>
        </div>
      )}
      {shouldShowPlanOverviewError && (
        <div className="planLoadingPanel error">
          <strong>学习计划加载失败</strong>
          <span>{planLoadErrorMessage}</span>
          <AntdButton icon={<ReloadOutlined />} onClick={() => void loadPlan()}>
            重新加载计划
          </AntdButton>
        </div>
      )}
      {planMode === 'overview' && task && (
        <>
          <PlanOverviewFocusPanel
            task={task}
            progressView={planProgressView}
            workloadPlan={dailyTaskWorkloadPlan}
            onStartTodayTask={runRecommendedTodayTask}
          />
          <PlanSecondaryOverview
            task={task}
            progressView={planProgressView}
            workloadPlan={dailyTaskWorkloadPlan}
            adjustedNewQuestionGoal={adjustedNewQuestionGoal}
            onStartTodayTask={runRecommendedTodayTask}
            onRunTask={runDailyTask}
            onRunAdvice={runAdviceItem}
            onRunForgettingReminderItem={runForgettingReminderItem}
            onRunSprintItem={runSprintItem}
            onRunCatchUpItem={runCatchUpItem}
            onRunStudyLoopStep={runStudyLoopStep}
            onStartPractice={onStartPractice}
          />
        </>
      )}
      {planMode === 'goal' && (
        <Form<StudyPlanFormValues>
          className="goalWizard"
          form={planForm}
          layout="vertical"
          component="div"
          initialValues={{
            examName,
            questionBankId,
            examDate: dayjs(examDate),
            totalQuestions,
            targetScore,
            dailyMinutesWeekday,
            dailyMinutesWeekend,
            baseLevel,
            planIntensity,
            secondRound,
            mockExamEnabled,
            reminderTime: parseReminderTime(reminderTime),
          }}
          onValuesChange={(_, values: Partial<StudyPlanFormValues>) => syncStudyPlanFormValues(values)}
          onFinish={(values) => void savePlan(values)}
        >
          <div className="goalWizardHeader">
            <div>
              <Tag color="processing">第 {goalStep + 1} 步 / 共 {GOAL_STEP_COUNT} 步</Tag>
              <strong>设置考试目标</strong>
              <span>{generatedPlanPreview.strategyLabel}</span>
            </div>
            <Segmented
              className="goalStepTabs"
              value={goalStep}
              options={GOAL_STEP_OPTIONS}
              onChange={(value) => setGoalStep(Number(value))}
            />
          </div>
          {goalStep === 0 && (
            <div className="goalFormGrid">
              <Form.Item
                name="examName"
                label="考试名称"
                rules={[{ required: true, message: '请输入考试名称' }]}
              >
                <Input maxLength={120} placeholder={publicConfig.product.examName} />
              </Form.Item>
              <Form.Item
                name="examDate"
                label="考试日期"
                rules={[{ required: true, message: '请选择考试日期' }]}
              >
                <DatePicker allowClear={false} format={DATE_FORMAT} />
              </Form.Item>
              <Form.Item
                name="questionBankId"
                label="题库"
                rules={[{ required: true, message: '请选择题库' }]}
              >
                <InputNumber min={1} disabled />
              </Form.Item>
              <Form.Item
                name="totalQuestions"
                label="题库总量"
                rules={[{ required: true, message: '请输入题库题数' }]}
              >
                <InputNumber min={1} max={maximumEditableTotalQuestions} />
              </Form.Item>
            </div>
          )}
          {goalStep === 1 && (
            <div className="goalFormGrid strategy">
              <Form.Item
                name="targetScore"
                label="目标分"
                rules={[{ required: true, message: '请输入目标分' }]}
              >
                <InputNumber min={1} max={STUDY_PLAN_CONSTANTS.MAX_TARGET_SCORE} />
              </Form.Item>
              <Form.Item
                name="dailyMinutesWeekday"
                label="平日每日学习分钟"
                rules={[{ required: true, message: '请输入平日学习时间' }]}
              >
                <InputNumber min={STUDY_PLAN_CONSTANTS.MIN_DAILY_MINUTES} max={STUDY_PLAN_CONSTANTS.MAX_DAILY_MINUTES} step={5} />
              </Form.Item>
              <Form.Item
                name="dailyMinutesWeekend"
                label="周末每日学习分钟"
                rules={[{ required: true, message: '请输入周末学习时间' }]}
              >
                <InputNumber min={STUDY_PLAN_CONSTANTS.MIN_DAILY_MINUTES} max={STUDY_PLAN_CONSTANTS.MAX_DAILY_MINUTES} step={5} />
              </Form.Item>
              <Form.Item name="baseLevel" label="当前基础">
                <Segmented options={BASE_LEVEL_OPTIONS} />
              </Form.Item>
              <Form.Item name="planIntensity" label="计划强度">
                <Segmented options={PLAN_INTENSITY_OPTIONS} />
              </Form.Item>
              <Form.Item name="secondRound" label="是否二刷" valuePropName="checked">
                <Switch checkedChildren="开启" unCheckedChildren="关闭" />
              </Form.Item>
              <Form.Item name="mockExamEnabled" label="加入模拟考试" valuePropName="checked">
                <Switch checkedChildren="开启" unCheckedChildren="关闭" />
              </Form.Item>
            </div>
          )}
          {goalStep === GOAL_STEP_LAST_INDEX && (
            <div className="goalPreview">
              <div className="goalPreviewStats">
                <div>
                  <span>距离考试</span>
                  <strong>{generatedPlanPreview.remainingDays} 天</strong>
                </div>
                <div>
                  <span>题库总量</span>
                  <strong>{generatedPlanPreview.totalQuestions} 题</strong>
                </div>
                <div>
                  <span>目标分</span>
                  <strong>{targetScore} 分</strong>
                </div>
              </div>
              <div className="generatedPlanGrid">
                <div className="generatedPlanCard">
                  <span>新题练习</span>
                  <strong>{generatedPlanPreview.dailyNewQuestions}</strong>
                  <small>每日建议</small>
                </div>
                <div className="generatedPlanCard">
                  <span>今日复习</span>
                  <strong>{generatedPlanPreview.dailyReviewQuestions}</strong>
                  <small>按遗忘曲线推进</small>
                </div>
                <div className="generatedPlanCard">
                  <span>错题重刷</span>
                  <strong>{generatedPlanPreview.dailyWrongQuestions}</strong>
                  <small>优先保留高频错题</small>
                </div>
                <div className="generatedPlanCard">
                  <span>模拟考试</span>
                  <strong>{generatedPlanPreview.mockExamEveryDays > 0 ? `${generatedPlanPreview.mockExamEveryDays}天/次` : '不加入'}</strong>
                  <small>临近考试自动提频</small>
                </div>
                <div className="generatedPlanCard">
                  <span>预计用时</span>
                  <strong>{generatedPlanPreview.estimatedMinutes} 分钟</strong>
                  <small>每日平均</small>
                </div>
              </div>
              <MotionList className="goalPhaseList" type="alpha">
                {generatedPlanPreview.phaseSummary.map((phase) => (
                  <div key={phase.key} className="goalPhaseItem">
                    <Tag color="processing">{phase.dayRange}</Tag>
                    <strong>{phase.title}</strong>
                    <span>{phase.focus}</span>
                  </div>
                ))}
              </MotionList>
              <Form.Item
                name="reminderTime"
                label="提醒时间"
                rules={[{ validator: validateStudyPlanReminderTime }]}
              >
                <TimePicker allowClear format={TIME_FORMAT} />
              </Form.Item>
            </div>
          )}
          <div className="goalWizardActions">
            <AntdButton disabled={goalStep === 0} onClick={() => setGoalStep(Math.max(0, goalStep - 1))}>
              上一步
            </AntdButton>
            <AntdButton
              type="primary"
              icon={<CalendarOutlined />}
              disabled={!canSaveStudyPlan(studyPlanLoadState)}
              onClick={() => {
                if (goalStep < GOAL_STEP_LAST_INDEX) {
                  setGoalStep(Math.min(GOAL_STEP_LAST_INDEX, goalStep + 1));
                  return;
                }
                planForm.submit();
              }}
            >
              {goalStep < GOAL_STEP_LAST_INDEX ? '下一步' : '确认计划'}
            </AntdButton>
          </div>
        </Form>
      )}
      {planMode === 'generate' && (
        <div className="aiPlanPanel">
          <div className="editorSectionTitle">
            <span><RobotOutlined /> AI 复习计划</span>
            <Tooltip title="生成复习计划">
              <AntdButton type="text" icon={<RobotOutlined />} onClick={() => aiPlanForm.submit()} disabled={isAiPlanLoading} aria-label="生成复习计划" />
            </Tooltip>
          </div>
          <Form<AiStudyPlanFormValues>
            className="aiPlanForm"
            form={aiPlanForm}
            layout="vertical"
            component="div"
            initialValues={{
              remainingDays: aiRemainingDays,
              dailyHours: aiDailyHours,
              totalQuestions: aiTotalQuestions,
              targetScore: aiTargetScore,
            }}
            onValuesChange={(_, values: Partial<AiStudyPlanFormValues>) => syncAiPlanFormValues(values)}
            onFinish={(values) => void generateAiStudyPlan(values)}
          >
            <Form.Item
              name="remainingDays"
              label="剩余天数"
              rules={[{ required: true, message: '请输入剩余天数' }]}
            >
              <InputNumber min={1} max={questionBankTotalQuestions} />
            </Form.Item>
            <Form.Item
              name="dailyHours"
              label="每天小时"
              rules={[{ required: true, message: '请输入每天学习小时数' }]}
            >
              <InputNumber min={0.5} step={0.5} />
            </Form.Item>
            <Form.Item
              name="totalQuestions"
              label="题库题数"
              rules={[{ required: true, message: '请输入题库题数' }]}
            >
              <InputNumber min={1} />
            </Form.Item>
            <Form.Item
              name="targetScore"
              label="目标分"
              rules={[{ required: true, message: '请输入目标分' }]}
            >
              <InputNumber min={1} max={STUDY_PLAN_CONSTANTS.MAX_TARGET_SCORE} />
            </Form.Item>
            <Form.Item>
              <AntdButton type="primary" htmlType="submit" icon={<RobotOutlined />} disabled={isAiPlanLoading}>生成计划</AntdButton>
            </Form.Item>
          </Form>
          <AiResult content={aiPlanContent} isLoading={isAiPlanLoading} />
        </div>
      )}
    </section>
  );
}

function PlanOverviewFocusPanel({
  task,
  progressView,
  workloadPlan,
  onStartTodayTask,
}: {
  task: TodayStudyTask;
  progressView: StudyPlanProgressView | null;
  workloadPlan: DailyTaskWorkloadPlan | null;
  onStartTodayTask: () => Promise<void>;
}) {
  const normalizedProgressView = progressView ?? createStudyPlanProgressView(task);
  const normalizedWorkloadPlan = workloadPlan ?? createDailyTaskWorkloadPlan(task.dailyTasks);
  const priorityCompensationTaskCount = calculatePriorityCompensationTaskCount(task);
  const riskSummary = createPlanRiskSummary(task, priorityCompensationTaskCount);

  return (
    <div className="planOverviewFocusPanel">
      <div className="planOverviewFocusCard target">
        <Tag color="processing">目标</Tag>
        <strong>{task.examName}</strong>
        <span>目标分 {task.targetScore} · 距离考试 {task.remainingDays} 天</span>
        <small>题库进度 {normalizedProgressView.answeredQuestionCount}/{normalizedProgressView.totalQuestions}</small>
      </div>
      <div className="planOverviewFocusCard today">
        <Tag color="success">今日必做</Tag>
        <strong>{normalizedWorkloadPlan.requiredCount} 题</strong>
        <span>预计 {normalizedWorkloadPlan.requiredMinutes} 分钟 · 总待处理 {normalizedWorkloadPlan.totalRemainingCount} 题</span>
        <Progress percent={task.todayTaskProgressPercent} size="small" />
        <div className="planTimeOptionStrip">
          {normalizedWorkloadPlan.timeOptions.map((option) => (
            <span key={option.minutes}>{option.minutes} 分钟：{option.count} 题</span>
          ))}
        </div>
      </div>
      <div className="planOverviewFocusCard action">
        <Tag color={priorityCompensationTaskCount > 0 ? 'warning' : 'processing'}>下一步</Tag>
        <strong>{task.recommendedTodayAction.title}</strong>
        <span>系统推荐优先处理这一项，完成后再查看任务明细。</span>
        <AntdButton type="primary" icon={<PlayCircleOutlined />} onClick={() => void onStartTodayTask()}>
          {createTodayRecommendedActionLabel(task.recommendedTodayAction)}
        </AntdButton>
      </div>
      <div className={`planOverviewFocusCard risk ${priorityCompensationTaskCount > 0 ? 'active' : 'steady'}`}>
        <Tag color={priorityCompensationTaskCount > 0 ? 'warning' : 'success'}>风险摘要</Tag>
        <strong>{riskSummary.title}</strong>
        <span>{riskSummary.description}</span>
        <small>{riskSummary.detail}</small>
      </div>
    </div>
  );
}

function PlanSecondaryOverview({
  task,
  progressView,
  workloadPlan,
  adjustedNewQuestionGoal,
  onStartTodayTask,
  onRunTask,
  onRunAdvice,
  onRunForgettingReminderItem,
  onRunSprintItem,
  onRunCatchUpItem,
  onRunStudyLoopStep,
  onStartPractice,
}: {
  task: TodayStudyTask;
  progressView: StudyPlanProgressView | null;
  workloadPlan: DailyTaskWorkloadPlan | null;
  adjustedNewQuestionGoal: number;
  onStartTodayTask: () => Promise<void>;
  onRunTask: (taskItem: DailyTaskItem, startCount?: number) => Promise<void>;
  onRunAdvice: (adviceItem: StudyGoalAdviceItem) => Promise<void>;
  onRunForgettingReminderItem: (item: ForgettingReminderItem) => Promise<void>;
  onRunSprintItem: (item: StudySprintPlanItem) => Promise<void>;
  onRunCatchUpItem: (actionMode: PracticeMode | undefined) => Promise<void>;
  onRunStudyLoopStep: (step: StudyLoopStep) => Promise<void>;
  onStartPractice: (mode: PracticeMode, title: string, extra?: Record<string, unknown>, runMode?: PracticeRunMode) => Promise<void>;
}) {
  const collapseItems = [
    {
      key: 'todayTasks',
      label: <PlanSecondaryLabel title="今日任务明细" description="查看每个任务的题量、进度和入口。" />,
      children: (
        <TodayTaskCommandCenter
          task={task}
          workloadPlan={workloadPlan}
          onStartTodayTask={onStartTodayTask}
          onRunTask={onRunTask}
        />
      ),
    },
    {
      key: 'goalCadence',
      label: <PlanSecondaryLabel title="目标与节奏" description="查看题库进度、预测分、阶段目标和计划口径。" />,
      children: (
        <>
          <PlanCadencePanel task={task} progressView={progressView} />
          <GoalOverviewPanel
            task={task}
            progressView={progressView}
            onRunAdvice={onRunAdvice}
          />
        </>
      ),
    },
  ];

  if (task.forgettingReminderPlan) {
    collapseItems.push({
      key: 'forgetting',
      label: <PlanSecondaryLabel title="防遗忘提醒" description={task.forgettingReminderPlan.summary} />,
      children: (
        <ForgettingReminderPanel
          task={task}
          onRunForgettingReminderItem={onRunForgettingReminderItem}
        />
      ),
    });
  }

  if (task.sprintPlan.isActive) {
    collapseItems.push({
      key: 'sprint',
      label: <PlanSecondaryLabel title="考前冲刺" description={createSprintPlanSummary(task, progressView)} />,
      children: (
        <SprintPlanPanel
          task={task}
          progressView={progressView}
          onRunSprintItem={onRunSprintItem}
        />
      ),
    });
  }

  if (task.catchUpPlan) {
    collapseItems.push({
      key: 'catchUp',
      label: <PlanSecondaryLabel title="智能补任务" description={task.catchUpPlan.summary} />,
      children: (
        <CatchUpPlanPanel
          task={task}
          onRunCatchUpItem={onRunCatchUpItem}
        />
      ),
    });
  }

  collapseItems.push({
    key: 'loopAndFilters',
    label: <PlanSecondaryLabel title="阶段流程与筛选入口" description="查看学习闭环、阶段安排和专项筛选入口。" />,
    children: (
      <>
        <StudyLoopPanel task={task} onRunStudyLoopStep={onRunStudyLoopStep} />
        <PlanActionFilterBand
          adjustedNewQuestionGoal={adjustedNewQuestionGoal}
          onStartPractice={onStartPractice}
        />
        <List
          className="weakList phaseList"
          dataSource={task?.phases ?? []}
          locale={{ emptyText: '暂无阶段安排' }}
          renderItem={(phase, phaseIndex) => (
            <List.Item className="weakItem phaseItem">
              <List.Item.Meta title={phase} />
              <Tag color="processing">阶段 {phaseIndex + 1}</Tag>
            </List.Item>
          )}
        />
      </>
    ),
  });

  return <Collapse className="planSecondaryCollapse" bordered={false} items={collapseItems} />;
}

function PlanSecondaryLabel({ title, description }: { title: string; description: string }) {
  return (
    <div className="planSecondaryLabel">
      <strong>{title}</strong>
      <span>{description}</span>
    </div>
  );
}

function ForgettingReminderPanel({
  task,
  onRunForgettingReminderItem,
}: {
  task: TodayStudyTask;
  onRunForgettingReminderItem: (item: ForgettingReminderItem) => Promise<void>;
}) {
  if (!task.forgettingReminderPlan) {
    return null;
  }

  return (
    <div className={`forgettingPanel ${task.forgettingReminderPlan.urgentCount > 0 ? 'active' : 'steady'}`}>
      <div className="forgettingHeader">
        <div>
          <Tag color={task.forgettingReminderPlan.urgentCount > 0 ? 'error' : 'success'} icon={<ExclamationCircleOutlined />}>
            {task.forgettingReminderPlan.urgentCount > 0 ? '需要处理' : '节奏稳定'}
          </Tag>
          <strong>防遗忘提醒</strong>
        </div>
        <span>{task.forgettingReminderPlan.summary}</span>
      </div>
      <MotionList className="forgettingItemGrid" type="alpha">
        {task.forgettingReminderPlan.items.map((item) => (
          <div key={item.key} className={`forgettingItem ${item.priority}`}>
            <div>
              <Tag color={getForgettingReminderPriorityColor(item.priority)}>
                {getForgettingReminderPriorityLabel(item.priority)}
              </Tag>
              <strong>{item.title}</strong>
              <span>{item.description}</span>
            </div>
            <div className="forgettingItemAction">
              <b>{item.count}</b>
              <AntdButton
                size="small"
                disabled={(!item.actionMode && !item.actionTarget) || item.count <= 0}
                type={(item.priority === 'critical' || item.priority === 'high') && item.count > 0 ? 'primary' : 'default'}
                onClick={() => void onRunForgettingReminderItem(item)}
              >
                {createObjectActionLabel('处理', item.title)}
              </AntdButton>
            </div>
          </div>
        ))}
      </MotionList>
    </div>
  );
}

function SprintPlanPanel({
  task,
  progressView,
  onRunSprintItem,
}: {
  task: TodayStudyTask;
  progressView: StudyPlanProgressView | null;
  onRunSprintItem: (item: StudySprintPlanItem) => Promise<void>;
}) {
  return (
    <div className="sprintPanel">
      <div className="sprintHeader">
        <div>
          <Tag color="red">考前冲刺</Tag>
          <strong>冲刺模式已开启</strong>
        </div>
        <span>{createSprintPlanSummary(task, progressView)}</span>
      </div>
      <MotionList className="sprintItemGrid" type="alpha">
        {task.sprintPlan.items.map((item) => (
          <div key={item.key} className={`sprintItem ${item.priority}`}>
            <div>
              <Tag color={getCatchUpPriorityColor(item.priority)}>{getCatchUpPriorityLabel(item.priority)}</Tag>
              <strong>{item.title}</strong>
              <span>{item.description}</span>
            </div>
            <div className="sprintItemAction">
              <b>{getStudyPlanDisplayCount(item.count, progressView?.totalQuestions ?? task.goalProgress.totalQuestions)}</b>
              <AntdButton
                size="small"
                disabled={(!item.actionMode && !item.actionTarget) || item.count <= 0}
                type={item.priority === 'high' && item.count > 0 ? 'primary' : 'default'}
                onClick={() => void onRunSprintItem(item)}
              >
                {createObjectActionLabel('开始', item.title)}
              </AntdButton>
            </div>
          </div>
        ))}
      </MotionList>
    </div>
  );
}

function CatchUpPlanPanel({
  task,
  onRunCatchUpItem,
}: {
  task: TodayStudyTask;
  onRunCatchUpItem: (actionMode: PracticeMode | undefined) => Promise<void>;
}) {
  if (!task.catchUpPlan) {
    return null;
  }

  return (
    <div className={`catchUpPanel ${task.catchUpPlan.missedQuestionCount > 0 ? 'active' : 'steady'}`}>
      <div className="catchUpHeader">
        <div>
          <Tag color={task.catchUpPlan.missedQuestionCount > 0 ? 'warning' : 'success'}>
            {task.catchUpPlan.missedQuestionCount > 0 ? '需要补任务' : '进度稳定'}
          </Tag>
          <strong>智能补任务</strong>
        </div>
        <span>{task.catchUpPlan.summary}</span>
      </div>
      <MotionList className="catchUpItemGrid" type="alpha">
        {task.catchUpPlan.items.map((item) => (
          <div key={item.key} className={`catchUpItem ${item.priority}`}>
            <div>
              <Tag color={getCatchUpPriorityColor(item.priority)}>{getCatchUpPriorityLabel(item.priority)}</Tag>
              <strong>{item.title}</strong>
              <span>{item.description}</span>
            </div>
            <div className="catchUpItemAction">
              <b>{item.count}</b>
              <AntdButton
                size="small"
                disabled={!item.actionMode || item.count <= 0}
                type={item.priority === 'high' && item.count > 0 ? 'primary' : 'default'}
                onClick={() => void onRunCatchUpItem(item.actionMode)}
              >
                {createObjectActionLabel('开始', item.title)}
              </AntdButton>
            </div>
          </div>
        ))}
      </MotionList>
    </div>
  );
}

function StudyLoopPanel({
  task,
  onRunStudyLoopStep,
}: {
  task: TodayStudyTask;
  onRunStudyLoopStep: (step: StudyLoopStep) => Promise<void>;
}) {
  return (
    <MotionList className="studyLoopList" type="alpha">
      {(task?.loopSteps ?? []).map((step) => (
        <div key={step.key} className={`studyLoopItem ${step.status}`}>
          <div className="studyLoopItemMain">
            <Tag color={getStudyLoopStatusColor(step.status)} icon={step.status === 'done' ? <CheckCircleOutlined /> : undefined}>
              {getStudyLoopStatusLabel(step.status)}
            </Tag>
            <strong>{step.title}</strong>
            <span>{step.description}</span>
          </div>
          <div className="studyLoopItemAction">
            <span>{step.metric}</span>
            <AntdButton
              type={step.status === 'active' ? 'primary' : 'default'}
              size="small"
              disabled={!step.actionMode && !step.actionTarget}
              onClick={() => void onRunStudyLoopStep(step)}
            >
              {step.actionLabel}
            </AntdButton>
          </div>
        </div>
      ))}
    </MotionList>
  );
}

function PlanActionFilterBand({
  adjustedNewQuestionGoal,
  onStartPractice,
}: {
  adjustedNewQuestionGoal: number;
  onStartPractice: (mode: PracticeMode, title: string, extra?: Record<string, unknown>, runMode?: PracticeRunMode) => Promise<void>;
}) {
  return (
    <MotionList className="actionBand planActionBand" type="alpha">
      <AntdButton key="today-task" icon={<AimOutlined />} onClick={() => void onStartPractice('unattempted', '每日未做题任务', { limit: adjustedNewQuestionGoal })}>未做题筛选</AntdButton>
      <AntdButton key="review-due" icon={<CalendarOutlined />} onClick={() => void onStartPractice('reviewDue', '今日待复习')}>待复习筛选</AntdButton>
      <AntdButton key="repeat" icon={<ReloadOutlined />} onClick={() => void onStartPractice('repeat', '反复练习')}>反复练习筛选</AntdButton>
      <AntdButton key="high-frequency-wrong" icon={<CloseCircleOutlined />} onClick={() => void onStartPractice('highFrequencyWrong', '高频错题练习')}>高频错题筛选</AntdButton>
      <AntdButton key="high-frequency" icon={<FlagOutlined />} onClick={() => void onStartPractice('highFrequency', '考前冲刺高频题')}>高频题筛选</AntdButton>
      <AntdButton key="cram-pack" icon={<StarOutlined />} onClick={() => void onStartPractice('cramPack', '考前必背题包', { skipMastered: true })}>必背题包筛选</AntdButton>
    </MotionList>
  );
}

function createPlanRiskSummary(task: TodayStudyTask, priorityCompensationTaskCount: number): { title: string; description: string; detail: string } {
  if (task.catchUpPlan.missedQuestionCount > 0) {
    return {
      title: '存在补任务压力',
      description: task.catchUpPlan.summary,
      detail: `补偿任务 ${priorityCompensationTaskCount} 题，优先处理复习、错题和薄弱点。`,
    };
  }
  if (task.todayDueCount > 0 || task.highFrequencyWrongCount > 0) {
    return {
      title: '复习与错题优先',
      description: `${task.todayDueCount} 道到期复习，${task.highFrequencyWrongCount} 道高频错题。`,
      detail: '先清理高风险项目，再推进普通新题。',
    };
  }
  return {
    title: '今日节奏稳定',
    description: '暂无明显补任务压力。',
    detail: '按推荐任务推进即可。',
  };
}

function PlanCadencePanel({ task, progressView }: { task: TodayStudyTask; progressView: StudyPlanProgressView | null }) {
  const normalizedProgressView = progressView ?? createStudyPlanProgressView(task);
  const dailyNewQuestionGoal = normalizedProgressView.dailyQuestionGoal;
  const estimatedCompletionDays = normalizedProgressView.estimatedCompletionDays;
  const todayQuestionTaskCount = calculateTodayQuestionTaskCount(task.dailyTasks);
  const priorityCompensationTaskCount = calculatePriorityCompensationTaskCount(task);
  const cadenceStatus = estimatedCompletionDays <= task.remainingDays ? '节奏匹配' : '需要调整';
  const cadenceDescription = estimatedCompletionDays <= task.remainingDays
    ? `按每日新题目标 ${dailyNewQuestionGoal} 题推进，预计 ${estimatedCompletionDays} 天完成剩余 ${normalizedProgressView.remainingQuestionCount} 道未做题。`
    : `剩余 ${normalizedProgressView.remainingQuestionCount} 题按每日新题目标 ${dailyNewQuestionGoal} 题预计 ${estimatedCompletionDays} 天，已超过剩余 ${task.remainingDays} 天。`;
  const todayTaskBreakdown = task.dailyTasks
    .filter((taskItem) => taskItem.totalCount > 0)
    .map((taskItem) => `${taskItem.title} ${taskItem.totalCount} 题`)
    .join(' · ');
  const todayTaskPressureExplanation = createTodayTaskPressureExplanation(task, dailyNewQuestionGoal, todayQuestionTaskCount);
  const todayTaskFormulaText = createTodayTaskFormulaText(task, dailyNewQuestionGoal, todayQuestionTaskCount, priorityCompensationTaskCount);

  return (
    <div className={`planCadencePanel ${estimatedCompletionDays <= task.remainingDays ? 'steady' : 'warning'}`}>
      <div>
        <Tag color={estimatedCompletionDays <= task.remainingDays ? 'success' : 'warning'}>{cadenceStatus}</Tag>
        <strong>计划口径</strong>
        <span>{cadenceDescription}</span>
      </div>
      <div className="planCadenceStats">
        <span><b>{normalizedProgressView.remainingQuestionCount}</b><small>剩余未做</small></span>
        <span><b>{dailyNewQuestionGoal}</b><small>每日新题目标</small></span>
        <span><b>{todayQuestionTaskCount}</b><small>总待处理</small></span>
        <span><b>{priorityCompensationTaskCount}</b><small>逾期补偿任务</small></span>
        <span><b>{estimatedCompletionDays}</b><small>预计完成天数</small></span>
        <span><b>{task.remainingDays}</b><small>考试剩余天数</small></span>
      </div>
      <small>今日任务拆分：{todayTaskBreakdown || '暂无待执行任务'}</small>
      <div className="planTaskFormula">{todayTaskFormulaText}</div>
      <small>{todayTaskPressureExplanation}</small>
    </div>
  );
}

function GoalOverviewPanel({
  task,
  progressView,
  onRunAdvice,
}: {
  task: TodayStudyTask;
  progressView: StudyPlanProgressView | null;
  onRunAdvice: (adviceItem: StudyGoalAdviceItem) => Promise<void>;
}) {
  const normalizedProgressView = progressView ?? createStudyPlanProgressView(task);
  return (
    <div className="goalOverviewPanel">
      <div className="goalCountdownCard">
        <span>{task.examName}</span>
        <strong>{task.remainingDays} 天</strong>
        <small>目标分 {task.targetScore} · 每日新题目标 {normalizedProgressView.dailyQuestionGoal} 题</small>
      </div>
      <div className="goalProgressPanel">
        <div className="goalPanelTitle">
          <Tag color="processing">总进度</Tag>
          <strong>题库进度 {normalizedProgressView.answeredQuestionCount} / {normalizedProgressView.totalQuestions}</strong>
        </div>
        <Progress percent={normalizedProgressView.firstRoundCompletionRate} />
        <div className="goalProgressStats">
          <span>掌握 {normalizedProgressView.masteredQuestionCount} 题</span>
          <span>错题掌握率 {task.goalProgress.wrongMasteryRate}%</span>
          <span>复习完成率 {task.goalProgress.reviewCompletionRate}%</span>
          <span>模拟考试 {task.goalProgress.mockExamCount} 次</span>
        </div>
      </div>
      <div className="goalStagePanel">
        <div className="goalPanelTitle">
          <Tag color={getStageTagColor(task.currentStage.key)}>当前阶段</Tag>
          <strong>{task.currentStage.title}</strong>
        </div>
        <span>{task.currentStage.description}</span>
        <Progress percent={normalizedProgressView.firstRoundCompletionRate} size="small" />
        <small>已完成 {normalizedProgressView.answeredQuestionCount} / {normalizedProgressView.totalQuestions} 题 · 预计还需 {normalizedProgressView.estimatedCompletionDays} 天</small>
        <div className="goalObjectiveList">
          {task.currentStage.objectives.map((objective) => <Tag key={objective}>{objective}</Tag>)}
        </div>
      </div>
      <div className="goalPredictionPanel">
        <div className="goalPanelTitle">
          <Tag color="purple">{task.scorePrediction.confidenceLabel}</Tag>
          <strong>预测分 {task.scorePrediction.lowerScore}-{task.scorePrediction.upperScore}</strong>
        </div>
        <span>目标差距：{task.scorePrediction.gapText}</span>
        <ul>
          {task.scorePrediction.factors.map((factor) => <li key={factor}>{factor}</li>)}
        </ul>
      </div>
      <div className="goalAdvicePanel">
        <div className="goalPanelTitle">
          <Tag color="success">达成建议</Tag>
          <strong>接下来 7 天重点</strong>
        </div>
        <MotionList className="goalAdviceList" type="alpha">
          {task.achievementAdvice.map((adviceItem) => (
            <div key={adviceItem.key} className="goalAdviceItem">
              <div>
                <strong>{adviceItem.title}</strong>
                <span>{adviceItem.description}</span>
              </div>
              <AntdButton
                size="small"
                disabled={!adviceItem.actionMode && !adviceItem.actionTarget}
                onClick={() => void onRunAdvice(adviceItem)}
              >
                {createObjectActionLabel('处理', adviceItem.title)}
              </AntdButton>
            </div>
          ))}
        </MotionList>
      </div>
      <div className={`goalAdjustmentPanel ${task.adjustmentSuggestion.isActive ? 'active' : 'steady'}`}>
        <div className="goalPanelTitle">
          <Tag color={task.adjustmentSuggestion.isActive ? 'warning' : 'success'}>计划建议</Tag>
          <strong>{task.adjustmentSuggestion.title}</strong>
        </div>
        <span>{task.adjustmentSuggestion.summary}</span>
        <small>{task.adjustmentSuggestion.reason}</small>
        {task.adjustmentSuggestion.changes.length > 0 && (
          <div className="goalAdjustmentChanges">
            {task.adjustmentSuggestion.changes.map((change) => (
              <div key={change.label}>
                <span>{change.label}</span>
                <strong>{change.before} → {change.after}</strong>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function TodayTaskCommandCenter({
  task,
  workloadPlan,
  onStartTodayTask,
  onRunTask,
}: {
  task: TodayStudyTask;
  workloadPlan: DailyTaskWorkloadPlan | null;
  onStartTodayTask: () => Promise<void>;
  onRunTask: (taskItem: DailyTaskItem, startCount?: number) => Promise<void>;
}) {
  const normalizedWorkloadPlan = workloadPlan ?? createDailyTaskWorkloadPlan(task.dailyTasks);
  const todayQuestionTaskCount = normalizedWorkloadPlan.totalRemainingCount;
  const priorityCompensationTaskCount = calculatePriorityCompensationTaskCount(task);
  const todayTaskPressureExplanation = createTodayTaskPressureExplanation(task, task.dailyQuestionGoal, todayQuestionTaskCount);
  const catchUpDescription = createCatchUpTaskDescription(task, priorityCompensationTaskCount);
  const actionableDailyTasks = task.dailyTasks.filter((taskItem) => taskItem.totalCount > 0);
  const zeroCountDailyTasks = task.dailyTasks.filter((taskItem) => taskItem.totalCount <= 0);

  return (
    <div className="todayTaskCenter">
      <div className="todayTaskHero">
        <div className="todayTaskCountdown">
          <span>今日必做</span>
          <strong>{normalizedWorkloadPlan.requiredCount}</strong>
          <small>预计 {normalizedWorkloadPlan.requiredMinutes} 分钟 · 总待处理 {todayQuestionTaskCount} 题</small>
          <div className="planTimeOptionStrip">
            {normalizedWorkloadPlan.timeOptions.map((option) => (
              <span key={option.minutes}>{option.minutes} 分钟：{option.count} 题</span>
            ))}
          </div>
        </div>
        <div className="todayTaskProgress">
          <div>
            <strong>{task.recommendedTodayAction.title}</strong>
            <span>{todayTaskPressureExplanation}</span>
          </div>
          <AntdButton type="primary" icon={<PlayCircleOutlined />} onClick={() => void onStartTodayTask()}>
            {createTodayRecommendedActionLabel(task.recommendedTodayAction)}
          </AntdButton>
          <Progress percent={task.todayTaskProgressPercent} />
        </div>
      </div>
      <MotionList className="todayTaskGrid" type="bottom">
        {actionableDailyTasks.length === 0 && zeroCountDailyTasks.length === 0 && (
          <div className="todayTaskEmpty">暂无今日任务</div>
        )}
        {actionableDailyTasks.map((taskItem) => {
          const workloadItem = getDailyTaskWorkloadItem(normalizedWorkloadPlan, taskItem);
          return (
            <div key={taskItem.id} className={`todayTaskCard ${taskItem.priority} ${taskItem.status === 'completed' ? 'completed' : ''}`}>
              <div className="todayTaskCardHeader">
                <Tag color={getDailyTaskPriorityColor(taskItem.priority)}>{getDailyTaskPriorityLabel(taskItem.priority)}</Tag>
                <Tag>{getDailyTaskStatusLabel(taskItem.status)}</Tag>
              </div>
              <div className="todayTaskCardMain">
                <span className={`todayTaskIcon ${getDailyTaskIconClass(taskItem.taskType, taskItem.status)}`}>
                  {getDailyTaskIcon(taskItem.taskType, taskItem.status)}
                </span>
                <div>
                  <strong>{taskItem.title}</strong>
                  <span>今日必做 {workloadItem.requiredCount} 道 · 总待处理 {workloadItem.remainingCount} 道</span>
                  <small>可选加练 {workloadItem.optionalCount} 道，自动顺延 {workloadItem.deferredCount} 道</small>
                </div>
              </div>
              <Progress percent={getDailyTaskRemainingPercent(taskItem)} size="small" />
              <div className="todayTaskCardFooter">
                <span>已完成 {taskItem.completedCount} / {taskItem.totalCount} · 必做约 {workloadItem.requiredMinutes} 分钟</span>
                <AntdButton
                  size="small"
                  disabled={(!taskItem.actionMode && !taskItem.actionTarget) || workloadItem.remainingCount <= 0}
                  type={taskItem.priority === 'high' && taskItem.status !== 'completed' ? 'primary' : 'default'}
                  onClick={() => void onRunTask(taskItem, getDailyTaskStartCount(workloadItem))}
                >
                  {createDailyTaskActionLabel(taskItem)}
                </AntdButton>
              </div>
            </div>
          );
        })}
        {zeroCountDailyTasks.map((taskItem) => (
          <div key={taskItem.id} className="todayTaskZeroState">
            <div>
              <Tag>{DAILY_TASK_TYPE_LABELS[taskItem.taskType]}</Tag>
              <strong>{taskItem.title}</strong>
              <span>{createZeroDailyTaskReason(taskItem)}</span>
            </div>
          </div>
        ))}
      </MotionList>
      <div className="todayTaskReminder">
        <div>
          <strong>逾期补偿任务</strong>
          <span>{catchUpDescription} 今日必做之外，可选加练 {normalizedWorkloadPlan.optionalCount} 题，自动顺延 {normalizedWorkloadPlan.deferredCount} 题。</span>
        </div>
        <AntdButton type="default" icon={<ReloadOutlined />} disabled={priorityCompensationTaskCount <= 0}>
          已自动调整
        </AntdButton>
      </div>
    </div>
  );
}

function calculateTodayQuestionTaskCount(dailyTasks: DailyTaskItem[]): number {
  return dailyTasks.reduce((totalCount, taskItem) => (
    taskItem.taskType === MOCK_EXAM_DAILY_TASK_TYPE
      ? totalCount
      : totalCount + Math.max(0, taskItem.totalCount)
  ), 0);
}

function calculatePriorityCompensationTaskCount(task: TodayStudyTask): number {
  return getDailyTaskTypeCount(task.dailyTasks, 'REVIEW')
    + getDailyTaskTypeCount(task.dailyTasks, 'WRONG_RETRY')
    + getDailyTaskTypeCount(task.dailyTasks, 'WEAK_POINT');
}

function getDailyTaskTypeCount(dailyTasks: DailyTaskItem[], taskType: DailyTaskItem['taskType']): number {
  return dailyTasks
    .filter((taskItem) => taskItem.taskType === taskType)
    .reduce((totalCount, taskItem) => totalCount + Math.max(0, taskItem.totalCount), 0);
}

function createTodayTaskFormulaText(
  task: TodayStudyTask,
  dailyNewQuestionGoal: number,
  todayQuestionTaskCount: number,
  priorityCompensationTaskCount: number,
): string {
  const newQuestionCount = getDailyTaskTypeCount(task.dailyTasks, 'NEW_QUESTION');
  const reviewQuestionCount = getDailyTaskTypeCount(task.dailyTasks, 'REVIEW');
  const wrongRetryQuestionCount = getDailyTaskTypeCount(task.dailyTasks, 'WRONG_RETRY');
  const weakPointQuestionCount = getDailyTaskTypeCount(task.dailyTasks, 'WEAK_POINT');
  const favoriteQuestionCount = getDailyTaskTypeCount(task.dailyTasks, 'FAVORITE');
  return `总待处理 ${todayQuestionTaskCount} = 新题 ${newQuestionCount} + 复习 ${reviewQuestionCount} + 错题 ${wrongRetryQuestionCount} + 薄弱 ${weakPointQuestionCount} + 收藏 ${favoriteQuestionCount}；逾期补偿 ${priorityCompensationTaskCount} = 复习 ${reviewQuestionCount} + 错题 ${wrongRetryQuestionCount} + 薄弱 ${weakPointQuestionCount}，每日新题目标 ${dailyNewQuestionGoal} 只对应“新题”，模拟考试单独安排。`;
}

function createTodayTaskPressureExplanation(task: TodayStudyTask, dailyNewQuestionGoal: number, todayQuestionTaskCount: number): string {
  if (todayQuestionTaskCount <= dailyNewQuestionGoal) {
    return `总待处理未超过每日新题目标 ${dailyNewQuestionGoal} 题，按当前节奏推进即可。`;
  }

  const pressureReasons: string[] = [];
  if (task.todayDueCount > 0) {
    pressureReasons.push(`${task.todayDueCount} 道到期/逾期复习`);
  }
  if (task.highFrequencyWrongCount > 0) {
    pressureReasons.push(`${task.highFrequencyWrongCount} 道高频错题`);
  }
  if (task.catchUpPlan.missedQuestionCount > 0 && task.catchUpPlan.extraPerDay > 0) {
    pressureReasons.push(`${task.catchUpPlan.extraPerDay} 道昨日欠账拆分`);
  }
  if (task.sprintPlan.isActive) {
    pressureReasons.push('冲刺期高优先级任务');
  }

  const pressureReasonText = pressureReasons.length > 0
    ? pressureReasons.join('、')
    : '复习和错题优先级高于普通新题';
  return `总待处理超过 ${dailyNewQuestionGoal}，因为系统先保留 ${pressureReasonText}；${dailyNewQuestionGoal} 只代表每日新题基准，不是今日必做上限。`;
}

function createCatchUpTaskDescription(task: TodayStudyTask, priorityCompensationTaskCount: number): string {
  if (priorityCompensationTaskCount <= 0) {
    return '暂无逾期复习、昨日欠账或高频错题补偿压力。';
  }
  return `${priorityCompensationTaskCount} 题由逾期复习、高频错题或历史欠账构成；系统已优先排入今日任务。${task.catchUpPlan.summary}`;
}

function createObjectActionLabel(actionVerb: string, actionObject: string): string {
  return `${actionVerb}${actionObject}`;
}

function createTodayRecommendedActionLabel(action: TodayStudyTask['recommendedTodayAction']): string {
  if (action.actionTarget === 'exam') {
    return '开始模拟考试';
  }
  return createObjectActionLabel('开始', action.title);
}

function createDailyTaskActionLabel(taskItem: DailyTaskItem): string {
  const actionVerb = taskItem.completedCount > 0 ? '继续' : '开始';
  return createObjectActionLabel(actionVerb, taskItem.title || DAILY_TASK_TYPE_LABELS[taskItem.taskType]);
}

function createZeroDailyTaskReason(taskItem: DailyTaskItem): string {
  if (taskItem.taskType === MOCK_EXAM_DAILY_TASK_TYPE) {
    return '今日无模考安排，可从模拟考试页手动开始模考。';
  }
  if (taskItem.status === 'completed') {
    return '已完成，本项不再进入今日主行动。';
  }
  if (taskItem.status === 'skipped') {
    return '已跳过，可等待计划重新生成。';
  }
  return '当前没有可练题目，题库、错题或复习计划更新后会重新生成。';
}

export function createStudyPlanPanelDerivedState(input: {
  currentPlan: StudyPlan | null;
  publicConfig: PublicAppConfig;
  task: TodayStudyTask | null;
  previewInput: StudyPlanPreviewInput;
}): {
  maximumEditableTotalQuestions: number;
  generatedPlanPreview: GeneratedStudyPlanPreview;
  planProgressView: StudyPlanProgressView | null;
} {
  const maximumEditableTotalQuestions = resolveStudyPlanMaximumTotalQuestions(input.currentPlan, input.publicConfig);
  return {
    maximumEditableTotalQuestions,
    generatedPlanPreview: buildLocalGeneratedPlanPreview({
      ...input.previewInput,
      maximumTotalQuestions: maximumEditableTotalQuestions,
    }),
    planProgressView: input.task
      ? createStudyPlanProgressView(input.task, maximumEditableTotalQuestions)
      : null,
  };
}

function createStudyPlanProgressView(
  task: TodayStudyTask,
  configuredTotalQuestions = task.goalProgress.totalQuestions || task.goalProgress.answeredQuestionCount + task.unattemptedCount,
): StudyPlanProgressView {
  const normalizedConfiguredTotalQuestions = Number.isFinite(configuredTotalQuestions)
    ? Math.max(1, Math.trunc(configuredTotalQuestions))
    : 1;
  const totalQuestions = Math.max(
    1,
    Math.min(task.goalProgress.totalQuestions || normalizedConfiguredTotalQuestions, normalizedConfiguredTotalQuestions),
  );
  const answeredQuestionCount = Math.max(0, Math.min(task.goalProgress.answeredQuestionCount, totalQuestions));
  const remainingQuestionCount = Math.max(0, Math.min(task.unattemptedCount, totalQuestions - answeredQuestionCount));
  const dailyQuestionGoal = Math.max(1, Math.min(task.dailyQuestionGoal, totalQuestions));
  const estimatedCompletionDays = remainingQuestionCount === 0 ? 0 : Math.ceil(remainingQuestionCount / dailyQuestionGoal);
  const firstRoundCompletionRate = totalQuestions === 0
    ? 0
    : Math.round((answeredQuestionCount / totalQuestions) * 100);
  return {
    totalQuestions,
    answeredQuestionCount,
    remainingQuestionCount,
    dailyQuestionGoal,
    estimatedCompletionDays,
    firstRoundCompletionRate,
    masteredQuestionCount: Math.max(0, Math.min(task.goalProgress.masteredQuestionCount, totalQuestions)),
    sprintCramPackGoal: Math.max(0, Math.min(task.sprintPlan.cramPackGoal, totalQuestions)),
  };
}

function getStudyPlanDisplayCount(count: number, totalQuestions: number): number {
  return Math.max(0, Math.min(count, totalQuestions));
}

function normalizeStudyPlanTotalQuestions(value: number, maximumTotalQuestions: number): number {
  const normalizedMaximumTotalQuestions = Number.isFinite(maximumTotalQuestions)
    ? Math.max(1, Math.trunc(maximumTotalQuestions))
    : 1;
  if (!Number.isFinite(value)) {
    return normalizedMaximumTotalQuestions;
  }
  return Math.max(1, Math.min(Math.trunc(value), normalizedMaximumTotalQuestions));
}

function createSprintPlanSummary(task: TodayStudyTask, progressView: StudyPlanProgressView | null): string {
  const normalizedProgressView = progressView ?? createStudyPlanProgressView(task);
  return `冲刺任务按总题库 ${normalizedProgressView.totalQuestions} 题校准，必背包最多 ${normalizedProgressView.sprintCramPackGoal} 题；剩余 ${normalizedProgressView.remainingQuestionCount} 题按每日新题目标 ${normalizedProgressView.dailyQuestionGoal} 题推进。`;
}

function parseReminderTime(reminderTime: string | null) {
  return reminderTime ? dayjs(`${TIME_PICKER_BASE_DATE}T${reminderTime}:00`) : null;
}

function createStudyPlanFormValues(plan: StudyPlan): StudyPlanFormValues {
  return {
    examName: plan.examName,
    questionBankId: plan.questionBankId,
    examDate: dayjs(plan.examDate),
    totalQuestions: plan.totalQuestions,
    targetScore: plan.targetScore,
    dailyMinutesWeekday: plan.dailyMinutesWeekday,
    dailyMinutesWeekend: plan.dailyMinutesWeekend,
    baseLevel: plan.baseLevel,
    planIntensity: plan.planIntensity,
    secondRound: plan.secondRound,
    mockExamEnabled: plan.mockExamEnabled,
    reminderTime: parseReminderTime(plan.reminderTime),
  };
}

function buildLocalGeneratedPlanPreview(
  input: StudyPlanPreviewInput & { maximumTotalQuestions: number },
): GeneratedStudyPlanPreview {
  const remainingDays = calculateRemainingDays(input.examDate);
  const totalQuestions = normalizeStudyPlanTotalQuestions(input.totalQuestions, input.maximumTotalQuestions);
  const effectiveQuestionTotal = input.secondRound ? totalQuestions * 2 : totalQuestions;
  const averageDailyMinutes = Math.max(
    STUDY_PLAN_CONSTANTS.MIN_DAILY_MINUTES,
    Math.round(((input.dailyMinutesWeekday * WEEKDAY_COUNT) + (input.dailyMinutesWeekend * WEEKEND_DAY_COUNT)) / WEEK_DAY_COUNT)
  );
  const totalDailyQuestionBudget = clampNumber(
    Math.floor(averageDailyMinutes / NEW_QUESTION_TIME_MINUTES),
    MIN_DAILY_NEW_QUESTIONS,
    STUDY_PLAN_CONSTANTS.MAX_DAILY_GOAL
  );
  const isSprintStrategy = input.planIntensity === 'sprint' || remainingDays <= 7;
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
    strategyLabel: `${BASE_LEVEL_LABELS[input.baseLevel]} · ${PLAN_INTENSITY_LABELS[input.planIntensity]}`,
    phaseSummary: buildLocalGeneratedPlanPhases(remainingDays),
  };
}

function calculateRemainingDays(examDate: string): number {
  const [yearText, monthText, dayText] = examDate.split('-');
  const targetDateUtc = Date.UTC(Number(yearText), Number(monthText) - 1, Number(dayText));
  const now = new Date();
  const currentDateUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.max(1, Math.ceil((targetDateUtc - currentDateUtc) / DAY_MILLISECONDS));
}

function resolveMockExamEveryDays(remainingDays: number, mockExamEnabled: boolean): number {
  if (!mockExamEnabled) {
    return 0;
  }
  if (remainingDays <= 7) {
    return 1;
  }
  if (remainingDays <= 21) {
    return 3;
  }
  return 7;
}

function buildLocalGeneratedPlanPhases(remainingDays: number): GeneratedStudyPlanPreview['phaseSummary'] {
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

function getStudyLoopStepExtra(step: StudyLoopStep, dailyGoal: number): Record<string, unknown> {
  if (step.actionMode === 'unattempted') {
    return { limit: dailyGoal };
  }

  if (step.actionMode === 'cramPack') {
    return { skipMastered: true };
  }

  return {};
}

function getCatchUpActionExtra(actionMode: PracticeMode, adjustedNewQuestionGoal: number): Record<string, unknown> {
  if (actionMode === 'unattempted') {
    return { limit: adjustedNewQuestionGoal };
  }
  if (actionMode === 'repeat' || actionMode === 'cramPack') {
    return { skipMastered: true };
  }
  return {};
}

function getSprintActionExtra(
  item: StudySprintPlanItem,
  adjustedNewQuestionGoal: number,
  totalQuestions: number,
): Record<string, unknown> {
  const normalizedItemCount = getStudyPlanDisplayCount(item.count, totalQuestions);
  if (item.actionMode === 'unattempted') {
    return { limit: getStudyPlanDisplayCount(adjustedNewQuestionGoal, totalQuestions) };
  }
  if (item.actionMode === 'cramPack') {
    return { limit: normalizedItemCount, skipMastered: true };
  }
  if (item.actionMode === 'wrong' || item.actionMode === 'highFrequency' || item.actionMode === 'highFrequencyWrong' || item.actionMode === 'reviewDue') {
    return { limit: normalizedItemCount, skipMastered: true };
  }
  return {};
}

function getForgettingReminderActionExtra(item: ForgettingReminderItem): Record<string, unknown> {
  if (item.actionMode === 'reviewDue' || item.actionMode === 'reviewSoon' || item.actionMode === 'highFrequencyWrong') {
    return { limit: item.count };
  }
  return {};
}

function getForgettingReminderPriorityLabel(priority: ForgettingReminderItem['priority']): string {
  if (priority === 'critical') {
    return '必须处理';
  }
  if (priority === 'high') {
    return '高风险';
  }
  if (priority === 'medium') {
    return '提醒';
  }
  return '正常';
}

function getForgettingReminderPriorityColor(priority: ForgettingReminderItem['priority']): string {
  if (priority === 'critical') {
    return 'error';
  }
  if (priority === 'high') {
    return 'warning';
  }
  if (priority === 'medium') {
    return 'processing';
  }
  return 'default';
}

function getStageTagColor(stageKey: TodayStudyTask['currentStage']['key']): string {
  if (stageKey === 'sprint' || stageKey === 'final_light') {
    return 'red';
  }
  if (stageKey === 'wrong_review') {
    return 'orange';
  }
  if (stageKey === 'mock_exam') {
    return 'purple';
  }
  return 'processing';
}

function getDailyTaskPriorityLabel(priority: DailyTaskItem['priority']): string {
  if (priority === 'high') {
    return '高优先级';
  }
  if (priority === 'medium') {
    return '中优先级';
  }
  return '低优先级';
}

function getDailyTaskPriorityColor(priority: DailyTaskItem['priority']): string {
  if (priority === 'high') {
    return 'error';
  }
  if (priority === 'medium') {
    return 'processing';
  }
  return 'default';
}

function getDailyTaskStatusLabel(status: DailyTaskItem['status']): string {
  if (status === 'completed') {
    return '已完成';
  }
  if (status === 'in_progress') {
    return '进行中';
  }
  if (status === 'expired') {
    return '已逾期';
  }
  if (status === 'skipped') {
    return '已跳过';
  }
  return '待开始';
}

function getDailyTaskIconClass(taskType: DailyTaskItem['taskType'], status: DailyTaskItem['status']): string {
  if (status === 'completed') {
    return 'done';
  }
  if (taskType === 'REVIEW') {
    return 'review';
  }
  if (taskType === 'WRONG_RETRY' || taskType === 'MOCK_EXAM') {
    return 'wrong';
  }
  return '';
}

function getDailyTaskIcon(taskType: DailyTaskItem['taskType'], status: DailyTaskItem['status']) {
  if (status === 'completed') {
    return <CheckCircleOutlined />;
  }
  if (taskType === 'REVIEW') {
    return <CalendarOutlined />;
  }
  if (taskType === 'WRONG_RETRY') {
    return <CloseCircleOutlined />;
  }
  if (taskType === 'MOCK_EXAM') {
    return <FlagOutlined />;
  }
  if (taskType === 'WEAK_POINT') {
    return <ExclamationCircleOutlined />;
  }
  return <AimOutlined />;
}

function getCatchUpPriorityLabel(priority: 'high' | 'medium' | 'low'): string {
  if (priority === 'high') {
    return '高优先级';
  }
  if (priority === 'medium') {
    return '中优先级';
  }
  return '低优先级';
}

function getCatchUpPriorityColor(priority: 'high' | 'medium' | 'low'): string {
  if (priority === 'high') {
    return 'error';
  }
  if (priority === 'medium') {
    return 'processing';
  }
  return 'default';
}

function getStudyLoopStatusLabel(status: StudyLoopStep['status']): string {
  if (status === 'done') {
    return '已接入';
  }
  if (status === 'active') {
    return '当前';
  }
  return '待推进';
}

function getStudyLoopStatusColor(status: StudyLoopStep['status']): string {
  if (status === 'done') {
    return 'success';
  }
  if (status === 'active') {
    return 'processing';
  }
  return 'default';
}
