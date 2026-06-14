import { useEffect, useMemo, useState } from 'react';
import {
  CalendarOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  ExclamationCircleOutlined,
  FireOutlined,
  HistoryOutlined,
  ReloadOutlined,
  RetweetOutlined,
} from '@ant-design/icons';
import { Button, Descriptions, Drawer, Empty, List, Segmented, Select, Spin, Tag, Timeline } from 'antd';
import {
  apiRequest,
  type WrongBookCategory,
  type WrongBookQuestionDetail,
  type WrongBookSummary,
  type WrongQuestionCard,
  type WrongReasonType,
  type WrongStatus,
} from '../api/client';
import { CHART_COLORS } from '../appConstants';
import { IconButton } from '../components/IconButton';
import { MetricGrid, type MetricGridItem } from '../components/MetricGrid';
import { PageHeader } from '../components/PageHeader';
import { QuestionViewer } from '../components/QuestionViewer';
import { useAppFeedback } from '../hooks/useAppFeedback';
import { useIsMobile } from '../responsive';
import type { PracticeMode, PracticeRunMode } from '../types';
import { formatDuration } from '../utils/questionHelpers';

const DEFAULT_WRONG_BOOK_CATEGORY: WrongBookCategory = 'all';
const WRONG_BOOK_PAGE_LIMIT = 50;
const WRONG_BOOK_PRIMARY_ACTION_LABEL = '开始错题本练习';
const WRONG_BASIC_MASTERED_CORRECT_STREAK = 2;
const WRONG_MASTERED_CORRECT_STREAK = 3;
const WRONG_HIGH_RISK_THRESHOLD = 3;
const WRONG_REASON_OPTIONS: Array<{ label: string; value: WrongReasonType }> = [
  { label: '不会', value: 'UNKNOWN_KNOWLEDGE' },
  { label: '记混', value: 'MEMORY_CONFUSION' },
  { label: '粗心', value: 'CARELESS' },
  { label: '看漏', value: 'MISREAD_QUESTION' },
  { label: '漏选', value: 'MULTI_SELECT_MISSING' },
  { label: '理解错', value: 'CONCEPT_MISUNDERSTOOD' },
  { label: '时间压力', value: 'TIME_PRESSURE' },
];

const WRONG_STATUS_META: Record<WrongStatus, { label: string; color: string }> = {
  new_wrong: { label: '未复习', color: 'default' },
  repeated_wrong: { label: '反复错', color: 'warning' },
  due_review: { label: '待复习', color: 'processing' },
  basic_mastered: { label: '基本掌握', color: 'success' },
  mastered: { label: '已掌握', color: 'success' },
  high_risk: { label: '高风险', color: 'error' },
};

interface WrongBookPracticeScope {
  mode: PracticeMode;
  title: string;
  sourceLabel: string;
  sessionCount: number;
  description: string;
}

interface WrongBookPanelProps {
  onStartPractice: (mode: PracticeMode, title: string, extra?: Record<string, unknown>, runMode?: PracticeRunMode) => Promise<void>;
  onError: (message: string) => void;
}

