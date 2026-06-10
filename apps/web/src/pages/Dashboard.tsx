
import {
  AimOutlined,
  BarChartOutlined,
  BookOutlined,
  CalendarOutlined,
  ClockCircleOutlined,
  CloseCircleOutlined,
  EditOutlined,
  FlagOutlined,
  PlayCircleOutlined,
  ReloadOutlined,
  StarOutlined,
} from '@ant-design/icons';
import { Badge, Button as AntdButton, Card, Col, List, Row, Tag } from 'antd';
import { Column, Gauge, Line } from '@ant-design/charts';
import { ProCard } from '@ant-design/pro-components';
import type { CategoryResponse, StatsOverview } from '../api/client';
import {
  CHART_COLORS,
  CHART_PERCENT_MAX,
  DASHBOARD_CHART_ITEM_LIMIT,
  DASHBOARD_GAUGE_SIZE,
  REVIEW_INTERVAL_TEXT,
} from '../appConstants';
import { IconButton } from '../components/IconButton';
import { MetricGrid, type MetricGridItem } from '../components/MetricGrid';
import { PageHeader } from '../components/PageHeader';
import { MotionList, MotionValue } from '../motion';
import type { PracticeMode, PracticeRunMode, ViewName } from '../types';
import { clampPercent } from '../utils/questionHelpers';

const STUDY_MODE_GRID_GUTTER: [number, number] = [14, 14];
const STUDY_MODE_COLUMN_SPAN = {
  xs: 24,
  lg: 8,
} as const;

