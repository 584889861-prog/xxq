import type { PublicAppConfig, StudyBaseLevel, StudyPlan, StudyPlanIntensity, UserProfileSettings } from '../api/client';
import { STUDY_PLAN_CONSTANTS } from '../constants';
import { resolveDefaultQuestionBank } from './productConfig';

const DEFAULT_PROFILE_SETTINGS_LOAD_ERROR_MESSAGE = '个人设置加载失败';
const DEFAULT_STUDY_PLAN_LOAD_ERROR_MESSAGE = '学习计划加载失败';

export interface StudyPlanQuickFormValues {
  examName: string;
  examDate: string;
  targetScore: number;
  reminderTime: string | null;
  dailyMinutesWeekday: number;
  dailyMinutesWeekend: number;
  baseLevel: StudyBaseLevel;
  planIntensity: StudyPlanIntensity;
  secondRound: boolean;
  mockExamEnabled: boolean;
}

export type StudyPlanQuickEditPayload = Omit<StudyPlan, 'generatedPlan' | 'updatedAt'>;
export type StudyPlanUpdateValues = Partial<
  StudyPlanQuickFormValues & Pick<StudyPlanQuickEditPayload, 'questionBankId' | 'dailyGoal' | 'totalQuestions'>
>;

export type AsyncContentLoadState<T> =
  | { status: 'loading' }
  | { status: 'ready'; value: T }
  | { status: 'error'; errorMessage: string };

export type StudyPlanLoadState =
  | { status: 'loading' }
  | { status: 'ready'; plan: StudyPlan | null }
  | { status: 'error'; errorMessage: string };

export interface ProfileSettingsContentLoadResult {
  profileSettings:
    | { status: 'ready'; settings: UserProfileSettings }
    | { status: 'error'; errorMessage: string };
  studyPlan:
    | { status: 'ready'; plan: StudyPlan | null }
    | { status: 'error'; errorMessage: string };
}

export function createStudyPlanQuickEditFormValues(
  currentPlan: StudyPlan | null,
  publicConfig: PublicAppConfig,
): StudyPlanQuickFormValues {
  if (!currentPlan) {
    return createDefaultStudyPlanQuickFormValues(publicConfig);
  }
  return {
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
  };
}

export function createStudyPlanQuickEditPayload(
  values: StudyPlanUpdateValues,
  currentPlan: StudyPlan | null,
  publicConfig: PublicAppConfig,
): StudyPlanQuickEditPayload {
  const baselinePayload = currentPlan
    ? createPayloadFromExistingPlan(currentPlan)
    : createPayloadFromProductDefaults(publicConfig);
  return {
    ...baselinePayload,
    questionBankId: resolveProvidedValue(values.questionBankId, baselinePayload.questionBankId),
    dailyGoal: resolveProvidedValue(values.dailyGoal, baselinePayload.dailyGoal),
    totalQuestions: resolveProvidedValue(values.totalQuestions, baselinePayload.totalQuestions),
    examName: resolveProvidedValue(values.examName, baselinePayload.examName),
    examDate: resolveProvidedValue(values.examDate, baselinePayload.examDate),
    targetScore: resolveProvidedValue(values.targetScore, baselinePayload.targetScore),
    reminderTime: resolveProvidedValue(values.reminderTime, baselinePayload.reminderTime),
    dailyMinutesWeekday: resolveProvidedValue(values.dailyMinutesWeekday, baselinePayload.dailyMinutesWeekday),
    dailyMinutesWeekend: resolveProvidedValue(values.dailyMinutesWeekend, baselinePayload.dailyMinutesWeekend),
    baseLevel: resolveProvidedValue(values.baseLevel, baselinePayload.baseLevel),
    planIntensity: resolveProvidedValue(values.planIntensity, baselinePayload.planIntensity),
    secondRound: resolveProvidedValue(values.secondRound, baselinePayload.secondRound),
    mockExamEnabled: resolveProvidedValue(values.mockExamEnabled, baselinePayload.mockExamEnabled),
  };
}

export async function loadProfileSettingsContent(input: {
  loadProfileSettings: () => Promise<{ settings: UserProfileSettings }>;
  loadStudyPlan: () => Promise<{ plan: StudyPlan | null }>;
}): Promise<ProfileSettingsContentLoadResult> {
  const [profileSettingsResult, studyPlanResult] = await Promise.allSettled([
    input.loadProfileSettings(),
    input.loadStudyPlan(),
  ]);
  return {
    profileSettings: profileSettingsResult.status === 'fulfilled'
      ? { status: 'ready', settings: profileSettingsResult.value.settings }
      : { status: 'error', errorMessage: getErrorMessage(profileSettingsResult.reason, DEFAULT_PROFILE_SETTINGS_LOAD_ERROR_MESSAGE) },
    studyPlan: studyPlanResult.status === 'fulfilled'
      ? { status: 'ready', plan: studyPlanResult.value.plan }
      : { status: 'error', errorMessage: getErrorMessage(studyPlanResult.reason, DEFAULT_STUDY_PLAN_LOAD_ERROR_MESSAGE) },
  };
}

export function canSaveStudyPlan(studyPlanLoadState: Pick<StudyPlanLoadState, 'status'>): boolean {
  return studyPlanLoadState.status === 'ready';
}

export function resolveStudyPlanMaximumTotalQuestions(
  currentPlan: StudyPlan | null,
  publicConfig: PublicAppConfig,
): number {
  const activeQuestionBankTotalQuestions = resolveDefaultQuestionBank(publicConfig).totalQuestions;
  return Math.max(activeQuestionBankTotalQuestions, currentPlan?.totalQuestions ?? 0);
}

function createDefaultStudyPlanQuickFormValues(publicConfig: PublicAppConfig): StudyPlanQuickFormValues {
  return {
    examName: publicConfig.product.examName,
    examDate: createFutureDateValue(STUDY_PLAN_CONSTANTS.DEFAULT_EXAM_DATE_OFFSET_DAYS),
    targetScore: publicConfig.studyPlan.defaultTargetScore,
    reminderTime: publicConfig.studyPlan.defaultReminderTime,
    dailyMinutesWeekday: STUDY_PLAN_CONSTANTS.DEFAULT_DAILY_MINUTES_WEEKDAY,
    dailyMinutesWeekend: STUDY_PLAN_CONSTANTS.DEFAULT_DAILY_MINUTES_WEEKEND,
    baseLevel: 'zero',
    planIntensity: 'standard',
    secondRound: false,
    mockExamEnabled: true,
  };
}

function createPayloadFromExistingPlan(currentPlan: StudyPlan): StudyPlanQuickEditPayload {
  const { generatedPlan: _generatedPlan, updatedAt: _updatedAt, ...payload } = currentPlan;
  return payload;
}

function createPayloadFromProductDefaults(publicConfig: PublicAppConfig): StudyPlanQuickEditPayload {
  const activeQuestionBank = resolveDefaultQuestionBank(publicConfig);
  return {
    ...createDefaultStudyPlanQuickFormValues(publicConfig),
    questionBankId: activeQuestionBank.id,
    dailyGoal: publicConfig.studyPlan.defaultDailyGoal,
    totalQuestions: activeQuestionBank.totalQuestions,
  };
}

function resolveProvidedValue<T>(providedValue: T | undefined, fallbackValue: T): T {
  return providedValue === undefined ? fallbackValue : providedValue;
}

function getErrorMessage(error: unknown, fallbackMessage: string): string {
  return error instanceof Error && error.message ? error.message : fallbackMessage;
}

function createFutureDateValue(offsetDays: number): string {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}
