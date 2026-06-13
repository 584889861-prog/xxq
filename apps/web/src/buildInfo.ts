declare const XQQ_STUDY_BUILD_VERSION: string | undefined;
declare const XQQ_STUDY_APP_VERSION: string | undefined;
declare const XQQ_STUDY_BUILT_AT: string | undefined;
declare const XQQ_STUDY_BRANCH: string | undefined;
declare const XQQ_STUDY_COMMIT_SHA: string | undefined;
declare const XQQ_STUDY_COMMIT_ID: string | undefined;
declare const XQQ_STUDY_COMMIT_TITLE: string | undefined;

const FALLBACK_BUILD_VERSION = 'local-dev';

export const APP_BUILD_VERSION = resolveBuildVersion();
export const APP_VERSION = resolveAppVersion();
export const APP_STATIC_BUILD_INFO = {
  version: APP_BUILD_VERSION,
  appVersion: APP_VERSION,
  builtAt: resolveOptionalBuildString(XQQ_STUDY_BUILT_AT),
  branch: resolveOptionalBuildString(XQQ_STUDY_BRANCH),
  commitSha: resolveOptionalBuildString(XQQ_STUDY_COMMIT_SHA),
  commitId: resolveOptionalBuildString(XQQ_STUDY_COMMIT_ID),
  commitTitle: resolveOptionalBuildString(XQQ_STUDY_COMMIT_TITLE),
};

function resolveBuildVersion(): string {
  if (typeof XQQ_STUDY_BUILD_VERSION !== 'string') {
    return FALLBACK_BUILD_VERSION;
  }

  const buildVersion = stripWrappedQuotes(XQQ_STUDY_BUILD_VERSION.trim());
  return buildVersion || FALLBACK_BUILD_VERSION;
}

function resolveAppVersion(): string {
  if (typeof XQQ_STUDY_APP_VERSION !== 'string') {
    return APP_BUILD_VERSION;
  }

  const appVersion = stripWrappedQuotes(XQQ_STUDY_APP_VERSION.trim());
  return appVersion || APP_BUILD_VERSION;
}

function stripWrappedQuotes(value: string): string {
  if (value.length < 2) {
    return value;
  }

  const firstCharacter = value.at(0);
  const lastCharacter = value.at(-1);
  if ((firstCharacter === '"' && lastCharacter === '"') || (firstCharacter === '\'' && lastCharacter === '\'')) {
    return value.slice(1, -1).trim();
  }

  return value;
}

function resolveOptionalBuildString(value: string | undefined): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }

  return stripWrappedQuotes(value.trim()) || undefined;
}
