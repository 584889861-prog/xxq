import path from 'node:path';

import {
  inspectSourceUrl,
  verifyRepositoryFile,
} from './assets.mjs';
import {
  AMBIGUOUS_ANSWER_HTML,
  AMBIGUOUS_ANSWER_TEXT,
} from './answer-representations.mjs';
import { buildAnswerCorrectionReports } from './correction-report.mjs';
import {
  computeInputContentHash,
  computeSha256,
} from './hash.mjs';
import { validateWorkflowDocumentSchema } from './validate.mjs';

const FORMAL_IMAGE_PATH_PATTERN = /^data\/raw\/images\/ai-trainer-q([0-9]{3})-teaching\.webp$/u;
const QUESTION_IMAGE_PUBLIC_PATH_PREFIX = '/question-images/';
const AMBIGUOUS_TAG = '疑义待确认';
const LEGACY_AMBIGUOUS_TAGS = new Set([AMBIGUOUS_TAG, '疑义待裁决']);
const HASH_PATTERN = /^sha256:[a-f0-9]{64}$/u;
const ACTIVE_CONTENT_PATTERN = /<[^>]*>|\bjavascript\s*:|\bon[a-z]+\s*=/iu;
const CONTROL_CHARACTER_PATTERN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u;
const OUTPUT_PATHS = Object.freeze({
  rawQuestionBank: 'data/raw/ai_trainer_preliminary_500_questions.json',
  classification: 'data/classified/ai-trainer-question-classification.json',
  structuredIndex: 'data/compiled/ai-trainer-structured-explanations.json',
  manifest: 'data/ai-trainer-content/reports/compiled-manifest.json',
  contentValidation: 'data/ai-trainer-content/reports/content-validation.json',
  answerCorrections: 'data/ai-trainer-content/reports/answer-corrections.json',
  ambiguousQuestions: 'data/ai-trainer-content/reports/ambiguous-questions.json',
  ambiguousQuestionsMarkdown: 'data/ai-trainer-content/reports/ambiguous-questions.md',
  answerCorrectionsMarkdown: 'docs/ai-trainer-answer-corrections.md',
});

