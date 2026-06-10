import { defineConfig } from 'umi';

const API_PROXY_TARGET = 'http://127.0.0.1:3001';
const APP_ROUTE_COMPONENT = '@/pages/AppPage';

export default defineConfig({
  npmClient: 'npm',
  title: '背题刷题',
  history: { type: 'browser' },
  esbuildMinifyIIFE: true,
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
