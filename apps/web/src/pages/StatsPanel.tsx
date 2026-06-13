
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
import type { PracticeMode } from '../types';
import { clampPercent, formatDuration } from '../utils/questionHelpers';

const EMPTY_DAILY_TREND_TEXT = '暂无每日刷题数据';
const EMPTY_EXAM_TREND_TEXT = '暂无考试记录';
const EMPTY_KNOWLEDGE_MASTERY_TEXT = '暂无知识点掌握数据';
const EMPTY_WEAK_KNOWLEDGE_TEXT = '暂无高频错误知识点';
const RANKING_EMPTY_TEXT = '还没有模拟考试排名';
const EMPTY_WEAK_TRAINING_TEXT = '暂无薄弱训练推荐';
const WEAK_TRAINING_MINUTES_PER_QUESTION = 1.2;
const WEAK_TRAINING_PRESET_OPTIONS = [
  { label: '推荐', value: 'recommended' },
  { label: '15分钟', value: '15m' },
  { label: '30分钟', value: '30m' },
  { label: '60分钟', value: '60m' },
] as const;
type WeakTrainingPresetKey = (typeof WEAK_TRAINING_PRESET_OPTIONS)[number]['value'];

interface StatsPanelProps {
  stats: StatsOverview | null;
  categories: CategoryResponse | null;
  onRefresh: () => Promise<void>;
  onStartPractice: (mode: PracticeMode, title: string, extra?: Record<string, unknown>) => Promise<void>;
}

export function StatsPanel({ stats, categories, onRefresh, onStartPractice }: StatsPanelProps) {
  const { notification } = useAppFeedback();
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
        description: '可在数据统计页查看分析内容。',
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
    <section>
      <Spin fullscreen spinning={isAiMistakeLoading} tip="AI 错因分析中" />
      <PageHeader
        title="数据统计"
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
        </div>
        <Button
          type="primary"
          icon={<PlayCircleOutlined />}
          loading={launchingRecommendationKey === (primaryWeakTrainingRecommendation?.key ?? 'sequential')}
          onClick={() => void startPrimaryStatsAction()}
        >
          {primaryWeakTrainingRecommendation ? `开始 ${getWeakTrainingLimit(primaryWeakTrainingRecommendation, weakTrainingPresetMap[primaryWeakTrainingRecommendation.key] ?? 'recommended')} 题` : '开始练习'}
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
            <Line
              data={dailyAnswerTrendData}
              xField="date"
              yField="answered"
              height={260}
              shapeField="smooth"
              style={{ stroke: CHART_COLORS.progress }}
              point={{ sizeField: 4 }}
              tooltip={{
                items: [
                  { field: 'answered', name: '刷题数' },
                  { field: 'correctRate', name: '正确率' },
                ],
              }}
            />
          )}
        </ProCard>
        <ProCard key="examTrend" title="模拟考试成绩趋势" bordered>
          {examTrendData.length === 0 && <span className="emptyText">{EMPTY_EXAM_TREND_TEXT}</span>}
          {examTrendData.length > 0 && (
            <Line
              data={examTrendData}
              xField="exam"
              yField="score"
              height={260}
              shapeField="smooth"
              style={{ stroke: CHART_COLORS.trend }}
              point={{ sizeField: 4 }}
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
          {weakTrainingRecommendations.length > 0 && (
            <div className="weakTrainingGrid">
              {weakTrainingRecommendations.map((recommendation) => (
                <article className="weakTrainingCard" key={recommendation.key}>
                  <div className="weakTrainingCardContent">
                    <Tag color={getWeakTrainingTagColor(recommendation.kind)}>
                      {getWeakTrainingKindLabel(recommendation.kind)}
                    </Tag>
                    <strong>{recommendation.title}</strong>
                    <span>{recommendation.reason}</span>
                    <small>推荐 {recommendation.recommendedCount} 道 · 错 {recommendation.wrongCount} 次 · 已答 {recommendation.answeredCount} 次</small>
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
                    开始 {getWeakTrainingLimit(recommendation, weakTrainingPresetMap[recommendation.key] ?? 'recommended')} 题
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
