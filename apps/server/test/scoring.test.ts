import { describe, expect, it } from 'vitest';
import { judgeAnswer, normalizeReferenceAnswer } from '../src/core/scoring.js';

describe('scoring', () => {
  it('judges single choice answers by normalized option key', () => {
    const referenceAnswer = normalizeReferenceAnswer('C', '单选');

    expect(judgeAnswer('单选', referenceAnswer, ['c']).isCorrect).toBe(true);
    expect(judgeAnswer('单选', referenceAnswer, ['D']).isCorrect).toBe(false);
  });

  it('judges multiple choice answers as a set while preserving reference order', () => {
    const referenceAnswer = normalizeReferenceAnswer('B，C，D', '多选');

    expect(referenceAnswer.values).toEqual(['B', 'C', 'D']);
    expect(judgeAnswer('多选', referenceAnswer, ['D', 'B', 'C']).isCorrect).toBe(true);
    expect(judgeAnswer('多选', referenceAnswer, ['B', 'C']).isCorrect).toBe(false);
  });

  it('judges compact multiple choice reference answers as option sets', () => {
    const referenceAnswer = normalizeReferenceAnswer('ABCD', '多选');

    expect(referenceAnswer.values).toEqual(['A', 'B', 'C', 'D']);
    expect(judgeAnswer('多选', referenceAnswer, ['A', 'B', 'C', 'D']).isCorrect).toBe(true);
  });

  it('judges true false answers by text rather than hardcoded option keys', () => {
    const referenceAnswer = normalizeReferenceAnswer('错', '判断');

    expect(judgeAnswer('判断', referenceAnswer, ['错']).isCorrect).toBe(true);
    expect(judgeAnswer('判断', referenceAnswer, ['A']).isCorrect).toBe(false);
  });

  it('judges imported true false answers when the reference answer uses option keys', () => {
    const positiveReferenceAnswer = normalizeReferenceAnswer('A', '判断');
    const negativeReferenceAnswer = normalizeReferenceAnswer('B', '判断');

    expect(judgeAnswer('判断', positiveReferenceAnswer, ['对']).isCorrect).toBe(true);
    expect(judgeAnswer('判断', negativeReferenceAnswer, ['错']).isCorrect).toBe(true);
    expect(judgeAnswer('判断', positiveReferenceAnswer, ['错']).isCorrect).toBe(false);
  });

  it('judges drag and connection answers as normalized mappings', () => {
    const referenceAnswer = normalizeReferenceAnswer('A-2，A-4，B-1，B-3', '拖拽');

    expect(judgeAnswer('拖拽', referenceAnswer, ['B-3', 'A-4', 'B-1', 'A-2']).isCorrect).toBe(true);
    expect(judgeAnswer('拖拽', referenceAnswer, ['A-2', 'B-4']).isCorrect).toBe(false);
  });

  it('judges fill answers after compacting spacing and common term variants', () => {
    const referenceAnswer = normalizeReferenceAnswer('模板', '填空');

    expect(judgeAnswer('填空', referenceAnswer, [' 模板 ']).isCorrect).toBe(true);
    expect(judgeAnswer('填空', referenceAnswer, ['模 板']).isCorrect).toBe(true);
    expect(judgeAnswer('填空', referenceAnswer, ['模版']).isCorrect).toBe(true);
  });
});
