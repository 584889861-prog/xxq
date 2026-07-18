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

  it('routes automatic practice startup through the tested configuration boundary', () => {
    const rootSource = readFileSync(rootAppPath, 'utf8');

    expect(rootSource).toContain('void runAutomaticPracticeStart({');
    expect(rootSource).toContain('activateNavigation: async (viewName) => {');
    expect(rootSource).not.toContain('void activateNavigation(activeView)');
  });

  it('uses the single runtime config resolver before publishing refreshed config', () => {
    const controllerSource = readFileSync(appControllerPath, 'utf8');
    const refreshStart = controllerSource.indexOf('async function refreshDashboard');
    const refreshEnd = controllerSource.indexOf('async function handleLogin');
    const refreshSource = controllerSource.slice(refreshStart, refreshEnd);
    const validationIndex = refreshSource.indexOf('resolveProductConfig(');
    const publishIndex = refreshSource.indexOf('setPublicConfig(resolvedPublicConfig);');
    const rootSource = readFileSync(rootAppPath, 'utf8');

    expect(validationIndex).toBeGreaterThanOrEqual(0);
    expect(publishIndex).toBeGreaterThan(validationIndex);
    expect(rootSource).toContain('if (publicConfigErrorMessage)');
    expect(rootSource).toContain('if (!publicConfig)');
  });

  it('publishes login state only through the transactional session loader', () => {
    const controllerSource = readFileSync(appControllerPath, 'utf8');
    const loginStart = controllerSource.indexOf('async function handleLogin');
    const loginEnd = controllerSource.indexOf('async function handleLogout');
    const loginSource = controllerSource.slice(loginStart, loginEnd);

    expect(loginSource).toContain('await completeLoginSession({');
    expect(loginSource).toContain('setUser(snapshot.user);');
    expect(loginSource).not.toContain('setUser(response.user);');
    expect(loginSource).not.toContain('await refreshDashboard({ force: true });');
  });

  it('derives study plan defaults from the public product and active bank', () => {
    const source = readFileSync(studyPlanPanelPath, 'utf8');

    expect(source).toContain('publicConfig.product.examName');
    expect(source).toContain('resolveDefaultQuestionBankId(publicConfig)');
    expect(source).toContain('activeQuestionBank.totalQuestions');
    expect(source).toContain('setExamName(planResponse.plan.examName);');
    expect(source).toContain('setQuestionBankId(planResponse.plan.questionBankId);');
    expect(source).toContain('setTotalQuestions(planResponse.plan.totalQuestions);');
    expect(source).toContain('createStudyPlanQuickEditPayload');
    expect(source).not.toContain('DEFAULT_AI_PLAN_TOTAL_QUESTIONS');
    expect(source).not.toContain('STUDY_PLAN_CONSTANTS.DEFAULT_QUESTION_BANK_ID');
    expect(source).not.toContain('placeholder="HCIP-Security"');
  });

  it('blocks full-page plan saves until the existing plan request succeeds', () => {
    const source = readFileSync(studyPlanPanelPath, 'utf8');

    expect(source).toContain('if (!canSaveStudyPlan(studyPlanLoadState))');
    expect(source).toContain('disabled={!canSaveStudyPlan(studyPlanLoadState)}');
  });

  it('keeps a disabled existing reminder disabled when the full-page plan is saved', () => {
    const source = readFileSync(studyPlanPanelPath, 'utf8');

    expect(source).toContain('setReminderTime(planResponse.plan.reminderTime);');
    expect(source).toContain('values.reminderTime?.format(TIME_FORMAT) ?? null');
    expect(source).toContain('function parseReminderTime(reminderTime: string | null)');
  });
});
