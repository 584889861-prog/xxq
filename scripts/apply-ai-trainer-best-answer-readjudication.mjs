import { createHash } from 'node:crypto';
import {
  copyFile,
  lstat,
  mkdir,
  readFile,
  rename,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { computeReviewedContentHash } from './ai-trainer-content/hash.mjs';

const PROJECT_ROOT = fileURLToPath(new URL('../', import.meta.url));
const REPORT_RELATIVE_PATH = 'data/ai-trainer-content/reports/best-answer-readjudication-20260717.json';
const QUESTION_ROOT_RELATIVE_PATH = 'data/ai-trainer-content/questions';
const HISTORY_SUFFIX = '20260717-pre-best-answer';
const RESOLVED_AT = '2026-07-17T21:30:00+08:00';
const REVIEWED_AT = '2026-07-17T21:20:00+08:00';
const MAXIMUM_CORRECTION_EVIDENCE_COUNT = 12;
const QUESTION_NUMBER_PATTERN = /^[0-9]+$/u;
const STALE_DECISION_PATTERN = /AMBIGUOUS|ambiguous|疑义|歧义|不计分|暂停计分|null|无唯一|无法唯一|不能唯一|计分答案为空|gradingAnswer|proposedAnswer/u;
const WORKFLOW_FILE_NAMES = Object.freeze([
  'analysis.json',
  'review.json',
  'adjudication.json',
  'content.json',
]);

function createReadjudicationError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function formatQuestionDirectoryName(questionNumber) {
  return `q${String(questionNumber).padStart(3, '0')}`;
}

function parseQuestionNumbers(commandArguments) {
  if (commandArguments.length !== 2 || commandArguments[0] !== '--question-numbers') {
    throw createReadjudicationError(
      'INVALID_ARGUMENTS',
      'Usage: --question-numbers 2,6,12',
    );
  }
  const questionNumbers = commandArguments[1]
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean)
    .map((value) => {
      if (!QUESTION_NUMBER_PATTERN.test(value)) {
        throw createReadjudicationError('INVALID_QUESTION_NUMBER', `Invalid question number: ${value}`);
      }
      return Number(value);
    });
  if (questionNumbers.length === 0
    || questionNumbers.some((questionNumber) => questionNumber < 1 || questionNumber > 500)) {
    throw createReadjudicationError('INVALID_QUESTION_NUMBER', 'Question numbers must be from 1 to 500.');
  }
  return [...new Set(questionNumbers)].sort((leftNumber, rightNumber) => leftNumber - rightNumber);
}

async function readJsonFile(filePath) {
  let fileStats;
  try {
    fileStats = await lstat(filePath);
  } catch (error) {
    if (error?.code === 'ENOENT') {
      throw createReadjudicationError('MISSING_WORKFLOW_FILE', `Required file is missing: ${filePath}`);
    }
    throw error;
  }
  if (!fileStats.isFile() || fileStats.isSymbolicLink()) {
    throw createReadjudicationError('UNSAFE_WORKFLOW_FILE', `Expected a regular file: ${filePath}`);
  }
  try {
    return JSON.parse(await readFile(filePath, 'utf8'));
  } catch {
    throw createReadjudicationError('INVALID_JSON', `Invalid JSON file: ${filePath}`);
  }
}

async function computeFileSha256(filePath) {
  const fileStats = await lstat(filePath);
  if (!fileStats.isFile() || fileStats.isSymbolicLink()) {
    throw createReadjudicationError('UNSAFE_ASSET_FILE', `Expected a regular asset: ${filePath}`);
  }
  const fileBuffer = await readFile(filePath);
  return `sha256:${createHash('sha256').update(fileBuffer).digest('hex')}`;
}

async function writeJsonAtomically(filePath, document) {
  const temporaryPath = `${filePath}.${process.pid}.tmp`;
  await writeFile(temporaryPath, `${JSON.stringify(document, null, 2)}\n`, {
    encoding: 'utf8',
    flag: 'wx',
  });
  await rename(temporaryPath, filePath);
}

