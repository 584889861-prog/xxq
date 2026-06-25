import { useEffect, useState } from 'react';
import { ReloadOutlined } from '@ant-design/icons';
import { Alert, List, Spin, Typography } from 'antd';
import { ProCard } from '@ant-design/pro-components';
import { APP_BUILD_VERSION, APP_STATIC_BUILD_INFO, APP_VERSION } from '../buildInfo';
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
const HTTP_NOT_FOUND_STATUS = 404;
const USER_FACING_TEXT_PATTERN = /[\u4e00-\u9fa5]/u;
const DEFAULT_USER_FACING_CHANGES = [
  '优化刷题、复习和模拟考试页面的进入效率。',
  '整理移动端布局，让关键按钮和内容更容易触达。',
  '改进夜间模式、加载态和页面反馈的一致性。',
];

export function ReleaseNotesPanel() {
  const [buildInfo, setBuildInfo] = useState<BuildInfo | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const publishedBuildInfo = isPublishedBuildInfo(buildInfo) ? buildInfo : null;
  const version = publishedBuildInfo?.version ?? resolveStaticBuildVersion();
  const appVersion = publishedBuildInfo?.appVersion ?? APP_VERSION;
  const commits = publishedBuildInfo?.commits?.length ? publishedBuildInfo.commits : [];
  const changes = createUserFacingChanges(publishedBuildInfo, commits);
  const versionWarningMessage = buildInfo && !publishedBuildInfo
    ? '当前构建信息仍为本地占位版本，请检查流水线构建号写入。'
    : '';
  const buildSummaryItems = [
    { key: 'version', label: '当前版本', value: version },
    { key: 'appVersion', label: '应用版本', value: appVersion },
    { key: 'builtAt', label: '更新时间', value: formatBuildTime(publishedBuildInfo?.builtAt ?? APP_STATIC_BUILD_INFO.builtAt) },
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
        if (response.status === HTTP_NOT_FOUND_STATUS) {
          setBuildInfo(null);
          return;
        }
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
        subtitle={`当前版本 ${version}`}
        action={<IconButton label="刷新" icon={<ReloadOutlined />} onClick={() => void loadBuildInfo()} />}
      />
      {errorMessage && <Alert className="releaseAlert" type="warning" showIcon message={errorMessage} />}
      {versionWarningMessage && <Alert className="releaseAlert" type="warning" showIcon message={versionWarningMessage} />}
      <div className="releaseBuildSummary" aria-label="版本信息">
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
        </ProCard>
        <ProCard key="status" title="版本状态" bordered>
          <div className="releaseStatusPanel">
            <div>
              <strong>已读取当前应用版本信息</strong>
              <span>遇到页面缓存或功能异常时，可刷新后核对当前版本与更新时间。</span>
            </div>
          </div>
        </ProCard>
      </MotionList>
    </section>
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

function createUserFacingChanges(buildInfo: BuildInfo | null, commits: BuildCommit[]): string[] {
  const declaredChanges = buildInfo?.changes?.map(toUserFacingChange).filter(Boolean) ?? [];
  if (declaredChanges.length > 0) {
    return declaredChanges;
  }

  const commitChanges = commits.map((commit) => toUserFacingChange(commit.title)).filter(Boolean);
  return commitChanges.length > 0 ? commitChanges : DEFAULT_USER_FACING_CHANGES;
}

function toUserFacingChange(value?: string): string {
  const normalizedValue = value?.trim() ?? '';
  if (!normalizedValue || isEngineeringChangeText(normalizedValue)) {
    return '';
  }

  const cleanedValue = normalizedValue
    .replace(/^(feat|fix|docs|style|refactor|perf|test|build|ci|chore)(\([^)]+\))?:\s*/iu, '')
    .trim();
  return USER_FACING_TEXT_PATTERN.test(cleanedValue) ? cleanedValue : '';
}

function isEngineeringChangeText(value: string): boolean {
  return /^(Merge branch|Merge pull request|Revert)|commit|hash|pipeline|流水线|构建任务|提交标识|version\.json/iu.test(value);
}
