import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircleOutlined,
  PlayCircleOutlined,
  ReloadOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import { Button, Progress, Space, Spin, Table, Tag, Tooltip, type TableColumnsType } from 'antd';
import { ProCard } from '@ant-design/pro-components';
import type {
  LearningCenterKnowledgePoint,
  LearningCenterResponse,
  LearningCenterTopic,
  LearningKnowledgePointStatus,
} from '@xqq-study/shared';
import { apiRequest } from '../api/client';
import { EmptyPanel } from '../components/EmptyPanel';
import { IconButton } from '../components/IconButton';
import { MetricGrid, type MetricGridItem } from '../components/MetricGrid';
import { PageHeader } from '../components/PageHeader';
import { MotionList } from '../motion';
import { useIsMobile } from '../responsive';
import type { PracticeMode, PracticeRunMode } from '../types';

interface LearningCenterPanelProps {
  onStartPractice: (
    mode: PracticeMode,
    title: string,
    extra?: Record<string, unknown>,
    runMode?: PracticeRunMode
  ) => Promise<void>;
  onError: (message: string) => void;
}

const PRIORITY_QUEUE_LIMIT = 6;
const KNOWLEDGE_TABLE_PAGE_SIZE = 10;
const EMPTY_LEARNING_CENTER_TEXT = '暂无可学习的知识点';
const LEARNING_CENTER_LOAD_ERROR_TEXT = '学习中心加载失败';
const STATUS_LABELS: Record<LearningKnowledgePointStatus, string> = {
  notStarted: '未开始',
  learning: '学习中',
  weak: '薄弱',
  mastered: '已掌握',
};
const STATUS_TAG_COLORS: Record<LearningKnowledgePointStatus, string> = {
  notStarted: 'default',
  learning: 'processing',
  weak: 'warning',
  mastered: 'success',
};

