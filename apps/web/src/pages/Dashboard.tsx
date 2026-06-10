
import {
  ReloadOutlined,
} from '@ant-design/icons';
import { Badge, List, Tag } from 'antd';
import { Bar, Line, Liquid, Pie } from '@ant-design/charts';
import { ProCard } from '@ant-design/pro-components';
import type { CategoryResponse, StatsOverview } from '../api/client';
import {
  CHART_COLORS,
} from '../appConstants';
import { IconButton } from '../components/IconButton';
import { MetricGrid, type MetricGridItem } from '../components/MetricGrid';
import { PageHeader } from '../components/PageHeader';
import { MotionList, MotionValue } from '../motion';
import { clampPercent } from '../utils/questionHelpers';

const PERCENT_DENOMINATOR = 100;
const ANSWER_MIX_TOTAL_LABEL = '已答题';
const ANSWER_MIX_CORRECT_LABEL = '答对';
const ANSWER_MIX_WRONG_LABEL = '答错';
const ANSWER_MIX_PENDING_LABEL = '待完成';
const DASHBOARD_CHAPTER_CHART_LIMIT = 8;
const DASHBOARD_EXAM_TREND_LIMIT = 8;
const DASHBOARD_LIQUID_HEIGHT = 220;
const DASHBOARD_RING_HEIGHT = 220;
const DASHBOARD_BAR_HEIGHT = 292;
const DASHBOARD_LINE_HEIGHT = 292;

export function Dashboard({
  stats,
  categories,
  onRefresh
}: {
  stats: StatsOverview | null;
  categories: CategoryResponse | null;
  onRefresh: () => Promise<void>;
}) {
  const totalQuestionCount = (categories?.chapters ?? []).reduce((sum, chapter) => sum + chapter.questionCount, 0);
  const progressPercent = clampPercent(stats?.progressPercent ?? 0);
  const correctRate = clampPercent(stats?.correctRate ?? 0);
  const answeredCoveragePercent = totalQuestionCount > 0
    ? clampPercent(Math.round(((stats?.totalAnswered ?? 0) / totalQuestionCount) * PERCENT_DENOMINATOR))
    : progressPercent;
  const wrongRate = (stats?.totalAnswered ?? 0) > 0
    ? clampPercent(Math.round(((stats?.wrongCount ?? 0) / (stats?.totalAnswered ?? 1)) * PERCENT_DENOMINATOR))
    : 0;
  const dashboardMetrics: MetricGridItem[] = [
    {
      key: 'totalAnswered',
      label: '累计答题',
      value: stats?.totalAnswered ?? 0,
      description: totalQuestionCount > 0 ? `覆盖 ${answeredCoveragePercent}% / ${totalQuestionCount} 题` : '等待题库数据',
      progressPercent: answeredCoveragePercent,
      accentColor: CHART_COLORS.info,
    },
    {
      key: 'correctRate',
      label: '正确率',
      value: `${correctRate}%`,
      description: '答题质量指数',
      progressPercent: correctRate,
      accentColor: CHART_COLORS.success,
    },
    {
      key: 'wrongCount',
      label: '错题数',
      value: stats?.wrongCount ?? 0,
      description: `错题占比 ${wrongRate}%`,
      progressPercent: wrongRate,
      accentColor: CHART_COLORS.danger,
    },
    {
      key: 'highFrequencyWrongCount',
      label: '高频错题',
      value: stats?.highFrequencyWrongCount ?? 0,
      description: '优先强化队列',
      progressPercent: clampPercent((stats?.highFrequencyWrongCount ?? 0) * 10),
      accentColor: CHART_COLORS.warning,
    },
    {
      key: 'todayAnswered',
      label: '今日完成',
      value: stats?.todayAnswered ?? 0,
      description: '今日刷题节奏',
      progressPercent: clampPercent((stats?.todayAnswered ?? 0) * 2),
      accentColor: CHART_COLORS.progress,
    },
    {
      key: 'streakDays',
      label: '连续学习',
      value: `${stats?.streakDays ?? 0}天`,
      description: '连续学习天数',
      progressPercent: clampPercent((stats?.streakDays ?? 0) * 8),
      accentColor: CHART_COLORS.accuracy,
    },
    {
      key: 'progressPercent',
      label: '学习进度',
      value: `${progressPercent}%`,
      description: '总题库完成率',
      progressPercent,
      accentColor: CHART_COLORS.progress,
    },
  ];
  const chapterItems = categories?.chapters ?? [];
  const weakKnowledgePointItems = stats?.weakKnowledgePoints ?? [];

  return (
    <section>
      <PageHeader title="学习工作台" action={<IconButton label="刷新" icon={<ReloadOutlined />} onClick={onRefresh} />} />
      <MetricGrid items={dashboardMetrics} />
      <DashboardCharts stats={stats} categories={categories} />
      <div className="sectionSplit">
        <div>
          <h2>章节练习</h2>
          <List
            className="chapterList"
            dataSource={chapterItems}
            locale={{ emptyText: '暂无章节数据' }}
            renderItem={(chapter) => (
              <List.Item className="chapterListItem">
                <List.Item.Meta title={chapter.name} description={`${chapter.questionCount} 题`} />
                <Tag color="processing">{chapter.correctRate}%</Tag>
              </List.Item>
            )}
          />
        </div>
        <div>
          <h2>薄弱知识点</h2>
          <List
            className="weakList"
            dataSource={weakKnowledgePointItems}
            locale={{ emptyText: '暂无错题记录' }}
            renderItem={(item) => (
              <List.Item className="weakItem">
                <List.Item.Meta title={item.knowledgePoint} />
                <Badge count={`${item.wrongCount}/${item.answered}`} color={CHART_COLORS.accuracy} />
              </List.Item>
            )}
          />
        </div>
      </div>
    </section>
  );
}

