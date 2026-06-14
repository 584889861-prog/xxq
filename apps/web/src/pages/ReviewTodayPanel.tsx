import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import {
  CalendarOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  ExclamationCircleOutlined,
  FieldTimeOutlined,
  PlayCircleOutlined,
  ReloadOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons';
import { Alert, Button, Empty, List, Segmented, Spin, Tag, Tooltip } from 'antd';
import {
  apiRequest,
  type ReviewStudyMode,
  type ReviewTaskIntensity,
  type TodayReviewPlan,
  type TodayReviewQuestionItem,
  type TodayReviewTaskPack,
} from '../api/client';
import { MetricGrid, type MetricGridItem } from '../components/MetricGrid';
import { PageHeader } from '../components/PageHeader';
import { useAppFeedback } from '../hooks/useAppFeedback';
import { MotionList } from '../motion';
import type { PracticeMode, PracticeRunMode } from '../types';

const REVIEW_MODE_OPTIONS = [
  { label: '答题复习', value: 'answer' },
  { label: '背题复习', value: 'memorize' },
  { label: '混合复习', value: 'mixed' },
] satisfies Array<{ label: string; value: ReviewStudyMode }>;
const REVIEW_INTENSITY_OPTIONS = [
  { label: '标准', value: 'standard' },
  { label: '快速', value: 'quick' },
  { label: '完整', value: 'complete' },
] satisfies Array<{ label: string; value: ReviewTaskIntensity }>;
const REVIEW_PACK_ICON_BY_KEY: Record<TodayReviewTaskPack['key'], ReactNode> = {
  highRisk: <ThunderboltOutlined />,
  overdue: <ExclamationCircleOutlined />,
  dueToday: <CalendarOutlined />,
  masteredCheck: <CheckCircleOutlined />,
};
const REVIEW_STATUS_LABELS: Record<TodayReviewQuestionItem['reviewStatus'], string> = {
  high_risk: '高风险',
  overdue: '逾期',
  due_today: '到期',
  mastered_check: '抽查',
};

export function ReviewTodayPanel({
  onStartPractice,
  onError,
}: {
  onStartPractice: (mode: PracticeMode, title: string, extra?: Record<string, unknown>, runMode?: PracticeRunMode) => Promise<void>;
  onError: (message: string) => void;
}) {
  const { notification } = useAppFeedback();
  const [intensity, setIntensity] = useState<ReviewTaskIntensity>('standard');
  const [mode, setMode] = useState<ReviewStudyMode>('answer');
  const [plan, setPlan] = useState<TodayReviewPlan | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isStarting, setIsStarting] = useState(false);

  const loadReviewPlan = useCallback(async (nextIntensity = intensity, nextMode = mode) => {
    setIsLoading(true);
    try {
      const query = new URLSearchParams({ intensity: nextIntensity, mode: nextMode });
      const response = await apiRequest<{ plan: TodayReviewPlan }>(`/api/study-plan/review-today?${query.toString()}`);
      setPlan(response.plan);
      return response.plan;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '今日复习任务加载失败';
      onError(errorMessage);
      notification.error({ message: '今日复习任务加载失败', description: errorMessage });
      return null;
    } finally {
      setIsLoading(false);
    }
  }, [intensity, mode, notification, onError]);

  useEffect(() => {
    void loadReviewPlan();
  }, [loadReviewPlan]);

  const reviewMetrics = useMemo<MetricGridItem[]>(() => {
    const highRiskCount = getPackSelectedCount(plan, 'highRisk');
    const overdueCount = getPackSelectedCount(plan, 'overdue');
    const dueTodayCount = getPackSelectedCount(plan, 'dueToday');
    const dueTodayTotalCount = getPackTotalCount(plan, 'dueToday');
    const masteredCheckCount = getPackSelectedCount(plan, 'masteredCheck');
    return [
      { key: 'totalReviewCount', label: '总待复习', value: plan?.totalReviewCount ?? 0 },
      { key: 'selectedReviewCount', label: '推荐批次', value: plan?.selectedReviewCount ?? 0 },
      { key: 'estimatedMinutes', label: '本批分钟', value: plan?.estimatedMinutes ?? 0 },
      { key: 'highRisk', label: '高风险', value: highRiskCount },
      { key: 'overdue', label: '逾期', value: overdueCount },
      { key: 'dueToday', label: '今日到期总数', value: dueTodayTotalCount },
      { key: 'dueTodaySelected', label: '本批到期', value: dueTodayCount },
      { key: 'masteredCheck', label: '掌握抽查', value: masteredCheckCount },
    ];
  }, [plan]);

  async function startCurrentReviewPlan() {
    if (!plan) {
      return;
    }
    await startReviewPlan(plan, '今日复习');
  }

  async function startQuickReviewPlan() {
    const quickPlan = plan?.intensity === 'quick' ? plan : await loadReviewPlan('quick', mode);
    if (quickPlan) {
      await startReviewPlan(quickPlan, '快速复习');
    }
  }

  async function startPackReview(pack: TodayReviewTaskPack) {
    if (pack.selectedCount <= 0) {
      return;
    }
    await startPracticeWithAction(pack.actionMode, pack.title, pack.actionExtra, pack.actionRunMode);
  }

  async function startReviewPlan(reviewPlan: TodayReviewPlan, title: string) {
    if (reviewPlan.selectedReviewCount <= 0) {
      return;
    }
    await startPracticeWithAction(
      reviewPlan.recommendedActionMode,
      title,
      reviewPlan.recommendedActionExtra,
      reviewPlan.recommendedActionRunMode
    );
  }

  async function startPracticeWithAction(
    actionMode: PracticeMode,
    title: string,
    actionExtra: Record<string, unknown>,
    actionRunMode: PracticeRunMode,
  ) {
    setIsStarting(true);
    try {
      await onStartPractice(actionMode, title, actionExtra, actionRunMode);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '创建复习任务失败';
      onError(errorMessage);
      notification.error({ message: '创建复习任务失败', description: errorMessage });
    } finally {
      setIsStarting(false);
    }
  }

  return (
    <section>
      <PageHeader
        title="今日复习"
        subtitle={plan ? `距离考试 ${plan.remainingDays} 天 · 目标 ${plan.targetScore} 分` : '按记忆曲线安排复习任务'}
        action={(
          <Tooltip title="刷新">
            <Button icon={<ReloadOutlined />} onClick={() => void loadReviewPlan()} />
          </Tooltip>
        )}
      />
      <Spin spinning={isLoading}>
        <MetricGrid items={reviewMetrics} />
        <div className="reviewTodayTaskPanel">
          <div>
            <span>{plan?.summary ?? '正在生成今日复习计划'}</span>
            <strong>{plan?.selectedReviewCount ?? 0} 道</strong>
            <small>推荐批次预计 {plan?.estimatedMinutes ?? 0} 分钟 · 总待复习 {plan?.totalReviewCount ?? 0} 道</small>
          </div>
          <div className="reviewTodayActions">
            <Button
              type="primary"
              icon={<PlayCircleOutlined />}
              loading={isStarting}
              disabled={!plan || plan.selectedReviewCount <= 0}
              onClick={() => void startCurrentReviewPlan()}
            >
              开始今日复习
            </Button>
            <Button
              icon={<FieldTimeOutlined />}
              loading={isStarting}
              disabled={!plan || plan.quickReviewCount <= 0}
              onClick={() => void startQuickReviewPlan()}
            >
              快速复习 {plan?.quickReviewCount ?? 0} 道
            </Button>
          </div>
        </div>
        <div className="reviewTodayControls">
          <Segmented
            options={REVIEW_MODE_OPTIONS}
            value={mode}
            onChange={(value) => setMode(value as ReviewStudyMode)}
          />
          <Segmented
            options={REVIEW_INTENSITY_OPTIONS}
            value={intensity}
            onChange={(value) => setIntensity(value as ReviewTaskIntensity)}
          />
        </div>
        {plan?.compressionNotice && (
          <Alert className="reviewTodayNotice" type="info" showIcon message={plan.compressionNotice} />
        )}
        {plan && (
          <Alert
            className="reviewTodayNotice"
            type="success"
            showIcon
            message={createReviewScopeNotice(plan)}
          />
        )}
        {plan ? <ReviewPackGrid packs={plan.packs} onStartPack={startPackReview} /> : null}
        <section className="reviewReasonPanel">
          <div className="reviewSectionTitle">
            <ClockCircleOutlined />
            <h2>出现原因</h2>
          </div>
          <List
            className="reviewReasonList"
            dataSource={plan?.topQuestions ?? []}
            locale={{ emptyText: <Empty description="暂无复习题" /> }}
            renderItem={(item) => <ReviewReasonItem item={item} />}
          />
        </section>
      </Spin>
    </section>
  );
}

