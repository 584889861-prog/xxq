import { useEffect, useMemo, useState } from 'react';
import { CodeOutlined, ReloadOutlined } from '@ant-design/icons';
import { Alert, List, Spin, Tag, Typography } from 'antd';
import { ProCard } from '@ant-design/pro-components';
import { APP_BUILD_VERSION } from '../buildInfo';
import { CHART_COLORS } from '../appConstants';
import { IconButton } from '../components/IconButton';
import { MetricGrid, type MetricGridItem } from '../components/MetricGrid';
import { PageHeader } from '../components/PageHeader';
import { MotionList } from '../motion';

interface BuildInfo {
  version?: string;
  appVersion?: string;
  buildNumber?: string;
  commitId?: string;
  commitSha?: string;
  commitTitle?: string;
  branch?: string;
  pipelineId?: string;
  pipelineName?: string;
  buildJobId?: string;
  builtAt?: string;
  changes?: string[];
}

const VERSION_FILE_PATH = '/version.json';
const UNKNOWN_VALUE = '-';

export function ReleaseNotesPanel() {
  const [buildInfo, setBuildInfo] = useState<BuildInfo | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const version = buildInfo?.version ?? APP_BUILD_VERSION;
  const changes = buildInfo?.changes ?? [];
  const buildMetrics: MetricGridItem[] = useMemo(() => ([
    { key: 'version', label: '构建版本', value: version },
    { key: 'appVersion', label: '应用版本', value: buildInfo?.appVersion ?? UNKNOWN_VALUE },
    { key: 'builtAt', label: '构建时间', value: formatBuildTime(buildInfo?.builtAt) },
    { key: 'branch', label: '代码分支', value: buildInfo?.branch ?? UNKNOWN_VALUE },
  ]), [buildInfo, version]);

  useEffect(() => {
    void loadBuildInfo();
  }, []);

  async function loadBuildInfo() {
    setIsLoading(true);
    setErrorMessage('');
    try {
      const response = await fetch(VERSION_FILE_PATH, { cache: 'no-store' });
      if (!response.ok) {
        throw new Error(`读取构建信息失败：HTTP ${response.status}`);
      }
      const responseBody = await response.json() as unknown;
      setBuildInfo(normalizeBuildInfo(responseBody));
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : '读取构建信息失败');
      setBuildInfo(null);
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <section>
      <Spin fullscreen spinning={isLoading} tip="读取更新日志" />
      <PageHeader
        title="更新日志"
        subtitle={`当前构建 ${version}`}
        action={<IconButton label="刷新" icon={<ReloadOutlined />} onClick={() => void loadBuildInfo()} />}
      />
      {errorMessage && <Alert className="releaseAlert" type="warning" showIcon message={errorMessage} />}
      <MetricGrid items={buildMetrics} />
      <MotionList className="releaseNotesGrid">
        <ProCard key="changes" title="本次更新" bordered>
          {changes.length === 0 ? (
            <span className="emptyText">本次构建未填写更新说明</span>
          ) : (
            <List
              className="releaseChangeList"
              dataSource={changes}
              renderItem={(changeItem) => (
                <List.Item>
                  <span className="releaseChangeBullet" />
                  <Typography.Text>{changeItem}</Typography.Text>
                </List.Item>
              )}
            />
          )}
        </ProCard>
        <ProCard key="build" title="构建来源" bordered>
          <div className="releaseMetaList">
            <ReleaseMeta label="流水线" value={formatPipeline(buildInfo)} />
            <ReleaseMeta label="构建任务" value={buildInfo?.buildJobId} />
            <ReleaseMeta label="提交标题" value={buildInfo?.commitTitle} />
            <ReleaseMeta label="提交标识" value={formatCommit(buildInfo)} />
          </div>
        </ProCard>
        <ProCard key="status" title="定位信息" bordered>
          <div className="releaseStatusPanel">
            <CodeOutlined style={{ color: CHART_COLORS.info }} />
            <div>
              <strong>{VERSION_FILE_PATH}</strong>
              <span>页面展示内容来自当前服务器静态构建信息。</span>
            </div>
          </div>
        </ProCard>
      </MotionList>
    </section>
  );
}

function ReleaseMeta({ label, value }: { label: string; value?: string }) {
  return (
    <div className="releaseMetaItem">
      <span>{label}</span>
      <strong>{value || UNKNOWN_VALUE}</strong>
    </div>
  );
}

function normalizeBuildInfo(value: unknown): BuildInfo {
  if (!value || typeof value !== 'object') {
    return {};
  }

  const buildInfo = value as Record<string, unknown>;
  return {
    version: readString(buildInfo.version),
    appVersion: readString(buildInfo.appVersion),
    buildNumber: readString(buildInfo.buildNumber),
    commitId: readString(buildInfo.commitId),
    commitSha: readString(buildInfo.commitSha),
    commitTitle: readString(buildInfo.commitTitle),
    branch: readString(buildInfo.branch),
    pipelineId: readString(buildInfo.pipelineId),
    pipelineName: readString(buildInfo.pipelineName),
    buildJobId: readString(buildInfo.buildJobId),
    builtAt: readString(buildInfo.builtAt),
    changes: Array.isArray(buildInfo.changes)
      ? buildInfo.changes.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      : [],
  };
}

function readString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value : undefined;
}

function formatBuildTime(value?: string): string {
  if (!value) {
    return UNKNOWN_VALUE;
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleString('zh-CN', { hour12: false });
}

function formatPipeline(buildInfo: BuildInfo | null): string {
  if (!buildInfo?.pipelineId && !buildInfo?.pipelineName && !buildInfo?.buildNumber) {
    return UNKNOWN_VALUE;
  }

  const pipelineLabel = buildInfo.pipelineName ?? buildInfo.pipelineId ?? UNKNOWN_VALUE;
  return buildInfo.buildNumber ? `${pipelineLabel} #${buildInfo.buildNumber}` : pipelineLabel;
}

function formatCommit(buildInfo: BuildInfo | null): string {
  const commitText = buildInfo?.commitId ?? buildInfo?.commitSha;
  if (!commitText) {
    return UNKNOWN_VALUE;
  }

  return commitText.length > 12 ? `${commitText.slice(0, 12)}...` : commitText;
}
