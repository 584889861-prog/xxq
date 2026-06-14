
import { useState } from 'react';
import { PlayCircleOutlined, ReloadOutlined, RobotOutlined } from '@ant-design/icons';
import { Button, Segmented, Spin, Tag } from 'antd';
import { Line } from '@ant-design/charts';
import { ProCard } from '@ant-design/pro-components';
import { apiStreamText, type CategoryResponse, type StatsOverview, type WeakTrainingRecommendation } from '../api/client';
import { CHART_COLORS } from '../appConstants';
import { AiResult } from '../components/AiResult';
import { ChapterAccuracyChart } from '../components/ChapterAccuracyChart';
import { IconButton } from '../components/IconButton';
import { MetricGrid, type MetricGridItem } from '../components/MetricGrid';
import { PageHeader } from '../components/PageHeader';
import { ProgressRailList } from '../components/ProgressRailList';
import { useAppFeedback } from '../hooks/useAppFeedback';
import { MotionList } from '../motion';
import { useIsMobile } from '../responsive';
import type { PracticeMode } from '../types';
import { clampPercent, formatDuration } from '../utils/questionHelpers';

const EMPTY_DAILY_TREND_TEXT = '暂无每日刷题数据';
const EMPTY_EXAM_TREND_TEXT = '暂无考试记录';
const EMPTY_KNOWLEDGE_MASTERY_TEXT = '暂无知识点掌握数据';
const EMPTY_WEAK_KNOWLEDGE_TEXT = '暂无高频错误知识点';
const RANKING_EMPTY_TEXT = '还没有模拟考试排名';
const EMPTY_WEAK_TRAINING_TEXT = '暂无薄弱训练推荐';
const WEAK_TRAINING_MINUTES_PER_QUESTION = 1.2;
const WEAK_TRAINING_DIAGNOSTIC_ACTION_TEXT = '完成后复盘错因和高频考点';
const LOW_CORRECT_RATE_WARNING_THRESHOLD = 70;
const MOBILE_CHART_POINT_LIMIT = 6;
const WEAK_TRAINING_PRESET_OPTIONS = [
  { label: '推荐', value: 'recommended' },
  { label: '15分钟', value: '15m' },
  { label: '30分钟', value: '30m' },
  { label: '60分钟', value: '60m' },
] as const;
type WeakTrainingPresetKey = (typeof WEAK_TRAINING_PRESET_OPTIONS)[number]['value'];
interface StatsDiagnosticItem {
  key: string;
  title: string;
  description: string;
}

interface StatsPanelProps {
  stats: StatsOverview | null;
  categories: CategoryResponse | null;
  onRefresh: () => Promise<void>;
  onStartPractice: (mode: PracticeMode, title: string, extra?: Record<string, unknown>) => Promise<void>;
}

