declare const XQQ_STUDY_BUILD_VERSION: string | undefined;

const FALLBACK_BUILD_VERSION = 'local-dev';

export const APP_BUILD_VERSION = resolveBuildVersion();

function resolveBuildVersion(): string {
  if (typeof XQQ_STUDY_BUILD_VERSION !== 'string') {
    return FALLBACK_BUILD_VERSION;
  }

  const buildVersion = stripWrappedQuotes(XQQ_STUDY_BUILD_VERSION.trim());
  return buildVersion || FALLBACK_BUILD_VERSION;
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
