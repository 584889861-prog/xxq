import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  countQuestionTypes,
  loadQuestionBankFromFile,
  loadQuestionBankFromText,
  QUESTION_TYPE_COUNTS,
} from '../src/core/question-bank.js';

const RAW_BANK_FILE = new URL('../../../data/raw/xiaoqiqiao_1337_questions_with_images.json', import.meta.url);
const LATEST_BANK_FILE = new URL('../../../xiaoqiqiao_1337_questions_with_images.json', import.meta.url);

describe('question bank parser', () => {
  it('loads the scraped bank and validates fixed type counts', () => {
    const questionBank = loadQuestionBankFromFile(RAW_BANK_FILE);

    expect(questionBank.questions).toHaveLength(910);
    expect(questionBank.typeCounts).toEqual(QUESTION_TYPE_COUNTS);
  });

  it('rejects question bank files outside the project root', () => {
    const outsideProjectBankPath = path.resolve(process.cwd(), '..', '..', '..', 'xqq-question-bank.json');
    const outsideProjectBankFile = pathToFileURL(outsideProjectBankPath);

    expect(() => loadQuestionBankFromFile(outsideProjectBankFile)).toThrow(/outside project root/i);
  });

  it('rejects unsupported runtime question types before counting them', () => {
    expect(() => countQuestionTypes([{ type: '__proto__' as never }])).toThrow(/unsupported question type/i);
  });

  it('rewrites image references to deployable local public paths', () => {
    const questionBank = loadQuestionBankFromFile(RAW_BANK_FILE);
    const questionWithImages = questionBank.questions.find((question) => question.images.length > 0);

    expect(questionWithImages).toBeDefined();
    expect(questionWithImages?.images[0]?.publicPath).toMatch(/^\/question-images\//);
    expect(questionWithImages?.answerHtml).toContain('/question-images/');
  });

  it('normalizes complete image source values idempotently for canonical and legacy relative paths', () => {
    const canonicalPublicPath = '/question-images/ai-trainer-q001-teaching.webp';
    const legacyPublicPath = '/question-images/legacy-courseware.png';
    const questionBank = loadQuestionBankFromText(JSON.stringify(createSingleQuestionBank({
      referenceAnswer: 'A',
      explanationHtml: [
        `<img src="${canonicalPublicPath}" alt="板书">`,
        '<img src="images/legacy-courseware.png?version=1" alt="课件">',
      ].join(''),
      images: [
        {
          field: 'explanationHtml',
          url: canonicalPublicPath,
          relativePath: 'ai-trainer-q001-teaching.webp',
          localPath: 'data/raw/images/ai-trainer-q001-teaching.webp',
          publicPath: canonicalPublicPath,
        },
        {
          field: 'explanationHtml',
          url: 'https://example.com/legacy-courseware.png',
          relativePath: 'images/legacy-courseware.png',
          localPath: 'images/legacy-courseware.png',
          publicPath: legacyPublicPath,
        },
      ],
    })));

    const normalizedExplanationHtml = questionBank.questions[0]?.explanationHtml ?? '';
    expect(normalizedExplanationHtml).toContain(`src="${canonicalPublicPath}"`);
    expect(normalizedExplanationHtml).not.toContain('/question-images//question-images/');
    expect(normalizedExplanationHtml).toContain(`src="${legacyPublicPath}?version=1"`);
  });

  it('splits connection questions into source and target options', () => {
    const questionBank = loadQuestionBankFromFile(RAW_BANK_FILE);
    const shortConnectionQuestion = questionBank.questions.find((question) => question.questionNumber === 487);
    const longConnectionQuestion = questionBank.questions.find((question) => question.questionNumber === 897);

    expect(shortConnectionQuestion?.type).toBe('连线');
    expect(shortConnectionQuestion?.options).toEqual([
      expect.objectContaining({ key: 'A', text: '802.1X认证' }),
      expect.objectContaining({ key: 'B', text: 'Portal认证' }),
      expect.objectContaining({ key: 'C', text: 'MAC地址认证' }),
      expect.objectContaining({ key: '1', text: '员工PC接入有线网络场景' }),
      expect.objectContaining({ key: '2', text: 'IP电话，打印机等哑终端接入的场景' }),
      expect.objectContaining({ key: '3', text: '访客接入场景' }),
    ]);
    expect(longConnectionQuestion?.options).toHaveLength(20);
    expect(longConnectionQuestion?.options.at(9)).toEqual(expect.objectContaining({
      key: 'J',
      text: 'RADIUS 服务器完成对客户端身份验证之后，通知设备认证成功',
    }));
    expect(longConnectionQuestion?.options.at(19)).toEqual(expect.objectContaining({ key: '10', text: '10' }));
  });

  it('loads the latest field-specific image bank format', () => {
    const questionBank = loadQuestionBankFromFile(LATEST_BANK_FILE);
    const questionWithQuestionImage = questionBank.questions.find((question) => question.questionNumber === 1);
    const questionWithAnswerImage = questionBank.questions.find((question) => question.questionNumber === 6);

    expect(questionBank.questions).toHaveLength(910);
    expect(questionWithQuestionImage?.referenceAnswer).toBe('错');
    expect(questionWithQuestionImage?.questionHtml).toContain('/question-images/1677464907-bc7a6703d03c.png');
    expect(questionWithQuestionImage?.images).toEqual(expect.arrayContaining([
      expect.objectContaining({
        field: 'questionHtml',
        url: 'https://img.xiaoqiqiao.com/tiku/1337/1677464907.png',
        relativePath: 'images/1677464907-bc7a6703d03c.png',
        localPath: expect.stringContaining('1677464907-bc7a6703d03c.png'),
        publicPath: '/question-images/1677464907-bc7a6703d03c.png'
      })
    ]));
    expect(questionWithAnswerImage?.answerHtml).toContain('src="/question-images/1678076384-b2541d891289.png"');
    expect(questionWithAnswerImage?.explanationHtml).toContain('/question-images/1678076384-b2541d891289.png');
    expect(questionWithAnswerImage?.answerHtml).not.toContain('/question-/');
    expect(questionWithAnswerImage?.explanationHtml).not.toContain('/question-/');
    expect(questionWithAnswerImage?.images).toEqual(expect.arrayContaining([
      expect.objectContaining({ field: 'answerHtml', localPath: expect.stringContaining('1678076384-b2541d891289.png') }),
      expect.objectContaining({ field: 'explanationHtml', localPath: expect.stringContaining('1678076384-b2541d891289.png') })
    ]));
  });

  it('accepts a fully audited ambiguous question without creating a grading answer', () => {
    const ambiguousQuestionBank = createSingleQuestionBank({
      referenceAnswer: null,
      answerText: '暂不计分：本题存在尚未解决的疑义。',
      answerHtml: '<p>暂不计分：本题存在尚未解决的疑义。</p>',
      sourceAnswer: 'A',
      sourceInputContentHash: `sha256:${'1'.repeat(64)}`,
      gradingEligible: false,
      contentStatus: 'ambiguous',
      compiledContentHash: `sha256:${'2'.repeat(64)}`,
    });

    const questionBank = loadQuestionBankFromText(JSON.stringify(ambiguousQuestionBank));

    expect(questionBank.questions[0]?.referenceAnswer).toBe('');
    expect(questionBank.questions[0]?.options.every((option) => !option.isReference)).toBe(true);
  });

  it('rejects a missing answer unless every audited ambiguous marker is present', () => {
    const missingAnswerQuestionBank = createSingleQuestionBank({
      referenceAnswer: null,
      answerText: '暂不计分：本题存在尚未解决的疑义。',
      gradingEligible: false,
      contentStatus: 'ambiguous',
    });

    expect(() => loadQuestionBankFromText(JSON.stringify(missingAnswerQuestionBank))).toThrow(
      /missing reference answer for question 1/iu,
    );
  });
});

function createSingleQuestionBank(questionOverrides: Record<string, unknown>) {
  return {
    meta: {
      sourceUrl: 'https://example.com/ai-trainer-bank',
      examId: 2026001,
      title: '人工智能训练师题库',
      total: 1,
      typeCounts: {
        判断: 0,
        单选: 1,
        多选: 0,
        填空: 0,
        拖拽: 0,
        连线: 0,
      },
    },
    questions: [{
      questionNumber: 1,
      type: '单选',
      question: '以下哪一项符合题意？',
      questionHtml: '<p>以下哪一项符合题意？</p>',
      options: [
        { key: 'A', text: '选项 A', html: '选项 A', isReference: false },
        { key: 'B', text: '选项 B', html: '选项 B', isReference: false },
      ],
      explanation: '经独立复核，本题当前无法形成唯一答案。',
      explanationHtml: '<p>经独立复核，本题当前无法形成唯一答案。</p>',
      ...questionOverrides,
    }],
  };
}
