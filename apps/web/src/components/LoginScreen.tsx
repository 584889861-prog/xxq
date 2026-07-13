
import { useState } from 'react';
import { BarChartOutlined, CheckCircleOutlined, SafetyCertificateOutlined, ThunderboltOutlined } from '@ant-design/icons';
import { Alert } from 'antd';
import { ProCard, ProForm, ProFormText } from '@ant-design/pro-components';
import { Button as MobileButton, Card as MobileCard, Form as MobileForm, Input as MobileInput, NoticeBar } from 'antd-mobile';
import type { PublicAppConfig } from '../api/client';
import { useIsMobile } from '../responsive';
import type { LoginFormValues } from '../types';
import { resolveProductConfig } from '../utils/productConfig';
import { BuildVersion } from './BuildVersion';

const DEFAULT_PRODUCT_SHORT_NAME = '人工智能训练师';
const LOGIN_SIGNAL_ITEMS = [
  { icon: <BarChartOutlined />, title: '数据驾驶舱', text: '正确率 / 进度 / 错题压力' },
  { icon: <ThunderboltOutlined />, title: '强化队列', text: '高频题 / 错题 / 待复习' },
  { icon: <CheckCircleOutlined />, title: '考试状态', text: '分数趋势 / 章节掌握度' },
] as const;

export function LoginScreen({
  errorMessage,
  publicConfig,
  onLogin,
  onError
}: {
  errorMessage: string;
  publicConfig: PublicAppConfig | null;
  onLogin: (username: string, password: string) => Promise<void>;
  onError: (message: string) => void;
}) {
  const isMobile = useIsMobile();
  const [submitting, setSubmitting] = useState(false);
  const productShortName = publicConfig?.product.shortName ?? DEFAULT_PRODUCT_SHORT_NAME;
  const productBrandName = publicConfig?.product.brandName ?? `${DEFAULT_PRODUCT_SHORT_NAME}刷题`;
  const productExamName = publicConfig?.product.examName ?? `${DEFAULT_PRODUCT_SHORT_NAME}初赛理论`;
  const loginOperationStats = createLoginOperationStats(publicConfig);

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
          <h1>{productBrandName}</h1>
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
              <strong>{productBrandName}</strong>
              <span>{productExamName}</span>
            </div>
          </div>
          <div className="loginHeroCopy">
            <h1>{productShortName}训练台</h1>
            <p>题库态势 / 练习节奏 / 考试记录</p>
          </div>
          {loginOperationStats.length > 0 && (
            <div className="loginStatGrid">
              {loginOperationStats.map((item) => (
                <span key={item.label}>
                  <strong>{item.value}</strong>
                  <em>{item.suffix}</em>
                  <small>{item.label}</small>
                </span>
              ))}
            </div>
          )}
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

function createLoginOperationStats(publicConfig: PublicAppConfig | null) {
  const activeQuestionBank = publicConfig ? resolveProductConfig(publicConfig).activeQuestionBank : null;
  const defaultPracticeBatchSize = publicConfig?.practice.defaultBatchSize;
  const defaultExamQuestionCount = publicConfig?.exam.defaultQuestionCount;
  if (!activeQuestionBank || !defaultPracticeBatchSize || !defaultExamQuestionCount) {
    return [];
  }

  return [
    { label: '题库题量', value: String(activeQuestionBank.totalQuestions), suffix: '题' },
    { label: '默认练习', value: String(defaultPracticeBatchSize), suffix: '题' },
    { label: '默认模考', value: String(defaultExamQuestionCount), suffix: '题' },
  ];
}
