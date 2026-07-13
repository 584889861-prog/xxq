import type { PublicAppConfig, PublicQuestionBankOption } from '@xqq-study/shared';

const MISSING_PRODUCT_ERROR_MESSAGE = '公开配置缺少 product';
const MISSING_PRACTICE_ERROR_MESSAGE = '公开配置缺少 practice';
const INVALID_QUESTION_BANKS_ERROR_MESSAGE = '公开配置 practice.questionBanks 必须为数组';
const MISSING_ACTIVE_QUESTION_BANK_ERROR_MESSAGE = '活动人工智能题库未出现在公开配置中';
const DUPLICATE_ACTIVE_QUESTION_BANK_ERROR_MESSAGE = '活动人工智能题库在公开配置中重复';
const DUPLICATE_QUESTION_BANK_ID_ERROR_MESSAGE = '公开配置 practice.questionBanks 存在重复 id';

export interface ProductConfigResolution {
  config: PublicAppConfig;
  activeQuestionBank: PublicQuestionBankOption;
}

export function resolveProductConfig(input: unknown): ProductConfigResolution {
  const configRecord = requireRecord(input, '公开配置必须为对象');
  const productRecord = requireRecord(configRecord.product, MISSING_PRODUCT_ERROR_MESSAGE);
  const practiceRecord = requireRecord(configRecord.practice, MISSING_PRACTICE_ERROR_MESSAGE);
  const activeQuestionBankExamId = requirePositiveSafeInteger(
    productRecord.questionBankExamId,
    '公开配置 product.questionBankExamId 必须为正安全整数',
  );
  if (!Array.isArray(practiceRecord.questionBanks)) {
    throw new Error(INVALID_QUESTION_BANKS_ERROR_MESSAGE);
  }

  const questionBankIds = new Set<number>();
  const questionBanks = practiceRecord.questionBanks.map((questionBank, questionBankIndex) => {
    const questionBankRecord = requireRecord(
      questionBank,
      `公开配置 practice.questionBanks[${questionBankIndex}] 必须为对象`,
    );
    const questionBankId = requirePositiveSafeInteger(
      questionBankRecord.id,
      `公开配置 practice.questionBanks[${questionBankIndex}].id 必须为正安全整数`,
    );
    if (questionBankIds.has(questionBankId)) {
      throw new Error(DUPLICATE_QUESTION_BANK_ID_ERROR_MESSAGE);
    }
    questionBankIds.add(questionBankId);
    requirePositiveSafeInteger(
      questionBankRecord.examId,
      `公开配置 practice.questionBanks[${questionBankIndex}].examId 必须为正安全整数`,
    );
    return questionBankRecord;
  });
  const activeQuestionBanks = questionBanks.filter((questionBank) => (
    questionBank.examId === activeQuestionBankExamId
  ));
  if (activeQuestionBanks.length === 0) {
    throw new Error(MISSING_ACTIVE_QUESTION_BANK_ERROR_MESSAGE);
  }
  if (activeQuestionBanks.length > 1) {
    throw new Error(DUPLICATE_ACTIVE_QUESTION_BANK_ERROR_MESSAGE);
  }

  return {
    config: input as PublicAppConfig,
    activeQuestionBank: activeQuestionBanks[0] as unknown as PublicQuestionBankOption,
  };
}

export function resolveDefaultQuestionBank(input: unknown): PublicQuestionBankOption {
  return resolveProductConfig(input).activeQuestionBank;
}

export function resolveDefaultQuestionBankId(input: unknown): number {
  return resolveDefaultQuestionBank(input).id;
}

export function canAutoStartPractice(input: {
  activeView: string;
  isLoading: boolean;
  user: unknown | null;
  practiceState: unknown | null;
  publicConfig: unknown;
}): boolean {
  if (
    input.activeView !== 'practice'
    || input.isLoading
    || !input.user
    || input.practiceState
    || !input.publicConfig
  ) {
    return false;
  }
  try {
    resolveProductConfig(input.publicConfig);
    return true;
  } catch {
    return false;
  }
}

export async function runAutomaticPracticeStart<ViewName extends string>(input: {
  activeView: ViewName;
  isLoading: boolean;
  user: unknown | null;
  practiceState: unknown | null;
  publicConfig: unknown;
  activateNavigation: (viewName: ViewName) => Promise<void>;
}): Promise<boolean> {
  if (!canAutoStartPractice(input)) {
    return false;
  }
  await input.activateNavigation(input.activeView);
  return true;
}

function requireRecord(value: unknown, errorMessage: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(errorMessage);
  }
  return value as Record<string, unknown>;
}

function requirePositiveSafeInteger(value: unknown, errorMessage: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0) {
    throw new Error(errorMessage);
  }
  return value;
}
