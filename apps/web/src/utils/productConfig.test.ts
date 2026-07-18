import { ACTIVE_PRODUCT_CONTEXT, type PublicAppConfig } from '@xqq-study/shared';
import { describe, expect, it, vi } from 'vitest';
import * as productConfigModule from './productConfig';

type ProductConfigModule = typeof productConfigModule & {
  resolveProductConfig?: (input: unknown) => {
    config: PublicAppConfig;
    activeQuestionBank: PublicAppConfig['practice']['questionBanks'][number];
  };
  canAutoStartPractice?: (input: {
    activeView: string;
    isLoading: boolean;
    user: unknown | null;
    practiceState: unknown | null;
    publicConfig: unknown;
  }) => boolean;
  runAutomaticPracticeStart?: (input: {
    activeView: string;
    isLoading: boolean;
    user: unknown | null;
    practiceState: unknown | null;
    publicConfig: unknown;
    activateNavigation: (viewName: string) => Promise<void>;
  }) => Promise<boolean>;
};

const { resolveProductConfig, canAutoStartPractice, runAutomaticPracticeStart } = productConfigModule as ProductConfigModule;

function createValidPublicConfig(): PublicAppConfig {
  return {
    product: ACTIVE_PRODUCT_CONTEXT,
    practice: {
      totalQuestions: 500,
      questionBanks: [
        {
          id: 17,
          examId: 1337,
          title: '历史题库',
          totalQuestions: 910,
          description: '历史配置',
        },
        {
          id: 29,
          examId: ACTIVE_PRODUCT_CONTEXT.questionBankExamId,
          title: '人工智能训练师',
          totalQuestions: 500,
          description: '活动题库',
        },
      ],
      defaultBatchSize: 20,
      wrongFavoriteMax: 200,
      cramPackMax: 100,
      maxBatchSize: 500,
      modes: [],
    },
    exam: {
      defaultQuestionCount: 60,
      minQuestionCount: 10,
      maxQuestionCount: 500,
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
      maxDailyGoal: 500,
      defaultTargetScore: 85,
      maxTargetScore: 100,
      defaultReminderTime: '20:30',
    },
    ai: {
      memoryAidKinds: ['mnemonic'],
    },
  };
}

function withConfigChange(
  mutateConfig: (config: Record<string, unknown>) => void,
): unknown {
  const config = structuredClone(createValidPublicConfig()) as unknown as Record<string, unknown>;
  mutateConfig(config);
  return config;
}

