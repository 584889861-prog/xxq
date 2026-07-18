import { describe, expect, it } from 'vitest';
import { createStructuredExplanationDisplayModel } from './structuredExplanation';
import { createStructuredExplanation } from '../testFixtures/structuredExplanation';

describe('structuredExplanation display model', () => {
  it('returns nothing until the explanation is explicitly revealed', () => {
    expect(createStructuredExplanationDisplayModel(createStructuredExplanation(), false)).toBeNull();
  });

  it('normalizes text and sorts option analysis by option key without changing reasoning order', () => {
    const displayModel = createStructuredExplanationDisplayModel(createStructuredExplanation(), true);

    expect(displayModel?.examPoint).toBe('区分职业伦理原则');
    expect(displayModel?.optionAnalysis.map((option) => option.optionKey)).toEqual(['A', 'B', 'C', 'D']);
    expect(displayModel?.answerDecision).toEqual({
      sourceAnswer: 'B',
      gradingAnswer: 'B',
      status: 'confirmed',
      reason: '题干描述的是诚实守信原则。',
      selectionCaveat: null,
    });
    expect(displayModel?.reasoningSteps).toEqual(['先识别职业伦理边界', '再比较四个选项']);
    expect(displayModel?.relatedKnowledge).toEqual(['职业伦理', '可信 AI']);
  });

  it('allows only safe public teaching-image paths and credential-free HTTPS evidence links', () => {
    const explanation = createStructuredExplanation();
    explanation.evidence.push(
      {
        sourceType: '网页',
        title: 'HTTP 来源',
        locator: '第 2 节',
        supportedClaim: '不应创建链接',
        sourceUrl: 'http://example.com/course',
      },
      {
        sourceType: '网页',
        title: '带凭据来源',
        locator: '第 3 节',
        supportedClaim: '不应创建链接',
        sourceUrl: 'https://user:secret@example.com/course',
      },
    );

    const displayModel = createStructuredExplanationDisplayModel(explanation, true);

    expect(displayModel?.visual.assetPublicPath).toBe('/question-images/ai-trainer-q001-teaching.webp');
    expect(displayModel?.evidence.map((item) => item.sourceUrl)).toEqual([
      'https://www.gov.cn/official-course',
      undefined,
      undefined,
    ]);

    explanation.visualExplanation.assetPublicPath = '//evil.example/board.webp';
    expect(createStructuredExplanationDisplayModel(explanation, true)?.visual.assetPublicPath).toBeNull();

    explanation.visualExplanation.assetPublicPath = '/question-images/%2e%2e/private/board.webp';
    expect(createStructuredExplanationDisplayModel(explanation, true)?.visual.assetPublicPath).toBeNull();
  });

  it('keeps internal review metadata out of the product display model', () => {
    const displayModel = createStructuredExplanationDisplayModel(createStructuredExplanation(), true);

    expect(displayModel).not.toHaveProperty('review');
    expect(displayModel).not.toHaveProperty('coreConclusion');
    expect(displayModel?.answerDecision).not.toHaveProperty('independentAnswer');
  });

  it('keeps the no-scoring decision for ambiguous questions', () => {
    const explanation = createStructuredExplanation();
    explanation.answerDecision = {
      sourceAnswer: 'D',
      gradingAnswer: null,
      status: 'ambiguous',
      reason: 'B 与 D 同时成立，无法形成唯一答案。',
    };

    expect(createStructuredExplanationDisplayModel(explanation, true)?.answerDecision).toEqual({
      sourceAnswer: 'D',
      gradingAnswer: null,
      status: 'ambiguous',
      reason: 'B 与 D 同时成立，无法形成唯一答案。',
      selectionCaveat: null,
    });
  });

  it('keeps the best-answer caveat separate from a normal scoring decision', () => {
    const explanation = createStructuredExplanation();
    explanation.answerDecision.selectionCaveat = 'C 在管理岗位可成立，但普通标注员通常不以管理能力为基础要求。';

    expect(createStructuredExplanationDisplayModel(explanation, true)?.answerDecision.selectionCaveat)
      .toBe('C 在管理岗位可成立，但普通标注员通常不以管理能力为基础要求。');
  });
});