export function WrongBookPanel({ onStartPractice, onError }: WrongBookPanelProps) {
  const { message, notification } = useAppFeedback();
  const isMobile = useIsMobile();
  const [summary, setSummary] = useState<WrongBookSummary | null>(null);
  const [wrongQuestions, setWrongQuestions] = useState<WrongQuestionCard[]>([]);
  const [activeCategory, setActiveCategory] = useState<WrongBookCategory>(DEFAULT_WRONG_BOOK_CATEGORY);
  const [selectedDetail, setSelectedDetail] = useState<WrongBookQuestionDetail | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [detailLoadingQuestionId, setDetailLoadingQuestionId] = useState<number | null>(null);
  const [markingReasonType, setMarkingReasonType] = useState<WrongReasonType | null>(null);
  const categoryOptions = useMemo(() => (summary?.categories ?? []).map((category) => ({
    label: `${category.title} ${category.count}`,
    value: category.key,
  })), [summary]);
  const summaryMetrics: MetricGridItem[] = [
    { key: 'todayWrongCount', label: '今日错题', value: summary?.todayWrongCount ?? 0 },
    { key: 'dueReviewCount', label: '待复习', value: summary?.dueReviewCount ?? 0 },
    { key: 'repeatedWrongCount', label: '反复错题', value: summary?.repeatedWrongCount ?? 0 },
    { key: 'highFrequencyWrongCount', label: '高频错题', value: summary?.highFrequencyWrongCount ?? 0 },
    { key: 'masteredCount', label: '已掌握', value: summary?.masteredCount ?? 0 },
    { key: 'totalWrongCount', label: '历史错题', value: summary?.totalWrongCount ?? 0 },
  ];
  const activeCategorySummary = summary?.categories.find((category) => category.key === activeCategory);
  const priorityWrongQuestions = wrongQuestions.slice(0, 2);
  const primaryPracticeScope = createWrongBookPracticeScope(summary);

  useEffect(() => {
    void loadWrongBook(activeCategory);
  }, [activeCategory]);

  async function loadWrongBook(category: WrongBookCategory) {
    setIsLoading(true);
    try {
      const [summaryResponse, questionsResponse] = await Promise.all([
        apiRequest<WrongBookSummary>('/api/wrong-book/summary'),
        apiRequest<{ questions: WrongQuestionCard[] }>(`/api/wrong-book/questions?category=${category}&limit=${WRONG_BOOK_PAGE_LIMIT}`),
      ]);
      setSummary(summaryResponse);
      setWrongQuestions(questionsResponse.questions);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '错题本加载失败';
      onError(errorMessage);
    } finally {
      setIsLoading(false);
    }
  }

  async function startPrimaryWrongPractice() {
    const scopedQuestionIds = wrongQuestions
      .slice(0, primaryPracticeScope.sessionCount)
      .map((question) => question.questionId);
    const practiceExtra = scopedQuestionIds.length > 0
      ? { questionIds: scopedQuestionIds, limit: scopedQuestionIds.length }
      : { limit: primaryPracticeScope.sessionCount };
    await startPractice(primaryPracticeScope.mode, primaryPracticeScope.title, practiceExtra);
  }

  async function startTodayWrongPractice() {
    if (!summary || summary.todayWrongCount <= 0) {
      return;
    }
    setIsLoading(true);
    try {
      const response = await apiRequest<{ questions: WrongQuestionCard[] }>(`/api/wrong-book/questions?category=today&limit=${WRONG_BOOK_PAGE_LIMIT}`);
      const scopedQuestionIds = response.questions.map((question) => question.questionId);
      if (scopedQuestionIds.length === 0) {
        message.info('今日新增错题已被处理或暂无可练题目');
        return;
      }
      await startPractice('wrong', '今日新增错题', {
        questionIds: scopedQuestionIds,
        limit: scopedQuestionIds.length,
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '创建今日错题练习失败';
      notification.error({ message: '创建今日错题练习失败', description: errorMessage });
    } finally {
      setIsLoading(false);
    }
  }

  async function startSingleWrongRetry(card: WrongQuestionCard) {
    await startPractice('wrong', `重做错题 #${card.questionNumber}`, {
      questionId: card.questionId,
      limit: 1,
    });
  }

  async function startPractice(mode: PracticeMode, title: string, extra: Record<string, unknown>) {
    try {
      await onStartPractice(mode, title, extra);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '创建错题练习失败';
      notification.error({ message: '创建错题练习失败', description: errorMessage });
    }
  }

  async function openWrongDetail(card: WrongQuestionCard) {
    setDetailLoadingQuestionId(card.questionId);
    try {
      const response = await apiRequest<{ detail: WrongBookQuestionDetail }>(`/api/wrong-book/questions/${card.questionId}`);
      setSelectedDetail(response.detail);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '错题详情加载失败';
      notification.error({ message: '错题详情加载失败', description: errorMessage });
    } finally {
      setDetailLoadingQuestionId(null);
    }
  }

  async function markWrongReason(reasonType: WrongReasonType) {
    if (!selectedDetail) {
      return;
    }
    const latestWrongAttempt = selectedDetail.attemptHistory.find((attempt) => !attempt.isCorrect);
    setMarkingReasonType(reasonType);
    try {
      await apiRequest(`/api/wrong-book/questions/${selectedDetail.questionId}/reasons`, {
        method: 'POST',
        body: JSON.stringify({
          attemptId: latestWrongAttempt?.attemptId ?? null,
          reasonType,
        }),
      });
      const response = await apiRequest<{ detail: WrongBookQuestionDetail }>(`/api/wrong-book/questions/${selectedDetail.questionId}`);
      setSelectedDetail(response.detail);
      message.success('错因已记录');
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '错因记录失败';
      notification.error({ message: '错因记录失败', description: errorMessage });
    } finally {
      setMarkingReasonType(null);
    }
  }

  return (
    <section>
      <PageHeader
        title="错题本"
        subtitle={createWrongBookSubtitle(summary)}
        action={<IconButton label="刷新" icon={<ReloadOutlined />} onClick={() => loadWrongBook(activeCategory)} />}
      />
      <Spin spinning={isLoading}>
        <MetricGrid items={summaryMetrics} />
        <div className="wrongBookTaskPanel">
          <div>
            <span>{primaryPracticeScope.sourceLabel}</span>
            <strong>{primaryPracticeScope.sessionCount} 道</strong>
            <small>{primaryPracticeScope.description}</small>
          </div>
          <div className="wrongBookPrimaryAction">
            <Button type="primary" icon={<CalendarOutlined />} disabled={primaryPracticeScope.sessionCount === 0} onClick={() => void startPrimaryWrongPractice()}>
              {WRONG_BOOK_PRIMARY_ACTION_LABEL}
            </Button>
            <Button icon={<FireOutlined />} disabled={!summary || summary.todayWrongCount <= 0} onClick={() => void startTodayWrongPractice()}>
              练今日新增错题
            </Button>
            <small>{primaryPracticeScope.sessionCount > 0 ? '主入口按待复习优先；今日新增错题可单独进入练习。' : primaryPracticeScope.description}</small>
          </div>
        </div>
        <div className="wrongBookRulePanel">
          <div>
            <strong>移出待复习规则</strong>
            <span>答对后连续错题压力清零；连续答对 {WRONG_BASIC_MASTERED_CORRECT_STREAK} 次进入基本掌握，连续答对 {WRONG_MASTERED_CORRECT_STREAK} 次且手动/系统掌握为“掌握”时进入已掌握。</span>
          </div>
          <div>
            <strong>风险升级规则</strong>
            <span>累计或连续错题达到 {WRONG_HIGH_RISK_THRESHOLD} 次会进入高风险；反复错题、到期复习和高频错题会优先进入今日复习队列。</span>
          </div>
        </div>

        {priorityWrongQuestions.length > 0 && (
          <div className="wrongBookPriorityPanel">
            <h2>重点错题</h2>
            <div className="wrongBookPriorityGrid">
              {priorityWrongQuestions.map((card) => (
                <WrongQuestionCardView
                  key={card.questionId}
                  card={card}
                  loading={detailLoadingQuestionId === card.questionId}
                  onOpen={() => void openWrongDetail(card)}
                />
              ))}
            </div>
          </div>
        )}

        <div className="wrongBookCategoryPanel">
          {isMobile ? (
            <Select
              aria-label="错题分类筛选"
              className="wrongBookCategorySelect"
              value={activeCategory}
              options={categoryOptions}
              onChange={(value) => setActiveCategory(value as WrongBookCategory)}
            />
          ) : (
            <Segmented
              className="wrongBookCategorySegmented"
              value={activeCategory}
              options={categoryOptions}
              onChange={(value) => setActiveCategory(value as WrongBookCategory)}
            />
          )}
          <div className="wrongBookCategoryMeta">
            <span>{activeCategorySummary?.description}</span>
          </div>
        </div>

        <List
          className="wrongBookList"
          dataSource={wrongQuestions}
          locale={{ emptyText: <Empty description="暂无错题记录" /> }}
          renderItem={(card) => (
            <List.Item>
              <WrongQuestionCardView
                card={card}
                loading={detailLoadingQuestionId === card.questionId}
                onOpen={() => void openWrongDetail(card)}
              />
            </List.Item>
          )}
        />
      </Spin>
      <WrongBookDetailDrawer
        detail={selectedDetail}
        markingReasonType={markingReasonType}
        onClose={() => setSelectedDetail(null)}
        onMarkReason={(reasonType) => void markWrongReason(reasonType)}
        onRetry={(card) => void startSingleWrongRetry(card)}
      />
    </section>
  );
}

function WrongQuestionCardView({
  card,
  loading,
  onOpen,
}: {
  card: WrongQuestionCard;
  loading: boolean;
  onOpen: () => void;
}) {
  const statusMeta = WRONG_STATUS_META[card.wrongStatus];
  return (
    <article className="wrongQuestionCard">
      <div className="wrongQuestionCardMain">
        <div className="wrongQuestionCardTitle">
          <Tag color="processing">{card.questionType}</Tag>
          <strong>{card.stemSummary}</strong>
        </div>
        <span>{card.chapterName} / {card.knowledgePointName}</span>
        <div className="wrongQuestionCardTags">
          <Tag color={statusMeta.color}>{statusMeta.label}</Tag>
          {card.tags.slice(0, 3).map((tag) => <Tag key={tag}>{tag}</Tag>)}
        </div>
      </div>
      <div className="wrongQuestionCardStats">
        <span>错 {card.wrongCount} 次</span>
        <span>连错 {card.continuousWrongCount}</span>
        <span>{formatDateLabel(card.lastWrongAt)}</span>
        <span>{formatNextReviewLabel(card.nextReviewAt)}</span>
      </div>
      <div className="wrongQuestionCardActions">
        <Button size="small" loading={loading} icon={<HistoryOutlined />} onClick={onOpen}>详情</Button>
      </div>
    </article>
  );
}

function WrongBookDetailDrawer({
  detail,
  markingReasonType,
  onClose,
  onMarkReason,
  onRetry,
}: {
  detail: WrongBookQuestionDetail | null;
  markingReasonType: WrongReasonType | null;
  onClose: () => void;
  onMarkReason: (reasonType: WrongReasonType) => void;
  onRetry: (card: WrongQuestionCard) => void;
}) {
  const latestAttempt = detail?.attemptHistory[0];
  return (
    <Drawer
      width={720}
      title={detail ? `错题 #${detail.questionNumber}` : '错题详情'}
      open={Boolean(detail)}
      onClose={onClose}
      extra={detail && <Button type="primary" icon={<RetweetOutlined />} onClick={() => onRetry(detail)}>单题重做</Button>}
    >
      {detail && (
        <div className="wrongBookDetail">
          <QuestionViewer
            question={detail.question}
            selectedAnswers={latestAttempt?.submittedAnswer ?? []}
            answered
            revealAnswer
            revealExplanation
            showAnswerPanel
            answerPanelDefaultActiveKeys={['answer', 'explanation']}
            onSelectedAnswersChange={() => undefined}
          />
          <div className="wrongBookRecommendation">
            <ExclamationCircleOutlined />
            <span>{detail.recommendation}</span>
          </div>
          <div className="wrongBookRulePanel detail">
            <div>
              <strong>当前掌握进度</strong>
              <span>{createWrongRuleProgressText(detail)}</span>
            </div>
          </div>
          <div className="wrongBookMasteryRuleGrid">
            <div>
              <strong>基本掌握</strong>
              <span>连续答对 {WRONG_BASIC_MASTERED_CORRECT_STREAK} 次后进入基本掌握，下一次复习会降低优先级。</span>
            </div>
            <div>
              <strong>移出待复习</strong>
              <span>连续答对 {WRONG_MASTERED_CORRECT_STREAK} 次并达到“掌握”后转为已掌握，不再进入待复习主队列。</span>
            </div>
            <div>
              <strong>高风险</strong>
              <span>连续答错 {WRONG_HIGH_RISK_THRESHOLD} 次会升级为高风险，优先进入今日错题练习。</span>
            </div>
          </div>
          <Descriptions
            size="small"
            column={2}
            items={[
              { key: 'wrongCount', label: '历史错答', children: `${detail.wrongCount} 次` },
              { key: 'continuousWrongCount', label: '连续答错', children: `${detail.continuousWrongCount} 次` },
              { key: 'continuousCorrectCount', label: '连续答对', children: `${detail.continuousCorrectCount} 次` },
              { key: 'nextReviewAt', label: '下次复习', children: formatNextReviewLabel(detail.nextReviewAt) },
            ]}
          />
          <section className="wrongReasonPanel">
            <h3>错因标记</h3>
            <div className="wrongReasonOptions">
              {WRONG_REASON_OPTIONS.map((option) => (
                <Button
                  key={option.value}
                  size="small"
                  loading={markingReasonType === option.value}
                  onClick={() => onMarkReason(option.value)}
                >
                  {option.label}
                </Button>
              ))}
            </div>
            <div className="wrongReasonRecords">
              {detail.reasonRecords.map((record) => (
                <Tag key={record.id} color={record.reasonSource === 'USER_MARKED' ? 'processing' : 'default'}>
                  {getWrongReasonLabel(record.reasonType)} · {record.reasonSource === 'USER_MARKED' ? '手动' : '系统'}
                </Tag>
              ))}
            </div>
          </section>
          <section className="wrongHistoryPanel">
            <h3>错误历史</h3>
            <Timeline
              items={detail.attemptHistory.slice(0, 8).map((attempt) => ({
                color: attempt.isCorrect ? CHART_COLORS.success : CHART_COLORS.danger,
                dot: attempt.isCorrect ? <CheckCircleOutlined /> : <CloseCircleOutlined />,
                children: (
                  <div className="wrongHistoryItem">
                    <strong>{attempt.isCorrect ? '答对' : '答错'} · {formatDateLabel(attempt.createdAt)}</strong>
                    <span>你的答案：{attempt.submittedAnswer.join('、') || '未作答'} · 正确答案：{attempt.correctAnswer.join('、')}</span>
                    <small>{attempt.source === 'exam' ? '模拟考试' : '日常练习'} · 用时 {formatDuration(attempt.durationSeconds)}</small>
                  </div>
                ),
              }))}
            />
          </section>
        </div>
      )}
    </Drawer>
  );
}

function createWrongRuleProgressText(detail: WrongBookQuestionDetail): string {
  if (detail.wrongStatus === 'mastered') {
    return '已达到已掌握标准，保留在已掌握错题中供考前回看。';
  }
  if (detail.wrongStatus === 'basic_mastered') {
    return `已连续答对 ${detail.continuousCorrectCount} 次，再稳定答对 ${Math.max(0, WRONG_MASTERED_CORRECT_STREAK - detail.continuousCorrectCount)} 次可进入已掌握。`;
  }
  if (detail.continuousWrongCount >= WRONG_HIGH_RISK_THRESHOLD) {
    return `已连续答错 ${detail.continuousWrongCount} 次，属于高风险题；下一次答对会先清零连续答错压力。`;
  }
  return `当前连续答对 ${detail.continuousCorrectCount} 次，连续答对 ${WRONG_BASIC_MASTERED_CORRECT_STREAK} 次进入基本掌握，${WRONG_MASTERED_CORRECT_STREAK} 次进入已掌握。`;
}

function createWrongBookSubtitle(summary: WrongBookSummary | null): string {
  if (!summary) {
    return '错题复习任务加载中';
  }
  return `历史错题 ${summary.totalWrongCount} 道；今日新增 ${summary.todayWrongCount} 道可单独练习，主练习优先处理待复习 ${summary.dueReviewCount} 道`;
}

function createWrongBookPracticeScope(summary: WrongBookSummary | null): WrongBookPracticeScope {
  const availableWrongCount = summary
    ? Math.max(
      summary.totalWrongCount,
      summary.dueReviewCount,
      summary.repeatedWrongCount,
      summary.highFrequencyWrongCount,
    )
    : 0;
  if (!summary || availableWrongCount <= 0) {
    return {
      mode: 'wrong',
      title: '错题本练习',
      sourceLabel: '暂无可练错题',
      sessionCount: 0,
      description: '当前没有错题进入练习范围；答错题目或复习计划更新后会自动生成。',
    };
  }

  const hasDueReviewQuestions = summary.dueReviewCount > 0;
  const sourceCount = hasDueReviewQuestions ? summary.dueReviewCount : availableWrongCount;
  const sessionCount = Math.min(sourceCount, WRONG_BOOK_PAGE_LIMIT);
  const sourceLabel = hasDueReviewQuestions ? '本次范围：待复习错题' : '本次范围：全部未解决错题';
  return {
    mode: 'wrong',
    title: hasDueReviewQuestions ? '错题复习：待复习优先' : '错题本练习',
    sourceLabel,
    sessionCount,
    description: `从${hasDueReviewQuestions ? '待复习' : '历史未解决'} ${sourceCount} 道中取前 ${sessionCount} 道；今日新增错题 ${summary.todayWrongCount} 道可用独立入口处理。`,
  };
}

function getWrongReasonLabel(reasonType: WrongReasonType): string {
  return WRONG_REASON_OPTIONS.find((option) => option.value === reasonType)?.label ?? reasonType;
}

function formatDateLabel(value: string | null): string {
  if (!value) {
    return '暂无记录';
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return `${date.getMonth() + 1}月${date.getDate()}日`;
}

function formatNextReviewLabel(value: string | null): string {
  if (!value) {
    return '未安排';
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const reviewDate = new Date(date);
  reviewDate.setHours(0, 0, 0, 0);
  if (reviewDate.getTime() <= today.getTime()) {
    return '今天';
  }
  return `${date.getMonth() + 1}月${date.getDate()}日`;
}