function createCompileError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/gu, '&amp;')
    .replace(/</gu, '&lt;')
    .replace(/>/gu, '&gt;')
    .replace(/"/gu, '&quot;')
    .replace(/'/gu, '&#39;')
    .replace(/(\bon[a-z]+\s*)=/giu, '$1&#61;')
    .replace(/javascript:/giu, 'javascript&#58;');
}

function asText(value) {
  return typeof value === 'string' ? value : '';
}

function asTextList(value) {
  return Array.isArray(value) ? value.map(asText) : [];
}

function renderPlainList(title, values) {
  return [title, ...values.map((value, itemIndex) => `${itemIndex + 1}. ${value}`)].join('\n');
}

function renderHtmlList(title, values, ordered = false) {
  const listTag = ordered ? 'ol' : 'ul';
  return `<section><h3>${escapeHtml(title)}</h3><${listTag}>${values
    .map((value) => `<li>${escapeHtml(value)}</li>`)
    .join('')}</${listTag}></section>`;
}

function formatEvidenceLocator(locator) {
  if (locator?.kind === 'page' && Number.isInteger(locator.pageNumber)) {
    const sectionTitle = asText(locator.sectionTitle);
    return `第 ${locator.pageNumber} 页${sectionTitle ? `（${sectionTitle}）` : ''}`;
  }
  return asText(locator?.sectionTitle) || asText(locator?.kind);
}

function resolveTeachingImage(contentDocument) {
  const publishedWebpPath = contentDocument?.visualExplanation?.publishedWebpPath;
  const pathMatch = typeof publishedWebpPath === 'string'
    ? FORMAL_IMAGE_PATH_PATTERN.exec(publishedWebpPath)
    : null;
  const expectedQuestionDirectory = `q${String(contentDocument?.questionNumber).padStart(3, '0')}`;
  if (!pathMatch || pathMatch[1] !== expectedQuestionDirectory.slice(1)) {
    throw createCompileError(
      'INVALID_TEACHING_IMAGE_PATH',
      'Teaching images must use the canonical question-images path.',
    );
  }
  const fileName = path.posix.basename(publishedWebpPath);
  return {
    relativePath: publishedWebpPath,
    fileName,
    publicPath: `${QUESTION_IMAGE_PUBLIC_PATH_PREFIX}${fileName}`,
  };
}

export function renderStructuredExplanation(contentDocument) {
  const explanation = contentDocument?.explanation ?? {};
  const terminology = Array.isArray(explanation.terminology) ? explanation.terminology : [];
  const optionAnalyses = Array.isArray(explanation.optionAnalyses) ? explanation.optionAnalyses : [];
  const evidence = Array.isArray(contentDocument?.evidence) ? contentDocument.evidence : [];
  const teachingImage = resolveTeachingImage(contentDocument);
  const terminologyText = terminology.map((item) => [
    `专业名词：${asText(item?.term)}`,
    `定义：${asText(item?.definition)}`,
    `机制：${asText(item?.mechanism)}`,
    `边界：${asText(item?.boundary)}`,
    `关联概念：${asTextList(item?.relatedConcepts).join('、')}`,
  ].join('\n'));
  const optionText = optionAnalyses.map((item) => (
    `${asText(item?.optionKey)}（${asText(item?.conclusion)}）：${asText(item?.reason)}`
  ));
  const evidenceText = evidence.map((item) => (
    `${asText(item?.evidenceId)}｜${asText(item?.sourceId)}｜${formatEvidenceLocator(item?.locator)}｜${asText(item?.excerpt)}`
  ));
  const visualSummary = asText(contentDocument?.visualExplanation?.instructionalSummary);
  const plainSections = [
    `考点解析：\n${asText(explanation.examPoint)}`,
    `专业名词：\n${terminologyText.join('\n\n')}`,
    renderPlainList('选项区别与逐项分析：', optionText),
    renderPlainList('推理步骤：', asTextList(explanation.reasoningSteps)),
    renderPlainList('关联知识：', asTextList(explanation.relatedKnowledgePoints)),
    `记忆方法：\n${asText(explanation.memoryAid)}`,
    renderPlainList('易错点：', asTextList(explanation.commonPitfalls)),
    renderPlainList('证据依据：', evidenceText),
    `教学图：\n${visualSummary}\n${teachingImage.publicPath}`,
  ];
  const terminologyHtml = terminology.map((item) => (
    `<article><h4>专业名词：${escapeHtml(asText(item?.term))}</h4><dl>`
      + `<dt>定义</dt><dd>${escapeHtml(asText(item?.definition))}</dd>`
      + `<dt>机制</dt><dd>${escapeHtml(asText(item?.mechanism))}</dd>`
      + `<dt>边界</dt><dd>${escapeHtml(asText(item?.boundary))}</dd>`
      + `<dt>关联概念</dt><dd>${escapeHtml(asTextList(item?.relatedConcepts).join('、'))}</dd>`
      + '</dl></article>'
  )).join('');
  const optionHtml = optionAnalyses.map((item) => (
    `<li><strong>${escapeHtml(asText(item?.optionKey))}（${escapeHtml(asText(item?.conclusion))}）</strong>：`
      + `${escapeHtml(asText(item?.reason))}</li>`
  )).join('');
  const evidenceHtml = evidence.map((item) => (
    `<li><strong>${escapeHtml(asText(item?.evidenceId))}</strong>｜`
      + `${escapeHtml(asText(item?.sourceId))}｜${escapeHtml(formatEvidenceLocator(item?.locator))}｜`
      + `${escapeHtml(asText(item?.excerpt))}</li>`
  )).join('');
  const explanationHtml = [
    `<section><h3>考点解析</h3><p>${escapeHtml(asText(explanation.examPoint))}</p></section>`,
    `<section><h3>专业名词</h3>${terminologyHtml}</section>`,
    `<section><h3>选项区别与逐项分析</h3><ul>${optionHtml}</ul></section>`,
    renderHtmlList('推理步骤', asTextList(explanation.reasoningSteps), true),
    renderHtmlList('关联知识', asTextList(explanation.relatedKnowledgePoints)),
    `<section><h3>记忆方法</h3><p>${escapeHtml(asText(explanation.memoryAid))}</p></section>`,
    renderHtmlList('易错点', asTextList(explanation.commonPitfalls)),
    `<section><h3>证据依据</h3><ul>${evidenceHtml}</ul></section>`,
    `<section><h3>教学图</h3><figure><img src="${escapeHtml(teachingImage.publicPath)}" alt="${escapeHtml(visualSummary)}">`
      + `<figcaption>${escapeHtml(visualSummary)}</figcaption></figure></section>`,
  ].join('');
  return {
    explanation: plainSections.join('\n\n'),
    explanationHtml,
    teachingImage,
  };
}

export function compileQuestion({ rawQuestion, contentDocument }) {
  if (!rawQuestion || rawQuestion.questionNumber !== contentDocument?.questionNumber) {
    throw createCompileError('QUESTION_NUMBER_MISMATCH', 'Raw question and content question numbers differ.');
  }
  const rendered = renderStructuredExplanation(contentDocument);
  const gradingEligible = contentDocument.gradingAnswer !== null;
  const finalAnswer = gradingEligible ? contentDocument.gradingAnswer : null;
  const answerText = gradingEligible ? `参考答案：${finalAnswer}` : AMBIGUOUS_ANSWER_TEXT;
  const answerHtml = gradingEligible
    ? `<p>${escapeHtml(answerText)}</p>`
    : AMBIGUOUS_ANSWER_HTML;
  const teachingImageRecord = {
    field: 'explanationHtml',
    url: rendered.teachingImage.publicPath,
    relativePath: rendered.teachingImage.fileName,
    localPath: rendered.teachingImage.relativePath,
    publicPath: rendered.teachingImage.publicPath,
  };
  const existingImages = Array.isArray(rawQuestion.images) ? rawQuestion.images : [];
  return {
    ...structuredClone(rawQuestion),
    sourceAnswer: contentDocument.originalAnswer,
    sourceInputContentHash: contentDocument.inputContentHash,
    referenceAnswer: finalAnswer,
    answerText,
    answerHtml,
    explanation: rendered.explanation,
    explanationHtml: rendered.explanationHtml,
    options: (rawQuestion.options ?? []).map((option) => ({
      ...structuredClone(option),
      isReference: gradingEligible && finalAnswer.includes(option.key),
    })),
    images: [
      ...existingImages.filter((image) => image?.field !== 'explanationHtml'),
      teachingImageRecord,
    ],
    gradingEligible,
    contentStatus: contentDocument.status === 'approved' ? 'confirmed' : contentDocument.status,
  };
}

function requireRecord(value, code, message) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw createCompileError(code, message);
  }
  return value;
}

