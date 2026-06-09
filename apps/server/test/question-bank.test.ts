import { describe, expect, it } from 'vitest';
import { loadQuestionBankFromFile, QUESTION_TYPE_COUNTS } from '../src/core/question-bank.js';

const RAW_BANK_FILE = new URL('../../../data/raw/xiaoqiqiao_1337_questions_with_images.json', import.meta.url);

describe('question bank parser', () => {
  it('loads the scraped bank and validates fixed type counts', () => {
    const questionBank = loadQuestionBankFromFile(RAW_BANK_FILE);

    expect(questionBank.questions).toHaveLength(910);
    expect(questionBank.typeCounts).toEqual(QUESTION_TYPE_COUNTS);
  });

  it('rewrites image references to deployable local public paths', () => {
    const questionBank = loadQuestionBankFromFile(RAW_BANK_FILE);
    const questionWithImages = questionBank.questions.find((question) => question.images.length > 0);

    expect(questionWithImages).toBeDefined();
    expect(questionWithImages?.images[0]?.publicPath).toMatch(/^\/question-images\//);
    expect(questionWithImages?.answerHtml).toContain('/question-images/');
  });
});
