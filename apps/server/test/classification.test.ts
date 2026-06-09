import { describe, expect, it } from 'vitest';
import { buildHeuristicClassification, validateClassificationCoverage } from '../src/core/classification.js';
import { loadQuestionBankFromFile } from '../src/core/question-bank.js';

const RAW_BANK_FILE = new URL('../../../data/raw/xiaoqiqiao_1337_questions_with_images.json', import.meta.url);

describe('classification', () => {
  it('generates a complete chapter and knowledge point mapping for every question', () => {
    const questionBank = loadQuestionBankFromFile(RAW_BANK_FILE);
    const classification = buildHeuristicClassification(questionBank.questions);

    expect(classification).toHaveLength(910);
    expect(() => validateClassificationCoverage(questionBank.questions, classification)).not.toThrow();
    expect(classification.every((item) => item.chapter.length > 0)).toBe(true);
    expect(classification.every((item) => item.knowledgePoint.length > 0)).toBe(true);
  });

  it('rejects missing question numbers and empty knowledge points', () => {
    const questionBank = loadQuestionBankFromFile(RAW_BANK_FILE);
    const classification = buildHeuristicClassification(questionBank.questions).slice(1);
    classification[0] = { ...classification[0]!, knowledgePoint: '' };

    expect(() => validateClassificationCoverage(questionBank.questions, classification)).toThrow(/classification/i);
  });
});
