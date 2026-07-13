import { describe, expect, it } from 'vitest';
import { ACTIVE_PRODUCT_CONTEXT, resolveActiveQuestionBankId } from '@xqq-study/shared';
import { QUESTION_BANK_OPTIONS } from '../src/constants.js';

describe('active product context', () => {
  it('exposes AI trainer as the only active product context', () => {
    expect(ACTIVE_PRODUCT_CONTEXT).toEqual(expect.objectContaining({
      key: 'ai-trainer',
      brandName: '人工智能训练师刷题',
      questionBankExamId: 2026070501,
      totalQuestions: 500,
    }));
    expect(QUESTION_BANK_OPTIONS).toHaveLength(1);
    expect(QUESTION_BANK_OPTIONS[0]?.examId).toBe(2026070501);
  });

  it('resolves the active database question bank id by exam id', () => {
    const questionBanks = [
      { id: 17, examId: 1337 },
      { id: 29, examId: 2026070501 },
    ] as const;

    expect(resolveActiveQuestionBankId(questionBanks)).toBe(29);
    expect(() => resolveActiveQuestionBankId([])).toThrow('活动人工智能题库未出现在题库列表中');
  });
});
