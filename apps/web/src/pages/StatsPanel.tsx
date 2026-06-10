
import { useState } from 'react';
import { ReloadOutlined, RobotOutlined } from '@ant-design/icons';
import { Spin } from 'antd';
import { Column, Line } from '@ant-design/charts';
import { ProCard } from '@ant-design/pro-components';
import { apiStreamText, type CategoryResponse, type StatsOverview } from '../api/client';
import { CHART_COLORS } from '../appConstants';
import { AiResult } from '../components/AiResult';
import { IconButton } from '../components/IconButton';
import { MetricGrid, type MetricGridItem } from '../components/MetricGrid';
import { PageHeader } from '../components/PageHeader';
import { useAppFeedback } from '../hooks/useAppFeedback';
import { MotionList } from '../motion';
import { clampPercent } from '../utils/questionHelpers';

export function StatsPanel({ stats, categories, onRefresh }: { stats: StatsOverview | null; categories: CategoryResponse | null; onRefresh: () => Promise<void> }) {
  const { notification } = useAppFeedback();
  const [aiMistakeContent, setAiMistakeContent] = useState('');
  const [isAiMistakeLoading, setIsAiMistakeLoading] = useState(false);
  const chapterAccuracyData = (stats?.chapterAccuracy.length ? stats.chapterAccuracy : (categories?.chapters ?? []))
    .map((chapter) => ({
      chapter: 'chapter' in chapter ? chapter.chapter : chapter.name,
      correctRate: clampPercent(chapter.correctRate),
      answered: chapter.answered,
    }));
  const examTrendData = (stats?.examTrend ?? []).map((exam) => ({
    exam: `第${exam.examId}次`,
    score: clampPercent(exam.score),
    submittedAt: exam.submittedAt.slice(0, 10),
  }));
  const statisticMetrics: MetricGridItem[] = [
    { key: 'totalAnswered', label: '累计答题', value: stats?.totalAnswered ?? 0 },
    { key: 'answeredQuestionCount', label: '覆盖题目', value: stats?.answeredQuestionCount ?? 0 },
    { key: 'correctRate', label: '正确率', value: `${stats?.correctRate ?? 0}%` },
    { key: 'historicalWrongAnswerCount', label: '历史错答', value: stats?.historicalWrongAnswerCount ?? 0 },
    { key: 'unresolvedWrongCount', label: '待攻克错题', value: stats?.unresolvedWrongCount ?? stats?.wrongCount ?? 0 },
    { key: 'averageElapsedSeconds', label: '平均用时', value: `${stats?.averageElapsedSeconds ?? 0}s` },
    { key: 'favoriteCount', label: '收藏题', value: stats?.favoriteCount ?? 0 },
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

  return (
    <section>
      <Spin fullscreen spinning={isAiMistakeLoading} tip="AI 错因分析中" />
      <PageHeader
        title="数据统计"
        action={(
          <div className="headerActions">
            <IconButton label="AI 总结错因" icon={<RobotOutlined />} onClick={analyzeMistakes} />
            <IconButton label="刷新" icon={<ReloadOutlined />} onClick={onRefresh} />
          </div>
        )}
      />
      <MetricGrid items={statisticMetrics} />
      <AiResult content={aiMistakeContent} isLoading={isAiMistakeLoading} />
      <MotionList className="statsChartGrid">
        <ProCard key="chapterAccuracy" title="章节正确率" bordered>
          {chapterAccuracyData.length === 0 && <span className="emptyText">暂无章节数据</span>}
          {chapterAccuracyData.length > 0 && (
            <Column
              data={chapterAccuracyData}
              xField="chapter"
              yField="correctRate"
              height={300}
              colorField="chapter"
              axis={{
                x: { labelAutoHide: true },
                y: { title: false },
              }}
              tooltip={{
                items: [
                  { field: 'correctRate', name: '正确率', valueFormatter: (value: number) => `${value}%` },
                  { field: 'answered', name: '已答题数' },
                ],
              }}
            />
          )}
        </ProCard>
        <ProCard key="examTrend" title="考试趋势" bordered>
          {examTrendData.length === 0 && <span className="emptyText">暂无考试记录</span>}
          {examTrendData.length > 0 && (
            <Line
              data={examTrendData}
              xField="exam"
              yField="score"
              height={300}
              shapeField="smooth"
              style={{ stroke: CHART_COLORS.trend }}
              point={{ sizeField: 4 }}
              tooltip={{
                items: [
                  { field: 'score', name: '分数' },
                  { field: 'submittedAt', name: '交卷日期' },
                ],
              }}
            />
          )}
        </ProCard>
      </MotionList>
    </section>
  );
}
