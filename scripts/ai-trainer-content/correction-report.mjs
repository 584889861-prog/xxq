import { computeSha256 } from './hash.mjs';

function escapeMarkdown(value) {
  return String(value ?? '')
    .replace(/&/gu, '&amp;')
    .replace(/</gu, '&lt;')
    .replace(/>/gu, '&gt;')
    .replace(/\\/gu, '\\\\')
    .replace(/([*_[\]`|])/gu, '\\$1')
    .replace(/[\r\n]+/gu, ' ')
    .trim();
}

function formatEvidence(evidence, sourceCatalogById) {
  const sourceCatalogItem = sourceCatalogById.get(evidence?.sourceId);
  return {
    evidenceId: evidence?.evidenceId ?? null,
    sourceId: evidence?.sourceId ?? null,
    sourceTitle: sourceCatalogItem?.title ?? evidence?.sourceId ?? null,
    sourceUrl: evidence?.sourceUrl ?? null,
    locatorKind: evidence?.locator?.kind ?? null,
    pageNumber: Number.isInteger(evidence?.locator?.pageNumber)
      ? evidence.locator.pageNumber
      : null,
    sectionTitle: evidence?.locator?.sectionTitle ?? null,
  };
}

function buildEvidenceMarkdown(evidenceItems) {
  if (evidenceItems.length === 0) return '无伪造证据；等待进一步核验。';
  return evidenceItems.map((evidence) => {
    const locator = evidence.pageNumber === null
      ? escapeMarkdown(evidence.sectionTitle ?? evidence.locatorKind)
      : `第 ${evidence.pageNumber} 页${evidence.sectionTitle ? `（${escapeMarkdown(evidence.sectionTitle)}）` : ''}`;
    return `${escapeMarkdown(evidence.evidenceId)}｜${escapeMarkdown(evidence.sourceTitle)}｜${locator}`;
  }).join('；');
}

function buildCorrectionMarkdown(items) {
  const lines = [
    '# 人工智能训练师题库答案纠错说明',
    '',
    '本文件只列出完成作者、独立复核和第三方裁决审计的正式修正。疑义题不作为答案修正。',
    '',
  ];
  if (items.length === 0) {
    lines.push('当前正式编译范围内没有已批准的答案修正。', '');
    return `${lines.join('\n')}\n`;
  }
  for (const item of items) {
    lines.push(
      `## 第 ${item.questionNumber} 题`,
      '',
      `- 题目：${escapeMarkdown(item.question)}`,
      `- 原答案：${escapeMarkdown(item.originalAnswer)}`,
      `- 修正答案：${escapeMarkdown(item.correctedAnswer)}`,
      `- 修正原因：${escapeMarkdown(item.reason)}`,
      `- 证据：${buildEvidenceMarkdown(item.evidence)}`,
      `- 三角色：${escapeMarkdown(item.agents.author)} / ${escapeMarkdown(item.agents.reviewer)} / ${escapeMarkdown(item.agents.adjudicator)}`,
      `- 输入哈希：${escapeMarkdown(item.hashes.inputContentHash)}`,
      `- 内容哈希：${escapeMarkdown(item.hashes.contentHash)}`,
      '',
    );
  }
  return `${lines.join('\n')}\n`;
}

function buildAmbiguousMarkdown(items) {
  const lines = [
    '# 人工智能训练师疑义题清单',
    '',
    '以下题目未形成唯一答案，已明确暂不计分；它们不是答案修正。',
    '',
  ];
  if (items.length === 0) {
    lines.push('当前正式编译范围内没有疑义题。', '');
    return `${lines.join('\n')}\n`;
  }
  for (const item of items) {
    lines.push(
      `## 第 ${item.questionNumber} 题`,
      '',
      `- 题目：${escapeMarkdown(item.question)}`,
      `- 原题记录答案：${escapeMarkdown(item.originalAnswer)}`,
      '- 计分状态：暂不计分',
      `- 原因：${escapeMarkdown(item.reason)}`,
      `- 三角色：${escapeMarkdown(item.agents.author)} / ${escapeMarkdown(item.agents.reviewer)} / ${escapeMarkdown(item.agents.adjudicator)}`,
      '',
    );
  }
  return `${lines.join('\n')}\n`;
}

export function buildAnswerCorrectionReports({
  originalQuestionBank,
  contentDocuments,
  sourceCatalog = { sources: [] },
  examId = originalQuestionBank?.meta?.examId ?? null,
} = {}) {
  const questionsByNumber = new Map((originalQuestionBank?.questions ?? []).map((question) => (
    [question.questionNumber, question]
  )));
  const sourceCatalogById = new Map((sourceCatalog?.sources ?? []).map((source) => (
    [source.sourceId, source]
  )));
  const orderedContentDocuments = [...(contentDocuments ?? [])].sort((left, right) => (
    left.questionNumber - right.questionNumber
  ));
  const correctionItems = [];
  const ambiguousItems = [];
  for (const contentDocument of orderedContentDocuments) {
    const question = questionsByNumber.get(contentDocument.questionNumber);
    const contentHash = computeSha256(contentDocument);
    const agents = {
      author: contentDocument.authorAgent ?? null,
      reviewer: contentDocument.reviewerAgent ?? null,
      adjudicator: contentDocument.adjudicatorAgent ?? null,
    };
    const hashes = {
      inputContentHash: contentDocument.inputContentHash ?? null,
      contentHash,
      analysisContentHash: contentDocument.provenance?.analysisContentHash ?? null,
      independentAnswerContentHash: contentDocument.provenance?.independentAnswerContentHash ?? null,
      reviewContentHash: contentDocument.provenance?.reviewContentHash ?? null,
      adjudicationContentHash: contentDocument.provenance?.adjudicationContentHash ?? null,
    };
    if (contentDocument.status === 'corrected') {
      const correctionEvidenceIds = new Set(contentDocument.correction?.evidenceIds ?? []);
      correctionItems.push({
        questionNumber: contentDocument.questionNumber,
        question: question?.question ?? '',
        originalAnswer: contentDocument.correction?.originalAnswer ?? contentDocument.originalAnswer,
        correctedAnswer: contentDocument.correction?.newAnswer ?? contentDocument.finalAnswer,
        reason: contentDocument.correction?.reason ?? '',
        evidence: (contentDocument.evidence ?? [])
          .filter((evidence) => correctionEvidenceIds.has(evidence?.evidenceId))
          .map((evidence) => formatEvidence(evidence, sourceCatalogById)),
        agents,
        hashes,
      });
    } else if (contentDocument.status === 'ambiguous') {
      ambiguousItems.push({
        questionNumber: contentDocument.questionNumber,
        question: question?.question ?? '',
        status: 'ambiguous',
        originalAnswer: contentDocument.originalAnswer,
        gradingAnswer: null,
        gradingEligible: false,
        reason: '现有证据与独立复核未形成唯一答案，等待进一步核验。',
        evidence: (contentDocument.evidence ?? []).map((evidence) => (
          formatEvidence(evidence, sourceCatalogById)
        )),
        agents,
        hashes,
      });
    }
  }
  const generatedFromResolvedAt = orderedContentDocuments
    .map((document) => document.resolvedAt)
    .filter((value) => typeof value === 'string')
    .sort()
    .at(-1) ?? null;
  const answerCorrections = {
    schemaVersion: 1,
    examId,
    generatedFromResolvedAt,
    count: correctionItems.length,
    items: correctionItems,
  };
  const ambiguousQuestions = {
    schemaVersion: 1,
    examId,
    generatedFromResolvedAt,
    count: ambiguousItems.length,
    items: ambiguousItems,
  };
  return {
    answerCorrections,
    ambiguousQuestions,
    answerCorrectionsMarkdown: buildCorrectionMarkdown(correctionItems),
    ambiguousQuestionsMarkdown: buildAmbiguousMarkdown(ambiguousItems),
  };
}