export function StatsPanel({ stats, categories, onRefresh, onStartPractice }: StatsPanelProps) {
  const { notification } = useAppFeedback();
  const isMobile = useIsMobile();
  const [aiMistakeContent, setAiMistakeContent] = useState('');
  const [isAiMistakeLoading, setIsAiMistakeLoading] = useState(false);
  const [launchingRecommendationKey, setLaunchingRecommendationKey] = useState('');
  const [weakTrainingPresetMap, setWeakTrainingPresetMap] = useState<Record<string, WeakTrainingPresetKey>>({});
  const dailyAnswerTrendData = (stats?.dailyAnswerTrend ?? []).map((item) => ({
    date: item.date.slice(5),
    answered: item.answered,
    correctRate: item.correctRate,
  }));
  const chapterAccuracyData = (stats?.chapterAccuracy.length ? stats.chapterAccuracy : (categories?.chapters ?? []))
    .map((chapter) => ({
      chapter: 'chapter' in chapter ? chapter.chapter : chapter.name,
      correctRate: clampPercent(chapter.correctRate),
      answered: chapter.answered,
    }));
  const examTrendData = (stats?.examTrend ?? []).map((exam) => ({
    exam: `第${exam.examId}次`,
    score: clampPercent(exam.score),
    rank: exam.rank,
    percentile: exam.percentile,
    elapsedSeconds: formatDuration(exam.elapsedSeconds),
    submittedAt: exam.submittedAt.slice(0, 10),
  }));
  const displayedDailyAnswerTrendData = isMobile
    ? pickEvenlyDistributedItems(dailyAnswerTrendData, MOBILE_CHART_POINT_LIMIT)
    : dailyAnswerTrendData;
  const displayedExamTrendData = isMobile ? examTrendData.slice(-MOBILE_CHART_POINT_LIMIT) : examTrendData;
  const latestDailyAnswerTrend = dailyAnswerTrendData[dailyAnswerTrendData.length - 1];
  const dailyAnswerTotal = dailyAnswerTrendData.reduce((total, item) => total + item.answered, 0);
  const averageDailyCorrectRate = dailyAnswerTrendData.length === 0
    ? 0
    : Math.round(dailyAnswerTrendData.reduce((total, item) => total + item.correctRate, 0) / dailyAnswerTrendData.length);
  const latestExamTrend = examTrendData[examTrendData.length - 1];
  const bestExamScore = examTrendData.length === 0
    ? 0
    : Math.max(...examTrendData.map((item) => item.score));
  const knowledgePointMasteryData = (stats?.knowledgePointMastery ?? []).map((item) => ({
    key: item.knowledgePoint,
    label: item.knowledgePoint,
    percent: clampPercent(item.masteryRate),
    meta: `掌握 ${item.masteredCount}/${item.totalCount} · 正确率 ${item.correctRate}% · 薄弱 ${item.weakCount}`,
  }));
  const weakKnowledgePointData = (stats?.weakKnowledgePoints ?? []).map((item) => ({
    key: item.knowledgePoint,
    label: item.knowledgePoint,
    percent: clampPercent(item.answered > 0 ? Math.round((item.wrongCount / item.answered) * 100) : 0),
    meta: `错 ${item.wrongCount} 次 · 已答 ${item.answered} 次`,
  }));
  const weakTrainingRecommendations = stats?.weakTrainingRecommendations ?? [];
  const primaryWeakTrainingRecommendation = weakTrainingRecommendations[0];
  const alternativeWeakTrainingRecommendations = weakTrainingRecommendations.slice(1);
  const statsDiagnosticItems = createStatsDiagnosticItems(stats, primaryWeakTrainingRecommendation);
  const examRankingSummary = stats?.examRankingSummary;
  const statisticMetrics: MetricGridItem[] = [
    { key: 'totalAnswered', label: '总刷题数', value: stats?.totalAnswered ?? 0 },
    { key: 'correctRate', label: '正确率', value: `${stats?.correctRate ?? 0}%` },
    { key: 'unresolvedWrongCount', label: '错题数量', value: stats?.unresolvedWrongCount ?? stats?.wrongCount ?? 0 },
    { key: 'progressPercent', label: '学习进度', value: `${stats?.progressPercent ?? 0}%` },
    { key: 'highFrequencyWrongCount', label: '高频待攻克', value: stats?.highFrequencyWrongCount ?? 0 },
  ];

  async function analyzeMistakes() {
    setIsAiMistakeLoading(true);
    setAiMistakeContent('');
    try {
      const content = await apiStreamText('/api/ai/mistakes/stream', { method: 'POST' }, setAiMistakeContent);
      setAiMistakeContent(content);
      notification.success({
        message: 'AI 错因分析已生成',
        description: '可在学习数据页查看分析内容。',
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '错因分析失败';
      setAiMistakeContent(errorMessage);
      notification.error({ message: 'AI 错因分析失败', description: errorMessage });
    } finally {
      setIsAiMistakeLoading(false);
    }
  }

  async function startWeakTraining(recommendation: WeakTrainingRecommendation) {
    setLaunchingRecommendationKey(recommendation.key);
    try {
      await onStartPractice(recommendation.actionMode, recommendation.title, {
        ...recommendation.actionExtra,
        limit: getWeakTrainingLimit(recommendation, weakTrainingPresetMap[recommendation.key] ?? 'recommended'),
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '创建薄弱训练失败';
      notification.error({ message: '创建薄弱训练失败', description: errorMessage });
    } finally {
      setLaunchingRecommendationKey('');
    }
  }

  async function startPrimaryStatsAction() {
    if (primaryWeakTrainingRecommendation) {
      await startWeakTraining(primaryWeakTrainingRecommendation);
      return;
    }
    try {
      setLaunchingRecommendationKey('sequential');
      await onStartPractice('sequential', '顺序刷题');
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '创建练习失败';
      notification.error({ message: '创建练习失败', description: errorMessage });
    } finally {
      setLaunchingRecommendationKey('');
    }
  }

  return (
    <section className="statsPanel">
      <Spin fullscreen spinning={isAiMistakeLoading} tip="AI 错因分析中" />
      <PageHeader
        title="学习数据"
        action={<IconButton label="刷新" icon={<ReloadOutlined />} onClick={onRefresh} />}
      />
      <MetricGrid items={statisticMetrics} />
      <div className="statsFocusPanel">
        <div>
          <Tag color={primaryWeakTrainingRecommendation ? getWeakTrainingTagColor(primaryWeakTrainingRecommendation.kind) : 'processing'}>
            {primaryWeakTrainingRecommendation ? getWeakTrainingKindLabel(primaryWeakTrainingRecommendation.kind) : '今日行动'}
          </Tag>
          <strong>{primaryWeakTrainingRecommendation?.title ?? '从顺序刷题继续推进'}</strong>
          <span>{primaryWeakTrainingRecommendation?.reason ?? `今日已刷 ${stats?.todayAnswered ?? 0} 题，连续学习 ${stats?.streakDays ?? 0} 天。`}</span>
          <div className="statsDiagnosisList" aria-label="优先诊断">
            {statsDiagnosticItems.map((item) => (
              <div key={item.key}>
                <strong>{item.title}</strong>
                <span>{item.description}</span>
              </div>
            ))}
          </div>
        </div>
        <Button
          type="primary"
          icon={<PlayCircleOutlined />}
          loading={launchingRecommendationKey === (primaryWeakTrainingRecommendation?.key ?? 'sequential')}
          onClick={() => void startPrimaryStatsAction()}
        >
          {primaryWeakTrainingRecommendation ? `开始主训练 ${getWeakTrainingLimit(primaryWeakTrainingRecommendation, weakTrainingPresetMap[primaryWeakTrainingRecommendation.key] ?? 'recommended')} 题` : '开始练习'}
        </Button>
        <Button icon={<RobotOutlined />} onClick={() => void analyzeMistakes()}>
          AI 错因
        </Button>
      </div>
      <AiResult content={aiMistakeContent} isLoading={isAiMistakeLoading} />
      <MotionList className="statsChartGrid">
        <ProCard key="dailyAnswerTrend" title="每日刷题量" bordered>
          {dailyAnswerTrendData.length === 0 && <span className="emptyText">{EMPTY_DAILY_TREND_TEXT}</span>}
          {dailyAnswerTrendData.length > 0 && (
            <>
              {isMobile && (
                <div className="mobileChartSummary">
                  <span><strong>{latestDailyAnswerTrend?.answered ?? 0}</strong><small>最近一天</small></span>
                  <span><strong>{dailyAnswerTotal}</strong><small>区间合计</small></span>
                  <span><strong>{averageDailyCorrectRate}%</strong><small>平均正确率</small></span>
                </div>
              )}
              <Line
                data={displayedDailyAnswerTrendData}
                xField="date"
                yField="answered"
                height={isMobile ? 220 : 260}
                shapeField="smooth"
                style={{ stroke: CHART_COLORS.progress, lineWidth: isMobile ? 3 : 2 }}
                point={{ sizeField: isMobile ? 5 : 4 }}
                axis={{
                  x: { labelAutoHide: true, labelAutoRotate: false },
                  y: { labelAutoHide: true },
                }}
                tooltip={{
                  items: [
                    { field: 'answered', name: '刷题数' },
                    { field: 'correctRate', name: '正确率' },
                  ],
                }}
              />
            </>
          )}
        </ProCard>
        <ProCard key="examTrend" title="模拟考试成绩趋势" bordered>
          {examTrendData.length === 0 && <span className="emptyText">{EMPTY_EXAM_TREND_TEXT}</span>}
          {examTrendData.length > 0 && (
            <>
              {isMobile && (
                <div className="mobileChartSummary">
                  <span><strong>{latestExamTrend?.score ?? 0}</strong><small>最近分数</small></span>
                  <span><strong>{bestExamScore}</strong><small>历史最高</small></span>
                  <span><strong>{latestExamTrend?.rank ? `第${latestExamTrend.rank}` : '-'}</strong><small>最近排名</small></span>
                </div>
              )}
              <Line
                data={displayedExamTrendData}
                xField="exam"
                yField="score"
                height={isMobile ? 220 : 260}
                shapeField="smooth"
                style={{ stroke: CHART_COLORS.trend, lineWidth: isMobile ? 3 : 2 }}
                point={{ sizeField: isMobile ? 5 : 4 }}
                axis={{
                  x: { labelAutoHide: true, labelAutoRotate: false },
                  y: { labelAutoHide: true },
                }}
                tooltip={{
                  items: [
                    { field: 'score', name: '分数' },
                    { field: 'rank', name: '历史排名' },
                    { field: 'percentile', name: '历史领先' },
                    { field: 'elapsedSeconds', name: '用时' },
                    { field: 'submittedAt', name: '交卷日期' },
                  ],
                }}
              />
            </>
          )}
        </ProCard>
        <ProCard key="chapterAccuracy" title="章节正确率" bordered>
          {chapterAccuracyData.length === 0 && <span className="emptyText">暂无章节数据</span>}
          {chapterAccuracyData.length > 0 && (
            <ChapterAccuracyChart data={chapterAccuracyData} />
          )}
        </ProCard>
        <ProCard key="knowledgePointMastery" title="知识点掌握情况" bordered>
          <ProgressRailList
            ariaLabel="知识点掌握情况"
            data={knowledgePointMasteryData}
            emptyText={EMPTY_KNOWLEDGE_MASTERY_TEXT}
          />
        </ProCard>
        <ProCard key="weakTrainingRecommendations" title="薄弱点训练" bordered>
          {weakTrainingRecommendations.length === 0 && <span className="emptyText">{EMPTY_WEAK_TRAINING_TEXT}</span>}
          {weakTrainingRecommendations.length > 0 && alternativeWeakTrainingRecommendations.length === 0 && (
            <span className="emptyText">主训练已在顶部展示，完成后再生成新的备选训练。</span>
          )}
          {alternativeWeakTrainingRecommendations.length > 0 && (
            <div className="weakTrainingGrid">
              {alternativeWeakTrainingRecommendations.map((recommendation, recommendationIndex) => (
                <article className="weakTrainingCard" key={recommendation.key}>
                  <div className="weakTrainingCardContent">
                    <Tag color="default">备选 {recommendationIndex + 1}</Tag>
                    <Tag color={getWeakTrainingTagColor(recommendation.kind)}>
                      {getWeakTrainingKindLabel(recommendation.kind)}
                    </Tag>
                    <strong>{recommendation.title}</strong>
                    <span>{recommendation.reason}</span>
                    <small>{createAlternativeWeakTrainingPriorityReason(primaryWeakTrainingRecommendation, recommendation)}</small>
                    <small>{createWeakTrainingCountReason(recommendation, weakTrainingPresetMap[recommendation.key] ?? 'recommended')}</small>
                    <Segmented
                      size="small"
                      value={weakTrainingPresetMap[recommendation.key] ?? 'recommended'}
                      options={[...WEAK_TRAINING_PRESET_OPTIONS]}
                      onChange={(value) => setWeakTrainingPresetMap((current) => ({
                        ...current,
                        [recommendation.key]: value as WeakTrainingPresetKey,
                      }))}
                    />
                  </div>
                  <Button
                    type="primary"
                    icon={<PlayCircleOutlined />}
                    loading={launchingRecommendationKey === recommendation.key}
                    onClick={() => void startWeakTraining(recommendation)}
                  >
                    备选练习 {getWeakTrainingLimit(recommendation, weakTrainingPresetMap[recommendation.key] ?? 'recommended')} 题
                  </Button>
                </article>
              ))}
            </div>
          )}
        </ProCard>
        <ProCard key="weakKnowledgePoints" title="高频错误知识点" bordered>
          <ProgressRailList
            ariaLabel="高频错误知识点"
            data={weakKnowledgePointData}
            emptyText={EMPTY_WEAK_KNOWLEDGE_TEXT}
            renderValue={(item) => item.meta?.split(' · ')[0] ?? '0错'}
          />
        </ProCard>
        <ProCard key="examRankingSummary" title="排名统计" bordered>
          {examRankingSummary && examRankingSummary.totalAttempts > 0 ? (
            <div className="rankingSummaryGrid">
              <span><strong>{examRankingSummary.totalAttempts}</strong><small>模拟次数</small></span>
              <span><strong>第{examRankingSummary.latestRank}</strong><small>最近排名</small></span>
              <span><strong>{examRankingSummary.latestPercentile}%</strong><small>历史领先</small></span>
              <span><strong>{examRankingSummary.bestScore}</strong><small>历史最高分</small></span>
              <span><strong>{examRankingSummary.averageScore}</strong><small>平均分</small></span>
            </div>
          ) : (
            <span className="emptyText">{RANKING_EMPTY_TEXT}</span>
          )}
        </ProCard>
      </MotionList>
    </section>
  );
}

function pickEvenlyDistributedItems<TItem>(items: TItem[], limit: number): TItem[] {
  if (items.length <= limit) {
    return items;
  }
  const lastIndex = items.length - 1;
  const selectedIndexes = new Set<number>();
  for (let itemIndex = 0; itemIndex < limit; itemIndex += 1) {
    selectedIndexes.add(Math.round((itemIndex * lastIndex) / (limit - 1)));
  }
  return items.filter((_, itemIndex) => selectedIndexes.has(itemIndex));
}

function getWeakTrainingLimit(recommendation: WeakTrainingRecommendation, presetKey: WeakTrainingPresetKey): number {
  if (presetKey === '15m') {
    return getWeakTrainingQuestionCountByMinutes(15, recommendation.recommendedCount);
  }
  if (presetKey === '30m') {
    return getWeakTrainingQuestionCountByMinutes(30, recommendation.recommendedCount);
  }
  if (presetKey === '60m') {
    return getWeakTrainingQuestionCountByMinutes(60, recommendation.recommendedCount);
  }
  return Math.max(1, recommendation.recommendedCount);
}

function createWeakTrainingCountReason(recommendation: WeakTrainingRecommendation, presetKey: WeakTrainingPresetKey): string {
  const selectedLimit = getWeakTrainingLimit(recommendation, presetKey);
  if (presetKey === 'recommended') {
    return `推荐 ${selectedLimit} 道：按 ${recommendation.target} 的错题 ${recommendation.wrongCount} 次、已答 ${recommendation.answeredCount} 次和当前正确率 ${recommendation.correctRate}% 生成。`;
  }
  const presetMinutes = presetKey === '15m' ? 15 : presetKey === '30m' ? 30 : 60;
  return `${presetMinutes} 分钟约 ${selectedLimit} 道：按每题约 ${WEAK_TRAINING_MINUTES_PER_QUESTION} 分钟估算，可按碎片时间缩放。`;
}

function createAlternativeWeakTrainingPriorityReason(
  primaryRecommendation: WeakTrainingRecommendation | undefined,
  recommendation: WeakTrainingRecommendation,
): string {
  if (!primaryRecommendation) {
    return '当前没有更高优先级主训练，可作为补充训练。';
  }
  return `备选原因：优先级低于 ${primaryRecommendation.target}，适合完成主训练后补强 ${recommendation.target}。`;
}

function createStatsDiagnosticItems(
  stats: StatsOverview | null,
  primaryRecommendation: WeakTrainingRecommendation | undefined,
): StatsDiagnosticItem[] {
  if (!stats) {
    return [{
      key: 'loading',
      title: '等待数据同步',
      description: '统计数据加载后会给出优先处理项。',
    }];
  }

  const diagnostics: StatsDiagnosticItem[] = [];
  if (primaryRecommendation) {
    diagnostics.push({
      key: `weak-${primaryRecommendation.key}`,
      title: `先处理 ${primaryRecommendation.target}`,
      description: createWeakTrainingDiagnosticDescription(primaryRecommendation),
    });
  }
  if (stats.unresolvedWrongCount > 0) {
    diagnostics.push({
      key: 'wrong-review',
      title: '错题仍未闭环',
      description: `当前 ${stats.unresolvedWrongCount} 道错题未解决，优先复盘比继续刷低风险新题收益更高。`,
    });
  }
  if (stats.progressPercent < 100) {
    diagnostics.push({
      key: 'coverage',
      title: '题库覆盖未完成',
      description: `首轮进度 ${stats.progressPercent}%，完成主行动后继续补未做题。`,
    });
  }
  if (stats.correctRate < LOW_CORRECT_RATE_WARNING_THRESHOLD && stats.totalAnswered > 0) {
    diagnostics.push({
      key: 'accuracy',
      title: '正确率偏低',
      description: `累计正确率 ${stats.correctRate}%，建议先做小题量训练并立即看解析。`,
    });
  }

  return diagnostics.slice(0, 3).length > 0
    ? diagnostics.slice(0, 3)
    : [{
      key: 'steady',
      title: '节奏稳定',
      description: `今日已刷 ${stats.todayAnswered} 题，连续学习 ${stats.streakDays} 天，按当前计划推进即可。`,
    }];
}

function createWeakTrainingDiagnosticDescription(recommendation: WeakTrainingRecommendation): string {
  return `优先围绕 ${recommendation.target} 练 ${recommendation.recommendedCount} 题，${WEAK_TRAINING_DIAGNOSTIC_ACTION_TEXT}。`;
}

function getWeakTrainingQuestionCountByMinutes(minutes: number, fallbackCount: number): number {
  const estimatedQuestionCount = Math.round(minutes / WEAK_TRAINING_MINUTES_PER_QUESTION);
  return Math.max(1, Math.min(Math.max(fallbackCount, estimatedQuestionCount), estimatedQuestionCount));
}

function getWeakTrainingKindLabel(kind: WeakTrainingRecommendation['kind']): string {
  if (kind === 'chapter') {
    return '薄弱章节';
  }
  if (kind === 'type') {
    return '薄弱题型';
  }
  if (kind === 'knowledgePoint') {
    return '薄弱知识点';
  }
  return '错题复盘';
}

function getWeakTrainingTagColor(kind: WeakTrainingRecommendation['kind']): string {
  if (kind === 'wrongReview') {
    return 'red';
  }
  if (kind === 'type') {
    return 'geekblue';
  }
  if (kind === 'knowledgePoint') {
    return 'cyan';
  }
  return 'orange';
}