export function Dashboard({
  stats,
  categories,
  onStartPractice,
  onStartExam,
  onOpenView,
  onRefresh
}: {
  stats: StatsOverview | null;
  categories: CategoryResponse | null;
  onStartPractice: (mode: PracticeMode, title: string, extra?: Record<string, unknown>, runMode?: PracticeRunMode) => Promise<void>;
  onStartExam: () => Promise<void>;
  onOpenView: (viewName: ViewName) => void;
  onRefresh: () => Promise<void>;
}) {
  const dashboardMetrics: MetricGridItem[] = [
    { key: 'totalAnswered', label: '累计答题', value: stats?.totalAnswered ?? 0 },
    { key: 'correctRate', label: '正确率', value: `${stats?.correctRate ?? 0}%` },
    { key: 'wrongCount', label: '错题数', value: stats?.wrongCount ?? 0 },
    { key: 'highFrequencyWrongCount', label: '高频错题', value: stats?.highFrequencyWrongCount ?? 0 },
    { key: 'todayAnswered', label: '今日完成', value: stats?.todayAnswered ?? 0 },
    { key: 'streakDays', label: '连续学习', value: `${stats?.streakDays ?? 0}天` },
    { key: 'progressPercent', label: '学习进度', value: `${stats?.progressPercent ?? 0}%` },
  ];
  const studyModeCards = [
    {
      key: 'review-center',
      title: '今日复习中心',
      description: `错题 ${stats?.wrongCount ?? 0} 道，今日已刷 ${stats?.todayAnswered ?? 0} 道`,
      actionLabel: '开始',
      onClick: () => onStartPractice('reviewDue', '今日待复习', { skipMastered: true }),
    },
    {
      key: 'smart-repeat',
      title: '智能组题',
      description: '未掌握、反复错题、高频题优先，自动跳过已掌握题',
      actionLabel: '组题',
      onClick: () => onStartPractice('repeat', '智能强化组题', { skipMastered: true }),
    },
    {
      key: 'ebbinghaus',
      title: '艾宾浩斯复习',
      description: REVIEW_INTERVAL_TEXT,
      actionLabel: '复习',
      onClick: () => onStartPractice('reviewDue', '艾宾浩斯复习'),
    },
  ];
  const chapterItems = categories?.chapters ?? [];
  const weakKnowledgePointItems = stats?.weakKnowledgePoints ?? [];

  return (
    <section>
      <PageHeader title="学习工作台" action={<IconButton label="刷新" icon={<ReloadOutlined />} onClick={onRefresh} />} />
      <MetricGrid items={dashboardMetrics} />
      <DashboardCharts stats={stats} categories={categories} />
      <MotionList className="actionBand" type="alpha">
        <AntdButton key="sequential" type="primary" icon={<PlayCircleOutlined />} onClick={() => onStartPractice('sequential', '顺序刷题')}>
          顺序刷题
        </AntdButton>
        <AntdButton key="random" className="actionSecondary" icon={<ReloadOutlined />} onClick={() => onStartPractice('random', '随机刷题')}>
          随机刷题
        </AntdButton>
        <AntdButton key="wrong" type="primary" icon={<CloseCircleOutlined />} onClick={() => onStartPractice('wrong', '错题本')}>
          错题本
        </AntdButton>
        <AntdButton key="unattempted" className="actionSecondary" icon={<AimOutlined />} onClick={() => onStartPractice('unattempted', '只刷未做题')}>
          未做题
        </AntdButton>
        <AntdButton key="highFrequency" type="primary" icon={<FlagOutlined />} onClick={() => onStartPractice('highFrequency', '高频题练习')}>
          高频题
        </AntdButton>
        <AntdButton key="highFrequencyWrong" type="primary" icon={<CloseCircleOutlined />} onClick={() => onStartPractice('highFrequencyWrong', '高频错题练习')}>
          高频错题
        </AntdButton>
        <AntdButton key="reviewDue" type="primary" icon={<CalendarOutlined />} onClick={() => onStartPractice('reviewDue', '今日待复习')}>
          待复习
        </AntdButton>
        <AntdButton key="memorize" type="primary" icon={<BookOutlined />} onClick={() => onStartPractice('reviewDue', '题目背诵模式', { skipMastered: true }, 'memorize')}>
          背题模式
        </AntdButton>
        <AntdButton key="speed" type="primary" icon={<AimOutlined />} onClick={() => onStartPractice('random', '秒刷模式', { skipMastered: true }, 'speed')}>
          秒刷模式
        </AntdButton>
        <AntdButton key="exam" className="actionSecondary" icon={<ClockCircleOutlined />} onClick={onStartExam}>
          模拟考试
        </AntdButton>
        <AntdButton key="cramPack" type="primary" icon={<StarOutlined />} onClick={() => onStartPractice('cramPack', '考前必背题包', { skipMastered: true })}>
          必背题包
        </AntdButton>
        <AntdButton key="favorite" className="actionSecondary" icon={<StarOutlined />} onClick={() => onStartPractice('favorite', '收藏题')}>
          收藏题
        </AntdButton>
        <AntdButton key="stats" className="actionSecondary" icon={<BarChartOutlined />} onClick={() => onOpenView('stats')}>
          数据统计
        </AntdButton>
        <AntdButton key="bank" className="actionSecondary" icon={<EditOutlined />} onClick={() => onOpenView('bank')}>
          题库管理
        </AntdButton>
        <AntdButton key="plan" className="actionSecondary" icon={<CalendarOutlined />} onClick={() => onOpenView('plan')}>
          学习计划
        </AntdButton>
      </MotionList>
      <Row className="studyModeGrid" gutter={STUDY_MODE_GRID_GUTTER}>
        {studyModeCards.map((item) => (
          <Col key={item.key} {...STUDY_MODE_COLUMN_SPAN}>
            <Card
              className="studyModePanel"
              title={item.title}
              extra={<AntdButton type="primary" onClick={item.onClick}>{item.actionLabel}</AntdButton>}
              bordered
            >
              <span>{item.description}</span>
            </Card>
          </Col>
        ))}
      </Row>
      <div className="sectionSplit">
        <div>
          <h2>章节练习</h2>
          <List
            className="chapterList"
            dataSource={chapterItems}
            locale={{ emptyText: '暂无章节数据' }}
            renderItem={(chapter) => (
              <List.Item
                className="chapterListItem"
                actions={[
                  <AntdButton key="start" type="link" onClick={() => onStartPractice('chapter', chapter.name, { chapter: chapter.name })}>
                    开始
                  </AntdButton>,
                ]}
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
  const chapterChartData = (categories?.chapters ?? [])
    .slice(0, DASHBOARD_CHART_ITEM_LIMIT)
    .map((chapter) => ({
      chapter: chapter.name,
      correctRate: clampPercent(chapter.correctRate),
      answeredText: `${chapter.answered}/${chapter.questionCount}`,
    }));
  const examChartData = (stats?.examTrend ?? [])
    .slice(-DASHBOARD_CHART_ITEM_LIMIT)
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

  return (
    <MotionList className="dashboardChartGridPro">
      <ProCard key="progress" title="学习进度" bordered>
        <div className="dashboardGaugeBody">
          <Gauge
            data={progressPercent / CHART_PERCENT_MAX}
            height={DASHBOARD_GAUGE_SIZE}
            style={{ fill: CHART_COLORS.progress }}
            statistic={{ content: { formatter: () => `${progressPercent}%` } }}
          />
          <div className="dashboardGaugeCopy">
            <strong><MotionValue value={`${progressPercent}%`} /></strong>
            <span>{completedText}</span>
          </div>
        </div>
      </ProCard>
      <ProCard key="accuracy" title="答题正确率" bordered>
        <div className="dashboardGaugeBody">
          <Gauge
            data={correctRate / CHART_PERCENT_MAX}
            height={DASHBOARD_GAUGE_SIZE}
            style={{ fill: CHART_COLORS.accuracy }}
            statistic={{ content: { formatter: () => `${correctRate}%` } }}
          />
          <div className="dashboardGaugeCopy">
            <strong><MotionValue value={`${correctRate}%`} /></strong>
            <span>{accuracyText}</span>
          </div>
        </div>
      </ProCard>
      <ProCard key="chapters" title="章节正确率" bordered>
        {chapterChartData.length === 0 && <span className="emptyText">暂无章节数据</span>}
        {chapterChartData.length > 0 && (
          <Column
            data={chapterChartData}
            xField="chapter"
            yField="correctRate"
            height={180}
            colorField="chapter"
            axis={{
              x: { labelAutoRotate: false, labelAutoHide: true },
              y: { title: false },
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
      <ProCard key="exams" title="考试趋势" bordered>
        {examChartData.length === 0 && <span className="emptyText">暂无考试记录</span>}
        {examChartData.length > 0 && (
          <Line
            data={examChartData}
            xField="exam"
            yField="score"
            height={180}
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
  );
}