function ReviewPackGrid({
  packs,
  onStartPack,
}: {
  packs: TodayReviewTaskPack[];
  onStartPack: (pack: TodayReviewTaskPack) => Promise<void>;
}) {
  return (
    <MotionList className="reviewPackGrid" type="bottom">
      {packs.map((pack) => (
        <article key={pack.key} className={`reviewPackCard ${pack.priority}`}>
          <div className="reviewPackCardHeader">
            <span>{REVIEW_PACK_ICON_BY_KEY[pack.key]}</span>
            <div>
              <strong>{pack.title}</strong>
              <small>{pack.description}</small>
            </div>
          </div>
          <div className="reviewPackCardStats">
            <span>本批 {pack.selectedCount} / 总数 {pack.totalCount} 道</span>
            <span>本批 {pack.estimatedMinutes} 分钟</span>
          </div>
          <Button
            size="small"
            type={pack.priority === 'critical' ? 'primary' : 'default'}
            disabled={pack.selectedCount <= 0}
            onClick={() => void onStartPack(pack)}
          >
            开始
          </Button>
        </article>
      ))}
    </MotionList>
  );
}

function ReviewReasonItem({ item }: { item: TodayReviewQuestionItem }) {
  return (
    <List.Item>
      <article className="reviewReasonItem">
        <div className="reviewReasonMain">
          <div className="reviewReasonTitle">
            <Tag color={getReviewStatusColor(item.reviewStatus)}>{REVIEW_STATUS_LABELS[item.reviewStatus]}</Tag>
            <strong>#{item.questionNumber} {item.stemSummary}</strong>
          </div>
          <span>{item.reason}</span>
          <small>{item.chapterName} · {item.knowledgePointName}</small>
        </div>
        <div className="reviewReasonMeta">
          <span>错 {item.totalWrongCount} 次</span>
          <span>{formatReviewDate(item.lastAnsweredAt)}</span>
        </div>
      </article>
    </List.Item>
  );
}