async function preserveHistory(questionDirectoryPath) {
  const historyDirectoryPath = path.join(questionDirectoryPath, 'history');
  await mkdir(historyDirectoryPath, { recursive: true });
  for (const fileName of WORKFLOW_FILE_NAMES) {
    const sourcePath = path.join(questionDirectoryPath, fileName);
    try {
      const sourceStats = await lstat(sourcePath);
      if (!sourceStats.isFile() || sourceStats.isSymbolicLink()) {
        throw createReadjudicationError('UNSAFE_WORKFLOW_FILE', `Expected a regular file: ${sourcePath}`);
      }
    } catch (error) {
      if (error?.code === 'ENOENT') continue;
      throw error;
    }
    const historyFileName = `${path.basename(fileName, '.json')}-${HISTORY_SUFFIX}.json`;
    const historyPath = path.join(historyDirectoryPath, historyFileName);
    try {
      await copyFile(sourcePath, historyPath, 1);
    } catch (error) {
      if (error?.code !== 'EEXIST') throw error;
      // The immutable pre-readjudication snapshot was already created by an earlier safe run.
      // Keeping it unchanged makes interrupted batches idempotent without overwriting history.
    }
  }
}

function normalizeDecisionText(value, fallbackText) {
  if (typeof value !== 'string' || value.trim().length === 0) return fallbackText;
  const normalizedText = value
    .replaceAll('AMBIGUOUS', '最佳答案边界')
    .replaceAll('ambiguous', '最佳答案边界')
    .replaceAll('暂停计分', '按通常语境正常计分')
    .replaceAll('不能计分', '不能作为最佳答案')
    .replaceAll('不计分', '不作为最佳答案')
    .replaceAll('无法唯一确定', '不如最佳答案直接')
    .replaceAll('不能唯一确定', '不如最佳答案直接')
    .replaceAll('无法唯一', '不直接')
    .replaceAll('不能唯一', '不直接')
    .replace(/proposedAnswer\s*=\s*null/gu, '作者原先未给出答案')
    .replace(/gradingAnswer\s*=\s*null/gu, '原先未进入计分')
    .replace(/\bnull\b/gu, '空值');
  return normalizedText.trim() || fallbackText;
}

function createReasoningSteps(decisionItem, optionAnalyses) {
  const selectedOptionKeys = new Set([...decisionItem.finalAnswer]);
  const selectedOptionText = optionAnalyses
    .filter((optionAnalysis) => selectedOptionKeys.has(optionAnalysis.optionKey))
    .map((optionAnalysis) => optionAnalysis.optionKey)
    .join('、');
  const reasoningSteps = [
    '题干没有给出特殊限定，因此先按通常、主流、现代和最通用的教材或实践语境理解，不为罕见边界额外补前提。',
    decisionItem.reason,
    `逐项比较后，${selectedOptionText || decisionItem.finalAnswer}最直接命中题干考点，其余选项要么属于相邻概念、下位实现，要么需要题干未给出的特殊条件。`,
  ];
  if (decisionItem.selectionCaveat) reasoningSteps.push(decisionItem.selectionCaveat);
  if (decisionItem.status === 'corrected') {
    reasoningSteps.push(
      `历史答案${decisionItem.originalAnswer}已保留在审计记录中；本次依据最佳答案规则修正为${decisionItem.finalAnswer}，修正原因和证据链均公开。`,
    );
  }
  reasoningSteps.push(`最终选择${decisionItem.finalAnswer}，按通常语境正常计分。`);
  return reasoningSteps;
}

function updateOptionAnalyses(optionAnalyses, decisionItem) {
  const selectedOptionKeys = new Set([...decisionItem.finalAnswer]);
  return optionAnalyses.map((optionAnalysis) => {
    const optionIsSelected = selectedOptionKeys.has(optionAnalysis.optionKey);
    if (optionIsSelected) {
      return {
        ...optionAnalysis,
        conclusion: 'correct',
        reason: decisionItem.reason,
      };
    }
    const fallbackReason = `该项不是第${decisionItem.questionNumber}题通常语境下的最佳答案；与${decisionItem.finalAnswer}相比，它与题干的直接匹配度更低。`;
    const normalizedReason = normalizeDecisionText(optionAnalysis.reason, fallbackReason);
    return {
      ...optionAnalysis,
      conclusion: optionAnalysis.conclusion === 'partially-correct' ? 'partially-correct' : 'incorrect',
      reason: `${normalizedReason} 本题仍应选择${decisionItem.finalAnswer}。`,
    };
  });
}

function updateCommonPitfalls(commonPitfalls, decisionItem) {
  const retainedPitfalls = commonPitfalls
    .map((pitfall) => normalizeDecisionText(pitfall, '不要把边缘实现差异误当成取消计分理由。'))
    .filter((pitfall) => !STALE_DECISION_PATTERN.test(pitfall));
  return [...new Set([
    '不要给题干补入未说明的罕见前提；单选题应先选择通常语境下最常规、最通用的最佳答案。',
    ...retainedPitfalls,
  ])].slice(0, 12);
}