function DashboardCharts({ stats, categories }: { stats: StatsOverview | null; categories: CategoryResponse | null }) {
  const progressPercent = clampPercent(stats?.progressPercent ?? 0);
  const correctRate = clampPercent(stats?.correctRate ?? 0);
  const totalQuestionCount = (categories?.chapters ?? []).reduce((sum, chapter) => sum + chapter.questionCount, 0);
  const totalAnswered = stats?.totalAnswered ?? 0;
  const wrongCount = stats?.wrongCount ?? 0;
  const correctCount = Math.max(totalAnswered - wrongCount, 0);
  const pendingCount = Math.max(totalQuestionCount - totalAnswered, 0);
  const answerMixData = [
    { type: ANSWER_MIX_CORRECT_LABEL, value: correctCount },
    { type: ANSWER_MIX_WRONG_LABEL, value: wrongCount },
    { type: ANSWER_MIX_PENDING_LABEL, value: pendingCount },
  ].filter((item) => item.value > 0);
  const chapterChartData = (categories?.chapters ?? [])
    .slice(0, DASHBOARD_CHAPTER_CHART_LIMIT)
    .map((chapter) => ({
      chapter: chapter.name,
      correctRate: clampPercent(chapter.correctRate),
      answeredText: `${chapter.answered}/${chapter.questionCount}`,
    }));
  const examChartData = (stats?.examTrend ?? [])
    .slice(-DASHBOARD_EXAM_TREND_LIMIT)
    .map((exam) => ({
      exam: `第${exam.examId}次`,
      score: clampPercent(exam.score),
      submittedAt: exam.submittedAt.slice(0, 10),
    }));
  const completedText = stats
    ? `累计 ${stats.totalAnswered} 题，今日 ${stats.todayAnswered} 题`
    : '暂无答题数据';
  const accuracyText = stats
    ? `错题 ${stats.wrongCount} 道，收藏 ${stats.favoriteCount} 道`
    : '暂无正确率数据';
  const progressRatio = progressPercent / PERCENT_DENOMINATOR;
  const answerMixColors = [CHART_COLORS.success, CHART_COLORS.danger, CHART_COLORS.stable];

  return (
    <MotionList className="dashboardCockpitGrid">
      <ProCard key="progress" className="dashboardCockpitCard dashboardLiquidCard" title="学习进度" bordered>
        <div className="dashboardLiquidLayout">
          <Liquid
            percent={progressRatio}
            height={DASHBOARD_LIQUID_HEIGHT}
            style={{ fill: CHART_COLORS.progress }}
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
          <Pie
            data={answerMixData.length > 0 ? answerMixData : [{ type: ANSWER_MIX_PENDING_LABEL, value: 1 }]}
            angleField="value"
            colorField="type"
            innerRadius={0.72}
            radius={0.9}
            height={DASHBOARD_RING_HEIGHT}
            legend={false}
            label={false}
            scale={{ color: { range: answerMixColors } }}
            tooltip={{ items: [{ field: 'value', name: '题数' }] }}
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
      <ProCard key="chapters" className="dashboardCockpitCard dashboardChapterCard" title="章节正确率" bordered>
        {chapterChartData.length === 0 && <span className="emptyText">暂无章节数据</span>}
        {chapterChartData.length > 0 && (
          <Bar
            data={chapterChartData}
            xField="correctRate"
            yField="chapter"
            height={DASHBOARD_BAR_HEIGHT}
            colorField="chapter"
            scale={{ x: { domain: [0, PERCENT_DENOMINATOR] } }}
            axis={{
              x: { title: false, labelFormatter: (value: number) => `${value}%` },
              y: { title: false, labelAutoHide: false },
            }}
            label={{
              text: (item: { correctRate: number }) => `${item.correctRate}%`,
              position: 'right',
            }}
            tooltip={{
              items: [
                { field: 'correctRate', name: '正确率', valueFormatter: (value: number) => `${value}%` },
                { field: 'answeredText', name: '已答/总题' },
              ],
            }}
          />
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
          <Line
            data={examChartData}
            xField="exam"
            yField="score"
            height={DASHBOARD_LINE_HEIGHT}
            shapeField="smooth"
            scale={{ y: { domain: [0, PERCENT_DENOMINATOR] } }}
            style={{ stroke: CHART_COLORS.info, lineWidth: 3 }}
            point={{ sizeField: 5 }}
            tooltip={{
              items: [
                { field: 'score', name: '分数' },
                { field: 'submittedAt', name: '交卷日期' },
              ],
            }}
          />
        )}
      </ProCard>
      <ProCard key="mix" className="dashboardCockpitCard dashboardMixCard" title="答题结构" bordered>
        <div className="dashboardMixList">
          <span>
            <em style={{ background: CHART_COLORS.success }} />
            答对 <strong>{correctCount}</strong>
          </span>
          <span>
            <em style={{ background: CHART_COLORS.danger }} />
            答错 <strong>{wrongCount}</strong>
          </span>
          <span>
            <em style={{ background: CHART_COLORS.stable }} />
            待完成 <strong>{pendingCount}</strong>
          </span>
        </div>
        <div className="dashboardChartCopy compact">
          <span>总题库 {totalQuestionCount || 0} 题</span>
        </div>
      </ProCard>
    </MotionList>
  );
}