function getPackSelectedCount(plan: TodayReviewPlan | null, packKey: TodayReviewTaskPack['key']): number {
  return plan?.packs.find((pack) => pack.key === packKey)?.selectedCount ?? 0;
}

function getPackTotalCount(plan: TodayReviewPlan | null, packKey: TodayReviewTaskPack['key']): number {
  return plan?.packs.find((pack) => pack.key === packKey)?.totalCount ?? 0;
}

function createReviewScopeNotice(plan: TodayReviewPlan): string {
  const dueTodayPack = plan.packs.find((pack) => pack.key === 'dueToday');
  const dueTodayTotalCount = dueTodayPack?.totalCount ?? 0;
  const dueTodaySelectedCount = dueTodayPack?.selectedCount ?? 0;
  return `今日到期 ${dueTodayTotalCount} 道，本批优先处理 ${dueTodaySelectedCount} 道；推荐批次共 ${plan.selectedReviewCount} 道，剩余待复习会按优先级滚动进入后续批次。`;
}

function getReviewStatusColor(status: TodayReviewQuestionItem['reviewStatus']): string {
  if (status === 'high_risk') {
    return 'red';
  }
  if (status === 'overdue') {
    return 'orange';
  }
  if (status === 'due_today') {
    return 'blue';
  }
  return 'green';
}

function formatReviewDate(value: string | null): string {
  if (!value) {
    return '暂无记录';
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return '时间未知';
  }
  return `${date.getMonth() + 1} 月 ${date.getDate()} 日`;
}