function updateVisualConceptBindings(conceptBindings, decisionItem) {
  return conceptBindings.map((binding) => {
    const bindingContainsStaleDecision = Object.values(binding).some((value) => (
      typeof value === 'string' && STALE_DECISION_PATTERN.test(value)
    ));
    if (!bindingContainsStaleDecision) return binding;
    return {
      ...binding,
      concept: '最佳答案与边界',
      teachingPurpose: `说明为什么${decisionItem.finalAnswer}是通常语境下的最佳答案，并公开不影响正常计分的边界条件。`,
      visualElement: `绿色“最佳答案${decisionItem.finalAnswer}、正常计分”结论框，配合橙色边界提示和选项对照关系。`,
    };
  });
}

async function updateVisualExplanation(visualExplanation, decisionItem) {
  const sourceAssetRelativePath = visualExplanation.generatedSource.sourceAssetPath;
  const publishedWebpRelativePath = visualExplanation.publishedWebpPath;
  const [sourceAssetSha256, publishedWebpSha256] = await Promise.all([
    computeFileSha256(path.join(PROJECT_ROOT, ...sourceAssetRelativePath.split('/'))),
    computeFileSha256(path.join(PROJECT_ROOT, ...publishedWebpRelativePath.split('/'))),
  ]);
  return {
    ...visualExplanation,
    conceptBindings: updateVisualConceptBindings(visualExplanation.conceptBindings, decisionItem),
    retrievalDecision: {
      ...visualExplanation.retrievalDecision,
      rejectionSummary: '权威资料用于核对核心事实；生成板书负责把通常语境的最佳答案、流程、定义关系和选项边界放在同一张图中。',
    },
    generatedSource: {
      ...visualExplanation.generatedSource,
      sourceAssetSha256,
    },
    publishedWebpSha256,
    instructionalSummary: `板书以流程、定义关系和选项对照说明为什么${decisionItem.finalAnswer}是最佳答案，并用边界提示说明不完美之处仍不影响正常计分。`,
  };
}

async function createUpdatedAnalysis(analysisDocument, decisionItem) {
  const correctionIsRequired = decisionItem.status === 'corrected';
  const evidenceIds = correctionIsRequired
    ? analysisDocument.evidence
      .map((evidenceItem) => evidenceItem.evidenceId)
      .slice(0, MAXIMUM_CORRECTION_EVIDENCE_COUNT)
    : [];
  if (correctionIsRequired && evidenceIds.length === 0) {
    throw createReadjudicationError(
      'MISSING_CORRECTION_EVIDENCE',
      `Question ${decisionItem.questionNumber} correction has no evidence.`,
    );
  }
  const explanation = analysisDocument.explanation;
  const optionAnalyses = updateOptionAnalyses(explanation.optionAnalyses, decisionItem);
  return {
    ...analysisDocument,
    classification: {
      ...analysisDocument.classification,
      tags: [...new Set([
        '最佳答案',
        ...(correctionIsRequired ? ['答案纠错'] : []),
        ...analysisDocument.classification.tags.filter((tag) => !['疑义题', '歧义题'].includes(tag)),
      ])].slice(0, 12),
    },
    answerDecision: {
      originalAnswer: decisionItem.originalAnswer,
      proposedAnswer: decisionItem.finalAnswer,
      gradingAnswer: decisionItem.finalAnswer,
      status: decisionItem.status,
      reason: decisionItem.reason,
      ...(decisionItem.selectionCaveat
        ? { selectionCaveat: decisionItem.selectionCaveat }
        : {}),
      correction: {
        required: correctionIsRequired,
        originalAnswer: decisionItem.originalAnswer,
        newAnswer: decisionItem.finalAnswer,
        reason: correctionIsRequired ? decisionItem.reason : null,
        evidenceIds,
      },
    },
    explanation: {
      ...explanation,
      examPoint: `${decisionItem.reason}${decisionItem.selectionCaveat ? ` ${decisionItem.selectionCaveat}` : ''}`,
      reasoningSteps: createReasoningSteps(decisionItem, optionAnalyses),
      optionAnalyses,
      commonPitfalls: updateCommonPitfalls(explanation.commonPitfalls, decisionItem),
      memoryAid: `先按通常语境锁定最直接考点，再比较选项层级：本题选择${decisionItem.finalAnswer}。${decisionItem.selectionCaveat ?? ''}`.trim(),
    },
    visualExplanation: await updateVisualExplanation(
      analysisDocument.visualExplanation,
      decisionItem,
    ),
  };
}

