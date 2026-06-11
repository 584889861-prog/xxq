
import {
  ReloadOutlined,
} from '@ant-design/icons';
import { Badge, List, Tag } from 'antd';
import { Line, Liquid, Pie } from '@ant-design/charts';
import { ProCard } from '@ant-design/pro-components';
import type { CategoryResponse, StatsOverview } from '../api/client';
import {
  CHART_COLORS,
} from '../appConstants';
import { ChapterAccuracyChart } from '../components/ChapterAccuracyChart';
import { IconButton } from '../components/IconButton';
import { MetricGrid, type MetricGridItem } from '../components/MetricGrid';
import { PageHeader } from '../components/PageHeader';
import { MotionList, MotionValue } from '../motion';
import { clampPercent } from '../utils/questionHelpers';

const PERCENT_DENOMINATOR = 100;
const ANSWER_MIX_TOTAL_LABEL = '题库覆盖';
const ANSWER_MIX_CORRECT_LABEL = '历史答对';
const ANSWER_MIX_WRONG_LABEL = '历史错答';
const ANSWER_MIX_PENDING_LABEL = '未做题';
const ANSWER_MIX_EMPTY_LABEL = '暂无记录';
const DASHBOARD_CHAPTER_CHART_LIMIT = 8;
const DASHBOARD_EXAM_TREND_LIMIT = 8;
const DASHBOARD_LIQUID_HEIGHT = 188;
const DASHBOARD_RING_HEIGHT = 188;
const DASHBOARD_LINE_HEIGHT = 248;
const DASHBOARD_NETWORK_HEIGHT = 258;
const DASHBOARD_NETWORK_CORE_SIZE = 54;
const DASHBOARD_NETWORK_NODE_SIZE = 36;
const DASHBOARD_NETWORK_SIZE_SCALE = 0.16;
const DASHBOARD_NETWORK_MAX_SIZE_EXTRA = 20;
const DASHBOARD_NETWORK_EDGE_COLOR = '#b8c5d2';
const DASHBOARD_NETWORK_NODE_POSITIONS: Record<DashboardNetworkNodeId, { x: number; y: number }> = {
  library: { x: 50, y: 46 },
  progress: { x: 25, y: 22 },
  accuracy: { x: 75, y: 25 },
  wrong: { x: 26, y: 74 },
  highFrequency: { x: 50, y: 82 },
  favorite: { x: 73, y: 68 },
  exam: { x: 52, y: 18 },
};
const ANSWER_MIX_COLOR_MAP: Record<string, string> = {
  [ANSWER_MIX_CORRECT_LABEL]: CHART_COLORS.success,
  [ANSWER_MIX_WRONG_LABEL]: CHART_COLORS.danger,
  [ANSWER_MIX_PENDING_LABEL]: CHART_COLORS.stable,
  [ANSWER_MIX_EMPTY_LABEL]: CHART_COLORS.stable,
};

