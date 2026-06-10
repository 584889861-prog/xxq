
import { useState } from 'react';
import { SafetyCertificateOutlined } from '@ant-design/icons';
import { Alert } from 'antd';
import { LoginForm, ProFormText } from '@ant-design/pro-components';
import { Button as MobileButton, Card as MobileCard, Form as MobileForm, Input as MobileInput, NoticeBar } from 'antd-mobile';
import { useIsMobile } from '../responsive';
import type { LoginFormValues } from '../types';

export function LoginScreen({
  errorMessage,
  onLogin,
  onError
}: {
  errorMessage: string;
  onLogin: (username: string, password: string) => Promise<void>;
  onError: (message: string) => void;
}) {
  const isMobile = useIsMobile();
  const [submitting, setSubmitting] = useState(false);

  async function submitLogin(values: LoginFormValues): Promise<boolean> {
    setSubmitting(true);
    try {
      await onLogin(values.username, values.password);
      return true;
    } catch (error) {
      onError(error instanceof Error ? error.message : '登录失败');
      return false;
    } finally {
      setSubmitting(false);
    }
  }

  if (isMobile) {
    return (
      <div className="loginPage mobileLoginPage">
        <MobileCard className="mobileLoginCard">
          <div className="loginMark">
            <SafetyCertificateOutlined style={{ fontSize: 34 }} />
          </div>
          <h1>HCIP 安全刷题</h1>
          {errorMessage && <NoticeBar color="alert" content={errorMessage} className="loginAlert" />}
          <MobileForm
            layout="vertical"
            initialValues={{ username: 'admin', password: '' }}
            footer={(
              <MobileButton block color="primary" type="submit" loading={submitting}>
                登录
              </MobileButton>
            )}
            onFinish={(values) => {
              void submitLogin(values as LoginFormValues);
            }}
          >
            <MobileForm.Item
              name="username"
              label="账号"
              rules={[{ required: true, message: '请输入账号' }]}
            >
              <MobileInput autoComplete="username" placeholder="请输入账号" />
            </MobileForm.Item>
            <MobileForm.Item
              name="password"
              label="密码"
              rules={[{ required: true, message: '请输入密码' }]}
            >
              <MobileInput autoComplete="current-password" placeholder="请输入密码" type="password" />
            </MobileForm.Item>
          </MobileForm>
        </MobileCard>
      </div>
    );
  }

  return (
    <div className="loginPage">
      <LoginForm<LoginFormValues>
        className="loginPanel proLoginPanel"
        title="HCIP 安全刷题"
        logo={<SafetyCertificateOutlined style={{ fontSize: 34 }} />}
        initialValues={{ username: 'admin', password: '' }}
        submitter={{
          searchConfig: { submitText: '登录' },
          submitButtonProps: {
            icon: <SafetyCertificateOutlined />,
            loading: submitting,
            block: true,
          },
        }}
        onFinish={submitLogin}
      >
        {errorMessage && <Alert type="error" message={errorMessage} showIcon className="loginAlert" />}
        <ProFormText
          name="username"
          label="账号"
          fieldProps={{ autoComplete: 'username' }}
          rules={[{ required: true, message: '请输入账号' }]}
        />
        <ProFormText.Password
          name="password"
          label="密码"
          fieldProps={{ autoComplete: 'current-password' }}
          rules={[{ required: true, message: '请输入密码' }]}
        />
      </LoginForm>
    </div>
  );
}