describe('resolveProductConfig', () => {
  it('resolves the single active question bank from a valid unknown value', () => {
    expect(resolveProductConfig).toBeTypeOf('function');
    if (!resolveProductConfig) {
      return;
    }
    const publicConfig = createValidPublicConfig();

    const resolution = resolveProductConfig(publicConfig);

    expect(resolution.config).toBe(publicConfig);
    expect(resolution.activeQuestionBank.id).toBe(29);
  });

  it.each([
    ['product', withConfigChange((config) => { delete config.product; }), '公开配置缺少 product'],
    ['practice', withConfigChange((config) => { delete config.practice; }), '公开配置缺少 practice'],
    ['questionBanks', withConfigChange((config) => {
      (config.practice as Record<string, unknown>).questionBanks = 'invalid';
    }), '公开配置 practice.questionBanks 必须为数组'],
  ])('rejects a missing or malformed %s container', (_fieldName, invalidConfig, expectedMessage) => {
    expect(resolveProductConfig).toBeTypeOf('function');
    if (!resolveProductConfig) {
      return;
    }

    expect(() => resolveProductConfig(invalidConfig)).toThrowError(expectedMessage);
  });

  it.each([0, -1, 1.5, '2026070501', Number.MAX_SAFE_INTEGER + 1])(
    'rejects invalid product.questionBankExamId %j',
    (invalidExamId) => {
      expect(resolveProductConfig).toBeTypeOf('function');
      if (!resolveProductConfig) {
        return;
      }
      const invalidConfig = withConfigChange((config) => {
        (config.product as Record<string, unknown>).questionBankExamId = invalidExamId;
      });

      expect(() => resolveProductConfig(invalidConfig)).toThrowError(
        '公开配置 product.questionBankExamId 必须为正安全整数',
      );
    },
  );

  it.each([
    ['id', 0],
    ['id', -1],
    ['id', 1.5],
    ['id', '29'],
    ['id', Number.MAX_SAFE_INTEGER + 1],
    ['examId', 0],
    ['examId', -1],
    ['examId', 1.5],
    ['examId', '2026070501'],
    ['examId', Number.MAX_SAFE_INTEGER + 1],
  ])('rejects invalid question bank %s value %j', (fieldName, invalidValue) => {
    expect(resolveProductConfig).toBeTypeOf('function');
    if (!resolveProductConfig) {
      return;
    }
    const invalidConfig = withConfigChange((config) => {
      const questionBanks = (config.practice as { questionBanks: Array<Record<string, unknown>> }).questionBanks;
      questionBanks[1]![fieldName] = invalidValue;
    });

    expect(() => resolveProductConfig(invalidConfig)).toThrowError(
      `公开配置 practice.questionBanks[1].${fieldName} 必须为正安全整数`,
    );
  });

  it('rejects a missing active question bank', () => {
    expect(resolveProductConfig).toBeTypeOf('function');
    if (!resolveProductConfig) {
      return;
    }
    const invalidConfig = withConfigChange((config) => {
      const practice = config.practice as { questionBanks: Array<Record<string, unknown>> };
      practice.questionBanks = practice.questionBanks.slice(0, 1);
    });

    expect(() => resolveProductConfig(invalidConfig)).toThrowError('活动人工智能题库未出现在公开配置中');
  });

  it('rejects duplicate active question banks', () => {
    expect(resolveProductConfig).toBeTypeOf('function');
    if (!resolveProductConfig) {
      return;
    }
    const invalidConfig = withConfigChange((config) => {
      const practice = config.practice as { questionBanks: Array<Record<string, unknown>> };
      practice.questionBanks.push({ ...practice.questionBanks[1]!, id: 30 });
    });

    expect(() => resolveProductConfig(invalidConfig)).toThrowError('活动人工智能题库在公开配置中重复');
  });

  it('rejects duplicate database ids even when the exam ids differ', () => {
    expect(resolveProductConfig).toBeTypeOf('function');
    if (!resolveProductConfig) {
      return;
    }
    const invalidConfig = withConfigChange((config) => {
      const practice = config.practice as { questionBanks: Array<Record<string, unknown>> };
      practice.questionBanks[0]!.id = practice.questionBanks[1]!.id;
    });

    expect(() => resolveProductConfig(invalidConfig)).toThrowError('公开配置 practice.questionBanks 存在重复 id');
  });
});

describe('practice auto-start guard', () => {
  it('blocks automatic practice startup when the public config is invalid', () => {
    expect(canAutoStartPractice).toBeTypeOf('function');
    if (!canAutoStartPractice) {
      return;
    }
    const invalidConfig = withConfigChange((config) => {
      (config.practice as { questionBanks: unknown[] }).questionBanks = [];
    });

    expect(canAutoStartPractice({
      activeView: 'practice',
      isLoading: false,
      user: { id: 1, username: 'existing-user' },
      practiceState: null,
      publicConfig: invalidConfig,
    })).toBe(false);
    expect(canAutoStartPractice({
      activeView: 'practice',
      isLoading: false,
      user: { id: 1, username: 'existing-user' },
      practiceState: null,
      publicConfig: createValidPublicConfig(),
    })).toBe(true);
  });

  it('does not invoke the navigation callback when automatic startup receives invalid config', async () => {
    expect(runAutomaticPracticeStart).toBeTypeOf('function');
    if (!runAutomaticPracticeStart) {
      return;
    }
    const activateNavigation = vi.fn().mockResolvedValue(undefined);

    const didStartPractice = await runAutomaticPracticeStart({
      activeView: 'practice',
      isLoading: false,
      user: { id: 1, username: 'existing-user' },
      practiceState: null,
      publicConfig: withConfigChange((config) => {
        (config.practice as { questionBanks: unknown[] }).questionBanks = [];
      }),
      activateNavigation,
    });

    expect(didStartPractice).toBe(false);
    expect(activateNavigation).not.toHaveBeenCalled();
  });
});
