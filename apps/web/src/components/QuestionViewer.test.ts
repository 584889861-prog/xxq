import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { StudyQuestion } from '../api/client';
import { resolveQuestionExplanationFocusTarget, stripQuestionStemTrailingMetadata } from './QuestionViewer';

const questionViewerPath = resolve(dirname(fileURLToPath(import.meta.url)), 'QuestionViewer.tsx');

describe('QuestionViewer source contracts', () => {
  it('gates structured explanations behind the explanation reveal state', () => {
    const source = readFileSync(questionViewerPath, 'utf8');

    expect(source).toContain('isRevealed={shouldShowExplanationContent}');
    expect(source).toContain("structuredExplanationPlacement = 'answer-panel'");
    expect(source).toContain("structuredExplanationPlacement !== 'side'");
    expect(source).toContain('explanationFocusTargetRef?: Ref<HTMLDivElement>;');
    expect(source).toContain('ref={explanationFocusTargetRef}');
    expect(source).toContain('role="region"');
    expect(source).toContain('tabIndex={-1}');
    expect(source).toContain('aria-label="正式解析区域"');
    expect(source).toContain('const shouldFocusAnswerPanelExplanation =');
    expect(source).toContain('shouldFocusAnswerPanelExplanation || shouldShowSideFallbackExplanation');
    expect(source).toContain("aria-label={hasStructuredExplanation ? '正式解析区域' : '题库解析区域'}");
    expect(source).toContain("className=\"structuredAnswerReview\"");
    expect(source).toContain('hasStructuredExplanation && showExplanation && !hideExplanationSection');
    expect(source).toContain('const visibleQuestionTags = showTags ? createVisibleQuestionTags(question) : [];');
  });

  it('targets either the structured explanation or the legacy fallback on desktop only', () => {
    expect(resolveQuestionExplanationFocusTarget({
      hasStructuredExplanation: true,
      shouldShowAnswerBox: true,
      shouldShowExplanationContent: true,
      structuredExplanationPlacement: 'side',
    })).toBe('structured');
    expect(resolveQuestionExplanationFocusTarget({
      hasStructuredExplanation: false,
      shouldShowAnswerBox: true,
      shouldShowExplanationContent: true,
      structuredExplanationPlacement: 'side',
    })).toBe('fallback');
    expect(resolveQuestionExplanationFocusTarget({
      hasStructuredExplanation: false,
      shouldShowAnswerBox: true,
      shouldShowExplanationContent: true,
      structuredExplanationPlacement: 'answer-panel',
    })).toBeNull();
    expect(resolveQuestionExplanationFocusTarget({
      hasStructuredExplanation: false,
      shouldShowAnswerBox: true,
      shouldShowExplanationContent: false,
      structuredExplanationPlacement: 'side',
    })).toBeNull();
  });

  it('uses one controlled image preview configuration for inline and gallery images', () => {
    const source = readFileSync(questionViewerPath, 'utf8');

    expect(source).toContain("const QUESTION_IMAGE_PREVIEW_ROOT_CLASS_NAME = 'questionImagePreview';");
    expect(source).toContain("const QUESTION_IMAGE_PREVIEW_WHEEL_BOUNDARY_CLASS_NAME = 'questionImagePreviewWheelBoundary';");
    expect(source).toContain('function stopQuestionImagePreviewWheel(event: WheelEvent<HTMLDivElement>)');
    expect(source).toContain('event.preventDefault();');
    expect(source).toContain('event.stopPropagation();');
    expect(source).toContain('function renderQuestionImagePreviewNode(originalNode: ReactElement): ReactElement');
    expect(source).toContain('onWheel={stopQuestionImagePreviewWheel}');
    expect(source).toContain('rootClassName: QUESTION_IMAGE_PREVIEW_ROOT_CLASS_NAME');
    expect(source).toContain('imageRender: renderQuestionImagePreviewNode');
    expect(source).toMatch(/<Image\.PreviewGroup\s+preview=\{\{\s*rootClassName: QUESTION_IMAGE_PREVIEW_ROOT_CLASS_NAME,\s*imageRender: renderQuestionImagePreviewNode,\s*\}\}\s*>/u);
  });

  it('strips question type and metadata suffixes from rendered stems', () => {
    const question = createQuestionViewerTestQuestion();

    expect(stripQuestionStemTrailingMetadata('388.华为防火墙通过 HRP 协议可以备份哪些内容?多选', question)).toBe(
      '388.华为防火墙通过 HRP 协议可以备份哪些内容?'
    );
    expect(stripQuestionStemTrailingMetadata('题干内容？ 多选 双机热备核心概念 易错 重点 高频', question)).toBe('题干内容？');
    expect(stripQuestionStemTrailingMetadata('<p>题干内容？ 多选 双机热备核心概念 易错 重点 高频</p>', question)).toBe('<p>题干内容？</p>');
  });
});

function createQuestionViewerTestQuestion(): StudyQuestion {
  return {
    id: 388,
    questionNumber: 388,
    type: '多选',
    question: '题干内容',
    questionHtml: '',
    options: [],
    answerConstraint: null,
    images: [],
    chapter: '防火墙高可靠性技术',
    knowledgePoint: '双机热备核心概念',
    difficulty: '中',
    source: '章节题',
    tags: ['易错', '重点', '高频'],
    state: {
      questionId: 388,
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