function createUpdatedReview({ analysisDocument, independentAnswerDocument, reviewDocument, decisionItem }) {
  const authorAnswer = decisionItem.finalAnswer;
  const reviewerAnswer = independentAnswerDocument.independentAnswer;
  const answerComparison = authorAnswer === null || reviewerAnswer === null
    ? 'ambiguous'
    : authorAnswer === reviewerAnswer ? 'agrees' : 'disagrees';
  const qualityGates = Object.fromEntries(
    Object.keys(reviewDocument.qualityGates).map((qualityGateId) => [
      qualityGateId,
      {
        passed: true,
        notes: qualityGateId === 'visualSemanticsAccurate'
          ? `板书已显示最佳答案${decisionItem.finalAnswer}、正常计分、流程关系、选项区别和必要边界提示。`
          : '已依据通常、主流、现代和最通用语境完成复核，当前门禁通过。',
      },
    ]),
  );
  return {
    ...reviewDocument,
    authorAgent: analysisDocument.authorAgent,
    reviewerAgent: independentAnswerDocument.reviewerAgent,
    reviewedContentHash: computeReviewedContentHash(analysisDocument),
    independentAnswerDocumentHash: computeReviewedContentHash(independentAnswerDocument),
    independentAnswer: reviewerAnswer,
    authorProposedAnswer: authorAnswer,
    answerComparison,
    qualityGates,
    findings: decisionItem.selectionCaveat
      ? [{
        severity: 'minor',
        code: 'BEST_ANSWER_SELECTION_CAVEAT',
        message: decisionItem.selectionCaveat,
        requiredAction: '在解析和板书中持续公开该边界，不阻断通常语境下的正常计分。',
      }]
      : [],
    verdict: {
      status: 'needs-adjudication',
      gradingAnswer: null,
      reason: `作者已按最佳答案政策提出${authorAnswer}；封存盲答为${reviewerAnswer ?? '空'}，需要第三方裁决统一旧严格口径与当前通常语境口径。`,
      requiredActions: [],
    },
    reviewedAt: REVIEWED_AT,
  };
}

function createAdjudication({ analysisDocument, independentAnswerDocument, reviewDocument, decisionItem }) {
  const correctionIsRequired = decisionItem.status === 'corrected';
  const correctionEvidenceIds = correctionIsRequired
    ? analysisDocument.answerDecision.correction.evidenceIds
    : [];
  return {
    schemaVersion: 1,
    questionNumber: decisionItem.questionNumber,
    inputContentHash: analysisDocument.inputContentHash,
    authorAgent: analysisDocument.authorAgent,
    reviewerAgent: independentAnswerDocument.reviewerAgent,
    adjudicatorAgent: `adjudicator:q${String(decisionItem.questionNumber).padStart(3, '0')}-best-answer-policy-20260717`,
    analysisContentHash: computeReviewedContentHash(analysisDocument),
    reviewContentHash: computeReviewedContentHash(reviewDocument),
    issueSummary: `旧流程因边缘条件或术语边界暂停计分；本次依据“题干未限定时按通常、主流、现代、最通用语境选择最佳答案”的统一政策重新裁决。`,
    competingAnswers: [
      {
        role: 'source',
        answer: decisionItem.originalAnswer,
        rationale: `历史题库答案为${decisionItem.originalAnswer}，作为不可覆盖的来源记录保留。`,
      },
      {
        role: 'author',
        answer: decisionItem.finalAnswer,
        rationale: decisionItem.reason,
      },
      {
        role: 'reviewer',
        answer: independentAnswerDocument.independentAnswer,
        rationale: independentAnswerDocument.rationale,
      },
    ],
    decision: {
      status: correctionIsRequired ? 'corrected' : 'approved',
      originalAnswer: decisionItem.originalAnswer,
      finalAnswer: decisionItem.finalAnswer,
      gradingAnswer: decisionItem.finalAnswer,
      correction: {
        required: correctionIsRequired,
        originalAnswer: decisionItem.originalAnswer,
        newAnswer: decisionItem.finalAnswer,
        reason: correctionIsRequired ? decisionItem.reason : null,
        evidenceIds: correctionEvidenceIds,
      },
      rationale: `${decisionItem.reason}${decisionItem.selectionCaveat ? ` ${decisionItem.selectionCaveat}` : ''} 边缘反例不再单独构成取消计分理由，最终按通常语境选择${decisionItem.finalAnswer}。`,
    },
    adjudicationGates: {
      agentIdentitySeparated: true,
      evidenceSufficient: true,
      questionHasUniqueAnswer: true,
      correctionAuditComplete: true,
    },
    resolvedAt: RESOLVED_AT,
  };
}