function requireNonEmptyText(value, code, message) {
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > 20_000) {
    throw createCompileError(code, message);
  }
  return value;
}

function visitStrings(value, visitor) {
  if (typeof value === 'string') {
    visitor(value);
    return;
  }
  if (Array.isArray(value)) {
    for (const childValue of value) visitStrings(childValue, visitor);
    return;
  }
  if (value && typeof value === 'object') {
    for (const childValue of Object.values(value)) visitStrings(childValue, visitor);
  }
}

function assertNoUnsafeAgentContent(contentDocument) {
  const agentAuthoredValues = [
    contentDocument.classification,
    contentDocument.explanation,
    (contentDocument.evidence ?? []).map((evidence) => ({
      excerpt: evidence?.excerpt,
      usageBoundary: evidence?.usageBoundary,
      supportsClaims: evidence?.supportsClaims,
    })),
    contentDocument.visualExplanation?.conceptBindings,
    contentDocument.visualExplanation?.instructionalSummary,
  ];
  visitStrings(agentAuthoredValues, (text) => {
    if (CONTROL_CHARACTER_PATTERN.test(text) || ACTIVE_CONTENT_PATTERN.test(text)) {
      throw createCompileError('UNSAFE_AGENT_CONTENT', 'Formal content must contain plain text only.');
    }
  });
}

function assertCanonicalAnswer(answer, optionKeys, nullable = false) {
  if (answer === null && nullable) return;
  if (typeof answer !== 'string' || answer.length === 0) {
    throw createCompileError('INVALID_ANSWER_OPTION_SET', 'Answers must use original option keys.');
  }
  const answerKeys = [...answer];
  const uniqueAnswerKeys = new Set(answerKeys);
  const canonicalAnswer = optionKeys.filter((optionKey) => uniqueAnswerKeys.has(optionKey)).join('');
  if (uniqueAnswerKeys.size !== answerKeys.length
    || answerKeys.some((answerKey) => !optionKeys.includes(answerKey))
    || canonicalAnswer !== answer) {
    throw createCompileError('INVALID_ANSWER_OPTION_SET', 'Answers must be unique and canonical.');
  }
}

function validateSourceInputAnchor({ rawQuestion, contentDocument, optionKeys }) {
  const hasCompiledContentMarker = Object.hasOwn(rawQuestion, 'compiledContentHash');
  const hasSourceAnswerAnchor = Object.hasOwn(rawQuestion, 'sourceAnswer');
  const hasSourceInputHashAnchor = Object.hasOwn(rawQuestion, 'sourceInputContentHash');
  const isCompiledQuestion = hasCompiledContentMarker
    || hasSourceAnswerAnchor
    || hasSourceInputHashAnchor;
  if (!isCompiledQuestion) {
    if (rawQuestion.referenceAnswer !== contentDocument.originalAnswer) {
      throw createCompileError(
        'ORIGINAL_ANSWER_MISMATCH',
        'Content original answer differs from the raw question.',
      );
    }
    const expectedInputContentHash = computeInputContentHash({
      question: rawQuestion.question,
      options: rawQuestion.options,
      sourceAnswer: contentDocument.originalAnswer,
    });
    if (contentDocument.inputContentHash !== expectedInputContentHash) {
      throw createCompileError('INPUT_HASH_MISMATCH', 'Content input hash is stale.');
    }
    return expectedInputContentHash;
  }
  if (hasCompiledContentMarker && !hasSourceAnswerAnchor && !hasSourceInputHashAnchor) {
    const expectedLegacySourceInputContentHash = computeInputContentHash({
      question: rawQuestion.question,
      options: rawQuestion.options,
      sourceAnswer: contentDocument.originalAnswer,
    });
    if (contentDocument.inputContentHash !== expectedLegacySourceInputContentHash) {
      throw createCompileError(
        'COMPILED_SOURCE_INPUT_MISMATCH',
        'Previously compiled question source input differs from audited immutable input.',
      );
    }
    return expectedLegacySourceInputContentHash;
  }
  if (!hasSourceAnswerAnchor || !hasSourceInputHashAnchor) {
    throw createCompileError(
      'COMPILED_SOURCE_INPUT_MISMATCH',
      'Compiled question is missing its immutable source input anchor.',
    );
  }
  try {
    assertCanonicalAnswer(rawQuestion.sourceAnswer, optionKeys);
    const expectedSourceInputContentHash = computeInputContentHash({
      question: rawQuestion.question,
      options: rawQuestion.options,
      sourceAnswer: rawQuestion.sourceAnswer,
    });
    if (rawQuestion.sourceInputContentHash !== expectedSourceInputContentHash
      || contentDocument.originalAnswer !== rawQuestion.sourceAnswer
      || contentDocument.inputContentHash !== expectedSourceInputContentHash) {
      throw createCompileError(
        'COMPILED_SOURCE_INPUT_MISMATCH',
        'Compiled question source input differs from its immutable anchor.',
      );
    }
    return expectedSourceInputContentHash;
  } catch (error) {
    if (error?.code === 'COMPILED_SOURCE_INPUT_MISMATCH') throw error;
    throw createCompileError(
      'COMPILED_SOURCE_INPUT_MISMATCH',
      'Compiled question source input differs from its immutable anchor.',
    );
  }
}