export function LearningCenterPanel({ onStartPractice, onError }: LearningCenterPanelProps) {
  const isMobile = useIsMobile();
  const [learningCenter, setLearningCenter] = useState<LearningCenterResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadErrorMessage, setLoadErrorMessage] = useState('');
  const [launchingKnowledgePointKey, setLaunchingKnowledgePointKey] = useState('');

  const loadLearningCenter = useCallback(async () => {
    setIsLoading(true);
    setLoadErrorMessage('');
    try {
      const response = await apiRequest<LearningCenterResponse>('/api/learning-center');
      setLearningCenter(response);
      return true;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : LEARNING_CENTER_LOAD_ERROR_TEXT;
      setLoadErrorMessage(errorMessage);
      onError(errorMessage);
      return false;
    } finally {
      setIsLoading(false);
    }
  }, [onError]);

  useEffect(() => {
    void loadLearningCenter();
  }, [loadLearningCenter]);

  const priorityKnowledgePoints = useMemo(() => {
    const knowledgePoints = learningCenter?.knowledgePoints ?? [];
    const unfinishedKnowledgePoints = knowledgePoints.filter((item) => item.status !== 'mastered');
    return (unfinishedKnowledgePoints.length > 0 ? unfinishedKnowledgePoints : knowledgePoints).slice(0, PRIORITY_QUEUE_LIMIT);
  }, [learningCenter]);

  async function startKnowledgePractice(knowledgePoint: LearningCenterKnowledgePoint) {
    setLaunchingKnowledgePointKey(knowledgePoint.key);
    try {
      await onStartPractice(
        knowledgePoint.action.mode,
        `背题：${knowledgePoint.knowledgePoint}`,
        knowledgePoint.action.extra,
        knowledgePoint.action.runMode
      );
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '创建知识点训练失败';
      onError(errorMessage);
    } finally {
      setLaunchingKnowledgePointKey('');
    }
  }

  if (isLoading) {
    return (
      <section className="learningCenterPanel">
        <PageHeader title="学习中心" />
        <ProCard bordered>
          <Spin tip="正在整理知识点">
            <div className="learningCenterLoading" />
          </Spin>
        </ProCard>
      </section>
    );
  }

  if (loadErrorMessage) {
    return (
      <EmptyPanel
        title="学习中心"
        text={loadErrorMessage}
        actions={<Button icon={<ReloadOutlined />} onClick={() => void loadLearningCenter()}>重新加载</Button>}
      />
    );
  }

  if (!learningCenter || learningCenter.knowledgePoints.length === 0) {
    return (
      <EmptyPanel
        title="学习中心"
        text={EMPTY_LEARNING_CENTER_TEXT}
        actions={<Button icon={<ReloadOutlined />} onClick={() => void loadLearningCenter()}>刷新</Button>}
      />
    );
  }

  const metricItems = createMetricItems(learningCenter);
  const primaryKnowledgePoint = priorityKnowledgePoints[0];

  return (
    <section className="learningCenterPanel">
      <PageHeader
        title="学习中心"
        subtitle={`${learningCenter.sourceSummary.versionSourceName} · ${learningCenter.sourceSummary.coursewareDocumentCount} 份课件索引`}
        action={<IconButton label="刷新" icon={<ReloadOutlined />} onClick={() => void loadLearningCenter()} />}
      />
      <MetricGrid items={metricItems} />
      {primaryKnowledgePoint && (
        <div className="learningFocusPanel">
          <div>
            <Tag color={getKnowledgePointStatusColor(primaryKnowledgePoint.status)} icon={primaryKnowledgePoint.status === 'weak' ? <WarningOutlined /> : undefined}>
              {getKnowledgePointStatusLabel(primaryKnowledgePoint.status)}
            </Tag>
            <strong>{primaryKnowledgePoint.knowledgePoint}</strong>
            <span>
              {primaryKnowledgePoint.topicName} · 占比 {primaryKnowledgePoint.examWeightPercent}% · 关联 {primaryKnowledgePoint.questionCount} 题
            </span>
            <small>{formatEvidence(primaryKnowledgePoint)}</small>
          </div>
          <Button
            type="primary"
            icon={<PlayCircleOutlined />}
            loading={launchingKnowledgePointKey === primaryKnowledgePoint.key}
            onClick={() => void startKnowledgePractice(primaryKnowledgePoint)}
          >
            背这个知识点
          </Button>
        </div>
      )}
      <MotionList className="learningQueueGrid">
        {priorityKnowledgePoints.map((knowledgePoint) => (
          <ProCard key={knowledgePoint.key} bordered className="learningQueueCard">
            <div className="learningQueueCardHeader">
              <Tag color={getKnowledgePointStatusColor(knowledgePoint.status)}>
                {getKnowledgePointStatusLabel(knowledgePoint.status)}
              </Tag>
              <span>{knowledgePoint.examWeightPercent}%</span>
            </div>
            <strong>{knowledgePoint.knowledgePoint}</strong>
            <small>{knowledgePoint.chapter}</small>
            <Progress percent={knowledgePoint.masteryRate} size="small" />
            <div className="learningQueueMeta">
              <span>{knowledgePoint.questionCount} 题</span>
              <span>薄弱 {knowledgePoint.weakQuestionCount}</span>
              <span>已答 {knowledgePoint.answeredQuestionCount}</span>
            </div>
            <Button
              icon={<PlayCircleOutlined />}
              loading={launchingKnowledgePointKey === knowledgePoint.key}
              onClick={() => void startKnowledgePractice(knowledgePoint)}
            >
              开始背题
            </Button>
          </ProCard>
        ))}
      </MotionList>
      <MotionList className="learningTopicGrid">
        {learningCenter.topics.map((topic) => (
          <LearningTopicCard key={topic.topicKey} topic={topic} />
        ))}
      </MotionList>
      <ProCard title="知识点题目关联" bordered>
        {isMobile ? (
          <div className="learningKnowledgeMobileList">
            {learningCenter.knowledgePoints.map((knowledgePoint) => (
              <LearningKnowledgeMobileCard
                key={knowledgePoint.key}
                knowledgePoint={knowledgePoint}
                isLaunching={launchingKnowledgePointKey === knowledgePoint.key}
                onStartPractice={startKnowledgePractice}
              />
            ))}
          </div>
        ) : (
          <Table
            columns={createKnowledgePointColumns(launchingKnowledgePointKey, startKnowledgePractice)}
            dataSource={learningCenter.knowledgePoints}
            pagination={{ pageSize: KNOWLEDGE_TABLE_PAGE_SIZE, showSizeChanger: false }}
            rowKey="key"
            scroll={{ x: 980 }}
          />
        )}
      </ProCard>
    </section>
  );
}

function LearningTopicCard({ topic }: { topic: LearningCenterTopic }) {
  return (
    <ProCard bordered className="learningTopicCard">
      <div className="learningTopicHeader">
        <strong>{topic.topicName}</strong>
        <Tag color="blue">{topic.examWeightPercent}%</Tag>
      </div>
      <Progress percent={topic.masteryRate} size="small" />
      <div className="learningTopicStats">
        <span>{topic.questionCount} 题</span>
        <span>薄弱 {topic.weakQuestionCount}</span>
      </div>
    </ProCard>
  );
}