type DashboardNetworkNodeId = 'library' | 'progress' | 'accuracy' | 'wrong' | 'highFrequency' | 'favorite' | 'exam';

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
  const answeredQuestionCount = stats?.answeredQuestionCount ?? 0;
  const unresolvedWrongCount = stats?.unresolvedWrongCount ?? stats?.wrongCount ?? 0;
  const answeredCoveragePercent = totalQuestionCount > 0
    ? clampPercent(Math.round((answeredQuestionCount / totalQuestionCount) * PERCENT_DENOMINATOR))
    : progressPercent;
  const unresolvedWrongRate = totalQuestionCount > 0
    ? clampPercent(Math.round((unresolvedWrongCount / totalQuestionCount) * PERCENT_DENOMINATOR))
    : 0;
  const dashboardMetrics: MetricGridItem[] = [
    {
      key: 'totalAnswered',
      label: '累计答题',
      value: stats?.totalAnswered ?? 0,
      description: totalQuestionCount > 0 ? `覆盖 ${answeredQuestionCount}/${totalQuestionCount} 题` : '等待题库数据',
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
      label: '待攻克错题',
      value: unresolvedWrongCount,
      description: `答对后移出，占题库 ${unresolvedWrongRate}%`,
      progressPercent: unresolvedWrongRate,
      accentColor: CHART_COLORS.danger,
    },
    {
      key: 'highFrequencyWrongCount',
      label: '高频待攻克',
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
  const answeredQuestionCount = stats?.answeredQuestionCount ?? 0;
  const unresolvedWrongCount = stats?.unresolvedWrongCount ?? stats?.wrongCount ?? 0;
  const historicalWrongAnswerCount = stats?.historicalWrongAnswerCount ?? 0;
  const correctAnswerCount = stats?.correctAnswerCount ?? Math.max(totalAnswered - historicalWrongAnswerCount, 0);
  const pendingCount = Math.max(totalQuestionCount - answeredQuestionCount, 0);
  const networkGraphData = createDashboardNetworkGraphData({
    totalQuestionCount,
    progressPercent,
    correctRate,
    unresolvedWrongCount,
    highFrequencyWrongCount: stats?.highFrequencyWrongCount ?? 0,
    favoriteCount: stats?.favoriteCount ?? 0,
    examCount: stats?.examTrend?.length ?? 0,
  });
  const answerAttemptMixData = [
    { type: ANSWER_MIX_CORRECT_LABEL, value: correctAnswerCount },
    { type: ANSWER_MIX_WRONG_LABEL, value: historicalWrongAnswerCount },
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
    ? `覆盖 ${answeredQuestionCount} 题，今日 ${stats.todayAnswered} 次`
    : '暂无答题数据';
  const accuracyText = stats
    ? `待攻克 ${unresolvedWrongCount} 道，历史错答 ${historicalWrongAnswerCount} 次`
    : '暂无正确率数据';
  const progressRatio = progressPercent / PERCENT_DENOMINATOR;
  const answerAttemptMixColors = answerAttemptMixData.length > 0
    ? answerAttemptMixData.map((item) => ANSWER_MIX_COLOR_MAP[item.type] ?? CHART_COLORS.stable)
    : [CHART_COLORS.stable];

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
            data={answerAttemptMixData.length > 0 ? answerAttemptMixData : [{ type: ANSWER_MIX_EMPTY_LABEL, value: 1 }]}
            angleField="value"
            colorField="type"
            innerRadius={0.72}
            radius={0.9}
            height={DASHBOARD_RING_HEIGHT}
            legend={false}
            label={false}
            scale={{ color: { range: answerAttemptMixColors } }}
            tooltip={{ items: [{ field: 'value', name: '次数' }] }}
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
  progressPercent,
  correctRate,
  unresolvedWrongCount,
  highFrequencyWrongCount,
  favoriteCount,
  examCount,
}: {
  totalQuestionCount: number;
  progressPercent: number;
  correctRate: number;
  unresolvedWrongCount: number;
  highFrequencyWrongCount: number;
  favoriteCount: number;
  examCount: number;
}): DashboardNetworkGraphData {
  return {
    nodes: [
      createDashboardNetworkNode('library', '总题库', totalQuestionCount, CHART_COLORS.progress, DASHBOARD_NETWORK_CORE_SIZE),
      createDashboardNetworkNode('progress', '顺序进度', `${progressPercent}%`, CHART_COLORS.info, getDashboardNetworkNodeSize(progressPercent)),
      createDashboardNetworkNode('accuracy', '正确率', `${correctRate}%`, CHART_COLORS.success, getDashboardNetworkNodeSize(correctRate)),
      createDashboardNetworkNode('wrong', '待攻克', unresolvedWrongCount, CHART_COLORS.danger, getDashboardNetworkNodeSize(unresolvedWrongCount)),
      createDashboardNetworkNode('highFrequency', '高频题', highFrequencyWrongCount, CHART_COLORS.warning, getDashboardNetworkNodeSize(highFrequencyWrongCount)),
      createDashboardNetworkNode('favorite', '收藏题', favoriteCount, CHART_COLORS.accuracy, getDashboardNetworkNodeSize(favoriteCount)),
      createDashboardNetworkNode('exam', '模拟考试', examCount, CHART_COLORS.stable, getDashboardNetworkNodeSize(examCount * 10)),
    ],
    edges: [
      { source: 'library', target: 'progress', weight: 2 },
      { source: 'progress', target: 'accuracy', weight: 2 },
      { source: 'accuracy', target: 'exam', weight: 1.6 },
      { source: 'wrong', target: 'highFrequency', weight: 1.4, dashed: true },
      { source: 'wrong', target: 'accuracy', weight: 1.2, dashed: true },
      { source: 'favorite', target: 'exam', weight: 1.2 },
      { source: 'highFrequency', target: 'exam', weight: 1.2 },
      { source: 'library', target: 'wrong', weight: 1 },
      { source: 'library', target: 'favorite', weight: 1 },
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
            width: node.size,
            height: node.size,
            background: node.color,
          }}
        >
          <strong>{node.value}</strong>
          <span>{node.label}</span>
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