function validateClassification(classification) {
  requireRecord(classification, 'INVALID_CONTENT_DOCUMENT', 'Content classification is required.');
  for (const fieldName of ['chapter', 'knowledgePoint']) {
    requireNonEmptyText(
      classification[fieldName],
      'INVALID_CONTENT_DOCUMENT',
      'Content classification text is required.',
    );
  }
  if (classification.secondaryChapter !== null) {
    requireNonEmptyText(
      classification.secondaryChapter,
      'INVALID_CONTENT_DOCUMENT',
      'Secondary chapter must be null or text.',
    );
  }
  if (!['容易', '中等', '困难'].includes(classification.difficulty)
    || !Array.isArray(classification.tags)
    || classification.tags.length < 1
    || classification.tags.length > 12
    || new Set(classification.tags).size !== classification.tags.length
    || classification.tags.some((tag) => typeof tag !== 'string' || tag.trim().length === 0)) {
    throw createCompileError('INVALID_CONTENT_DOCUMENT', 'Content classification enum or tags are invalid.');
  }
}

function validateExplanation(explanation, optionKeys) {
  requireRecord(explanation, 'INVALID_CONTENT_DOCUMENT', 'Structured explanation is required.');
  requireNonEmptyText(explanation.examPoint, 'INVALID_CONTENT_DOCUMENT', 'Exam point is required.');
  for (const arrayFieldName of [
    'reasoningSteps',
    'terminology',
    'optionAnalyses',
    'relatedKnowledgePoints',
    'commonPitfalls',
  ]) {
    if (!Array.isArray(explanation[arrayFieldName]) || explanation[arrayFieldName].length === 0) {
      throw createCompileError('INVALID_CONTENT_DOCUMENT', 'Structured explanation arrays are required.');
    }
  }
  requireNonEmptyText(explanation.memoryAid, 'INVALID_CONTENT_DOCUMENT', 'Memory aid is required.');
  for (const terminology of explanation.terminology) {
    for (const fieldName of ['term', 'definition', 'mechanism', 'boundary']) {
      requireNonEmptyText(
        terminology?.[fieldName],
        'INVALID_CONTENT_DOCUMENT',
        'Terminology must contain all four explanatory dimensions.',
      );
    }
    if (!Array.isArray(terminology.relatedConcepts) || terminology.relatedConcepts.length === 0) {
      throw createCompileError('INVALID_CONTENT_DOCUMENT', 'Terminology related concepts are required.');
    }
  }
  const analyzedOptionKeys = explanation.optionAnalyses.map((analysis) => analysis?.optionKey);
  if (analyzedOptionKeys.length !== optionKeys.length
    || new Set(analyzedOptionKeys).size !== analyzedOptionKeys.length
    || optionKeys.some((optionKey) => !analyzedOptionKeys.includes(optionKey))
    || explanation.optionAnalyses.some((analysis) => (
      !['correct', 'incorrect', 'partially-correct', 'not-applicable'].includes(analysis?.conclusion)
        || typeof analysis?.reason !== 'string'
        || analysis.reason.trim().length === 0
    ))) {
    throw createCompileError('INVALID_CONTENT_DOCUMENT', 'Every original option needs one structured analysis.');
  }
}

