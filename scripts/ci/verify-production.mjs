import process from 'node:process';

const DEFAULT_PRODUCTION_BASE_URL = 'https://yvzhu.cn';
const PRODUCTION_BASE_URL_ENVIRONMENT_KEY = 'XQQ_STUDY_PRODUCTION_BASE_URL';
const VERIFY_VERSION_ENVIRONMENT_KEY = 'XQQ_STUDY_VERIFY_VERSION';
const VERIFY_DASHBOARD_PATH_ENVIRONMENT_KEY = 'XQQ_STUDY_VERIFY_DASHBOARD_PATH';
const VERIFY_IMAGE_PATH_ENVIRONMENT_KEY = 'XQQ_STUDY_VERIFY_IMAGE_PATH';
const REQUEST_TIMEOUT_MS_ENVIRONMENT_KEY = 'XQQ_STUDY_VERIFY_TIMEOUT_MS';
const DEFAULT_DASHBOARD_PATH = '/dashboard';
const VERSION_JSON_PATH = '/version.json';
const PUBLIC_CONFIG_PATH = '/api/config';
const DEFAULT_REQUEST_TIMEOUT_MS = 10_000;
const HASHED_UMI_SCRIPT_PATTERN = /\/umi\.[a-z0-9]+\.js(?:["'?])/iu;
const LEGACY_UMI_SCRIPT_PATTERN = /["']\/umi\.js(?:["'?])/iu;
const SENSITIVE_AI_FIELD_NAMES = new Set([
  'apikey',
  'api_key',
  'baseurl',
  'base_url',
  'endpoint',
  'model',
  'modelname',
  'model_name',
  'openaiapikey',
  'openai_api_key',
  'openaibaseurl',
  'openai_base_url',
  'password',
  'secret',
  'token',
  'upstream',
  'upstreamurl',
  'upstream_url',
]);

try {
  const baseUrl = normalizeBaseUrl(
    readEnvironmentText(PRODUCTION_BASE_URL_ENVIRONMENT_KEY) ?? DEFAULT_PRODUCTION_BASE_URL,
  );
  const requestTimeoutMs = resolveRequestTimeoutMs();
  const dashboardUrl = createDashboardUrl(baseUrl);
  const dashboardResponse = await fetchText(dashboardUrl, requestTimeoutMs);
  assertDashboardHtml(dashboardResponse.body, dashboardResponse.headers);

  const versionInfo = await fetchJson(new URL(VERSION_JSON_PATH, baseUrl), requestTimeoutMs);
  assertVersionInfo(versionInfo);

  const publicConfig = await fetchJson(new URL(PUBLIC_CONFIG_PATH, baseUrl), requestTimeoutMs);
  assertPublicConfig(publicConfig);

  const imagePath = readEnvironmentText(VERIFY_IMAGE_PATH_ENVIRONMENT_KEY);
  if (imagePath) {
    await fetchBinary(new URL(imagePath, baseUrl), requestTimeoutMs);
  }

  process.stdout.write(`Production verification passed: ${baseUrl.href}\n`);
} catch (error) {
  const errorMessage = error instanceof Error ? error.message : String(error);
  process.stderr.write(`${errorMessage}\n`);
  process.exitCode = 1;
}

function readEnvironmentText(environmentKey) {
  const environmentValue = process.env[environmentKey]?.trim();
  return environmentValue || undefined;
}

function normalizeBaseUrl(rawBaseUrl) {
  const baseUrl = new URL(rawBaseUrl);
  if (!baseUrl.pathname.endsWith('/')) {
    baseUrl.pathname = `${baseUrl.pathname}/`;
  }
  return baseUrl;
}

function resolveRequestTimeoutMs() {
  const rawTimeoutMs = readEnvironmentText(REQUEST_TIMEOUT_MS_ENVIRONMENT_KEY);
  if (!rawTimeoutMs) {
    return DEFAULT_REQUEST_TIMEOUT_MS;
  }

  const timeoutMs = Number(rawTimeoutMs);
  if (!Number.isInteger(timeoutMs) || timeoutMs <= 0) {
    return DEFAULT_REQUEST_TIMEOUT_MS;
  }

  return timeoutMs;
}

function createDashboardUrl(baseUrl) {
  const dashboardPath = readEnvironmentText(VERIFY_DASHBOARD_PATH_ENVIRONMENT_KEY)
    ?? DEFAULT_DASHBOARD_PATH;
  const dashboardUrl = new URL(dashboardPath, baseUrl);
  const verifyVersion = readEnvironmentText(VERIFY_VERSION_ENVIRONMENT_KEY);
  if (verifyVersion) {
    dashboardUrl.searchParams.set('v', verifyVersion);
  }
  return dashboardUrl;
}

async function fetchText(url, requestTimeoutMs) {
  const response = await fetchWithTimeout(url, requestTimeoutMs);
  const body = await response.text();
  return {
    body,
    headers: response.headers,
  };
}

async function fetchJson(url, requestTimeoutMs) {
  const response = await fetchWithTimeout(url, requestTimeoutMs);
  try {
    return await response.json();
  } catch (error) {
    throw new Error(`invalid JSON response from ${url.href}: ${error.message}`);
  }
}

async function fetchBinary(url, requestTimeoutMs) {
  const response = await fetchWithTimeout(url, requestTimeoutMs);
  await response.arrayBuffer();
}

async function fetchWithTimeout(url, requestTimeoutMs) {
  const abortController = new AbortController();
  const timeout = setTimeout(() => abortController.abort(), requestTimeoutMs);

  try {
    const response = await fetch(url, {
      signal: abortController.signal,
      headers: {
        'user-agent': 'xqq-study-production-verifier',
      },
    });

    if (!response.ok) {
      throw new Error(`request failed: ${url.href} returned HTTP ${response.status}`);
    }

    return response;
  } catch (error) {
    if (error?.name === 'AbortError') {
      throw new Error(`request timed out after ${requestTimeoutMs}ms: ${url.href}`);
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

function assertDashboardHtml(html, headers) {
  if (!HASHED_UMI_SCRIPT_PATTERN.test(html)) {
    throw new Error('dashboard HTML does not reference a hashed umi script');
  }

  if (LEGACY_UMI_SCRIPT_PATTERN.test(html)) {
    throw new Error('dashboard HTML still references legacy /umi.js');
  }

  const cacheControl = headers.get('cache-control') ?? '';
  if (!/no-cache|no-store|must-revalidate/iu.test(cacheControl)) {
    throw new Error(`dashboard HTML cache-control is not no-cache/no-store: ${cacheControl}`);
  }
}

function assertVersionInfo(versionInfo) {
  if (!versionInfo || typeof versionInfo !== 'object') {
    throw new Error('version.json is not an object');
  }

  if (!readObjectText(versionInfo, 'version') && !readObjectText(versionInfo, 'appVersion')) {
    throw new Error('version.json does not include version or appVersion');
  }
}

function assertPublicConfig(publicConfig) {
  const sensitivePaths = findSensitivePublicConfigPaths(publicConfig);
  if (sensitivePaths.length > 0) {
    throw new Error(`public config exposes sensitive keys: ${sensitivePaths.join(', ')}`);
  }
}

function findSensitivePublicConfigPaths(value, pathParts = []) {
  if (!value || typeof value !== 'object') {
    return [];
  }

  const sensitivePaths = [];
  for (const [key, childValue] of Object.entries(value)) {
    const nextPathParts = [...pathParts, key];
    if (isSensitivePublicConfigPath(nextPathParts)) {
      sensitivePaths.push(nextPathParts.join('.'));
      continue;
    }

    sensitivePaths.push(...findSensitivePublicConfigPaths(childValue, nextPathParts));
  }

  return sensitivePaths;
}

function isSensitivePublicConfigPath(pathParts) {
  const normalizedPathParts = pathParts.map((pathPart) => pathPart.toLowerCase().replace(/[-\s]/gu, ''));
  const currentFieldName = normalizedPathParts.at(-1);
  const isAiConfigPath = normalizedPathParts.includes('ai')
    || normalizedPathParts.some((pathPart) => pathPart.includes('openai'));

  return isAiConfigPath && SENSITIVE_AI_FIELD_NAMES.has(currentFieldName);
}

function readObjectText(value, key) {
  const text = value[key];
  return typeof text === 'string' && text.trim() ? text.trim() : undefined;
}
