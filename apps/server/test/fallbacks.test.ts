import { afterEach, describe, expect, it, vi } from 'vitest';
import { ACTIVE_PRODUCT_CONTEXT } from '@xqq-study/shared';
import type { StudyQuestion } from '../src/db/repository.js';
import { buildMemoryAid, buildSimilarQuestion } from '../src/ai/fallbacks.js';

function createAiTrainerQuestion(): StudyQuestion {
  return {
    id: 1,
    questionBankExamId: ACTIVE_PRODUCT_CONTEXT.questionBankExamId,
    questionNumber: 1,
    type: '单选',
    question: '训练数据清洗的主要目标是什么？',
    questionHtml: '训练数据清洗的主要目标是什么？',
    options: [
      { key: 'A', text: '提升数据质量', html: '提升数据质量', isReference: true, images: [] },
      { key: 'B', text: '增加无关噪声', html: '增加无关噪声', isReference: false, images: [] },
    ],
    referenceAnswer: 'A',
    answerText: '数据清洗用于识别并处理缺失、重复、异常和错误数据。',
    answerHtml: '',
    explanation: '高质量数据是模型训练和评测可靠性的基础。',
    explanationHtml: '',
    answerConstraint: null,
    images: [],
    chapter: '数据采集清洗与标注',
    knowledgePoint: '数据清洗',
    difficulty: '中等',
    source: '人工智能训练师题库',
    tags: ['数据处理'],
    state: {
      questionId: 1,
      isFavorite: false,
      isImportant: false,
      mastery: null,
      reviewLevel: 0,
      nextReviewAt: null,
      wrongCount: 0,
      correctCount: 0,
      answeredCount: 0,
      lastAnsweredAt: null,
    },
  };
}

describe('AI trainer local fallbacks', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('keeps every similar-question fallback inside AI trainer scenarios', () => {
    const question = createAiTrainerQuestion();
    vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
    const generatedVariants = Array.from({ length: 16 }, (_, variantIndex) => (
      String.fromCharCode('A'.charCodeAt(0) + variantIndex)
    )).map((variantSeed) => (
      buildSimilarQuestion(question, variantSeed)
    ));
    const serializedVariants = JSON.stringify(generatedVariants);

    expect(new Set(generatedVariants.map((variant) => variant.question)).size).toBeGreaterThanOrEqual(4);
    expect(serializedVariants).toMatch(/数据|标注|模型|训练|评测|产品运营/u);
    expect(serializedVariants).not.toMatch(/设备型号|物理链路|路由|隧道|安全策略|管理员|业务流量/u);
  });

  it('uses AI learning concepts for analogy fallbacks', () => {
    const content = buildMemoryAid(createAiTrainerQuestion(), 'analogy');

    expect(content).toMatch(/数据|模型|训练|评测/u);
    expect(content).not.toContain('安全体系');
  });
});
