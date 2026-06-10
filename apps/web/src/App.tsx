import React, { type ReactElement } from 'react';
import { App as AntdApp, ConfigProvider } from 'antd';
import { AppErrorBoundary } from './components/AppErrorBoundary';
import 'antd/dist/reset.css';
import 'antd-mobile/es/global';
import './styles.css';

export function rootContainer(container: ReactElement) {
  return (
    <React.StrictMode>
      <ConfigProvider>
        <AntdApp>
          <AppErrorBoundary>
            {container}
          </AppErrorBoundary>
        </AntdApp>
      </ConfigProvider>
    </React.StrictMode>
  );
}