function validateContentDocument({
  contentDocument,
  rawQuestion,
  projectRoot,
  sourceCatalogById,
}) {
  requireRecord(contentDocument, 'INVALID_CONTENT_DOCUMENT', 'Content document is required.');
  assertNoUnsafeAgentContent(contentDocument);
  const teachingImage = resolveTeachingImage(contentDocument);
  const schemaIssues = validateWorkflowDocumentSchema({
    schemaName: 'content',
    document: contentDocument,
    documentField: 'contentDocument',
  });
  if (schemaIssues.length > 0) {
    throw createCompileError(
      'INVALID_CONTENT_DOCUMENT',
      `Content document violates schemaVersion 1: ${schemaIssues[0].fileField}`,
    );
  }
  if (contentDocument.schemaVersion !== 1
    || !Number.isInteger(contentDocument.questionNumber)
    || contentDocument.questionNumber !== rawQuestion.questionNumber
    || !['approved', 'corrected', 'ambiguous'].includes(contentDocument.status)) {
    throw createCompileError('INVALID_CONTENT_DOCUMENT', 'Content identity or status is invalid.');
  }
  const optionKeys = (rawQuestion.options ?? []).map((option) => option?.key);
  if (optionKeys.length < 2 || new Set(optionKeys).size !== optionKeys.length) {
    throw createCompileError('INVALID_RAW_QUESTION_BANK', 'Raw options are invalid.');
  }
  assertCanonicalAnswer(contentDocument.originalAnswer, optionKeys);
  for (const answer of [
    contentDocument.authorAnswer,
    contentDocument.reviewerAnswer,
    contentDocument.finalAnswer,
    contentDocument.gradingAnswer,
  ]) {
    assertCanonicalAnswer(answer, optionKeys, true);
  }
  const contentHash = computeSha256(contentDocument);
  const expectedInputContentHash = validateSourceInputAnchor({
    rawQuestion,
    contentDocument,
    optionKeys,
  });
  const correction = requireRecord(
    contentDocument.correction,
    'INVALID_CONTENT_DOCUMENT',
    'Content correction audit is required.',
  );
  if (correction.originalAnswer !== contentDocument.originalAnswer) {
    throw createCompileError('CORRECTION_AUDIT_REQUIRED', 'Correction original answer is inconsistent.');
  }
  if (contentDocument.status === 'approved') {
    if (contentDocument.finalAnswer !== contentDocument.originalAnswer
      || contentDocument.gradingAnswer !== contentDocument.originalAnswer
      || correction.required !== false) {
      throw createCompileError('INVALID_CONTENT_DOCUMENT', 'Approved content must confirm the original answer.');
    }
  } else if (contentDocument.status === 'corrected') {
    if (contentDocument.finalAnswer === null
      || contentDocument.finalAnswer === contentDocument.originalAnswer
      || contentDocument.gradingAnswer !== contentDocument.finalAnswer
      || correction.required !== true
      || correction.newAnswer !== contentDocument.finalAnswer
      || typeof correction.reason !== 'string'
      || correction.reason.trim().length === 0
      || !Array.isArray(correction.evidenceIds)
      || correction.evidenceIds.length === 0
      || contentDocument.adjudicatorAgent === null) {
      throw createCompileError('CORRECTION_AUDIT_REQUIRED', 'Corrected content needs a complete third-party audit.');
    }
  } else if (contentDocument.finalAnswer !== null
    || contentDocument.gradingAnswer !== null
    || correction.required !== false
    || correction.newAnswer !== null
    || contentDocument.adjudicatorAgent === null) {
    throw createCompileError('AMBIGUOUS_QUESTION_GRADED', 'Ambiguous content must clear every grading answer.');
  }
  const roleValues = [
    contentDocument.authorAgent,
    contentDocument.reviewerAgent,
    contentDocument.adjudicatorAgent,
  ].filter((roleValue) => roleValue !== null);
  if (roleValues.some((roleValue) => typeof roleValue !== 'string')
    || new Set(roleValues).size !== roleValues.length) {
    throw createCompileError('AGENT_ROLE_CONFLICT', 'Author, reviewer, and adjudicator must be distinct.');
  }
  if (!contentDocument.qualityGates
    || Object.values(contentDocument.qualityGates).some((gate) => gate?.passed !== true)) {
    throw createCompileError('UNRESOLVED_QUALITY_GATE', 'Every publication quality gate must pass.');
  }
  const contentProvenance = requireRecord(
    contentDocument.provenance,
    'INVALID_CONTENT_DOCUMENT',
    'Content provenance is required.',
  );
  if (contentProvenance.analysisContentHash !== contentProvenance.reviewedContentHash) {
    throw createCompileError(
      'STALE_REVIEWED_CONTENT_HASH',
      'The independent review is not anchored to the finalized author analysis.',
    );
  }
  validateClassification(contentDocument.classification);
  validateExplanation(contentDocument.explanation, optionKeys);
  if (!Array.isArray(contentDocument.evidence) || contentDocument.evidence.length === 0) {
    throw createCompileError('INVALID_CONTENT_DOCUMENT', 'At least one evidence item is required.');
  }
  const evidenceIds = new Set();
  for (const evidence of contentDocument.evidence) {
    if (typeof evidence?.evidenceId !== 'string'
      || evidenceIds.has(evidence.evidenceId)
      || !inspectSourceUrl(evidence?.sourceUrl).valid
      || (sourceCatalogById.size > 0 && !sourceCatalogById.has(evidence?.sourceId))) {
      throw createCompileError('INVALID_EVIDENCE', 'Evidence identity or public URL is invalid.');
    }
    evidenceIds.add(evidence.evidenceId);
  }
  if (contentDocument.status === 'corrected'
    && correction.evidenceIds.some((evidenceId) => !evidenceIds.has(evidenceId))) {
    throw createCompileError('CORRECTION_AUDIT_REQUIRED', 'Correction evidence ids are missing.');
  }
  const imageVerification = verifyRepositoryFile({
    projectRoot,
    relativePath: teachingImage.relativePath,
    pathKind: 'published-image',
    questionNumber: contentDocument.questionNumber,
    expectedSha256: contentDocument.visualExplanation?.publishedWebpSha256,
  });
  if (!imageVerification.valid) {
    throw createCompileError(imageVerification.code, 'Formal teaching image validation failed.');
  }
  return {
    contentHash,
    expectedInputContentHash,
    teachingImage,
    imageSha256: imageVerification.sha256,
    imageByteLength: imageVerification.byteLength,
  };
}

