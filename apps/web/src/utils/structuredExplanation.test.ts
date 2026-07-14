import { describe, expect, it } from 'vitest';
import {
  createStructuredExplanationDisplayModel,
  createStructuredExplanationReviewPresentation,
} from './structuredExplanation';
import { createStructuredExplanation } from '../testFixtures/structuredExplanation';

describe('structuredExplanation display model', () => {
  it('returns nothing until the explanation is explicitly revealed', () => {
    expect(createStructuredExplanationDisplayModel(createStructuredExplanation(), false)).toBeNull();
  });

  it('normalizes text and sorts option analysis by option key without changing reasoning order', () => {
    const displayModel = createStructuredExplanationDisplayModel(createStructuredExplanation(), true);

    expect(displayModel?.coreConclusion).toBe('应选择 B');
    expect(displayModel?.optionAnalysis.map((option) => option.optionKey)).toEqual(['A', 'B', 'C', 'D']);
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

  it('approves a review only when the independent analysis anchor matches and all review gates pass', () => {
    const explanation = createStructuredExplanation();

    expect(explanation.contentHash).not.toBe(explanation.analysisContentHash);
    expect(createStructuredExplanationReviewPresentation(explanation)).toEqual({
      answerStatusLabel: '原答案已核验',
      detail: '答案、选项、术语、证据与教学图均已完成独立复核。',
      label: '独立复核通过',
      tone: 'success',
    });

    explanation.review.evidenceVerified = false;
    expect(createStructuredExplanationReviewPresentation(explanation).label).toBe('复核记录待校验');
  });

  it('does not claim review approval when the analysis anchor is missing or inconsistent', () => {
    const explanation = createStructuredExplanation();
    explanation.review.reviewedContentHash = `sha256:${'b'.repeat(64)}`;

    expect(createStructuredExplanationReviewPresentation(explanation)).toEqual({
      answerStatusLabel: '原答案已核验',
      detail: '复核记录与当前解析版本不一致，暂不标记为通过。',
      label: '复核记录待校验',
      tone: 'warning',
    });

    delete explanation.analysisContentHash;
    explanation.review.reviewedContentHash = `sha256:${'a'.repeat(64)}`;
    expect(createStructuredExplanationReviewPresentation(explanation).label).toBe('复核记录待校验');
  });

  it('keeps raw agent identities out of the product display model', () => {
    const displayModel = createStructuredExplanationDisplayModel(createStructuredExplanation(), true);

    expect(displayModel?.review).not.toHaveProperty('authorAgent');
    expect(displayModel?.review).not.toHaveProperty('reviewerAgent');
    expect(displayModel?.review.label).toBe('独立复核通过');
  });
});
