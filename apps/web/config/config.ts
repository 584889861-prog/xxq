import { defineConfig } from 'umi';

const API_PROXY_TARGET = 'http://127.0.0.1:3001';
const APP_ROUTE_COMPONENT = '@/pages/AppPage';
const APP_BOOT_LOADING_STYLE = `
  .appBootLoading {
    min-height: 100vh;
    display: grid;
    place-items: center;
    gap: 14px;
    align-content: center;
    background: #f6f8fb;
    color: #17212b;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  }
  .appBootLoadingMark {
    width: 64px;
    height: 64px;
    display: grid;
    place-items: center;
    border-radius: 16px;
    background: #1677ff;
    color: #fff;
    font-weight: 800;
    letter-spacing: 0;
    box-shadow: 0 16px 34px rgba(22, 119, 255, 0.24);
  }
  .appBootLoadingText {
    font-size: 15px;
    font-weight: 700;
  }
  .appBootLoadingBar {
    width: min(220px, 62vw);
    height: 4px;
    overflow: hidden;
    border-radius: 999px;
    background: #d9e3ee;
  }
  .appBootLoadingBar span {
    display: block;
    width: 44%;
    height: 100%;
    border-radius: inherit;
    background: #52c41a;
    animation: appBootLoadingMove 1.1s ease-in-out infinite;
  }
  @keyframes appBootLoadingMove {
    0% { transform: translateX(-110%); }
    100% { transform: translateX(260%); }
  }
`;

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