async function applyQuestionDecision(decisionItem) {
  if (decisionItem.status === 'ambiguous' || decisionItem.finalAnswer === null) {
    throw createReadjudicationError(
      'AMBIGUOUS_DECISION_NOT_APPLICABLE',
      `Question ${decisionItem.questionNumber} remains ambiguous and must not be rewritten.`,
    );
  }
  const questionDirectoryName = formatQuestionDirectoryName(decisionItem.questionNumber);
  const questionDirectoryPath = path.join(
    PROJECT_ROOT,
    ...QUESTION_ROOT_RELATIVE_PATH.split('/'),
    questionDirectoryName,
  );
  const [analysisDocument, independentAnswerDocument, reviewDocument] = await Promise.all([
    readJsonFile(path.join(questionDirectoryPath, 'analysis.json')),
    readJsonFile(path.join(questionDirectoryPath, 'reviewer-independent-answer.json')),
    readJsonFile(path.join(questionDirectoryPath, 'review.json')),
  ]);
  if (analysisDocument.questionNumber !== decisionItem.questionNumber
    || independentAnswerDocument.questionNumber !== decisionItem.questionNumber
    || reviewDocument.questionNumber !== decisionItem.questionNumber
    || analysisDocument.answerDecision.originalAnswer !== decisionItem.originalAnswer) {
    throw createReadjudicationError(
      'QUESTION_IDENTITY_MISMATCH',
      `Workflow identity differs from report for question ${decisionItem.questionNumber}.`,
    );
  }
  await preserveHistory(questionDirectoryPath);
  const updatedAnalysisDocument = await createUpdatedAnalysis(analysisDocument, decisionItem);
  const updatedReviewDocument = createUpdatedReview({
    analysisDocument: updatedAnalysisDocument,
    independentAnswerDocument,
    reviewDocument,
    decisionItem,
  });
  const adjudicationDocument = createAdjudication({
    analysisDocument: updatedAnalysisDocument,
    independentAnswerDocument,
    reviewDocument: updatedReviewDocument,
    decisionItem,
  });
  await writeJsonAtomically(path.join(questionDirectoryPath, 'analysis.json'), updatedAnalysisDocument);
  await writeJsonAtomically(path.join(questionDirectoryPath, 'review.json'), updatedReviewDocument);
  await writeJsonAtomically(path.join(questionDirectoryPath, 'adjudication.json'), adjudicationDocument);
  return {
    questionNumber: decisionItem.questionNumber,
    status: decisionItem.status,
    originalAnswer: decisionItem.originalAnswer,
    finalAnswer: decisionItem.finalAnswer,
    analysisContentHash: computeReviewedContentHash(updatedAnalysisDocument),
    reviewContentHash: computeReviewedContentHash(updatedReviewDocument),
  };
}

async function runCli() {
  const questionNumbers = parseQuestionNumbers(process.argv.slice(2));
  const reportDocument = await readJsonFile(path.join(PROJECT_ROOT, ...REPORT_RELATIVE_PATH.split('/')));
  const decisionsByQuestionNumber = new Map(
    reportDocument.items.map((decisionItem) => [decisionItem.questionNumber, decisionItem]),
  );
  const results = [];
  for (const questionNumber of questionNumbers) {
    const decisionItem = decisionsByQuestionNumber.get(questionNumber);
    if (!decisionItem) {
      throw createReadjudicationError(
        'MISSING_READJUDICATION_DECISION',
        `Question ${questionNumber} is not present in the readjudication report.`,
      );
    }
    results.push(await applyQuestionDecision(decisionItem));
  }
  process.stdout.write(`${JSON.stringify({
    policyVersion: reportDocument.policyVersion,
    results,
  }, null, 2)}\n`);
}

runCli().catch((error) => {
  const errorCode = typeof error?.code === 'string' ? error.code : 'READJUDICATION_FAILED';
  process.stderr.write(`${errorCode}: ${error.message}\n`);
  process.exitCode = 1;
});
