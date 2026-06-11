import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'umi';

const API_PROXY_TARGET = 'http://127.0.0.1:3001';
const APP_ROUTE_COMPONENT = '@/pages/AppPage';
const APP_BOOT_LOADING_STYLE = readBootLoadingStyle();

export default defineConfig({
  npmClient: 'npm',
  title: '背题刷题',
  history: { type: 'browser' },
  esbuildMinifyIIFE: true,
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
    { path: '/', component: APP_ROUTE_COMPONENT },
    { path: '/login', component: APP_ROUTE_COMPONENT },
    { path: '/dashboard', component: APP_ROUTE_COMPONENT },
    { path: '/practice', component: APP_ROUTE_COMPONENT },
    { path: '/wrong', component: APP_ROUTE_COMPONENT },
    { path: '/favorite', component: APP_ROUTE_COMPONENT },
    { path: '/exam', component: APP_ROUTE_COMPONENT },
    { path: '/stats', component: APP_ROUTE_COMPONENT },
    { path: '/bank', component: APP_ROUTE_COMPONENT },
    { path: '/plan', component: APP_ROUTE_COMPONENT },
    { path: '*', component: APP_ROUTE_COMPONENT },
  ],
});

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
