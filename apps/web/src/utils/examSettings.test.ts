import { describe, expect, it } from 'vitest';
import { createExamStartOptions } from './examSettings';

describe('exam settings helpers', () => {
  it('normalizes selected question types and weighted type scores for exam start', () => {
    expect(createExamStartOptions({
      questionCount: 2000,
      durationMinutes: 0,
      selectedQuestionTypes: ['单选', '多选', '单选', ''],
      questionTypePoints: {
        单选: 2,
        多选: 40,
      },
      defaultQuestionTypePoints: {
        单选: 1,
        多选: 3,
      },
      minQuestionCount: 10,
      maxQuestionCount: 910,
      maxDurationMinutes: 600,
      minQuestionTypePoint: 1,
      maxQuestionTypePoint: 20,
    })).toEqual({
      questionCount: 910,
      durationMinutes: 1,
      questionTypes: ['单选', '多选'],
      questionTypePoints: {
        单选: 2,
        多选: 20,
      },
    });
  });

  it('returns null when no question type is selected', () => {
    expect(createExamStartOptions({
      questionCount: 60,
      durationMinutes: 90,
      selectedQuestionTypes: [],
      questionTypePoints: {},
      defaultQuestionTypePoints: {},
      minQuestionCount: 10,
      maxQuestionCount: 910,
      maxDurationMinutes: 600,
      minQuestionTypePoint: 1,
      maxQuestionTypePoint: 20,
    })).toBeNull();
  });
});