function LearningKnowledgeMobileCard({
  knowledgePoint,
  isLaunching,
  onStartPractice,
}: {
  knowledgePoint: LearningCenterKnowledgePoint;
  isLaunching: boolean;
  onStartPractice: (knowledgePoint: LearningCenterKnowledgePoint) => Promise<void>;
}) {
  return (
    <ProCard bordered className="learningKnowledgeMobileCard">
      <Space direction="vertical" size={8}>
        <Space wrap>
          <Tag color={getKnowledgePointStatusColor(knowledgePoint.status)}>
            {getKnowledgePointStatusLabel(knowledgePoint.status)}
          </Tag>
          <Tag color="geekblue">{knowledgePoint.topicName}</Tag>
        </Space>
        <strong>{knowledgePoint.knowledgePoint}</strong>
        <span>{knowledgePoint.chapter}</span>
        <Progress percent={knowledgePoint.masteryRate} size="small" />
        <span>{formatEvidence(knowledgePoint)}</span>
        <Button
          block
          icon={<PlayCircleOutlined />}
          loading={isLaunching}
          onClick={() => void onStartPractice(knowledgePoint)}
        >
          开始背题
        </Button>
      </Space>
    </ProCard>
  );
}

function createMetricItems(response: LearningCenterResponse): MetricGridItem[] {
  return [
    { key: 'questions', label: '关联题目', value: response.overview.totalQuestionCount },
    { key: 'knowledgePoints', label: '知识点', value: response.overview.totalKnowledgePointCount },
    { key: 'mastery', label: '平均掌握', value: `${response.overview.averageMasteryRate}%`, progressPercent: response.overview.averageMasteryRate },
    { key: 'weak', label: '薄弱知识点', value: response.overview.weakKnowledgePointCount },
    { key: 'recommended', label: '待训练', value: response.overview.recommendedKnowledgePointCount },
  ];
}

function createKnowledgePointColumns(
  launchingKnowledgePointKey: string,
  onStartPractice: (knowledgePoint: LearningCenterKnowledgePoint) => Promise<void>
): TableColumnsType<LearningCenterKnowledgePoint> {
  return [
    {
      title: '知识点',
      dataIndex: 'knowledgePoint',
      width: 260,
      render: (_value, record) => (
        <Space direction="vertical" size={2}>
          <strong>{record.knowledgePoint}</strong>
          <span className="learningTableSubText">{record.chapter}</span>
        </Space>
      ),
    },
    {
      title: '版本专题',
      dataIndex: 'topicName',
      width: 210,
      render: (_value, record) => (
        <Space direction="vertical" size={2}>
          <span>{record.topicName}</span>
          <Tag color="blue">占比 {record.examWeightPercent}%</Tag>
        </Space>
      ),
    },
    {
      title: '掌握',
      dataIndex: 'masteryRate',
      width: 160,
      render: (masteryRate: number) => <Progress percent={masteryRate} size="small" />,
    },
    {
      title: '题目',
      dataIndex: 'questionCount',
      width: 150,
      render: (_value, record) => (
        <span>{record.questionCount} 题 · 薄弱 {record.weakQuestionCount}</span>
      ),
    },
    {
      title: '课件证据',
      dataIndex: 'coursewareEvidence',
      width: 250,
      render: (_value, record) => (
        <Tooltip title={formatEvidenceSnippet(record)}>
          <span className="learningTableEvidence">{formatEvidence(record)}</span>
        </Tooltip>
      ),
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 110,
      render: (status: LearningKnowledgePointStatus) => (
        <Tag color={getKnowledgePointStatusColor(status)} icon={status === 'mastered' ? <CheckCircleOutlined /> : undefined}>
          {getKnowledgePointStatusLabel(status)}
        </Tag>
      ),
    },
    {
      title: '训练',
      key: 'action',
      fixed: 'right',
      width: 122,
      render: (_value, record) => (
        <Button
          size="small"
          icon={<PlayCircleOutlined />}
          loading={launchingKnowledgePointKey === record.key}
          onClick={() => void onStartPractice(record)}
        >
          背题
        </Button>
      ),
    },
  ];
}

function getKnowledgePointStatusLabel(status: LearningKnowledgePointStatus): string {
  return STATUS_LABELS[status];
}

function getKnowledgePointStatusColor(status: LearningKnowledgePointStatus): string {
  return STATUS_TAG_COLORS[status];
}

function formatEvidence(knowledgePoint: LearningCenterKnowledgePoint): string {
  const primaryEvidence = knowledgePoint.coursewareEvidence[0];
  if (!primaryEvidence) {
    return '课件索引待补充';
  }
  return primaryEvidence.unitType === 'slide'
    ? `${primaryEvidence.documentName} · 第 ${primaryEvidence.unitNumber} 页幻灯片`
    : `${primaryEvidence.documentName} · 第 ${primaryEvidence.unitNumber} 页`;
}

function formatEvidenceSnippet(knowledgePoint: LearningCenterKnowledgePoint): string {
  const primaryEvidence = knowledgePoint.coursewareEvidence[0];
  return primaryEvidence?.snippet ?? '暂无课件摘要';
}
