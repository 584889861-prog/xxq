import { ACTIVE_PRODUCT_CONTEXT, type PublicAppConfig } from '@xqq-study/shared';
import { describe, expect, it, vi } from 'vitest';
import type { StudyPlan, TodayStudyTask, UserProfileSettings } from '../api/client';
import * as studyPlanPanelModule from '../pages/StudyPlanPanel';
import * as studyPlanQuickEditModule from '../utils/studyPlanQuickEdit';

interface StudyPlanQuickFormValues {
  examName: string;
  examDate: string;
  targetScore: number;
  reminderTime: string | null;
  dailyMinutesWeekday: number;
  dailyMinutesWeekend: number;
  baseLevel: StudyPlan['baseLevel'];
  planIntensity: StudyPlan['planIntensity'];
  secondRound: boolean;
  mockExamEnabled: boolean;
}

type StudyPlanQuickEditModule = typeof studyPlanQuickEditModule & {
  createStudyPlanQuickEditFormValues?: (
    currentPlan: StudyPlan | null,
    publicConfig: PublicAppConfig,
  ) => StudyPlanQuickFormValues;
  createStudyPlanQuickEditPayload?: (
    values: Partial<StudyPlanQuickFormValues & Pick<StudyPlan, 'questionBankId' | 'dailyGoal' | 'totalQuestions'>>,
    currentPlan: StudyPlan | null,
    publicConfig: PublicAppConfig,
  ) => Record<string, unknown>;
  loadProfileSettingsContent?: (input: {
    loadProfileSettings: () => Promise<{ settings: UserProfileSettings }>;
    loadStudyPlan: () => Promise<{ plan: StudyPlan | null }>;
  }) => Promise<{
    profileSettings: { status: 'ready'; settings: UserProfileSettings } | { status: 'error'; errorMessage: string };
    studyPlan: { status: 'ready'; plan: StudyPlan | null } | { status: 'error'; errorMessage: string };
  }>;
  canSaveStudyPlan?: (studyPlanLoadState: { status: 'ready' | 'error' | 'loading' }) => boolean;
  resolveStudyPlanMaximumTotalQuestions?: (
    currentPlan: StudyPlan | null,
    publicConfig: PublicAppConfig,
  ) => number;
};

type StudyPlanPanelModule = typeof studyPlanPanelModule & {
  validateStudyPlanReminderTime?: (rule: unknown, reminderTime: unknown) => Promise<void>;
  createStudyPlanPanelDerivedState?: (input: {
    currentPlan: StudyPlan | null;
    publicConfig: PublicAppConfig;
    task: TodayStudyTask | null;
    previewInput: {
      examDate: string;
      totalQuestions: number;
      dailyMinutesWeekday: number;
      dailyMinutesWeekend: number;
      baseLevel: StudyPlan['baseLevel'];
      planIntensity: StudyPlan['planIntensity'];
      secondRound: boolean;
      mockExamEnabled: boolean;
    };
  }) => {
    maximumEditableTotalQuestions: number;
    generatedPlanPreview: { totalQuestions: number };
    planProgressView: {
      totalQuestions: number;
      remainingQuestionCount: number;
      estimatedCompletionDays: number;
    } | null;
  };
};

const {
  createStudyPlanQuickEditFormValues,
  createStudyPlanQuickEditPayload,
  loadProfileSettingsContent,
  canSaveStudyPlan,
  resolveStudyPlanMaximumTotalQuestions,
} = studyPlanQuickEditModule as StudyPlanQuickEditModule;

const {
  validateStudyPlanReminderTime,
  createStudyPlanPanelDerivedState,
} = studyPlanPanelModule as StudyPlanPanelModule;

function createPublicConfig(): PublicAppConfig {
  return {
    product: ACTIVE_PRODUCT_CONTEXT,
    practice: {
      totalQuestions: 300,
      questionBanks: [
        {
          id: 99,
          examId: ACTIVE_PRODUCT_CONTEXT.questionBankExamId,
          title: '人工智能训练师',
          totalQuestions: 300,
          description: '活动题库',
        },
      ],
      defaultBatchSize: 20,
      wrongFavoriteMax: 200,
      cramPackMax: 100,
      maxBatchSize: 300,
      modes: [],
    },
    exam: {
      defaultQuestionCount: 60,
      minQuestionCount: 10,
      maxQuestionCount: 300,
      defaultDurationMinutes: 90,
      maxDurationMinutes: 600,
      questionTypes: ['单选'],
      defaultQuestionTypePoints: {
        判断: 1,
        单选: 1,
        多选: 1,
        填空: 1,
        拖拽: 1,
        连线: 1,
      },
      minQuestionTypePoint: 1,
      maxQuestionTypePoint: 20,
    },
    studyPlan: {
      defaultDailyGoal: 60,
      maxDailyGoal: 300,
      defaultTargetScore: 85,
      maxTargetScore: 100,
      defaultReminderTime: '20:30',
    },
    ai: {
      memoryAidKinds: ['mnemonic'],
    },
  };
}

