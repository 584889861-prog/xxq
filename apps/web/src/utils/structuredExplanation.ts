import type {
  PublicStructuredQuestionExplanation,
  StructuredQuestionAnswerStatus,
  StructuredQuestionOptionConclusion,
} from '@xqq-study/shared';

const SAFE_PUBLIC_ASSET_PATH_PATTERN = /^\/(?!\/)[A-Za-z0-9._~!$&'()*+,;=:@%/-]+$/u;
const UNSAFE_PUBLIC_ASSET_SEGMENT_PATTERN = /(?:^|\/)\.\.?(?:\/|$)/u;
const UNSAFE_DECODED_PUBLIC_ASSET_CHARACTER_PATTERN = /[\\\u0000-\u001f\u007f]/u;
const OPTION_KEY_PATTERN = /^[A-Z]$/u;
const SHA256_CONTENT_HASH_PATTERN = /^sha256:[a-f0-9]{64}$/u;
const OPTION_KEY_FALLBACK_SORT_RANK = Number.MAX_SAFE_INTEGER;

const ANSWER_STATUS_LABELS: Record<StructuredQuestionAnswerStatus, string> = {
  confirmed: '原答案已核验',
  corrected: '答案已纠正并复核',
  ambiguous: '题目存在歧义',
  'answer-error': '原答案存在错误',
};

const OPTION_CONCLUSION_PRESENTATIONS: Record<
  StructuredQuestionOptionConclusion,
  { label: string; tone: StructuredExplanationTone }
> = {
  correct: { label: '正确', tone: 'success' },
  incorrect: { label: '错误', tone: 'error' },
  'partially-correct': { label: '部分成立', tone: 'warning' },
  'not-applicable': { label: '不适用', tone: 'default' },
};

export type StructuredExplanationTone = 'success' | 'warning' | 'error' | 'default';

export interface StructuredExplanationReviewPresentation {
  answerStatusLabel: string;
  detail: string;
  label: string;
  tone: StructuredExplanationTone;
}

export interface StructuredExplanationDisplayModel {
  questionNumber: number;
  classification: {
    chapter: string;
    knowledgePoint: string;
    professionalTerms: string[];
  };
  examPoint: string;
  coreConclusion: string;
  reasoningSteps: string[];
  optionAnalysis: Array<{
    optionKey: string;
    conclusionLabel: string;
    conclusionTone: StructuredExplanationTone;
    reason: string;
  }>;
  termGlossary: Array<{
    term: string;
    definition: string;
    mechanism: string;
    boundary: string;
    relatedConcepts: string[];
  }>;
  relatedKnowledge: string[];
  commonMistakes: string[];
  memoryAid: string;
  answerDecision: {
    sourceAnswer: string;
    gradingAnswer: string | null;
    reason: string;
  };
  visual: {
    kind: string;
    assetPublicPath: string | null;
    conceptBindings: string[];
    generated: boolean;
  };
  review: StructuredExplanationReviewPresentation;
  evidence: Array<{
    sourceType: string;
    title: string;
    locator: string;
    supportedClaim: string;
    sourceUrl?: string;
    annotatedImagePublicPath: string | null;
  }>;
}

export function createStructuredExplanationDisplayModel(
  explanation: PublicStructuredQuestionExplanation | undefined,
  isRevealed: boolean,
): StructuredExplanationDisplayModel | null {
  if (!isRevealed || !explanation) {
    return null;
  }

  return {
    questionNumber: explanation.questionNumber,
    classification: {
      chapter: normalizeDisplayText(explanation.classification.chapter),
      knowledgePoint: normalizeDisplayText(explanation.classification.knowledgePoint),
      professionalTerms: normalizeDisplayList(explanation.classification.professionalTerms),
    },
    examPoint: normalizeDisplayText(explanation.explanation.examPoint),
    coreConclusion: normalizeDisplayText(explanation.explanation.coreConclusion),
    reasoningSteps: normalizeDisplayList(explanation.explanation.reasoningSteps),
    optionAnalysis: createSortedOptionAnalysis(explanation.explanation.optionAnalysis),
    termGlossary: explanation.explanation.termGlossary
      .map((termEntry) => ({
        term: normalizeDisplayText(termEntry.term),
        definition: normalizeDisplayText(termEntry.definition),
        mechanism: normalizeDisplayText(termEntry.mechanism),
        boundary: normalizeDisplayText(termEntry.boundary),
        relatedConcepts: normalizeDisplayList(termEntry.relatedConcepts),
      }))
      .filter((termEntry) => Boolean(termEntry.term)),
    relatedKnowledge: normalizeDisplayList(explanation.explanation.relatedKnowledge),
    commonMistakes: normalizeDisplayList(explanation.explanation.commonMistakes),
    memoryAid: normalizeDisplayText(explanation.explanation.memoryAid),
    answerDecision: {
      sourceAnswer: normalizeDisplayText(explanation.answerDecision.sourceAnswer),
      gradingAnswer: normalizeOptionalDisplayText(explanation.answerDecision.gradingAnswer),
      reason: normalizeDisplayText(explanation.answerDecision.reason),
    },
    visual: {
      kind: normalizeDisplayText(explanation.visualExplanation.kind),
      assetPublicPath: createSafePublicAssetPath(explanation.visualExplanation.assetPublicPath),
      conceptBindings: normalizeDisplayList(explanation.visualExplanation.conceptBindings),
      generated: explanation.visualExplanation.generated,
    },
    review: createStructuredExplanationReviewPresentation(explanation),
    evidence: explanation.evidence.map((evidenceEntry) => {
      const sourceUrl = createSafeHttpsSourceUrl(evidenceEntry.sourceUrl);
      return {
        sourceType: normalizeDisplayText(evidenceEntry.sourceType),
        title: normalizeDisplayText(evidenceEntry.title),
        locator: normalizeDisplayText(evidenceEntry.locator),
        supportedClaim: normalizeDisplayText(evidenceEntry.supportedClaim),
        ...(sourceUrl ? { sourceUrl } : {}),
        annotatedImagePublicPath: createSafePublicAssetPath(evidenceEntry.annotatedImagePublicPath),
      };
    }),
  };
}

export function createStructuredExplanationReviewPresentation(
  explanation: PublicStructuredQuestionExplanation,
): StructuredExplanationReviewPresentation {
  const answerStatusLabel = ANSWER_STATUS_LABELS[explanation.answerDecision.status];
  const hasMatchingReviewHash = hasMatchingStructuredExplanationReviewHash(explanation);
  const hasCompleteReviewSignals = explanation.review.answerConsistent
    && hasCompleteStructuredExplanationQualityGates(explanation);

  if (explanation.review.verdict === 'approved' && hasMatchingReviewHash && hasCompleteReviewSignals) {
    return {
      answerStatusLabel,
      detail: '答案、选项、术语、证据与教学图均已完成独立复核。',
      label: '独立复核通过',
      tone: 'success',
    };
  }

  if (explanation.review.verdict === 'rejected') {
    return {
      answerStatusLabel,
      detail: '独立复核未通过，本解析不应作为最终结论。',
      label: '独立复核未通过',
      tone: 'error',
    };
  }

  if (explanation.review.verdict === 'needs-adjudication') {
    return {
      answerStatusLabel,
      detail: '作者与复核意见尚未一致，当前结论等待争议裁决。',
      label: '等待争议裁决',
      tone: 'warning',
    };
  }

  return {
    answerStatusLabel,
    detail: '复核记录与当前解析版本不一致，暂不标记为通过。',
    label: '复核记录待校验',
    tone: 'warning',
  };
}

export function hasMatchingStructuredExplanationReviewHash(
  explanation: PublicStructuredQuestionExplanation,
): boolean {
  const analysisContentHash = explanation.analysisContentHash?.trim() ?? '';
  const reviewedContentHash = explanation.review.reviewedContentHash.trim();
  return SHA256_CONTENT_HASH_PATTERN.test(analysisContentHash)
    && SHA256_CONTENT_HASH_PATTERN.test(reviewedContentHash)
    && analysisContentHash === reviewedContentHash;
}

export function hasCompleteStructuredExplanationQualityGates(
  explanation: PublicStructuredQuestionExplanation,
): boolean {
  const authorAgent = explanation.review.authorAgent.trim();
  const reviewerAgent = explanation.review.reviewerAgent.trim();
  return Boolean(authorAgent)
    && Boolean(reviewerAgent)
    && authorAgent !== reviewerAgent
    && [
      explanation.review.optionCoverageComplete,
      explanation.review.termDefinitionsVerified,
      explanation.review.evidenceVerified,
      explanation.review.visualSemanticsVerified,
    ].every(Boolean);
}

function createSortedOptionAnalysis(
  optionAnalysis: PublicStructuredQuestionExplanation['explanation']['optionAnalysis'],
): StructuredExplanationDisplayModel['optionAnalysis'] {
  return optionAnalysis
    .map((optionEntry, originalIndex) => {
      const optionKey = normalizeDisplayText(optionEntry.optionKey).toUpperCase();
      const conclusionPresentation = OPTION_CONCLUSION_PRESENTATIONS[optionEntry.conclusion];
      return {
        optionKey,
        conclusionLabel: conclusionPresentation.label,
        conclusionTone: conclusionPresentation.tone,
        reason: normalizeDisplayText(optionEntry.reason),
        originalIndex,
      };
    })
    .filter((optionEntry) => Boolean(optionEntry.optionKey))
    .sort((leftOption, rightOption) => {
      const optionKeyDifference = getOptionKeySortRank(leftOption.optionKey) - getOptionKeySortRank(rightOption.optionKey);
      if (optionKeyDifference !== 0) {
        return optionKeyDifference;
      }
      const lexicalDifference = leftOption.optionKey.localeCompare(rightOption.optionKey, 'en');
      return lexicalDifference !== 0 ? lexicalDifference : leftOption.originalIndex - rightOption.originalIndex;
    })
    .map(({ originalIndex: _originalIndex, ...optionEntry }) => optionEntry);
}

function getOptionKeySortRank(optionKey: string): number {
  if (!OPTION_KEY_PATTERN.test(optionKey)) {
    return OPTION_KEY_FALLBACK_SORT_RANK;
  }
  return optionKey.charCodeAt(0);
}

function normalizeDisplayText(value: string): string {
  return value.trim();
}

function normalizeOptionalDisplayText(value: string | null): string | null {
  const normalizedValue = value?.trim() ?? '';
  return normalizedValue || null;
}

function normalizeDisplayList(values: string[]): string[] {
  return Array.from(new Set(values.map(normalizeDisplayText).filter(Boolean)));
}

function createSafePublicAssetPath(value: string | undefined): string | null {
  const normalizedPath = value?.trim() ?? '';
  if (!SAFE_PUBLIC_ASSET_PATH_PATTERN.test(normalizedPath)) {
    return null;
  }

  try {
    const decodedPath = decodeURIComponent(normalizedPath);
    if (
      UNSAFE_PUBLIC_ASSET_SEGMENT_PATTERN.test(decodedPath)
      || UNSAFE_DECODED_PUBLIC_ASSET_CHARACTER_PATTERN.test(decodedPath)
    ) {
      return null;
    }
  } catch {
    return null;
  }

  return normalizedPath;
}

function createSafeHttpsSourceUrl(value: string | undefined): string | undefined {
  const normalizedUrl = value?.trim() ?? '';
  if (!normalizedUrl) {
    return undefined;
  }

  try {
    const parsedUrl = new URL(normalizedUrl);
    if (
      parsedUrl.protocol !== 'https:'
      || !parsedUrl.hostname
      || parsedUrl.username
      || parsedUrl.password
    ) {
      return undefined;
    }
    return parsedUrl.href;
  } catch {
    return undefined;
  }
}
