import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ACTIVE_PRODUCT_CONTEXT, type PublicAppConfig } from '@xqq-study/shared';
import { describe, expect, it } from 'vitest';
import * as appControllerModule from './hooks/useAppController';

const rootAppPath = resolve(dirname(fileURLToPath(import.meta.url)), 'RootApp.tsx');
const appControllerPath = resolve(dirname(fileURLToPath(import.meta.url)), 'hooks/useAppController.ts');
const studyPlanPanelPath = resolve(dirname(fileURLToPath(import.meta.url)), 'pages/StudyPlanPanel.tsx');

function createPublicConfig(questionBanks: PublicAppConfig['practice']['questionBanks']): PublicAppConfig {
  return {
    product: ACTIVE_PRODUCT_CONTEXT,
    practice: {
      questionBanks,
    },
  } as unknown as PublicAppConfig;
}

describe('RootApp theme integration', () => {
  it('syncs dark mode to the document body for global feedback portals', () => {
    const source = readFileSync(rootAppPath, 'utf8');

    expect(source).toContain("document.body.dataset.xqqTheme = darkMode ? 'dark' : 'light';");
    expect(source).toContain("delete document.body.dataset.xqqTheme;");
  });

  it('uses the public AI trainer brand in the browser title', () => {
    const source = readFileSync(rootAppPath, 'utf8');

    expect(source).not.toContain('HCIP 安全刷题');
    expect(source).toContain('人工智能训练师');
    expect(source).toMatch(/publicConfig\?\.product\.brandName/u);
  });
});

describe('active question bank configuration', () => {
  const resolveDefaultQuestionBankId = (
    appControllerModule as typeof appControllerModule & {
      resolveDefaultQuestionBankId?: (config: PublicAppConfig) => number;
    }
  ).resolveDefaultQuestionBankId;

  it('resolves the database id by the active product exam id', () => {
    expect(resolveDefaultQuestionBankId).toBeTypeOf('function');
    if (!resolveDefaultQuestionBankId) {
      return;
    }
    const publicConfig = createPublicConfig([
      { id: 2, examId: 1001, title: '历史题库', totalQuestions: 910, description: '历史配置' },
      { id: 73, examId: ACTIVE_PRODUCT_CONTEXT.questionBankExamId, title: '人工智能训练师', totalQuestions: 500, description: '活动题库' },
    ]);

    expect(resolveDefaultQuestionBankId(publicConfig)).toBe(73);
  });

  it('fails explicitly when the active product bank is absent', () => {
    expect(resolveDefaultQuestionBankId).toBeTypeOf('function');
    if (!resolveDefaultQuestionBankId) {
      return;
    }
    const publicConfig = createPublicConfig([
      { id: 2, examId: 1001, title: '历史题库', totalQuestions: 910, description: '历史配置' },
    ]);

    expect(() => resolveDefaultQuestionBankId(publicConfig)).toThrowError('活动人工智能题库未出现在公开配置中');
  });

  it('uses the resolved bank id for dashboard data instead of database id 1', () => {
    const source = readFileSync(appControllerPath, 'utf8');

    expect(source).not.toContain("'/api/banks/1/categories'");
    expect(source).toContain('resolveDefaultQuestionBankId(publicConfig)');
  });

  it('preserves a successful session when bootstrap receives malformed public config', () => {
    const controllerSource = readFileSync(appControllerPath, 'utf8');
    const bootstrapStart = controllerSource.indexOf('async function fetchBootstrapAppSnapshot');
    const bootstrapEnd = controllerSource.indexOf('function getDashboardSnapshot');
    const bootstrapSource = controllerSource.slice(bootstrapStart, bootstrapEnd);
    const rootSource = readFileSync(rootAppPath, 'utf8');
    const malformedConfigGuardIndex = rootSource.indexOf('if (publicConfig && !hasActiveQuestionBank)');
    const anonymousUserGuardIndex = rootSource.indexOf('if (!user)');

    expect(bootstrapSource).not.toContain('resolveDefaultQuestionBankId(publicConfig);');
    expect(malformedConfigGuardIndex).toBeGreaterThanOrEqual(0);
    expect(anonymousUserGuardIndex).toBeGreaterThan(malformedConfigGuardIndex);
  });

  it('validates a refreshed config before publishing it and guards malformed config at the root', () => {
    const controllerSource = readFileSync(appControllerPath, 'utf8');
    const refreshStart = controllerSource.indexOf('async function refreshDashboard');
    const refreshEnd = controllerSource.indexOf('async function handleLogin');
    const refreshSource = controllerSource.slice(refreshStart, refreshEnd);
    const validationIndex = refreshSource.indexOf('resolveDefaultQuestionBankId(resolvedPublicConfig);');
    const publishIndex = refreshSource.indexOf('setPublicConfig(resolvedPublicConfig);');
    const rootSource = readFileSync(rootAppPath, 'utf8');

    expect(validationIndex).toBeGreaterThanOrEqual(0);
    expect(publishIndex).toBeGreaterThan(validationIndex);
    expect(rootSource).toContain('const hasActiveQuestionBank = Boolean(publicConfig?.practice.questionBanks.some');
    expect(rootSource).toContain('if (!publicConfig)');
  });

  it('loads and validates the latest config before publishing a new login session', () => {
    const controllerSource = readFileSync(appControllerPath, 'utf8');
    const loginStart = controllerSource.indexOf('async function handleLogin');
    const loginEnd = controllerSource.indexOf('async function handleLogout');
    const loginSource = controllerSource.slice(loginStart, loginEnd);
    const configFetchIndex = loginSource.indexOf("apiRequest<PublicAppConfig>('/api/config')");
    const validationIndex = loginSource.indexOf('resolveDefaultQuestionBankId(resolvedPublicConfig);');
    const publishSessionIndex = loginSource.indexOf('setUser(response.user);');

    expect(configFetchIndex).toBeGreaterThanOrEqual(0);
    expect(validationIndex).toBeGreaterThan(configFetchIndex);
    expect(publishSessionIndex).toBeGreaterThan(validationIndex);
    expect(loginSource).not.toContain('await refreshDashboard({ force: true });');
  });

  it('derives study plan defaults from the public product and active bank', () => {
    const source = readFileSync(studyPlanPanelPath, 'utf8');

    expect(source).toContain('publicConfig.product.examName');
    expect(source).toContain('resolveDefaultQuestionBankId(publicConfig)');
    expect(source).toContain('activeQuestionBank.totalQuestions');
    expect(source).toContain('plan.examName.trim() || publicConfig.product.examName');
    expect(source).not.toContain('setExamName(publicConfig.product.examName);');
    expect(source).not.toContain('DEFAULT_AI_PLAN_TOTAL_QUESTIONS');
    expect(source).not.toContain('STUDY_PLAN_CONSTANTS.DEFAULT_QUESTION_BANK_ID');
    expect(source).not.toContain('placeholder="HCIP-Security"');
  });
});