function createExistingStudyPlan(): StudyPlan {
  return {
    examName: '用户已有 AI 目标',
    questionBankId: 41,
    examDate: '2026-11-08',
    dailyGoal: 37,
    targetScore: 93,
    reminderTime: null,
    totalQuestions: 487,
    dailyMinutesWeekday: 95,
    dailyMinutesWeekend: 155,
    baseLevel: 'basic',
    planIntensity: 'sprint',
    secondRound: true,
    mockExamEnabled: false,
    generatedPlan: {
      remainingDays: 118,
      totalQuestions: 487,
      dailyNewQuestions: 4,
      dailyReviewQuestions: 2,
      dailyWrongQuestions: 1,
      mockExamEveryDays: 7,
      estimatedMinutes: 95,
      strategyLabel: '已有策略',
      phaseSummary: [],
    },
    updatedAt: '2026-07-13T08:00:00.000Z',
  };
}

function createProfileSettings(): UserProfileSettings {
  return {
    displayName: '学习者',
    bio: '',
    defaultPracticeMode: 'sequential',
    defaultPracticeRunMode: 'normal',
    defaultBatchSize: 20,
    skipMasteredByDefault: false,
    autoAdvanceOnCorrect: true,
    revealAnswerOnWrong: true,
    dailyStudyMinutes: 120,
    reviewTaskIntensity: 'standard',
    reviewStudyMode: 'answer',
    defaultExamQuestionCount: 60,
    defaultExamDurationMinutes: 90,
    enableDailyReminder: true,
    updatedAt: '2026-07-13T08:00:00.000Z',
  };
}

function createTodayStudyTask(): TodayStudyTask {
  return {
    dailyQuestionGoal: 4,
    unattemptedCount: 300,
    goalProgress: {
      totalQuestions: 487,
      answeredQuestionCount: 187,
      masteredQuestionCount: 120,
    },
    sprintPlan: {
      cramPackGoal: 100,
    },
  } as TodayStudyTask;
}

const STUDY_PLAN_PREVIEW_INPUT = {
  examDate: '2999-12-31',
  totalQuestions: 487,
  dailyMinutesWeekday: 95,
  dailyMinutesWeekend: 155,
  baseLevel: 'basic' as const,
  planIntensity: 'sprint' as const,
  secondRound: true,
  mockExamEnabled: false,
};

