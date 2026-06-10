import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const WEB_DEV_SERVER_PORT = 5173;
const API_PROXY_TARGET = 'http://127.0.0.1:3001';
const BUILD_OUTPUT_DIR = 'dist';
const NODE_MODULES_PATH_MARKER = 'node_modules';

export default defineConfig({
  plugins: [react()],
  server: {
    port: WEB_DEV_SERVER_PORT,
    proxy: {
      '/api': API_PROXY_TARGET,
      '/question-images': API_PROXY_TARGET
    }
  },
  build: {
    outDir: BUILD_OUTPUT_DIR,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes(NODE_MODULES_PATH_MARKER)) {
            return undefined;
          }

          if (id.includes('antd-mobile')) {
            return 'vendor-antd-mobile';
          }

          if (id.includes('@ant-design/pro-')) {
            return 'vendor-antd-pro';
          }

          if (id.includes('@ant-design/charts') || id.includes('@ant-design/plots') || id.includes('@ant-design/graphs')) {
            return 'vendor-antd-charts';
          }

          if (id.includes('@antv')) {
            return 'vendor-antv';
          }

          if (id.includes('antd')) {
            return 'vendor-antd';
          }

          return undefined;
        },
      },
    },
    chunkSizeWarningLimit: 1500,
  }
});
