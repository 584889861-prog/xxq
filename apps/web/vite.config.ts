import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const WEB_DEV_SERVER_PORT = 5173;
const API_PROXY_TARGET = 'http://127.0.0.1:3001';
const BUILD_OUTPUT_DIR = 'dist';
const VENDOR_CHUNKS = {
  'vendor-antd': ['antd'],
} as const;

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
        manualChunks: VENDOR_CHUNKS,
      },
    },
  }
});