describe('study plan quick edit behavior', () => {
  it('accepts a cleared reminder in the actual form validator and keeps null in the payload', async () => {
    expect(validateStudyPlanReminderTime).toBeTypeOf('function');
    expect(createStudyPlanQuickEditPayload).toBeTypeOf('function');
    if (!validateStudyPlanReminderTime || !createStudyPlanQuickEditPayload) {
      return;
    }
    const currentPlan = createExistingStudyPlan();

    await expect(validateStudyPlanReminderTime({}, null)).resolves.toBeUndefined();
    const payload = createStudyPlanQuickEditPayload({ reminderTime: null }, currentPlan, createPublicConfig());

    expect(payload.reminderTime).toBeNull();
  });

  it('uses the existing 487-question plan for preview, overview progress and daily cadence inputs', () => {
    expect(createStudyPlanPanelDerivedState).toBeTypeOf('function');
    if (!createStudyPlanPanelDerivedState) {
      return;
    }
    const publicConfig = createPublicConfig();
    const task = createTodayStudyTask();

    const existingPlanState = createStudyPlanPanelDerivedState({
      currentPlan: createExistingStudyPlan(),
      publicConfig,
      task,
      previewInput: STUDY_PLAN_PREVIEW_INPUT,
    });
    const newPlanState = createStudyPlanPanelDerivedState({
      currentPlan: null,
      publicConfig,
      task,
      previewInput: STUDY_PLAN_PREVIEW_INPUT,
    });

    expect(existingPlanState.maximumEditableTotalQuestions).toBe(487);
    expect(existingPlanState.generatedPlanPreview.totalQuestions).toBe(487);
    expect(existingPlanState.planProgressView).toEqual(expect.objectContaining({
      totalQuestions: 487,
      remainingQuestionCount: 300,
      estimatedCompletionDays: 75,
    }));
    expect(newPlanState.maximumEditableTotalQuestions).toBe(300);
    expect(newPlanState.generatedPlanPreview.totalQuestions).toBe(300);
    expect(newPlanState.planProgressView).toEqual(expect.objectContaining({
      totalQuestions: 300,
      remainingQuestionCount: 113,
      estimatedCompletionDays: 29,
    }));
  });

  it('uses an existing plan verbatim when filling the quick form', () => {
    expect(createStudyPlanQuickEditFormValues).toBeTypeOf('function');
    if (!createStudyPlanQuickEditFormValues) {
      return;
    }
    const currentPlan = createExistingStudyPlan();

    const formValues = createStudyPlanQuickEditFormValues(currentPlan, createPublicConfig());

    expect(formValues).toEqual({
      examName: currentPlan.examName,
      examDate: currentPlan.examDate,
      targetScore: currentPlan.targetScore,
      reminderTime: currentPlan.reminderTime,
      dailyMinutesWeekday: currentPlan.dailyMinutesWeekday,
      dailyMinutesWeekend: currentPlan.dailyMinutesWeekend,
      baseLevel: currentPlan.baseLevel,
      planIntensity: currentPlan.planIntensity,
      secondRound: currentPlan.secondRound,
      mockExamEnabled: currentPlan.mockExamEnabled,
    });
  });

  it('preserves every existing plan value that the quick form did not change', () => {
    expect(createStudyPlanQuickEditPayload).toBeTypeOf('function');
    if (!createStudyPlanQuickEditPayload) {
      return;
    }
    const currentPlan = createExistingStudyPlan();

    const payload = createStudyPlanQuickEditPayload({}, currentPlan, createPublicConfig());

    expect(payload).toEqual({
      examName: currentPlan.examName,
      questionBankId: currentPlan.questionBankId,
      examDate: currentPlan.examDate,
      dailyGoal: currentPlan.dailyGoal,
      targetScore: currentPlan.targetScore,
      reminderTime: currentPlan.reminderTime,
      totalQuestions: currentPlan.totalQuestions,
      dailyMinutesWeekday: currentPlan.dailyMinutesWeekday,
      dailyMinutesWeekend: currentPlan.dailyMinutesWeekend,
      baseLevel: currentPlan.baseLevel,
      planIntensity: currentPlan.planIntensity,
      secondRound: currentPlan.secondRound,
      mockExamEnabled: currentPlan.mockExamEnabled,
    });
  });

  it('uses active product defaults only when no plan exists', () => {
    expect(createStudyPlanQuickEditPayload).toBeTypeOf('function');
    if (!createStudyPlanQuickEditPayload) {
      return;
    }

    const payload = createStudyPlanQuickEditPayload({}, null, createPublicConfig());

    expect(payload).toEqual(expect.objectContaining({
      examName: ACTIVE_PRODUCT_CONTEXT.examName,
      questionBankId: 99,
      dailyGoal: 60,
      totalQuestions: 300,
      targetScore: 85,
      reminderTime: '20:30',
    }));
  });

  it('carries the existing daily goal while applying explicit goal-form edits', () => {
    expect(createStudyPlanQuickEditPayload).toBeTypeOf('function');
    if (!createStudyPlanQuickEditPayload) {
      return;
    }
    const currentPlan = createExistingStudyPlan();

    const payload = createStudyPlanQuickEditPayload({
      questionBankId: currentPlan.questionBankId,
      totalQuestions: 451,
      examDate: '2026-12-01',
      targetScore: 96,
    }, currentPlan, createPublicConfig());

    expect(payload).toEqual(expect.objectContaining({
      questionBankId: currentPlan.questionBankId,
      totalQuestions: 451,
      dailyGoal: currentPlan.dailyGoal,
      examDate: '2026-12-01',
      targetScore: 96,
    }));
  });

  it('keeps the existing larger total editable without lowering it to the active bank default', () => {
    expect(resolveStudyPlanMaximumTotalQuestions).toBeTypeOf('function');
    if (!resolveStudyPlanMaximumTotalQuestions) {
      return;
    }

    expect(resolveStudyPlanMaximumTotalQuestions(createExistingStudyPlan(), createPublicConfig())).toBe(487);
    expect(resolveStudyPlanMaximumTotalQuestions(null, createPublicConfig())).toBe(300);
  });

  it('keeps a failed plan request distinct from a confirmed null plan and supports retry', async () => {
    expect(loadProfileSettingsContent).toBeTypeOf('function');
    expect(canSaveStudyPlan).toBeTypeOf('function');
    if (!loadProfileSettingsContent || !canSaveStudyPlan) {
      return;
    }
    const profileSettings = createProfileSettings();
    const currentPlan = createExistingStudyPlan();
    const loadProfileSettings = vi.fn().mockResolvedValue({ settings: profileSettings });
    const loadStudyPlan = vi.fn()
      .mockRejectedValueOnce(new Error('学习计划网络失败'))
      .mockResolvedValueOnce({ plan: currentPlan });

    const failedResult = await loadProfileSettingsContent({ loadProfileSettings, loadStudyPlan });

    expect(failedResult.profileSettings).toEqual({ status: 'ready', settings: profileSettings });
    expect(failedResult.studyPlan).toEqual({ status: 'error', errorMessage: '学习计划网络失败' });
    expect(canSaveStudyPlan(failedResult.studyPlan)).toBe(false);

    const retryResult = await loadProfileSettingsContent({ loadProfileSettings, loadStudyPlan });

    expect(retryResult.studyPlan).toEqual({ status: 'ready', plan: currentPlan });
    expect(canSaveStudyPlan(retryResult.studyPlan)).toBe(true);
    expect(loadStudyPlan).toHaveBeenCalledTimes(2);
  });
});
