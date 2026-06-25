import { useEffect, useState } from 'react';
import { CodeOutlined, ReloadOutlined } from '@ant-design/icons';
import { Alert, List, Spin, Typography } from 'antd';
import { ProCard } from '@ant-design/pro-components';
import { APP_BUILD_VERSION, APP_STATIC_BUILD_INFO, APP_VERSION } from '../buildInfo';
import { CHART_COLORS } from '../appConstants';
import { IconButton } from '../components/IconButton';
import { PageHeader } from '../components/PageHeader';
import { MotionList } from '../motion';

interface BuildCommit {
  sha?: string;
  shortSha?: string;
  title?: string;
  author?: string;
  committedAt?: string;
}

interface BuildInfo {
  version?: string;
  appVersion?: string;
  baseAppVersion?: string;
  buildNumber?: string;
  commitId?: string;
  commitSha?: string;
  commitTitle?: string;
  branch?: string;
  pipelineId?: string;
  pipelineName?: string;
  buildJobId?: string;
  builtAt?: string;
  commits?: BuildCommit[];
  changes?: string[];
}

const VERSION_FILE_PATH = '/version.json';
const UNKNOWN_VALUE = '-';
const LOCAL_BUILD_VERSION = 'local-dev';
const JSON_CONTENT_TYPE = 'application/json';

export function ReleaseNotesPanel() {
  const [buildInfo, setBuildInfo] = useState<BuildInfo | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const publishedBuildInfo = isPublishedBuildInfo(buildInfo) ? buildInfo : null;
  const version = publishedBuildInfo?.version ?? resolveStaticBuildVersion();
  const appVersion = publishedBuildInfo?.appVersion ?? APP_VERSION;
  const commits = publishedBuildInfo?.commits?.length ? publishedBuildInfo.commits : [];
  const changes = publishedBuildInfo?.changes?.length ? publishedBuildInfo.changes : commits.map(formatCommitChange);
  const versionWarningMessage = buildInfo && !publishedBuildInfo
    ? '当前构建信息仍为本地占位版本，请检查流水线构建号写入。'
    : '';
  const buildSummaryItems = [
    { key: 'version', label: '构建版本', value: version },
    { key: 'appVersion', label: '应用版本', value: appVersion },
    { key: 'builtAt', label: '构建时间', value: formatBuildTime(publishedBuildInfo?.builtAt ?? APP_STATIC_BUILD_INFO.builtAt) },
    { key: 'branch', label: '代码分支', value: publishedBuildInfo?.branch ?? APP_STATIC_BUILD_INFO.branch ?? UNKNOWN_VALUE },
  ];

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
      if (!isJsonResponse(response)) {
        setBuildInfo(null);
        return;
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
      {versionWarningMessage && <Alert className="releaseAlert" type="warning" showIcon message={versionWarningMessage} />}
      <div className="releaseBuildSummary" aria-label="构建信息">
        {buildSummaryItems.map((summaryItem) => (
          <div
            key={summaryItem.key}
            className={summaryItem.key === 'version' ? 'releaseBuildSummaryItem primary' : 'releaseBuildSummaryItem'}
          >
            <span>{summaryItem.label}</span>
            <strong title={String(summaryItem.value)}>{summaryItem.value}</strong>
          </div>
        ))}
      </div>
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
            <ReleaseMeta label="流水线" value={formatPipeline(publishedBuildInfo)} />
            <ReleaseMeta label="构建任务" value={publishedBuildInfo?.buildJobId} />
            <ReleaseMeta label="提交标题" value={publishedBuildInfo?.commitTitle ?? APP_STATIC_BUILD_INFO.commitTitle} />
            <ReleaseMeta label="提交标识" value={formatCommit(publishedBuildInfo)} />
          </div>
        </ProCard>
        <ProCard key="commits" title="提交记录" bordered>
          {commits.length === 0 ? (
            <span className="emptyText">本次构建未读取到提交记录</span>
          ) : (
            <List
              className="releaseCommitList"
              dataSource={commits}
              renderItem={(commit) => (
                <List.Item>
                  <Typography.Text strong>{commit.title || UNKNOWN_VALUE}</Typography.Text>
                  <span className="releaseCommitMeta">{formatCommitMeta(commit)}</span>
                </List.Item>
              )}
            />
          )}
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
    baseAppVersion: readString(buildInfo.baseAppVersion),
    buildNumber: readString(buildInfo.buildNumber),
    commitId: readString(buildInfo.commitId),
    commitSha: readString(buildInfo.commitSha),
    commitTitle: readString(buildInfo.commitTitle),
    branch: readString(buildInfo.branch),
    pipelineId: readString(buildInfo.pipelineId),
    pipelineName: readString(buildInfo.pipelineName),
    buildJobId: readString(buildInfo.buildJobId),
    builtAt: readString(buildInfo.builtAt),
    commits: Array.isArray(buildInfo.commits)
      ? buildInfo.commits.map(normalizeBuildCommit).filter((commit) => commit.title || commit.shortSha || commit.sha)
      : [],
    changes: Array.isArray(buildInfo.changes)
      ? buildInfo.changes.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      : [],
  };
}

function normalizeBuildCommit(value: unknown): BuildCommit {
  if (!value || typeof value !== 'object') {
    return {};
  }

  const commit = value as Record<string, unknown>;
  return {
    sha: readString(commit.sha),
    shortSha: readString(commit.shortSha),
    title: readString(commit.title),
    author: readString(commit.author),
    committedAt: readString(commit.committedAt),
  };
}

function readString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value : undefined;
}

function isPublishedBuildInfo(buildInfo: BuildInfo | null): buildInfo is BuildInfo {
  return Boolean(buildInfo?.version && !isLocalBuildVersion(buildInfo.version));
}

function isJsonResponse(response: Response): boolean {
  const contentType = response.headers.get('content-type') ?? '';
  return contentType.toLowerCase().includes(JSON_CONTENT_TYPE);
}

function isLocalBuildVersion(value?: string): boolean {
  return value === LOCAL_BUILD_VERSION;
}

function resolveStaticBuildVersion(): string {
  return isLocalBuildVersion(APP_BUILD_VERSION) ? UNKNOWN_VALUE : APP_BUILD_VERSION;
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
  const commitText = buildInfo?.commitId
    ?? buildInfo?.commitSha
    ?? APP_STATIC_BUILD_INFO.commitId
    ?? APP_STATIC_BUILD_INFO.commitSha;
  if (!commitText) {
    return UNKNOWN_VALUE;
  }

  return commitText.length > 12 ? `${commitText.slice(0, 12)}...` : commitText;
}

function formatCommitChange(commit: BuildCommit): string {
  return [commit.shortSha, commit.title].filter(Boolean).join(' ');
}

function formatCommitMeta(commit: BuildCommit): string {
  const metaParts = [
    commit.shortSha ?? formatShortSha(commit.sha),
    commit.author,
    formatBuildTime(commit.committedAt),
  ].filter((item) => item && item !== UNKNOWN_VALUE);

  return metaParts.length > 0 ? metaParts.join(' / ') : UNKNOWN_VALUE;
}

function formatShortSha(value?: string): string | undefined {
  if (!value) {
    return undefined;
  }

  return value.length > 12 ? value.slice(0, 12) : value;
}
