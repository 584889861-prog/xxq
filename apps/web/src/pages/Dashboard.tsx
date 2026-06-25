
import { useEffect, useMemo, useState, type KeyboardEvent, type ReactNode } from 'react';
import {
  AimOutlined,
  CalendarOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  ExperimentOutlined,
  ReloadOutlined,
  RightOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import { Badge, Button as AntdButton, Collapse, List, Progress, Spin, Tag } from 'antd';
import { ProCard } from '@ant-design/pro-components';
import { apiRequest, type CategoryResponse, type DailyTaskItem, type StatsOverview, type TodayStudyTask } from '../api/client';
import {
  CHART_COLORS,
} from '../appConstants';
import { ChapterAccuracyChart } from '../components/ChapterAccuracyChart';
import { IconButton } from '../components/IconButton';
import { PageHeader } from '../components/PageHeader';
import { ProgressRailList } from '../components/ProgressRailList';
import { useAppFeedback } from '../hooks/useAppFeedback';
import { MotionList, MotionValue } from '../motion';
import type { PracticeMode, PracticeRunMode } from '../types';
import {
  createDashboardChapterPracticeAction,
  createDashboardDailyTaskActionView,
  createDashboardWeakPointPracticeAction,
} from '../utils/dashboardTaskActions';
import { getDailyTaskPracticeLaunchTitle } from '../utils/practiceLaunch';
import { clampPercent } from '../utils/questionHelpers';
import {
  createDailyTaskActionExtra,
  createDailyTaskWorkloadPlan,
  getDailyTaskRemainingPercent,
  getDailyTaskStartCount,
  getDailyTaskWorkloadItem,
  type DailyTaskWorkloadItem,
  type DailyTaskWorkloadPlan,
} from '../utils/todayTaskWorkload';

const PERCENT_DENOMINATOR = 100;
const ANSWER_MIX_TOTAL_LABEL = '题库覆盖';
const ANSWER_MIX_CORRECT_LABEL = '历史答对';
const ANSWER_MIX_WRONG_LABEL = '历史错答';
const ANSWER_MIX_PENDING_LABEL = '未做题';
const DASHBOARD_CHAPTER_CHART_LIMIT = 6;
const DASHBOARD_EXAM_TREND_LIMIT = 8;
const DASHBOARD_PROGRESS_RING_SIZE = 154;
const DASHBOARD_NETWORK_HEIGHT = 258;
const DASHBOARD_NETWORK_LABEL_WIDTH = 104;
const DASHBOARD_NETWORK_CORE_SIZE = 54;
const DASHBOARD_NETWORK_NODE_SIZE = 36;
const DASHBOARD_NETWORK_SIZE_SCALE = 0.16;
const DASHBOARD_NETWORK_MAX_SIZE_EXTRA = 20;
const DASHBOARD_NETWORK_EDGE_MIN_WEIGHT = 1.1;
const DASHBOARD_NETWORK_EDGE_MAX_WEIGHT = 3.2;
const DASHBOARD_NETWORK_EDGE_WEIGHT_SCALE = 0.026;
const DASHBOARD_NETWORK_EDGE_COLOR = '#b8c5d2';
const DASHBOARD_SIGNAL_HIGH_FREQUENCY_PROGRESS_STEP = 10;
const DASHBOARD_SIGNAL_EXAM_PROGRESS_STEP = 12;
const DASHBOARD_DRILL_ACTIVATE_KEYS = new Set(['Enter', ' ']);
const DASHBOARD_NETWORK_NODE_POSITIONS: Record<DashboardNetworkNodeId, { x: number; y: number }> = {
  library: { x: 50, y: 50 },
  answered: { x: 24, y: 30 },
  pending: { x: 24, y: 72 },
  accuracy: { x: 76, y: 30 },
  wrong: { x: 76, y: 72 },
  highFrequency: { x: 52, y: 84 },
  exam: { x: 52, y: 18 },
};
const TASK_PRIORITY_RANK: Record<DailyTaskItem['priority'], number> = {
  high: 0,
  medium: 1,
  low: 2,
};
const TASK_TYPE_LABELS: Record<DailyTaskItem['taskType'], string> = {
  NEW_QUESTION: '新题',
  REVIEW: '复习',
  WRONG_RETRY: '错题',
  MOCK_EXAM: '模考',
  WEAK_POINT: '薄弱点',
  FAVORITE: '收藏',
};

type DashboardNetworkNodeId = 'library' | 'answered' | 'pending' | 'accuracy' | 'wrong' | 'highFrequency' | 'exam';

interface DashboardNetworkNode {
  id: DashboardNetworkNodeId;
  label: string;
  value: string | number;
  color: string;
  size: number;
  x: number;
  y: number;
}

interface DashboardNetworkEdge {
  source: DashboardNetworkNodeId;
  target: DashboardNetworkNodeId;
  weight: number;
  dashed?: boolean;
}

interface DashboardNetworkGraphData {
  nodes: DashboardNetworkNode[];
  edges: DashboardNetworkEdge[];
}

interface DashboardSignalItem {
  key: string;
  label: string;
  value: string | number;
  ariaLabel: string;
  description: string;
  progressPercent: number;
  accentColor: string;
  onClick: () => void;
}

interface DashboardQuickPracticeAction {
  key: string;
  label: string;
  description: string;
  icon: ReactNode;
  mode: PracticeMode;
  title: string;
}

export function Dashboard({
  stats,
  categories,
  onError,
  onOpenStats,
  onRefresh,
  onStartPractice,
  onStartExam,
}: {
  stats: StatsOverview | null;
  categories: CategoryResponse | null;
  onError: (message: string) => void;
  onOpenStats: () => void;
  onRefresh: () => Promise<void>;
  onStartPractice: (mode: PracticeMode, title: string, extra?: Record<string, unknown>, runMode?: PracticeRunMode) => Promise<void>;
  onStartExam: () => Promise<void>;
}) {
  const { message } = useAppFeedback();
  const [todayTask, setTodayTask] = useState<TodayStudyTask | null>(null);
  const [isTodayTaskLoading, setIsTodayTaskLoading] = useState(false);
  const totalQuestionCount = (categories?.chapters ?? []).reduce((sum, chapter) => sum + chapter.questionCount, 0);
  const progressPercent = clampPercent(stats?.progressPercent ?? 0);
  const correctRate = clampPercent(stats?.correctRate ?? 0);
  const answeredQuestionCount = stats?.answeredQuestionCount ?? 0;
  const unresolvedWrongCount = stats?.unresolvedWrongCount ?? stats?.wrongCount ?? 0;
  const answeredCoveragePercent = totalQuestionCount > 0
    ? clampPercent(Math.round((answeredQuestionCount / totalQuestionCount) * PERCENT_DENOMINATOR))
    : progressPercent;
  const unresolvedWrongRate = totalQuestionCount > 0
    ? clampPercent(Math.round((unresolvedWrongCount / totalQuestionCount) * PERCENT_DENOMINATOR))
    : 0;
  const chapterItems = categories?.chapters ?? [];
  const weakKnowledgePointItems = stats?.weakKnowledgePoints ?? [];
  const sortedDailyTasks = useMemo(
    () => [...(todayTask?.dailyTasks ?? [])].sort((leftTask, rightTask) => {
      const priorityDiff = TASK_PRIORITY_RANK[leftTask.priority] - TASK_PRIORITY_RANK[rightTask.priority];
      if (priorityDiff !== 0) {
        return priorityDiff;
      }
      return leftTask.id.localeCompare(rightTask.id);
    }),
    [todayTask?.dailyTasks]
  );
  const todayTaskWorkloadPlan = useMemo(() => createDailyTaskWorkloadPlan(sortedDailyTasks), [sortedDailyTasks]);
  const incompleteDailyTasks = sortedDailyTasks.filter((task) => task.status !== 'completed' && task.totalCount > task.completedCount);
  const totalTaskCount = sortedDailyTasks.reduce((sum, task) => sum + task.totalCount, 0);
  const completedTaskCount = sortedDailyTasks.reduce((sum, task) => sum + Math.min(task.completedCount, task.totalCount), 0);
  const todayTaskProgressPercent = totalTaskCount > 0
    ? clampPercent(Math.round((completedTaskCount / totalTaskCount) * PERCENT_DENOMINATOR))
    : 100;
  const todayTaskEstimatedMinutes = todayTaskWorkloadPlan.requiredMinutes;
  const firstRecommendedTask = incompleteDailyTasks[0] ?? null;
  const highFrequencyWrongCount = stats?.highFrequencyWrongCount ?? todayTask?.highFrequencyWrongCount ?? 0;
  const examCount = stats?.examTrend?.length ?? todayTask?.examCount ?? 0;
  const dashboardSignals: DashboardSignalItem[] = [
    {
      key: 'coverage',
      label: '题库覆盖',
      value: totalQuestionCount > 0 ? `${answeredQuestionCount}/${totalQuestionCount}` : answeredQuestionCount,
      ariaLabel: '查看题库覆盖数据',
      description: `${answeredCoveragePercent}% 已完成首轮覆盖`,
      onClick: onOpenStats,
      progressPercent: answeredCoveragePercent,
      accentColor: CHART_COLORS.info,
    },
    {
      key: 'correctRate',
      label: '答题正确率',
      value: `${correctRate}%`,
      ariaLabel: '查看答题正确率数据',
      description: `累计答题 ${stats?.totalAnswered ?? 0} 次`,
      onClick: onOpenStats,
      progressPercent: correctRate,
      accentColor: CHART_COLORS.success,
    },
    {
      key: 'todayExecution',
      label: '今日执行',
      value: `${completedTaskCount}/${totalTaskCount}`,
      ariaLabel: '查看今日执行数据',
      description: `预计剩余 ${todayTaskEstimatedMinutes} 分钟`,
      onClick: onOpenStats,
      progressPercent: todayTaskProgressPercent,
      accentColor: CHART_COLORS.progress,
    },
    {
      key: 'wrongCount',
      label: '待攻克错题',
      value: unresolvedWrongCount,
      ariaLabel: '进入待攻克错题练习',
      description: `占题库 ${unresolvedWrongRate}%`,
      onClick: () => startDashboardPractice('wrong', '待攻克错题'),
      progressPercent: unresolvedWrongRate,
      accentColor: CHART_COLORS.danger,
    },
    {
      key: 'highFrequencyWrongCount',
      label: '高频错题',
      value: highFrequencyWrongCount,
      ariaLabel: '进入高频错题练习',
      description: '优先进入强化队列',
      onClick: () => startDashboardPractice('highFrequencyWrong', '高频错题'),
      progressPercent: clampPercent(highFrequencyWrongCount * DASHBOARD_SIGNAL_HIGH_FREQUENCY_PROGRESS_STEP),
      accentColor: CHART_COLORS.warning,
    },
    {
      key: 'mockExam',
      label: '模拟考试',
      value: examCount,
      ariaLabel: '进入模拟考试',
      description: `今日安排 ${todayTask?.todayExamCount ?? 0} 套`,
      onClick: onStartExam,
      progressPercent: clampPercent(examCount * DASHBOARD_SIGNAL_EXAM_PROGRESS_STEP),
      accentColor: CHART_COLORS.accuracy,
    },
  ];

  useEffect(() => {
    void loadTodayTask();
  }, []);

  async function loadTodayTask() {
    setIsTodayTaskLoading(true);
    try {
      const response = await apiRequest<{ task: TodayStudyTask }>('/api/study-plan/today');
      setTodayTask(response.task);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '加载今日任务失败';
      onError(errorMessage);
    } finally {
      setIsTodayTaskLoading(false);
    }
  }

  async function refreshDashboardAndTask() {
    await Promise.all([onRefresh(), loadTodayTask()]);
  }

  async function startDashboardPractice(mode: PracticeMode, title: string, extra?: Record<string, unknown>) {
    try {
      await onStartPractice(mode, title, extra);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '创建练习失败';
      message.error(errorMessage);
      onError(errorMessage);
    }
  }

  async function startDailyTask(task: DailyTaskItem) {
    try {
      if (task.actionTarget === 'exam') {
        await onStartExam();
        return;
      }
      if (!task.actionMode) {
        message.warning('这个任务暂无可进入的练习');
        return;
      }
      const workloadItem = getDailyTaskWorkloadItem(todayTaskWorkloadPlan, task);
      await onStartPractice(
        task.actionMode,
        getDailyTaskPracticeLaunchTitle(task),
        createDailyTaskActionExtra(task, getDailyTaskStartCount(workloadItem))
      );
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '启动今日任务失败';
      message.error(errorMessage);
      onError(errorMessage);
    }
  }

  async function startFirstRecommendedTask() {
    if (!firstRecommendedTask) {
      message.success('今日任务已完成');
      return;
    }
    await startDailyTask(firstRecommendedTask);
  }

  return (
    <section className="dashboardPage">
      <PageHeader
        title="工作台概览"
        subtitle="按目标、任务、风险和数据闭环安排当天学习"
        action={<IconButton label="刷新" icon={<ReloadOutlined />} onClick={refreshDashboardAndTask} />}
      />
      <Spin spinning={isTodayTaskLoading}>
        <TodayTaskCenter
          task={todayTask}
          dailyTasks={sortedDailyTasks}
          progressPercent={todayTaskProgressPercent}
          completedTaskCount={completedTaskCount}
          totalTaskCount={totalTaskCount}
          estimatedMinutes={todayTaskEstimatedMinutes}
          workloadPlan={todayTaskWorkloadPlan}
          weakKnowledgePointItems={weakKnowledgePointItems}
          onStartToday={() => void startFirstRecommendedTask()}
          onStartPractice={startDashboardPractice}
          onRunTask={(dailyTask) => void startDailyTask(dailyTask)}
        />
      </Spin>
      <Collapse
        className="dashboardReviewCollapse"
        bordered={false}
        items={[{
          key: 'qualityReview',
          label: (
            <DashboardSectionHeader
              eyebrow="数据复盘"
              title="学习质量诊断"
              description="围绕覆盖、正确率、错题和考试趋势，定位下一轮强化重点。"
            />
          ),
          children: (
            <>
              <DashboardSignalGrid items={dashboardSignals} />
              <DashboardCharts stats={stats} categories={categories} />
              <div className="sectionSplit dashboardDrillGrid">
                <div>
                  <h2>按章节练习</h2>
                  <List
                    className="chapterList"
                    dataSource={chapterItems}
                    locale={{ emptyText: '暂无章节数据' }}
                    renderItem={(chapter) => {
                      const action = createDashboardChapterPracticeAction(chapter);
                      const startChapterPractice = () => void startDashboardPractice(action.mode, action.title, action.extra);
                      return (
                        <List.Item
                          className="chapterListItem dashboardDrillItem"
                          role="button"
                          tabIndex={0}
                          aria-label={`练习${chapter.name}`}
                          onClick={startChapterPractice}
                          onKeyDown={(event) => handleDashboardDrillItemKeyDown(event, startChapterPractice)}
                        >
                          <List.Item.Meta title={chapter.name} description={`${chapter.questionCount} 题`} />
                          <div className="dashboardDrillAction">
                            <Tag color="processing">{chapter.correctRate}%</Tag>
                            <AntdButton
                              size="small"
                              icon={<RightOutlined />}
                              onClick={(event) => {
                                event.stopPropagation();
                                startChapterPractice();
                              }}
                            >
                              练习
                            </AntdButton>
                          </div>
                        </List.Item>
                      );
                    }}
                  />
                </div>
                <div>
                  <h2>薄弱点练习</h2>
                  <List
                    className="weakList"
                    dataSource={weakKnowledgePointItems}
                    locale={{ emptyText: '暂无错题记录' }}
                    renderItem={(item) => {
                      const action = createDashboardWeakPointPracticeAction(item);
                      const startWeakPointPractice = () => void startDashboardPractice(action.mode, action.title, action.extra);
                      return (
                        <List.Item
                          className="weakItem dashboardDrillItem"
                          role="button"
                          tabIndex={0}
                          aria-label={`练习${item.knowledgePoint}`}
                          onClick={startWeakPointPractice}
                          onKeyDown={(event) => handleDashboardDrillItemKeyDown(event, startWeakPointPractice)}
                        >
                          <List.Item.Meta title={item.knowledgePoint} />
                          <div className="dashboardDrillAction">
                            <Badge count={`${item.wrongCount}/${item.answered}`} color={CHART_COLORS.accuracy} />
                            <AntdButton
                              size="small"
                              icon={<RightOutlined />}
                              onClick={(event) => {
                                event.stopPropagation();
                                startWeakPointPractice();
                              }}
                            >
                              练习
                            </AntdButton>
                          </div>
                        </List.Item>
                      );
                    }}
                  />
                </div>
              </div>
            </>
          ),
        }]}
      />
    </section>
  );
}

function handleDashboardDrillItemKeyDown(
  event: KeyboardEvent<HTMLElement>,
  onActivate: () => void,
): void {
  if (!DASHBOARD_DRILL_ACTIVATE_KEYS.has(event.key)) {
    return;
  }

  event.preventDefault();
  onActivate();
}

function DashboardSectionHeader({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <div className="dashboardSectionHeader">
      <div>
        <span>{eyebrow}</span>
        <strong>{title}</strong>
        <small>{description}</small>
      </div>
    </div>
  );
}

function DashboardSignalGrid({ items }: { items: DashboardSignalItem[] }) {
  return (
    <MotionList className="dashboardSignalGrid" type="alpha">
      {items.map((item) => (
        <AntdButton
          key={item.key}
          type="text"
          htmlType="button"
          className="dashboardSignalCard"
          aria-label={item.ariaLabel}
          onClick={item.onClick}
        >
          <span className="dashboardSignalCardBody">
            <span className="dashboardSignalLabel">{item.label}</span>
            <strong className="dashboardSignalValue"><MotionValue value={item.value} /></strong>
            <small className="dashboardSignalDescription">{item.description}</small>
            <em className="dashboardSignalTrack">
              <i
                style={{
                  width: `${clampPercent(item.progressPercent)}%`,
                  background: item.accentColor,
                }}
              />
            </em>
          </span>
        </AntdButton>
      ))}
    </MotionList>
  );
}

function TodayTaskCenter({
  task,
  dailyTasks,
  progressPercent,
  completedTaskCount,
  totalTaskCount,
  estimatedMinutes,
  workloadPlan,
  weakKnowledgePointItems,
  onStartToday,
  onStartPractice,
  onRunTask,
}: {
  task: TodayStudyTask | null;
  dailyTasks: DailyTaskItem[];
  progressPercent: number;
  completedTaskCount: number;
  totalTaskCount: number;
  estimatedMinutes: number;
  workloadPlan: DailyTaskWorkloadPlan;
  weakKnowledgePointItems: StatsOverview['weakKnowledgePoints'];
  onStartToday: () => void;
  onStartPractice: (mode: PracticeMode, title: string, extra?: Record<string, unknown>) => Promise<void>;
  onRunTask: (task: DailyTaskItem) => void;
}) {
  const primaryWeakPoint = weakKnowledgePointItems[0] ?? null;
  const pendingTaskCount = dailyTasks.filter((dailyTask) => dailyTask.status !== 'completed' && dailyTask.totalCount > dailyTask.completedCount).length;
  const highPriorityTaskCount = dailyTasks.filter((dailyTask) => dailyTask.priority === 'high' && dailyTask.status !== 'completed').length;
  const actionableDailyTasks = dailyTasks.filter((dailyTask) => dailyTask.totalCount > 0);
  const zeroCountDailyTasks = dailyTasks.filter((dailyTask) => dailyTask.totalCount <= 0);
  const primaryDailyTask = dailyTasks.find((dailyTask) => dailyTask.status !== 'completed' && dailyTask.totalCount > dailyTask.completedCount) ?? null;
  const remainingDays = Math.max(task?.remainingDays ?? 0, 0);
  const reviewTaskCount = getDailyTaskTotalCount(dailyTasks, 'REVIEW', task?.todayDueCount ?? 0);
  const mockExamTaskCount = getDailyTaskTotalCount(dailyTasks, 'MOCK_EXAM', task?.todayExamCount ?? 0);
  const primaryTaskWorkloadItem = primaryDailyTask ? getDailyTaskWorkloadItem(workloadPlan, primaryDailyTask) : null;
  const primaryActionDescription = createDashboardPrimaryActionDescription(primaryDailyTask, primaryTaskWorkloadItem, estimatedMinutes);
  const primaryActionLabel = createDashboardPrimaryActionLabel(primaryDailyTask, primaryTaskWorkloadItem);
  const commandDescription = task
    ? primaryActionDescription
    : '学习计划同步后生成今日执行队列。';
  const primaryWeakPointTitle = primaryWeakPoint
    ? `知识点风险：${primaryWeakPoint.knowledgePoint}`
    : '暂无高风险知识点';
  const primaryWeakPointDescription = primaryWeakPoint
    ? `累计错误 ${primaryWeakPoint.wrongCount} 次，建议纳入专项强化。`
    : '保持当前任务顺序，先完成今日执行队列。';
  const quickPracticeActions = createDashboardQuickPracticeActions(task, reviewTaskCount);

  return (
    <div className="todayTaskCenter">
      <div className="todayTaskCommandGrid">
        <div className="todayTaskCommandPanel">
          <div className="todayTaskCommandHeader">
            <div className="todayTaskCommandKicker">
              <Tag color={task?.isSprintMode ? 'error' : 'processing'} icon={<CalendarOutlined />}>
                {task?.isSprintMode ? '冲刺期' : '备考中'}
              </Tag>
              <span>{task?.examName ?? '考试计划'}</span>
            </div>
            <strong>今日学习调度</strong>
            <p>{commandDescription}</p>
          </div>
          <div className="todayTaskCommandStats">
            <span>
              <b>{remainingDays}</b>
              <small>距离考试</small>
            </span>
            <span>
              <b>{task?.targetScore ?? 0}</b>
              <small>目标分</small>
            </span>
            <span>
              <b>{pendingTaskCount}</b>
              <small>待处理项目</small>
            </span>
            <span>
              <b>{estimatedMinutes}</b>
              <small>今日必做分钟</small>
            </span>
          </div>
          <div className="todayTaskCommandProgress">
            <div>
              <span>任务进度</span>
              <strong>{completedTaskCount} / {totalTaskCount}</strong>
            </div>
            <Progress percent={progressPercent} strokeColor={CHART_COLORS.progress} />
            <AntdButton type="primary" size="large" icon={<AimOutlined />} onClick={onStartToday}>
              {primaryActionLabel}
            </AntdButton>
          </div>
          <div className="dashboardQuickTaskStrip" aria-label="刷题快捷入口">
            {quickPracticeActions.map((action) => (
              <AntdButton
                key={action.key}
                icon={action.icon}
                onClick={() => void onStartPractice(action.mode, action.title)}
              >
                <span>
                  <b>{action.label}</b>
                  <small>{action.description}</small>
                </span>
              </AntdButton>
            ))}
          </div>
        </div>
        <div className="todayTaskRiskPanel">
          <div className="todayTaskRiskHeader">
            <Tag color={primaryWeakPoint ? 'warning' : 'success'} icon={<WarningOutlined />}>
              风险提示
            </Tag>
            <strong>{primaryWeakPointTitle}</strong>
            <span>{primaryWeakPointDescription}</span>
          </div>
          <div className="todayTaskRiskRows">
            <span>
              <b>{task?.highFrequencyWrongCount ?? 0}</b>
              <small>高频错题</small>
            </span>
            <span>
              <b>{reviewTaskCount}</b>
              <small>到期复习</small>
            </span>
            <span>
              <b>{mockExamTaskCount}</b>
              <small>模拟考试</small>
            </span>
          </div>
          <div className="todayTaskRiskHint">
            <RightOutlined />
            <span>{primaryWeakPoint ? '已作为薄弱知识点筛选条件，完成主行动后再进入专项训练。' : '当前先完成主行动，系统会按错题和到期复习更新风险。'}</span>
          </div>
        </div>
      </div>
      <div className="todayTaskQueueHeader">
        <div>
          <span>今日执行队列</span>
          <strong>按优先级处理任务</strong>
        </div>
        <Tag color={highPriorityTaskCount > 0 ? 'error' : 'default'}>
          {highPriorityTaskCount > 0 ? `${highPriorityTaskCount} 项高优先级` : `${pendingTaskCount} 项待处理`}
        </Tag>
      </div>
      <MotionList className="todayTaskGrid" type="alpha">
        {dailyTasks.length === 0 && (
          <div className="todayTaskEmpty">暂无今日任务</div>
        )}
        {actionableDailyTasks.map((dailyTask) => {
          const workloadItem = getDailyTaskWorkloadItem(workloadPlan, dailyTask);
          const actionView = createDashboardDailyTaskActionView(dailyTask);
          const isTaskActionDisabled = actionView.disabled || workloadItem.remainingCount <= 0;
          return (
            <div key={dailyTask.id} className={`todayTaskCard ${dailyTask.priority} ${dailyTask.status}`}>
              <div className="todayTaskCardHeader">
                <Tag color={getTaskPriorityColor(dailyTask.priority)}>{getTaskPriorityLabel(dailyTask.priority)}</Tag>
                <Tag>{TASK_TYPE_LABELS[dailyTask.taskType]}</Tag>
              </div>
              <div className="todayTaskCardMain">
                {getTaskIcon(dailyTask)}
                <div>
                  <strong>{dailyTask.title}</strong>
                  <span>今日必做 {workloadItem.requiredCount} 题 / {workloadItem.requiredMinutes} 分钟</span>
                  <small>总待处理 {workloadItem.remainingCount} 题，已完成 {dailyTask.completedCount}/{dailyTask.totalCount}</small>
                </div>
              </div>
              <Progress
                percent={getDailyTaskRemainingPercent(dailyTask)}
                size="small"
                strokeColor={getTaskProgressColor(dailyTask)}
              />
              <div className="todayTaskCardFooter">
                <span>{createDashboardWorkloadDescription(dailyTask, workloadItem)}</span>
                <AntdButton
                  size="small"
                  disabled={isTaskActionDisabled}
                  type={dailyTask.id === primaryDailyTask?.id && !isTaskActionDisabled ? 'primary' : 'default'}
                  onClick={() => onRunTask(dailyTask)}
                >
                  {actionView.label}
                </AntdButton>
              </div>
            </div>
          );
        })}
        {zeroCountDailyTasks.map((dailyTask) => (
          <div key={dailyTask.id} className="todayTaskZeroState">
            <div>
              <Tag>{TASK_TYPE_LABELS[dailyTask.taskType]}</Tag>
              <strong>{dailyTask.title}</strong>
              <span>{createZeroTaskReason(dailyTask)}</span>
            </div>
          </div>
        ))}
      </MotionList>
    </div>
  );
}

function createDashboardQuickPracticeActions(task: TodayStudyTask | null, reviewTaskCount: number): DashboardQuickPracticeAction[] {
  const highFrequencyWrongCount = task?.highFrequencyWrongCount ?? 0;
  return [
    {
      key: 'sequential',
      label: '进入刷题',
      description: '顺序练习',
      icon: <AimOutlined />,
      mode: 'sequential',
      title: '顺序刷题',
    },
    {
      key: 'new',
      label: '新题',
      description: '补齐覆盖',
      icon: <CheckCircleOutlined />,
      mode: 'unattempted',
      title: '未做题练习',
    },
    {
      key: 'wrong',
      label: '错题',
      description: highFrequencyWrongCount > 0 ? `${highFrequencyWrongCount} 高频` : '专项重刷',
      icon: <WarningOutlined />,
      mode: 'wrong',
      title: '错题重刷',
    },
    {
      key: 'review',
      label: '复习',
      description: reviewTaskCount > 0 ? `${reviewTaskCount} 到期` : '防遗忘',
      icon: <ClockCircleOutlined />,
      mode: 'reviewDue',
      title: '今日待复习',
    },
  ];
}

function createDashboardPrimaryActionLabel(task: DailyTaskItem | null, workloadItem: DailyTaskWorkloadItem | null): string {
  if (!task) {
    return '今日已完成';
  }
  const requiredCount = workloadItem?.requiredCount ?? Math.max(0, task.totalCount - task.completedCount);
  const requiredMinutes = workloadItem?.requiredMinutes ?? task.estimatedMinutes;
  const actionVerb = task.completedCount > 0 || task.status === 'in_progress' ? '继续' : '开始';
  return `${actionVerb}${task.title || TASK_TYPE_LABELS[task.taskType]}（${requiredCount}题 / ${requiredMinutes}分钟）`;
}

function createDashboardPrimaryActionDescription(task: DailyTaskItem | null, workloadItem: DailyTaskWorkloadItem | null, estimatedMinutes: number): string {
  if (!task) {
    return '今日执行队列已完成，可进入数据复盘查看下一轮建议。';
  }
  const requiredCount = workloadItem?.requiredCount ?? Math.max(0, task.totalCount - task.completedCount);
  const requiredMinutes = workloadItem?.requiredMinutes ?? estimatedMinutes;
  const remainingCount = workloadItem?.remainingCount ?? task.totalCount;
  return `推荐下一步：${TASK_TYPE_LABELS[task.taskType]} · ${task.title}，先进入今日必做 ${requiredCount} 题，预计 ${requiredMinutes} 分钟；总待处理 ${remainingCount} 题。`;
}

function createZeroTaskReason(task: DailyTaskItem): string {
  if (task.status === 'completed') {
    return '已完成，本项不再进入今日主行动。';
  }
  if (task.status === 'skipped') {
    return '已跳过，可等待计划重新生成。';
  }
  return '当前无可练题目，题库或计划更新后会重新生成。';
}

function getDailyTaskTotalCount(dailyTasks: DailyTaskItem[], taskType: DailyTaskItem['taskType'], fallbackCount: number): number {
  const matchedTaskCount = dailyTasks
    .filter((dailyTask) => dailyTask.taskType === taskType)
    .reduce((sum, dailyTask) => sum + dailyTask.totalCount, 0);
  return matchedTaskCount > 0 ? matchedTaskCount : fallbackCount;
}

function getTaskSystemDescription(task: DailyTaskItem): string {
  if (task.taskType === 'REVIEW') {
    return '处理到期复习，降低遗忘风险。';
  }
  if (task.taskType === 'WRONG_RETRY') {
    return '优先清理未掌握错题。';
  }
  if (task.taskType === 'MOCK_EXAM') {
    return '完成限时测评，校准应试水平。';
  }
  if (task.taskType === 'WEAK_POINT') {
    return '围绕薄弱知识点进行专项强化。';
  }
  if (task.taskType === 'FAVORITE') {
    return '复查收藏题，沉淀高价值题目。';
  }
  return '推进未做题覆盖，补齐首轮进度。';
}

function createDashboardWorkloadDescription(task: DailyTaskItem, workloadItem: DailyTaskWorkloadItem): string {
  const optionalText = workloadItem.optionalCount > 0 ? `可选加练 ${workloadItem.optionalCount} 题` : '无可选加练';
  const deferredText = workloadItem.deferredCount > 0 ? `自动顺延 ${workloadItem.deferredCount} 题` : '无需顺延';
  return `${getTaskSystemDescription(task)} ${optionalText}，${deferredText}。`;
}

function getTaskIcon(task: DailyTaskItem) {
  if (task.taskType === 'REVIEW') {
    return <ClockCircleOutlined className="todayTaskIcon review" />;
  }
  if (task.taskType === 'WRONG_RETRY') {
    return <WarningOutlined className="todayTaskIcon wrong" />;
  }
  if (task.taskType === 'MOCK_EXAM') {
    return <ExperimentOutlined className="todayTaskIcon mock" />;
  }
  if (task.status === 'completed') {
    return <CheckCircleOutlined className="todayTaskIcon done" />;
  }
  return <AimOutlined className="todayTaskIcon new" />;
}

function getTaskPriorityLabel(priority: DailyTaskItem['priority']): string {
  if (priority === 'high') {
    return '高优先级';
  }
  if (priority === 'medium') {
    return '中优先级';
  }
  return '低优先级';
}

function getTaskPriorityColor(priority: DailyTaskItem['priority']): string {
  if (priority === 'high') {
    return 'error';
  }
  if (priority === 'medium') {
    return 'processing';
  }
  return 'default';
}

function getTaskProgressColor(task: DailyTaskItem): string {
  if (task.status === 'completed') {
    return CHART_COLORS.success;
  }
  if (task.priority === 'high') {
    return CHART_COLORS.warning;
  }
  return CHART_COLORS.progress;
}

function DashboardCharts({
  stats,
  categories,
}: {
  stats: StatsOverview | null;
  categories: CategoryResponse | null;
}) {
  const progressPercent = clampPercent(stats?.progressPercent ?? 0);
  const correctRate = clampPercent(stats?.correctRate ?? 0);
  const totalQuestionCount = (categories?.chapters ?? []).reduce((sum, chapter) => sum + chapter.questionCount, 0);
  const totalAnswered = stats?.totalAnswered ?? 0;
  const answeredQuestionCount = stats?.answeredQuestionCount ?? 0;
  const unresolvedWrongCount = stats?.unresolvedWrongCount ?? stats?.wrongCount ?? 0;
  const historicalWrongAnswerCount = stats?.historicalWrongAnswerCount ?? 0;
  const correctAnswerCount = stats?.correctAnswerCount ?? Math.max(totalAnswered - historicalWrongAnswerCount, 0);
  const pendingCount = Math.max(totalQuestionCount - answeredQuestionCount, 0);
  const networkGraphData = createDashboardNetworkGraphData({
    totalQuestionCount,
    answeredQuestionCount,
    progressPercent,
    correctRate,
    unresolvedWrongCount,
    highFrequencyWrongCount: stats?.highFrequencyWrongCount ?? 0,
    examCount: stats?.examTrend?.length ?? 0,
  });
  const chapterChartData = (categories?.chapters ?? [])
    .slice(0, DASHBOARD_CHAPTER_CHART_LIMIT)
    .map((chapter) => ({
      chapter: chapter.name,
      correctRate: clampPercent(chapter.correctRate),
      answered: chapter.answered,
      questionCount: chapter.questionCount,
      answeredText: `${chapter.answered}/${chapter.questionCount}`,
    }));
  const examChartData = (stats?.examTrend ?? [])
    .slice(-DASHBOARD_EXAM_TREND_LIMIT)
    .map((exam) => ({
      exam: `第${exam.examId}次`,
      score: clampPercent(exam.score),
      submittedAt: exam.submittedAt.slice(0, 10),
    }));
  const examTrendRailData = examChartData.map((exam) => ({
    key: exam.exam,
    label: exam.exam,
    percent: exam.score,
    meta: `${exam.score} 分 · ${exam.submittedAt}`,
    ariaLabel: `${exam.exam}考试得分${exam.score}分`,
  }));
  const completedText = stats
    ? `覆盖 ${answeredQuestionCount} 题，今日 ${stats.todayAnswered} 次`
    : '暂无答题数据';
  const accuracyText = stats
    ? `待攻克 ${unresolvedWrongCount} 道，历史错答 ${historicalWrongAnswerCount} 次`
    : '暂无正确率数据';

  return (
    <MotionList className="dashboardCockpitGrid">
      <ProCard key="progress" className="dashboardCockpitCard dashboardLiquidCard" title="学习进度" bordered>
        <div className="dashboardLiquidLayout">
          <Progress
            type="circle"
            percent={progressPercent}
            size={DASHBOARD_PROGRESS_RING_SIZE}
            strokeColor={CHART_COLORS.progress}
            trailColor="#e8eef3"
            format={() => ''}
          />
          <div className="dashboardChartCopy">
            <span>{ANSWER_MIX_TOTAL_LABEL}</span>
            <strong><MotionValue value={`${progressPercent}%`} /></strong>
            <span>{completedText}</span>
          </div>
        </div>
      </ProCard>
      <ProCard key="accuracy" className="dashboardCockpitCard dashboardRingCard" title="答题正确率" bordered>
        <div className="dashboardRingWrap">
          <Progress
            type="circle"
            percent={correctRate}
            size={DASHBOARD_PROGRESS_RING_SIZE}
            strokeColor={CHART_COLORS.success}
            trailColor="#e8eef3"
            format={() => ''}
          />
          <div className="dashboardRingCenter">
            <strong><MotionValue value={`${correctRate}%`} /></strong>
            <span>正确率</span>
          </div>
        </div>
        <div className="dashboardChartCopy compact">
          <span>{accuracyText}</span>
        </div>
      </ProCard>
      <ProCard key="network" className="dashboardCockpitCard dashboardNetworkCard" title="学习关系网络" bordered>
        <div className="dashboardNetworkGraph">
          <DashboardNetworkMap data={networkGraphData} />
        </div>
        <div className="dashboardNetworkLegend">
          <span><em style={{ background: CHART_COLORS.progress }} />题库</span>
          <span><em style={{ background: CHART_COLORS.info }} />进度</span>
          <span><em style={{ background: CHART_COLORS.warning }} />复习</span>
          <span><em style={{ background: CHART_COLORS.success }} />考试</span>
        </div>
      </ProCard>
      <ProCard key="chapters" className="dashboardCockpitCard dashboardChapterCard" title="章节正确率" bordered>
        {chapterChartData.length === 0 && <span className="emptyText">暂无章节数据</span>}
        {chapterChartData.length > 0 && (
          <ChapterAccuracyChart data={chapterChartData} />
        )}
      </ProCard>
      <ProCard key="exams" className="dashboardCockpitCard dashboardExamCard" title="考试趋势" bordered>
        {examChartData.length === 0 && (
          <div className="dashboardEmptyExam">
            <strong>暂无考试记录</strong>
            <span>完成模拟考试后会生成分数趋势</span>
          </div>
        )}
        {examChartData.length > 0 && (
          <ProgressRailList
            ariaLabel="考试趋势"
            className="dashboardExamTrendList"
            data={examTrendRailData}
            emptyText="暂无考试记录"
          />
        )}
      </ProCard>
      <ProCard key="mix" className="dashboardCockpitCard dashboardMixCard" title="答题结构" bordered>
        <div className="dashboardMixList">
          <span>
            <em style={{ background: CHART_COLORS.success }} />
            答对次数 <strong>{correctAnswerCount}</strong>
          </span>
          <span>
            <em style={{ background: CHART_COLORS.danger }} />
            错答次数 <strong>{historicalWrongAnswerCount}</strong>
          </span>
          <span>
            <em style={{ background: CHART_COLORS.stable }} />
            未做题 <strong>{pendingCount}</strong>
          </span>
        </div>
        <div className="dashboardChartCopy compact">
          <span>总题库 {totalQuestionCount || 0} 题</span>
        </div>
      </ProCard>
    </MotionList>
  );
}

function createDashboardNetworkGraphData({
  totalQuestionCount,
  answeredQuestionCount,
  progressPercent,
  correctRate,
  unresolvedWrongCount,
  highFrequencyWrongCount,
  examCount,
}: {
  totalQuestionCount: number;
  answeredQuestionCount: number;
  progressPercent: number;
  correctRate: number;
  unresolvedWrongCount: number;
  highFrequencyWrongCount: number;
  examCount: number;
}): DashboardNetworkGraphData {
  const pendingQuestionCount = Math.max(totalQuestionCount - answeredQuestionCount, 0);
  const answeredCoveragePercent = totalQuestionCount > 0
    ? clampPercent(Math.round((answeredQuestionCount / totalQuestionCount) * PERCENT_DENOMINATOR))
    : progressPercent;
  const pendingCoveragePercent = totalQuestionCount > 0
    ? clampPercent(Math.round((pendingQuestionCount / totalQuestionCount) * PERCENT_DENOMINATOR))
    : 0;
  const unresolvedWrongPercent = totalQuestionCount > 0
    ? clampPercent(Math.round((unresolvedWrongCount / totalQuestionCount) * PERCENT_DENOMINATOR))
    : 0;
  const highFrequencyWrongPercent = unresolvedWrongCount > 0
    ? clampPercent(Math.round((highFrequencyWrongCount / unresolvedWrongCount) * PERCENT_DENOMINATOR))
    : 0;
  const examTrendWeightPercent = examCount > 0 ? correctRate : 0;

  return {
    nodes: [
      createDashboardNetworkNode('library', '总题库', totalQuestionCount, CHART_COLORS.progress, DASHBOARD_NETWORK_CORE_SIZE),
      createDashboardNetworkNode('answered', '已覆盖', answeredQuestionCount, CHART_COLORS.info, getDashboardNetworkNodeSize(answeredCoveragePercent)),
      createDashboardNetworkNode('pending', '未做题', pendingQuestionCount, CHART_COLORS.stable, getDashboardNetworkNodeSize(pendingCoveragePercent)),
      createDashboardNetworkNode('accuracy', '正确率', `${correctRate}%`, CHART_COLORS.success, getDashboardNetworkNodeSize(correctRate)),
      createDashboardNetworkNode('wrong', '待攻克', unresolvedWrongCount, CHART_COLORS.danger, getDashboardNetworkNodeSize(unresolvedWrongCount)),
      createDashboardNetworkNode('highFrequency', '高频待攻克', highFrequencyWrongCount, CHART_COLORS.warning, getDashboardNetworkNodeSize(highFrequencyWrongCount)),
      createDashboardNetworkNode('exam', '模拟考试', examCount, CHART_COLORS.stable, getDashboardNetworkNodeSize(examCount * 10)),
    ],
    edges: [
      { source: 'library', target: 'answered', weight: getDashboardNetworkEdgeWeight(answeredCoveragePercent) },
      { source: 'library', target: 'pending', weight: getDashboardNetworkEdgeWeight(pendingCoveragePercent), dashed: pendingQuestionCount > 0 },
      { source: 'answered', target: 'accuracy', weight: getDashboardNetworkEdgeWeight(correctRate) },
      { source: 'answered', target: 'wrong', weight: getDashboardNetworkEdgeWeight(unresolvedWrongPercent), dashed: unresolvedWrongCount > 0 },
      { source: 'wrong', target: 'highFrequency', weight: getDashboardNetworkEdgeWeight(highFrequencyWrongPercent), dashed: highFrequencyWrongCount > 0 },
      { source: 'accuracy', target: 'exam', weight: getDashboardNetworkEdgeWeight(examTrendWeightPercent) },
    ],
  };
}

function DashboardNetworkMap({ data }: { data: DashboardNetworkGraphData }) {
  const nodeById = new Map(data.nodes.map((node) => [node.id, node]));

  return (
    <div className="dashboardNetworkMap" style={{ minHeight: DASHBOARD_NETWORK_HEIGHT }}>
      <svg className="dashboardNetworkEdges" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
        {data.edges.map((edge) => {
          const sourceNode = nodeById.get(edge.source);
          const targetNode = nodeById.get(edge.target);
          if (!sourceNode || !targetNode) {
            return null;
          }
          return (
            <line
              key={`${edge.source}-${edge.target}`}
              x1={sourceNode.x}
              y1={sourceNode.y}
              x2={targetNode.x}
              y2={targetNode.y}
              stroke={DASHBOARD_NETWORK_EDGE_COLOR}
              strokeDasharray={edge.dashed ? '4 4' : undefined}
              strokeLinecap="round"
              strokeOpacity="0.72"
              strokeWidth={edge.weight}
            />
          );
        })}
      </svg>
      {data.nodes.map((node) => (
        <div
          key={node.id}
          className="dashboardNetworkNode"
          style={{
            left: `${node.x}%`,
            top: `${node.y}%`,
            width: DASHBOARD_NETWORK_LABEL_WIDTH,
          }}
        >
          <span
            className="dashboardNetworkNodeBubble"
            style={{
              width: node.size,
              height: node.size,
              background: node.color,
            }}
          >
            <strong>{node.value}</strong>
          </span>
          <span className="dashboardNetworkNodeLabel">{node.label}</span>
        </div>
      ))}
    </div>
  );
}

function createDashboardNetworkNode(
  id: DashboardNetworkNodeId,
  label: string,
  value: string | number,
  color: string,
  size: number,
): DashboardNetworkNode {
  const position = DASHBOARD_NETWORK_NODE_POSITIONS[id];
  return {
    id,
    label,
    value,
    color,
    size,
    ...position,
  };
}

function getDashboardNetworkNodeSize(value: number): number {
  return DASHBOARD_NETWORK_NODE_SIZE + Math.min(DASHBOARD_NETWORK_MAX_SIZE_EXTRA, value * DASHBOARD_NETWORK_SIZE_SCALE);
}

function getDashboardNetworkEdgeWeight(percent: number): number {
  return Math.min(
    DASHBOARD_NETWORK_EDGE_MAX_WEIGHT,
    DASHBOARD_NETWORK_EDGE_MIN_WEIGHT + clampPercent(percent) * DASHBOARD_NETWORK_EDGE_WEIGHT_SCALE,
  );
}
