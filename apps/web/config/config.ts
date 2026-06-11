import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'umi';

const API_PROXY_TARGET = 'http://127.0.0.1:3001';
const APP_ROUTE_COMPONENT = '@/pages/AppPage';
const APP_BOOT_LOADING_STYLE = readBootLoadingStyle();
const BUILD_VERSION_ENV_NAME = 'XQQ_STUDY_BUILD_VERSION';
const APP_BUILD_VERSION = resolveAppBuildVersion();

export default defineConfig({
  npmClient: 'npm',
  title: '背题刷题',
  history: { type: 'browser' },
  esbuildMinifyIIFE: true,
  hash: true,
  define: {
    XQQ_STUDY_BUILD_VERSION: JSON.stringify(APP_BUILD_VERSION),
  },
  styles: [APP_BOOT_LOADING_STYLE],
  proxy: {
    '/api': {
      target: API_PROXY_TARGET,
      changeOrigin: true,
    },
    '/question-images': {
      target: API_PROXY_TARGET,
      changeOrigin: true,
    },
  },
  routes: [
    { path: '*', component: APP_ROUTE_COMPONENT },
  ],
});

function resolveAppBuildVersion(): string {
  const configuredBuildVersion = process.env[BUILD_VERSION_ENV_NAME]?.trim();
  if (configuredBuildVersion) {
    return configuredBuildVersion;
  }

  return formatBuildVersion(new Date());
}

function formatBuildVersion(date: Date): string {
  const year = date.getFullYear();
  const month = padDatePart(date.getMonth() + 1);
  const day = padDatePart(date.getDate());
  const hour = padDatePart(date.getHours());
  const minute = padDatePart(date.getMinutes());
  const second = padDatePart(date.getSeconds());
  return `${year}${month}${day}-${hour}${minute}${second}`;
}

function padDatePart(value: number): string {
  return String(value).padStart(2, '0');
}

function readBootLoadingStyle(): string {
  const stylePathCandidates = [
    resolve(process.cwd(), 'src/styles/boot-loading.css'),
    resolve(process.cwd(), 'apps/web/src/styles/boot-loading.css'),
  ];
  const stylePath = stylePathCandidates.find((candidatePath) => existsSync(candidatePath));
  if (!stylePath) {
    throw new Error('Cannot find boot-loading.css');
  }
  return readFileSync(stylePath, 'utf8');
}