function formatPublicEvidence(contentDocument, sourceCatalogById) {
  return contentDocument.evidence.map((evidence) => {
    const catalogSource = sourceCatalogById.get(evidence.sourceId);
    return {
      sourceType: catalogSource?.sourceType ?? evidence.sourceId,
      title: catalogSource?.title ?? evidence.sourceId,
      locator: formatEvidenceLocator(evidence.locator),
      supportedClaim: (evidence.supportsClaims ?? []).join('；'),
      sourceUrl: evidence.sourceUrl,
    };
  });
}

function buildStructuredQuestion(contentDocument, validationResult, sourceCatalogById) {
  const status = contentDocument.status === 'approved' ? 'confirmed' : contentDocument.status;
  const gradingEligible = contentDocument.gradingAnswer !== null;
  const contentReason = status === 'corrected'
    ? contentDocument.correction.reason
    : status === 'ambiguous'
      ? '现有证据与独立复核未形成唯一答案，暂不计分。'
      : contentDocument.adjudicatorAgent === null
        ? '作者与独立复核结论一致，确认原答案。'
        : '独立复核结论存在分歧，经第三方裁决维持原答案。';
  return {
    questionNumber: contentDocument.questionNumber,
    inputContentHash: contentDocument.inputContentHash,
    contentHash: validationResult.contentHash,
    analysisContentHash: contentDocument.provenance.analysisContentHash,
    gradingEligible,
    classification: {
      ...structuredClone(contentDocument.classification),
      relatedKnowledgePoints: [...contentDocument.explanation.relatedKnowledgePoints],
      professionalTerms: contentDocument.explanation.terminology.map((item) => item.term),
    },
    answerDecision: {
      sourceAnswer: contentDocument.originalAnswer,
      independentAnswer: contentDocument.reviewerAnswer,
      gradingAnswer: contentDocument.gradingAnswer,
      status,
      reason: contentReason,
    },
    explanation: {
      examPoint: contentDocument.explanation.examPoint,
      coreConclusion: gradingEligible
        ? `最终答案为 ${contentDocument.gradingAnswer}。${contentReason}`
        : contentReason,
      reasoningSteps: [...contentDocument.explanation.reasoningSteps],
      optionAnalysis: structuredClone(contentDocument.explanation.optionAnalyses),
      termGlossary: structuredClone(contentDocument.explanation.terminology),
      relatedKnowledge: [...contentDocument.explanation.relatedKnowledgePoints],
      commonMistakes: [...contentDocument.explanation.commonPitfalls],
      memoryAid: contentDocument.explanation.memoryAid,
    },
    evidence: formatPublicEvidence(contentDocument, sourceCatalogById),
    visualExplanation: {
      kind: contentDocument.visualExplanation.sourceType,
      assetPublicPath: validationResult.teachingImage.publicPath,
      assetSha256: validationResult.imageSha256,
      conceptBindings: contentDocument.visualExplanation.conceptBindings.map((binding) => binding.concept),
      generated: contentDocument.visualExplanation.generatedSource !== null,
      promptVersion: contentDocument.visualExplanation.generatedSource?.promptVersion ?? null,
    },
    review: {
      authorAgent: contentDocument.authorAgent,
      reviewerAgent: contentDocument.reviewerAgent,
      adjudicatorAgent: contentDocument.adjudicatorAgent,
      verdict: status === 'ambiguous' ? 'needs-adjudication' : 'approved',
      answerConsistent: status !== 'ambiguous',
      optionCoverageComplete: contentDocument.qualityGates.optionCoverageComplete.passed,
      termDefinitionsVerified: contentDocument.qualityGates.terminologyComplete.passed,
      evidenceVerified: contentDocument.qualityGates.evidenceSupportsClaims.passed,
      visualSemanticsVerified: contentDocument.qualityGates.visualSemanticsAccurate.passed,
      reviewedContentHash: contentDocument.provenance.reviewedContentHash,
    },
  };
}

function compileClassificationItem(classificationItem, contentDocument, contentHash) {
  const baseTags = contentDocument.classification.tags.filter((tag) => !LEGACY_AMBIGUOUS_TAGS.has(tag));
  const tags = contentDocument.status === 'ambiguous'
    ? [...baseTags.slice(0, 11), AMBIGUOUS_TAG]
    : baseTags;
  return {
    ...structuredClone(classificationItem),
    ...structuredClone(contentDocument.classification),
    questionNumber: contentDocument.questionNumber,
    tags,
    matchedTerms: contentDocument.explanation.terminology.map((item) => item.term),
    contentStatus: contentDocument.status === 'approved' ? 'confirmed' : contentDocument.status,
    gradingEligible: contentDocument.gradingAnswer !== null,
    compiledContentHash: contentHash,
  };
}

