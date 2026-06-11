// TODO: antd 完整官方兼容 React 19 后移除此临时兼容层。
import '@ant-design/v5-patch-for-react-19';
import type { ReactElement } from 'react';
import { App as AntdApp, ConfigProvider } from 'antd';
import { QueryClientProvider } from '@tanstack/react-query';
import { AppErrorBoundary } from './components/AppErrorBoundary';
import { queryClient } from './api/query-client';
import 'antd/dist/reset.css';
import 'antd-mobile/es/global';
import './styles.css';

interface ClientRenderOptions {
  useStream?: boolean;
  [key: string]: unknown;
}

export function modifyClientRenderOpts(options: ClientRenderOptions): ClientRenderOptions {
  return {
    ...options,
    useStream: false,
  };
}

export function rootContainer(container: ReactElement) {
  return (
    <QueryClientProvider client={queryClient}>
      <ConfigProvider>
        <AntdApp>
          <AppErrorBoundary>
            {container}
          </AppErrorBoundary>
        </AntdApp>
      </ConfigProvider>
    </QueryClientProvider>
  );
}
