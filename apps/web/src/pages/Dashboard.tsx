
import type { KeyboardEvent } from 'react';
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
import { useAppFeedback } from '../hooks/useAppFeedback';
import { MotionList, MotionValue } from '../motion';
import type { PracticeMode } from '../types';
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
const DASHBOARD_NETWORK_LABEL_WIDTH = 104;
const DASHBOARD_NETWORK_CORE_SIZE = 54;
const DASHBOARD_NETWORK_NODE_SIZE = 36;
const DASHBOARD_NETWORK_SIZE_SCALE = 0.16;
const DASHBOARD_NETWORK_MAX_SIZE_EXTRA = 20;
const DASHBOARD_NETWORK_EDGE_MIN_WEIGHT = 1.1;
const DASHBOARD_NETWORK_EDGE_MAX_WEIGHT = 3.2;
const DASHBOARD_NETWORK_EDGE_WEIGHT_SCALE = 0.026;
const DASHBOARD_NETWORK_EDGE_COLOR = '#b8c5d2';
const DASHBOARD_NETWORK_NODE_POSITIONS: Record<DashboardNetworkNodeId, { x: number; y: number }> = {
  library: { x: 50, y: 50 },
  answered: { x: 24, y: 30 },
  pending: { x: 24, y: 72 },
  accuracy: { x: 76, y: 30 },
  wrong: { x: 76, y: 72 },
  highFrequency: { x: 52, y: 84 },
  exam: { x: 52, y: 18 },
};
const DASHBOARD_ACTIVATE_KEYS = new Set(['Enter', ' ']);
const ANSWER_MIX_COLOR_MAP: Record<string, string> = {
  [ANSWER_MIX_CORRECT_LABEL]: CHART_COLORS.success,
  [ANSWER_MIX_WRONG_LABEL]: CHART_COLORS.danger,
  [ANSWER_MIX_PENDING_LABEL]: CHART_COLORS.stable,
  [ANSWER_MIX_EMPTY_LABEL]: CHART_COLORS.stable,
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

export function Dashboard({
  stats,
  categories,
  onError,
  onOpenStats,
  onRefresh,
  onStartPractice,
}: {
  stats: StatsOverview | null;
  categories: CategoryResponse | null;
  onError: (message: string) => void;
  onOpenStats: () => void;
  onRefresh: () => Promise<void>;
  onStartPractice: (mode: PracticeMode, title: string, extra?: Record<string, unknown>) => Promise<void>;
}) {
  const { message } = useAppFeedback();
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
      ariaLabel: '查看累计答题数据',
      description: totalQuestionCount > 0 ? `覆盖 ${answeredQuestionCount}/${totalQuestionCount} 题` : '等待题库数据',
      onClick: onOpenStats,
      progressPercent: answeredCoveragePercent,
      accentColor: CHART_COLORS.info,
    },
    {
      key: 'correctRate',
      label: '正确率',
      value: `${correctRate}%`,
      ariaLabel: '查看正确率数据',
      description: '答题质量指数',
      onClick: onOpenStats,
      progressPercent: correctRate,
      accentColor: CHART_COLORS.success,
    },
    {
      key: 'wrongCount',
      label: '待攻克错题',
      value: unresolvedWrongCount,
      ariaLabel: '进入待攻克错题练习',
      description: `答对后移出，占题库 ${unresolvedWrongRate}%`,
      onClick: () => startDashboardPractice('wrong', '待攻克错题'),
      progressPercent: unresolvedWrongRate,
      accentColor: CHART_COLORS.danger,
    },
    {
      key: 'highFrequencyWrongCount',
      label: '高频待攻克',
      value: stats?.highFrequencyWrongCount ?? 0,
      ariaLabel: '进入高频待攻克练习',
      description: '优先强化队列',
      onClick: () => startDashboardPractice('highFrequencyWrong', '高频待攻克'),
      progressPercent: clampPercent((stats?.highFrequencyWrongCount ?? 0) * 10),
      accentColor: CHART_COLORS.warning,
    },
    {
      key: 'todayAnswered',
      label: '今日完成',
      value: stats?.todayAnswered ?? 0,
      ariaLabel: '查看今日完成数据',
      description: '今日刷题节奏',
      onClick: onOpenStats,
      progressPercent: clampPercent((stats?.todayAnswered ?? 0) * 2),
      accentColor: CHART_COLORS.progress,
    },
    {
      key: 'streakDays',
      label: '连续学习',
      value: `${stats?.streakDays ?? 0}天`,
      ariaLabel: '查看连续学习数据',
      description: '连续学习天数',
      onClick: onOpenStats,
      progressPercent: clampPercent((stats?.streakDays ?? 0) * 8),
      accentColor: CHART_COLORS.accuracy,
    },
    {
      key: 'progressPercent',
      label: '学习进度',
      value: `${progressPercent}%`,
      ariaLabel: '进入未做题练习',
      description: '总题库完成率',
      onClick: () => startDashboardPractice('unattempted', '未做题推进'),
      progressPercent,
      accentColor: CHART_COLORS.progress,
    },
  ];
  const chapterItems = categories?.chapters ?? [];
  const weakKnowledgePointItems = stats?.weakKnowledgePoints ?? [];

  async function startDashboardPractice(mode: PracticeMode, title: string, extra?: Record<string, unknown>) {
    try {
      await onStartPractice(mode, title, extra);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '创建练习失败';
      message.error(errorMessage);
      onError(errorMessage);
    }
  }

  function startChapterPractice(chapterName: string): void {
    void startDashboardPractice('chapter', `${chapterName}章节练习`, { chapter: chapterName });
  }

  function startKnowledgePractice(knowledgePoint: string): void {
    void startDashboardPractice('knowledge', `${knowledgePoint}知识点练习`, { knowledgePoint });
  }

  function handleDashboardItemKeyDown(event: KeyboardEvent<HTMLElement>, onActivate: () => void): void {
    if (!DASHBOARD_ACTIVATE_KEYS.has(event.key)) {
      return;
    }

    event.preventDefault();
    onActivate();
  }

  return (
    <section>
      <PageHeader title="学习工作台" action={<IconButton label="刷新" icon={<ReloadOutlined />} onClick={onRefresh} />} />
      <MetricGrid items={dashboardMetrics} />
      <DashboardCharts stats={stats} categories={categories} onChapterPractice={startChapterPractice} />
      <div className="sectionSplit">
        <div>
          <h2>章节练习</h2>
          <List
            className="chapterList"
            dataSource={chapterItems}
            locale={{ emptyText: '暂无章节数据' }}
            renderItem={(chapter) => (
              <List.Item
                className="chapterListItem interactiveListItem"
                role="button"
                tabIndex={0}
                aria-label={`进入${chapter.name}章节练习`}
                onClick={() => startChapterPractice(chapter.name)}
                onKeyDown={(event) => handleDashboardItemKeyDown(event, () => startChapterPractice(chapter.name))}
              >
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
              <List.Item
                className="weakItem interactiveListItem"
                role="button"
                tabIndex={0}
                aria-label={`进入${item.knowledgePoint}知识点练习`}
                onClick={() => startKnowledgePractice(item.knowledgePoint)}
                onKeyDown={(event) => handleDashboardItemKeyDown(event, () => startKnowledgePractice(item.knowledgePoint))}
              >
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

function DashboardCharts({
  stats,
  categories,
  onChapterPractice,
}: {
  stats: StatsOverview | null;
  categories: CategoryResponse | null;
  onChapterPractice: (chapterName: string) => void;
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
          <ChapterAccuracyChart data={chapterChartData} onChapterClick={(chapter) => onChapterPractice(chapter.chapter)} />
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