function serializeJson(value) {
  return `${JSON.stringify(value, null, 2)}\n`;
}

export function compileAiTrainerContent({
  rawQuestionBank,
  classificationItems,
  contentDocuments,
  projectRoot,
  sourceCatalog = { sources: [] },
  expectedQuestionNumbers,
} = {}) {
  requireRecord(rawQuestionBank, 'INVALID_RAW_QUESTION_BANK', 'Raw question bank is required.');
  if (!Array.isArray(rawQuestionBank.questions)
    || !Array.isArray(classificationItems)
    || !Array.isArray(contentDocuments)
    || typeof projectRoot !== 'string') {
    throw createCompileError('INVALID_COMPILATION_INPUT', 'Compilation arrays and project root are required.');
  }
  const orderedContentDocuments = [...contentDocuments].sort((left, right) => (
    left.questionNumber - right.questionNumber
  ));
  const contentQuestionNumbers = orderedContentDocuments.map((document) => document?.questionNumber);
  if (new Set(contentQuestionNumbers).size !== contentQuestionNumbers.length) {
    throw createCompileError('DUPLICATE_QUESTION_NUMBER', 'Content documents contain duplicate question numbers.');
  }
  if (Array.isArray(expectedQuestionNumbers)) {
    const orderedExpectedNumbers = [...new Set(expectedQuestionNumbers)].sort((left, right) => left - right);
    const missingQuestionNumbers = orderedExpectedNumbers.filter((questionNumber) => (
      !contentQuestionNumbers.includes(questionNumber)
    ));
    const unexpectedQuestionNumbers = contentQuestionNumbers.filter((questionNumber) => (
      !orderedExpectedNumbers.includes(questionNumber)
    ));
    if (missingQuestionNumbers.length > 0 || unexpectedQuestionNumbers.length > 0) {
      throw createCompileError('CONTENT_SCOPE_MISMATCH', 'Content document scope is incomplete or contains extras.');
    }
  }
  const rawQuestionsByNumber = new Map(rawQuestionBank.questions.map((question) => (
    [question.questionNumber, question]
  )));
  const classificationsByNumber = new Map(classificationItems.map((classification) => (
    [classification.questionNumber, classification]
  )));
  const sourceCatalogById = new Map((sourceCatalog.sources ?? []).map((source) => (
    [source.sourceId, source]
  )));
  const validationByQuestionNumber = new Map();
  const observedImageHashes = new Set();
  for (const contentDocument of orderedContentDocuments) {
    const rawQuestion = rawQuestionsByNumber.get(contentDocument.questionNumber);
    const classificationItem = classificationsByNumber.get(contentDocument.questionNumber);
    if (!rawQuestion || !classificationItem) {
      throw createCompileError('MISSING_SOURCE_QUESTION', 'Content question is missing raw or classification input.');
    }
    const validationResult = validateContentDocument({
      contentDocument,
      rawQuestion,
      projectRoot,
      sourceCatalogById,
    });
    if (observedImageHashes.has(validationResult.imageSha256)) {
      throw createCompileError('CROSS_QUESTION_PUBLISHED_IMAGE_CONTENT_REUSE', 'Teaching image bytes cannot be reused across questions.');
    }
    observedImageHashes.add(validationResult.imageSha256);
    validationByQuestionNumber.set(contentDocument.questionNumber, validationResult);
  }
  const contentByQuestionNumber = new Map(orderedContentDocuments.map((document) => (
    [document.questionNumber, document]
  )));
  const compiledQuestions = rawQuestionBank.questions.map((rawQuestion) => {
    const contentDocument = contentByQuestionNumber.get(rawQuestion.questionNumber);
    if (!contentDocument) return structuredClone(rawQuestion);
    const validationResult = validationByQuestionNumber.get(rawQuestion.questionNumber);
    return {
      ...compileQuestion({ rawQuestion, contentDocument }),
      compiledContentHash: validationResult.contentHash,
    };
  });
  const compiledClassifications = classificationItems.map((classificationItem) => {
    const contentDocument = contentByQuestionNumber.get(classificationItem.questionNumber);
    if (!contentDocument) return structuredClone(classificationItem);
    return compileClassificationItem(
      classificationItem,
      contentDocument,
      validationByQuestionNumber.get(classificationItem.questionNumber).contentHash,
    );
  });
  const contentAggregateHash = computeSha256(orderedContentDocuments.map((contentDocument) => ({
    questionNumber: contentDocument.questionNumber,
    contentHash: validationByQuestionNumber.get(contentDocument.questionNumber).contentHash,
  })));
  const generatedFromResolvedAt = orderedContentDocuments
    .map((document) => document.resolvedAt)
    .sort()
    .at(-1) ?? null;
  const structuredQuestions = orderedContentDocuments.map((contentDocument) => buildStructuredQuestion(
    contentDocument,
    validationByQuestionNumber.get(contentDocument.questionNumber),
    sourceCatalogById,
  ));
  const structuredExplanationIndex = {
    schemaVersion: 1,
    examId: rawQuestionBank.meta?.examId ?? null,
    generatedFromResolvedAt,
    questionCount: structuredQuestions.length,
    contentAggregateHash,
    questions: structuredQuestions,
  };
  const contentValidationReport = {
    schemaVersion: 1,
    examId: rawQuestionBank.meta?.examId ?? null,
    generatedFromResolvedAt,
    valid: true,
    questionCount: orderedContentDocuments.length,
    issues: [],
    questions: orderedContentDocuments.map((contentDocument) => ({
      questionNumber: contentDocument.questionNumber,
      status: contentDocument.status,
      gradingEligible: contentDocument.gradingAnswer !== null,
      inputContentHash: contentDocument.inputContentHash,
      contentHash: validationByQuestionNumber.get(contentDocument.questionNumber).contentHash,
      teachingImageSha256: validationByQuestionNumber.get(contentDocument.questionNumber).imageSha256,
    })),
  };
  const correctionReports = buildAnswerCorrectionReports({
    originalQuestionBank: rawQuestionBank,
    contentDocuments: orderedContentDocuments,
    sourceCatalog,
  });
  const compiledRawQuestionBank = {
    ...structuredClone(rawQuestionBank),
    questions: compiledQuestions,
  };
  const serializableDocuments = new Map([
    [OUTPUT_PATHS.rawQuestionBank, compiledRawQuestionBank],
    [OUTPUT_PATHS.classification, compiledClassifications],
    [OUTPUT_PATHS.structuredIndex, structuredExplanationIndex],
    [OUTPUT_PATHS.contentValidation, contentValidationReport],
    [OUTPUT_PATHS.answerCorrections, correctionReports.answerCorrections],
    [OUTPUT_PATHS.ambiguousQuestions, correctionReports.ambiguousQuestions],
  ]);
  const serializedFiles = new Map([...serializableDocuments.entries()].map(([relativePath, document]) => (
    [relativePath, serializeJson(document)]
  )));
  serializedFiles.set(
    OUTPUT_PATHS.ambiguousQuestionsMarkdown,
    correctionReports.ambiguousQuestionsMarkdown,
  );
  serializedFiles.set(
    OUTPUT_PATHS.answerCorrectionsMarkdown,
    correctionReports.answerCorrectionsMarkdown,
  );
  const fileEntries = [...serializedFiles.entries()]
    .sort(([leftPath], [rightPath]) => leftPath.localeCompare(rightPath))
    .map(([relativePath, serializedContent]) => ({
      relativePath,
      sha256: computeSha256(serializedContent),
      byteLength: Buffer.byteLength(serializedContent, 'utf8'),
    }));
  const teachingImages = orderedContentDocuments.map((contentDocument) => {
    const validationResult = validationByQuestionNumber.get(contentDocument.questionNumber);
    return {
      questionNumber: contentDocument.questionNumber,
      relativePath: validationResult.teachingImage.relativePath,
      publicPath: validationResult.teachingImage.publicPath,
      sha256: validationResult.imageSha256,
      byteLength: validationResult.imageByteLength,
    };
  });
  const counts = {
    sourceQuestionCount: rawQuestionBank.questions.length,
    compiledQuestionCount: orderedContentDocuments.length,
    confirmedCount: orderedContentDocuments.filter((document) => document.status === 'approved').length,
    correctedCount: orderedContentDocuments.filter((document) => document.status === 'corrected').length,
    ambiguousCount: orderedContentDocuments.filter((document) => document.status === 'ambiguous').length,
    gradingEligibleCount: orderedContentDocuments.filter((document) => document.gradingAnswer !== null).length,
    teachingImageCount: teachingImages.length,
  };
  const manifest = {
    schemaVersion: 1,
    examId: rawQuestionBank.meta?.examId ?? null,
    generatedFromResolvedAt,
    counts,
    contentAggregateHash,
    files: fileEntries,
    teachingImages,
  };
  serializedFiles.set(OUTPUT_PATHS.manifest, serializeJson(manifest));
  return {
    rawQuestionBank: compiledRawQuestionBank,
    classificationItems: compiledClassifications,
    structuredExplanationIndex,
    manifest,
    contentValidationReport,
    answerCorrectionsReport: correctionReports.answerCorrections,
    ambiguousQuestionsReport: correctionReports.ambiguousQuestions,
    answerCorrectionsMarkdown: correctionReports.answerCorrectionsMarkdown,
    ambiguousQuestionsMarkdown: correctionReports.ambiguousQuestionsMarkdown,
    serializedFiles: Object.fromEntries([...serializedFiles.entries()].sort(([left], [right]) => (
      left.localeCompare(right)
    ))),
  };
}

export { OUTPUT_PATHS };
