
import { useState } from 'react';
import { BarChartOutlined, CheckCircleOutlined, SafetyCertificateOutlined, ThunderboltOutlined } from '@ant-design/icons';
import { Alert } from 'antd';
import { ProCard, ProForm, ProFormText } from '@ant-design/pro-components';
import { Button as MobileButton, Card as MobileCard, Form as MobileForm, Input as MobileInput, NoticeBar } from 'antd-mobile';
import { useIsMobile } from '../responsive';
import type { LoginFormValues } from '../types';
import { BuildVersion } from './BuildVersion';

const LOGIN_OPERATION_STATS = [
  { label: '题库覆盖', value: '910', suffix: '题' },
  { label: '章节拆解', value: '14', suffix: '章' },
  { label: '知识点', value: '250', suffix: '个' },
] as const;
const LOGIN_SIGNAL_ITEMS = [
  { icon: <BarChartOutlined />, title: '数据驾驶舱', text: '正确率 / 进度 / 错题压力' },
  { icon: <ThunderboltOutlined />, title: '强化队列', text: '高频题 / 错题 / 待复习' },
  { icon: <CheckCircleOutlined />, title: '考试状态', text: '分数趋势 / 章节掌握度' },
] as const;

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
        <BuildVersion className="loginBuildVersion" />
      </div>
    );
  }

  return (
    <div className="loginPage desktopLoginPage">
      <section className="loginShell">
        <div className="loginVisualPanel">
          <div className="loginBrandLine">
            <span className="loginMark">
              <SafetyCertificateOutlined style={{ fontSize: 34 }} />
            </span>
            <div>
              <strong>HCIP 安全刷题</strong>
              <span>安全题库训练系统</span>
            </div>
          </div>
          <div className="loginHeroCopy">
            <h1>HCIP 安全题库训练台</h1>
            <p>题库态势 / 练习节奏 / 考试记录</p>
          </div>
          <div className="loginStatGrid">
            {LOGIN_OPERATION_STATS.map((item) => (
              <span key={item.label}>
                <strong>{item.value}</strong>
                <em>{item.suffix}</em>
                <small>{item.label}</small>
              </span>
            ))}
          </div>
          <div className="loginSignalList">
            {LOGIN_SIGNAL_ITEMS.map((item) => (
              <span key={item.title}>
                <i>{item.icon}</i>
                <strong>{item.title}</strong>
                <small>{item.text}</small>
              </span>
            ))}
          </div>
        </div>
        <ProCard className="loginFormCard" bordered>
          <div className="loginFormHeader">
            <span className="loginMark">
              <SafetyCertificateOutlined style={{ fontSize: 30 }} />
            </span>
            <div>
              <h2>账号登录</h2>
              <p>进入学习工作台</p>
            </div>
          </div>
          {errorMessage && <Alert type="error" message={errorMessage} showIcon className="loginAlert" />}
          <ProForm<LoginFormValues>
            className="loginForm"
            initialValues={{ username: 'admin', password: '' }}
            submitter={{
              searchConfig: { submitText: '登录' },
              submitButtonProps: {
                icon: <SafetyCertificateOutlined />,
                loading: submitting,
                block: true,
                size: 'large',
              },
              resetButtonProps: false,
            }}
            onFinish={submitLogin}
          >
            <ProFormText
              name="username"
              label="账号"
              fieldProps={{ allowClear: true, autoComplete: 'username', placeholder: '请输入账号', size: 'large' }}
              rules={[{ required: true, message: '请输入账号' }]}
            />
            <ProFormText.Password
              name="password"
              label="密码"
              fieldProps={{ allowClear: true, autoComplete: 'current-password', placeholder: '请输入密码', size: 'large' }}
              rules={[{ required: true, message: '请输入密码' }]}
            />
          </ProForm>
        </ProCard>
      </section>
      <BuildVersion className="loginBuildVersion" />
    </div>
  );
}
