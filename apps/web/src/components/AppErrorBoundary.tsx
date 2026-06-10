import { Component, type ErrorInfo, type ReactNode } from 'react';
import { ReloadOutlined } from '@ant-design/icons';
import { Button as AntdButton, Result } from 'antd';

interface AppErrorBoundaryState {
  hasError: boolean;
}

export class AppErrorBoundary extends Component<{ children: ReactNode }, AppErrorBoundaryState> {
  state: AppErrorBoundaryState = {
    hasError: false,
  };

  static getDerivedStateFromError(): AppErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Unhandled application error', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="appErrorBoundary">
          <Result
            status="500"
            title="页面出错"
            subTitle="当前页面遇到异常，请刷新后重试。"
            extra={(
              <AntdButton type="primary" icon={<ReloadOutlined />} onClick={() => window.location.reload()}>
                刷新页面
              </AntdButton>
            )}
          />
        </div>
      );
    }

    return this.props.children;
  }
}
