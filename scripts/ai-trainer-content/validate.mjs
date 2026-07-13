import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  inspectRepositoryRelativePath,
  inspectSourceUrl,
  verifyRepositoryFile,
} from './assets.mjs';
import {
  AMBIGUOUS_ANSWER_HTML,
  AMBIGUOUS_ANSWER_TEXT,
} from './answer-representations.mjs';
import {
  computeInputContentHash,
  computeReviewedContentHash,
  computeSha256,
} from './hash.mjs';

const DEFAULT_PROJECT_ROOT = fileURLToPath(new URL('../../', import.meta.url));
const STAGE_ORDER = new Map([
  ['analysis', 1],
  ['review', 2],
  ['content', 3],
]);
const MINIMUM_QUESTION_NUMBER = 1;
const MAXIMUM_QUESTION_NUMBER = 500;
const DEFAULT_EVIDENCE_USE = 'answer-fact';
const ALLOWED_EVIDENCE_USES = new Set([
  'answer-fact',
  'question-provenance',
  'curriculum-scope',
]);
const REQUIRED_QUALITY_GATE_IDS = [
  'inputHashMatches',
  'questionNumberMatches',
  'agentIdentitySeparated',
  'optionCoverageComplete',
  'terminologyComplete',
  'evidenceTraceable',
  'evidenceSupportsClaims',
  'visualConceptBound',
  'visualAssetIntegrity',
  'visualSemanticsAccurate',
  'answerRepresentationsConsistent',
  'correctionAuditComplete',
  'noUnsafeContent',
];
const DOCUMENT_SCHEMAS = new Map([
  ['analysisDocument', 'analysis'],
  ['independentAnswerDocument', 'reviewer-independent-answer'],
  ['reviewDocument', 'review'],
  ['adjudicationDocument', 'adjudication'],
  ['contentDocument', 'content'],
]);
const SCHEMA_NAMES = [...new Set(DOCUMENT_SCHEMAS.values())];
const SCHEMA_ROOT = new URL('../../data/ai-trainer-content/schemas/', import.meta.url);
const SCHEMA_REGISTRY = new Map(SCHEMA_NAMES.map((schemaName) => {
  const schema = JSON.parse(readFileSync(new URL(`${schemaName}.schema.json`, SCHEMA_ROOT), 'utf8'));
  return [schemaName, schema];
}));

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function createIssue(code, questionNumber, fileField, message = code) {
  return {
    code,
    questionNumber: Number.isInteger(questionNumber) ? questionNumber : null,
    fileField,
    message,
  };
}

function addIssue(issues, code, questionNumber, fileField, message) {
  const issueKey = `${code}\0${questionNumber ?? ''}\0${fileField}`;
  if (!issues.some((issue) => `${issue.code}\0${issue.questionNumber ?? ''}\0${issue.fileField}` === issueKey)) {
    issues.push(createIssue(code, questionNumber, fileField, message));
  }
}

function resolveSchemaReference(reference, rootSchema) {
  const [baseId, fragment = ''] = reference.split('#', 2);
  let referencedRootSchema = rootSchema;
  if (baseId) {
    referencedRootSchema = [...SCHEMA_REGISTRY.values()].find((candidateSchema) => candidateSchema.$id === baseId);
  }
  if (!referencedRootSchema) return null;
  if (!fragment) return { schema: referencedRootSchema, rootSchema: referencedRootSchema };
  if (!fragment.startsWith('/')) return null;
  const referencedSchema = fragment.slice(1).split('/').reduce((currentValue, encodedSegment) => {
    const segment = encodedSegment.replaceAll('~1', '/').replaceAll('~0', '~');
    return currentValue?.[segment];
  }, referencedRootSchema);
  return referencedSchema ? { schema: referencedSchema, rootSchema: referencedRootSchema } : null;
}

function matchesSchemaType(value, expectedType) {
  const expectedTypes = Array.isArray(expectedType) ? expectedType : [expectedType];
  return expectedTypes.some((candidateType) => {
    if (candidateType === 'null') return value === null;
    if (candidateType === 'array') return Array.isArray(value);
    if (candidateType === 'object') return isRecord(value);
    if (candidateType === 'integer') return Number.isInteger(value);
    return typeof value === candidateType;
  });
}

function schemaMatches(schema, value, rootSchema) {
  const candidateIssues = [];
  validateSchemaNode(schema, value, '$', rootSchema, candidateIssues);
  return candidateIssues.length === 0;
}

function validateSchemaNode(schema, value, fieldPath, rootSchema, schemaIssues) {
  if (typeof schema === 'boolean') {
    if (!schema) schemaIssues.push({ path: fieldPath, keyword: 'falseSchema' });
    return;
  }
  if (schema.$ref) {
    const resolvedReference = resolveSchemaReference(schema.$ref, rootSchema);
    if (!resolvedReference) {
      schemaIssues.push({ path: fieldPath, keyword: 'unresolvedRef' });
      return;
    }
    validateSchemaNode(
      resolvedReference.schema,
      value,
      fieldPath,
      resolvedReference.rootSchema,
      schemaIssues,
    );
    return;
  }
  for (const childSchema of schema.allOf ?? []) {
    validateSchemaNode(childSchema, value, fieldPath, rootSchema, schemaIssues);
  }
  if (schema.if) {
    const selectedConditionalSchema = schemaMatches(schema.if, value, rootSchema)
      ? schema.then
      : schema.else;
    if (selectedConditionalSchema) {
      validateSchemaNode(selectedConditionalSchema, value, fieldPath, rootSchema, schemaIssues);
    }
  }
  if (schema.not && schemaMatches(schema.not, value, rootSchema)) {
    schemaIssues.push({ path: fieldPath, keyword: 'not' });
  }
  if (schema.anyOf && !schema.anyOf.some((candidateSchema) => schemaMatches(candidateSchema, value, rootSchema))) {
    schemaIssues.push({ path: fieldPath, keyword: 'anyOf' });
    return;
  }
  if (schema.oneOf) {
    const matchingBranchCount = schema.oneOf.filter((candidateSchema) => schemaMatches(candidateSchema, value, rootSchema)).length;
    if (matchingBranchCount !== 1) {
      schemaIssues.push({ path: fieldPath, keyword: 'oneOf' });
      return;
    }
  }
  if (Object.hasOwn(schema, 'const') && JSON.stringify(value) !== JSON.stringify(schema.const)) {
    schemaIssues.push({ path: fieldPath, keyword: 'const' });
  }
  if (schema.enum && !schema.enum.some((allowedValue) => JSON.stringify(value) === JSON.stringify(allowedValue))) {
    schemaIssues.push({ path: fieldPath, keyword: 'enum' });
  }
  if (schema.type && !matchesSchemaType(value, schema.type)) {
    schemaIssues.push({ path: fieldPath, keyword: 'type' });
    return;
  }
  if (typeof value === 'string') {
    if (schema.minLength !== undefined && value.length < schema.minLength) schemaIssues.push({ path: fieldPath, keyword: 'minLength' });
    if (schema.maxLength !== undefined && value.length > schema.maxLength) schemaIssues.push({ path: fieldPath, keyword: 'maxLength' });
    if (schema.pattern !== undefined && !(new RegExp(schema.pattern, 'u')).test(value)) schemaIssues.push({ path: fieldPath, keyword: 'pattern' });
    if (schema.format === 'date-time' && (Number.isNaN(Date.parse(value)) || !value.includes('T'))) schemaIssues.push({ path: fieldPath, keyword: 'date-time' });
    if (schema.format === 'uri') {
      try {
        new URL(value);
      } catch {
        schemaIssues.push({ path: fieldPath, keyword: 'uri' });
      }
    }
  }
  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) schemaIssues.push({ path: fieldPath, keyword: 'minimum' });
    if (schema.maximum !== undefined && value > schema.maximum) schemaIssues.push({ path: fieldPath, keyword: 'maximum' });
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) schemaIssues.push({ path: fieldPath, keyword: 'minItems' });
    if (schema.maxItems !== undefined && value.length > schema.maxItems) schemaIssues.push({ path: fieldPath, keyword: 'maxItems' });
    if (schema.uniqueItems && new Set(value.map((item) => JSON.stringify(item))).size !== value.length) {
      schemaIssues.push({ path: fieldPath, keyword: 'uniqueItems' });
    }
    if (schema.items) {
      value.forEach((item, itemIndex) => validateSchemaNode(
        schema.items,
        item,
        `${fieldPath}[${itemIndex}]`,
        rootSchema,
        schemaIssues,
      ));
    }
    if (schema.contains) {
      const matchingItemCount = value.filter((item) => schemaMatches(schema.contains, item, rootSchema)).length;
      const minimumContains = schema.minContains ?? 1;
      const maximumContains = schema.maxContains ?? Number.POSITIVE_INFINITY;
      if (matchingItemCount < minimumContains || matchingItemCount > maximumContains) {
        schemaIssues.push({ path: fieldPath, keyword: 'contains' });
      }
    }
  }
  if (isRecord(value)) {
    if (schema.minProperties !== undefined && Object.keys(value).length < schema.minProperties) {
      schemaIssues.push({ path: fieldPath, keyword: 'minProperties' });
    }
    if (schema.maxProperties !== undefined && Object.keys(value).length > schema.maxProperties) {
      schemaIssues.push({ path: fieldPath, keyword: 'maxProperties' });
    }
    for (const requiredProperty of schema.required ?? []) {
      if (!Object.hasOwn(value, requiredProperty)) {
        schemaIssues.push({ path: `${fieldPath}.${requiredProperty}`, keyword: 'required' });
      }
    }
    const declaredProperties = schema.properties ?? {};
    for (const [propertyName, propertyValue] of Object.entries(value)) {
      if (declaredProperties[propertyName]) {
        validateSchemaNode(
          declaredProperties[propertyName],
          propertyValue,
          `${fieldPath}.${propertyName}`,
          rootSchema,
          schemaIssues,
        );
      } else if (schema.additionalProperties === false) {
        schemaIssues.push({ path: `${fieldPath}.${propertyName}`, keyword: 'additionalProperties' });
      } else if (isRecord(schema.additionalProperties)) {
        validateSchemaNode(
          schema.additionalProperties,
          propertyValue,
          `${fieldPath}.${propertyName}`,
          rootSchema,
          schemaIssues,
        );
      }
    }
  }
}

function validateSchemaDocument(schemaName, document, documentField, questionNumber, issues) {
  const schema = SCHEMA_REGISTRY.get(schemaName);
  if (!schema || !isRecord(document)) return;
  const schemaIssues = [];
  validateSchemaNode(schema, document, '$', schema, schemaIssues);
  for (const schemaIssue of schemaIssues) {
    const relativeField = schemaIssue.path === '$' ? '' : schemaIssue.path.slice(1);
    addIssue(
      issues,
      'SCHEMA_VIOLATION',
      questionNumber,
      `${documentField}${relativeField}`,
      `字段不符合 schemaVersion 1 契约（${schemaIssue.keyword}）。`,
    );
  }
}

export function validateWorkflowDocumentSchema({
  schemaName,
  document,
  documentField = `${schemaName}Document`,
  questionNumber = document?.questionNumber,
} = {}) {
  const issues = [];
  if (!SCHEMA_REGISTRY.has(schemaName)) {
    addIssue(
      issues,
      'UNKNOWN_DOCUMENT_SCHEMA',
      questionNumber,
      documentField,
      '请求的工作流文档契约不存在。',
    );
    return issues;
  }
  validateSchemaDocument(schemaName, document, documentField, questionNumber, issues);
  return issues;
}

function normalizeQuestionInput(questionInput) {
  if (!isRecord(questionInput)) return null;
  return {
    questionNumber: questionInput.questionNumber,
    question: questionInput.question,
    options: questionInput.options,
    sourceAnswer: questionInput.sourceAnswer ?? questionInput.referenceAnswer,
    inputContentHash: questionInput.inputContentHash,
  };
}

function validateQuestionInput(questionInput, questionNumber, issues) {
  if (!questionInput) {
    addIssue(issues, 'MISSING_QUESTION_INPUT', questionNumber, 'questionInput', '缺少不可变题目输入。');
    return null;
  }
  if (!Number.isInteger(questionInput.questionNumber)
    || questionInput.questionNumber < MINIMUM_QUESTION_NUMBER
    || questionInput.questionNumber > MAXIMUM_QUESTION_NUMBER) {
    addIssue(issues, 'INVALID_QUESTION_NUMBER', questionNumber, 'questionInput.questionNumber', '输入题号必须是 1 到 500 的整数。');
  }
  let computedInputContentHash;
  try {
    computedInputContentHash = computeInputContentHash(questionInput);
  } catch {
    addIssue(issues, 'INVALID_QUESTION_INPUT', questionNumber, 'questionInput', '题干、选项或原答案字段无效。');
    return null;
  }
  if (questionInput.inputContentHash !== computedInputContentHash) {
    addIssue(issues, 'INPUT_HASH_MISMATCH', questionNumber, 'questionInput.inputContentHash', '输入哈希与当前题干、选项和原答案不一致。');
  }
  const optionKeys = [];
  for (const [optionIndex, option] of questionInput.options.entries()) {
    if (isRecord(option) && typeof option.key === 'string') optionKeys.push(option.key);
    else addIssue(issues, 'INVALID_OPTION', questionNumber, `questionInput.options[${optionIndex}]`, '原选项缺少有效键。');
  }
  if (new Set(optionKeys).size !== optionKeys.length) {
    addIssue(issues, 'DUPLICATE_OPTION_KEY', questionNumber, 'questionInput.options', '原选项键重复。');
  }
  for (const answerKey of typeof questionInput.sourceAnswer === 'string' ? [...questionInput.sourceAnswer] : []) {
    if (!optionKeys.includes(answerKey)) {
      addIssue(issues, 'UNKNOWN_ANSWER_OPTION', questionNumber, 'questionInput.sourceAnswer', '原答案包含不存在的选项键。');
    }
  }
  return { computedInputContentHash, optionKeys };
}

function validateAnswerOptionSet(answer, optionKeys, questionNumber, fileField, issues, { nullable = true } = {}) {
  if (answer === null && nullable) return;
  if (typeof answer !== 'string' || answer.length === 0) {
    addIssue(issues, 'INVALID_ANSWER_OPTION_SET', questionNumber, fileField, '答案必须由原选项键组成。');
    return;
  }
  const answerKeys = [...answer];
  const uniqueAnswerKeys = new Set(answerKeys);
  const canonicalAnswer = optionKeys.filter((optionKey) => uniqueAnswerKeys.has(optionKey)).join('');
  if (uniqueAnswerKeys.size !== answerKeys.length
    || answerKeys.some((answerKey) => !optionKeys.includes(answerKey))
    || canonicalAnswer !== answer) {
    addIssue(issues, 'INVALID_ANSWER_OPTION_SET', questionNumber, fileField, '答案含未知或重复选项，或未按原选项顺序规范。');
  }
}

function validateAllAnswerOptionSets({
  questionInput,
  analysisDocument,
  independentAnswerDocument,
  reviewDocument,
  adjudicationDocument,
  contentDocument,
  compiledQuestion,
  optionKeys,
  questionNumber,
  issues,
}) {
  const answerFields = [
    [questionInput?.sourceAnswer, 'questionInput.sourceAnswer', false],
    [analysisDocument?.answerDecision?.originalAnswer, 'analysisDocument.answerDecision.originalAnswer', false],
    [analysisDocument?.answerDecision?.proposedAnswer, 'analysisDocument.answerDecision.proposedAnswer', true],
    [analysisDocument?.answerDecision?.gradingAnswer, 'analysisDocument.answerDecision.gradingAnswer', true],
    [analysisDocument?.answerDecision?.correction?.originalAnswer, 'analysisDocument.answerDecision.correction.originalAnswer', false],
    [analysisDocument?.answerDecision?.correction?.newAnswer, 'analysisDocument.answerDecision.correction.newAnswer', true],
    [independentAnswerDocument?.independentAnswer, 'independentAnswerDocument.independentAnswer', true],
    [reviewDocument?.independentAnswer, 'reviewDocument.independentAnswer', true],
    [reviewDocument?.authorProposedAnswer, 'reviewDocument.authorProposedAnswer', true],
    [reviewDocument?.verdict?.gradingAnswer, 'reviewDocument.verdict.gradingAnswer', true],
    [adjudicationDocument?.decision?.originalAnswer, 'adjudicationDocument.decision.originalAnswer', false],
    [adjudicationDocument?.decision?.finalAnswer, 'adjudicationDocument.decision.finalAnswer', true],
    [adjudicationDocument?.decision?.gradingAnswer, 'adjudicationDocument.decision.gradingAnswer', true],
    [adjudicationDocument?.decision?.correction?.originalAnswer, 'adjudicationDocument.decision.correction.originalAnswer', false],
    [adjudicationDocument?.decision?.correction?.newAnswer, 'adjudicationDocument.decision.correction.newAnswer', true],
    [contentDocument?.originalAnswer, 'contentDocument.originalAnswer', false],
    [contentDocument?.authorAnswer, 'contentDocument.authorAnswer', true],
    [contentDocument?.reviewerAnswer, 'contentDocument.reviewerAnswer', true],
    [contentDocument?.finalAnswer, 'contentDocument.finalAnswer', true],
    [contentDocument?.gradingAnswer, 'contentDocument.gradingAnswer', true],
    [contentDocument?.correction?.originalAnswer, 'contentDocument.correction.originalAnswer', false],
    [contentDocument?.correction?.newAnswer, 'contentDocument.correction.newAnswer', true],
    [compiledQuestion?.referenceAnswer, 'compiledQuestion.referenceAnswer', true],
  ];
  for (const [answer, fileField, nullable] of answerFields) {
    if (answer !== undefined) {
      validateAnswerOptionSet(answer, optionKeys, questionNumber, fileField, issues, { nullable });
    }
  }
  for (const [competingAnswerIndex, competingAnswer] of (adjudicationDocument?.competingAnswers ?? []).entries()) {
    validateAnswerOptionSet(
      competingAnswer?.answer,
      optionKeys,
      questionNumber,
      `adjudicationDocument.competingAnswers[${competingAnswerIndex}].answer`,
      issues,
    );
  }
}

function validateDocumentIdentity(document, documentField, questionNumber, expectedInputHash, issues) {
  if (!isRecord(document)) return;
  if (document.questionNumber !== questionNumber) {
    addIssue(issues, 'QUESTION_NUMBER_MISMATCH', questionNumber, `${documentField}.questionNumber`, '文档题号与输入题号不一致。');
  }
  if (typeof document.inputContentHash === 'string' && document.inputContentHash !== expectedInputHash) {
    addIssue(issues, 'INPUT_HASH_MISMATCH', questionNumber, `${documentField}.inputContentHash`, '文档输入哈希已过期。');
  }
}

function validateOptionCoverage(analysisDocument, optionKeys, questionNumber, issues) {
  const optionAnalyses = analysisDocument?.explanation?.optionAnalyses;
  if (!Array.isArray(optionAnalyses) || !Array.isArray(optionKeys)) return;
  const analyzedOptionKeys = optionAnalyses
    .filter(isRecord)
    .map((optionAnalysis) => optionAnalysis.optionKey)
    .filter((optionKey) => typeof optionKey === 'string');
  const analyzedOptionKeySet = new Set(analyzedOptionKeys);
  if (analyzedOptionKeySet.size !== analyzedOptionKeys.length) {
    addIssue(issues, 'DUPLICATE_OPTION_ANALYSIS', questionNumber, 'analysisDocument.explanation.optionAnalyses', '选项解析存在重复选项键。');
  }
  for (const optionKey of optionKeys) {
    if (!analyzedOptionKeySet.has(optionKey)) {
      addIssue(issues, 'MISSING_OPTION_ANALYSIS', questionNumber, 'analysisDocument.explanation.optionAnalyses', `缺少选项 ${optionKey} 的逐项解析。`);
    }
  }
  for (const optionKey of analyzedOptionKeySet) {
    if (!optionKeys.includes(optionKey)) {
      addIssue(issues, 'UNEXPECTED_OPTION_ANALYSIS', questionNumber, 'analysisDocument.explanation.optionAnalyses', `解析包含不存在的选项 ${optionKey}。`);
    }
  }
}

function loadDefaultSourceCatalog(projectRoot) {
  try {
    return JSON.parse(readFileSync(path.join(
      projectRoot,
      'data',
      'ai-trainer-content',
      'source-catalog.json',
    ), 'utf8'));
  } catch {
    return { schemaVersion: 1, sources: [] };
  }
}

function validateEvidence({
  analysisDocument,
  sourceCatalog,
  projectRoot,
  requireAssets,
  questionNumber,
  issues,
}) {
  if (!Array.isArray(analysisDocument?.evidence)) return;
  const catalogSources = new Map((Array.isArray(sourceCatalog?.sources)
    ? sourceCatalog.sources
    : [])
    .filter(isRecord)
    .map((source) => [source.sourceId, source]));
  const evidenceIds = new Set();
  let answerFactEvidenceCount = 0;
  analysisDocument.evidence.forEach((evidence, evidenceIndex) => {
    const fieldRoot = `analysisDocument.evidence[${evidenceIndex}]`;
    if (!isRecord(evidence)) return;
    const evidenceUse = evidence.evidenceUse ?? DEFAULT_EVIDENCE_USE;
    const evidenceUseIsValid = ALLOWED_EVIDENCE_USES.has(evidenceUse);
    if (!evidenceUseIsValid) {
      addIssue(issues, 'INVALID_EVIDENCE_USE', questionNumber, `${fieldRoot}.evidenceUse`, '证据用途必须使用受支持的机器可判定枚举。');
    } else if (evidenceUse === 'answer-fact') {
      answerFactEvidenceCount += 1;
    }
    if (typeof evidence.evidenceId === 'string') {
      if (evidenceIds.has(evidence.evidenceId)) {
        addIssue(issues, 'DUPLICATE_EVIDENCE_ID', questionNumber, `${fieldRoot}.evidenceId`, '证据 ID 重复。');
      }
      evidenceIds.add(evidence.evidenceId);
      const expectedEvidencePrefix = `q${String(questionNumber).padStart(3, '0')}-evidence-`;
      if (!evidence.evidenceId.startsWith(expectedEvidencePrefix)) {
        addIssue(issues, 'EVIDENCE_QUESTION_MISMATCH', questionNumber, `${fieldRoot}.evidenceId`, '证据 ID 与题号不一致。');
      }
    }
    const urlInspection = inspectSourceUrl(evidence.sourceUrl);
    if (!urlInspection.valid) {
      addIssue(issues, urlInspection.code, questionNumber, `${fieldRoot}.sourceUrl`, '证据 URL 不是安全的公共 HTTP(S) 地址。');
    }
    const catalogSource = catalogSources.get(evidence.sourceId);
    if (!catalogSource && typeof evidence.sourceId === 'string') {
      addIssue(issues, 'UNKNOWN_SOURCE_ID', questionNumber, `${fieldRoot}.sourceId`, '证据来源未在来源目录登记。');
    } else if (catalogSource && typeof evidence.sourceUrl === 'string') {
      const catalogUrls = [catalogSource.landingPageUrl, catalogSource.artifactUrl].filter(Boolean);
      if (!catalogUrls.includes(evidence.sourceUrl)) {
        addIssue(issues, 'SOURCE_URL_CATALOG_MISMATCH', questionNumber, `${fieldRoot}.sourceUrl`, '证据 URL 与来源目录登记地址不一致。');
      }
    }
    if (catalogSource && evidenceUseIsValid) {
      const allowedEvidenceUses = Array.isArray(catalogSource.allowedEvidenceUses)
        ? catalogSource.allowedEvidenceUses
        : [];
      if (!allowedEvidenceUses.includes(evidenceUse)) {
        addIssue(
          issues,
          'SOURCE_EVIDENCE_USE_NOT_ALLOWED',
          questionNumber,
          `${fieldRoot}.evidenceUse`,
          '来源目录未明确允许该证据用途。',
        );
      }
      if (evidenceUse === 'answer-fact' && catalogSource.status !== 'available') {
        addIssue(
          issues,
          'SOURCE_NOT_AVAILABLE_FOR_ANSWER_FACT',
          questionNumber,
          `${fieldRoot}.sourceId`,
          '支撑答案或专业事实的来源必须处于 available 状态。',
        );
      }
    }
    if (typeof evidence.excerpt === 'string'
      && typeof evidence.excerptSha256 === 'string'
      && evidence.excerptSha256 !== computeSha256(evidence.excerpt.normalize('NFC').replaceAll('\r\n', '\n').replaceAll('\r', '\n'))) {
      addIssue(issues, 'EXCERPT_HASH_MISMATCH', questionNumber, `${fieldRoot}.excerptSha256`, '证据短摘录哈希不一致。');
    }
    const hasLocalPath = typeof evidence.localRelativePath === 'string';
    const hasArtifactHash = typeof evidence.sourceArtifactSha256 === 'string';
    if (hasLocalPath !== hasArtifactHash) {
      addIssue(issues, 'PARTIAL_EVIDENCE_ASSET', questionNumber, fieldRoot, '本地证据路径与文件哈希必须同时提供或同时为空。');
    }
    if (hasLocalPath) {
      const pathInspection = inspectRepositoryRelativePath(evidence.localRelativePath, {
        pathKind: 'evidence',
        questionNumber,
      });
      if (!pathInspection.valid) {
        addIssue(issues, 'UNSAFE_LOCAL_PATH', questionNumber, `${fieldRoot}.localRelativePath`, '本地证据路径超出当前题目证据目录。');
      } else if (requireAssets) {
        const fileInspection = verifyRepositoryFile({
          projectRoot,
          relativePath: evidence.localRelativePath,
          pathKind: 'evidence',
          questionNumber,
          expectedSha256: evidence.sourceArtifactSha256,
        });
        if (!fileInspection.valid) {
          addIssue(issues, fileInspection.code, questionNumber, `${fieldRoot}.localRelativePath`, '本地证据文件不存在、为空、越界或哈希不一致。');
        }
      }
    }
  });
  if (analysisDocument.evidence.length > 0 && answerFactEvidenceCount === 0) {
    addIssue(
      issues,
      'MISSING_ANSWER_FACT_EVIDENCE',
      questionNumber,
      'analysisDocument.evidence',
      '正式解析至少需要一条声明为 answer-fact 的专业事实证据。',
    );
  }
}

function validateVisualAssets({
  analysisDocument,
  projectRoot,
  requireAssets,
  questionNumber,
  issues,
}) {
  const visualExplanation = analysisDocument?.visualExplanation;
  if (!isRecord(visualExplanation)) return;
  for (const [candidateIndex, visualCandidate] of (visualExplanation.retrievalDecision?.candidates ?? []).entries()) {
    const sourceUrlInspection = inspectSourceUrl(visualCandidate?.sourceUrl);
    if (!sourceUrlInspection.valid) {
      addIssue(
        issues,
        'UNSAFE_SOURCE_URL',
        questionNumber,
        `analysisDocument.visualExplanation.retrievalDecision.candidates[${candidateIndex}].sourceUrl`,
        '教学图候选 URL 不是安全的公共 HTTP(S) 地址。',
      );
    }
  }
  const visualPaths = [];
  if (isRecord(visualExplanation.generatedSource)) {
    visualPaths.push(
      ['generatedSource.promptRelativePath', visualExplanation.generatedSource.promptRelativePath, 'prompt', undefined],
      ['generatedSource.sourceAssetPath', visualExplanation.generatedSource.sourceAssetPath, 'source-image', visualExplanation.generatedSource.sourceAssetSha256],
    );
    const requiredStructures = visualExplanation.generatedSource.requiredStructures;
    const nonArrowStructures = Array.isArray(requiredStructures)
      ? requiredStructures.filter((structure) => structure !== 'arrows')
      : [];
    if (!Array.isArray(requiredStructures)
      || !requiredStructures.includes('arrows')
      || new Set(nonArrowStructures).size < 2) {
      addIssue(issues, 'INVALID_VISUAL_STRUCTURE', questionNumber, 'analysisDocument.visualExplanation.generatedSource.requiredStructures', '生成板书图必须含箭头和至少两种实质结构。');
    }
  }
  if (isRecord(visualExplanation.coursewareSource)) {
    visualPaths.push([
      'coursewareSource.cropSourcePath',
      visualExplanation.coursewareSource.cropSourcePath,
      'source-image',
      visualExplanation.coursewareSource.cropSourceSha256,
    ]);
    const linkedEvidence = analysisDocument.evidence?.find((evidence) => (
      evidence?.evidenceId === visualExplanation.coursewareSource.evidenceId
    ));
    if (!linkedEvidence
      || linkedEvidence.sourceId !== visualExplanation.coursewareSource.sourceId
      || linkedEvidence.locator?.pageNumber !== visualExplanation.coursewareSource.pageNumber) {
      addIssue(issues, 'COURSEWARE_EVIDENCE_MISMATCH', questionNumber, 'analysisDocument.visualExplanation.coursewareSource', '课件图必须绑定同题证据及一致页码。');
    }
  }
  visualPaths.push([
    'publishedWebpPath',
    visualExplanation.publishedWebpPath,
    'published-image',
    visualExplanation.publishedWebpSha256,
  ]);
  for (const [pathField, relativePath, pathKind, expectedSha256] of visualPaths) {
    if (relativePath === null || relativePath === undefined) continue;
    const pathInspection = inspectRepositoryRelativePath(relativePath, { pathKind, questionNumber });
    if (!pathInspection.valid) {
      addIssue(issues, pathInspection.code, questionNumber, `analysisDocument.visualExplanation.${pathField}`, '教学图资产路径不符合当前题目目录规范。');
      continue;
    }
    if (requireAssets) {
      const fileInspection = verifyRepositoryFile({
        projectRoot,
        relativePath,
        pathKind,
        questionNumber,
        expectedSha256,
      });
      if (!fileInspection.valid) {
        addIssue(issues, fileInspection.code, questionNumber, `analysisDocument.visualExplanation.${pathField}`, '教学图资产不存在、为空、越界或哈希不一致。');
      }
    }
  }
  if (!Array.isArray(visualExplanation.conceptBindings) || visualExplanation.conceptBindings.length === 0) {
    addIssue(issues, 'MISSING_VISUAL_CONCEPT_BINDING', questionNumber, 'analysisDocument.visualExplanation.conceptBindings', '教学图必须绑定至少一个考点概念。');
  }
}

function validateAgentRoles({
  analysisDocument,
  independentAnswerDocument,
  reviewDocument,
  adjudicationDocument,
  contentDocument,
  questionNumber,
  issues,
}) {
  const authorAgent = analysisDocument?.authorAgent;
  const reviewerAgent = independentAnswerDocument?.reviewerAgent ?? reviewDocument?.reviewerAgent;
  const adjudicatorAgent = adjudicationDocument?.adjudicatorAgent ?? contentDocument?.adjudicatorAgent;
  const nonNullAgents = [authorAgent, reviewerAgent, adjudicatorAgent].filter((agent) => typeof agent === 'string');
  if (new Set(nonNullAgents).size !== nonNullAgents.length) {
    addIssue(issues, 'AGENT_ROLE_CONFLICT', questionNumber, 'workflow.agents', '作者、复核者和裁决者必须是不同代理。');
  }
  if (!isRecord(adjudicationDocument) && contentDocument?.adjudicatorAgent !== null && contentDocument?.adjudicatorAgent !== undefined) {
    addIssue(issues, 'MISSING_ADJUDICATION', questionNumber, 'adjudicationDocument', '最终内容登记了裁决者但缺少裁决文档。');
  }
  const identityComparisons = [
    [reviewDocument?.authorAgent, authorAgent, 'reviewDocument.authorAgent'],
    [reviewDocument?.reviewerAgent, reviewerAgent, 'reviewDocument.reviewerAgent'],
    [adjudicationDocument?.authorAgent, authorAgent, 'adjudicationDocument.authorAgent'],
    [adjudicationDocument?.reviewerAgent, reviewerAgent, 'adjudicationDocument.reviewerAgent'],
    [contentDocument?.authorAgent, authorAgent, 'contentDocument.authorAgent'],
    [contentDocument?.reviewerAgent, reviewerAgent, 'contentDocument.reviewerAgent'],
    [contentDocument?.adjudicatorAgent, adjudicationDocument ? adjudicatorAgent : contentDocument?.adjudicatorAgent, 'contentDocument.adjudicatorAgent'],
  ];
  for (const [actualAgent, expectedAgent, fieldPath] of identityComparisons) {
    if (actualAgent !== undefined && expectedAgent !== undefined && actualAgent !== expectedAgent) {
      addIssue(issues, 'AGENT_IDENTITY_MISMATCH', questionNumber, fieldPath, '代理身份在工作流文档之间不一致。');
    }
  }
}

function validateWorkflowHashes({
  analysisDocument,
  independentAnswerDocument,
  reviewDocument,
  adjudicationDocument,
  contentDocument,
  questionNumber,
  issues,
}) {
  if (!isRecord(analysisDocument)) return;
  const analysisContentHash = computeReviewedContentHash(analysisDocument);
  const independentAnswerContentHash = isRecord(independentAnswerDocument)
    ? computeReviewedContentHash(independentAnswerDocument)
    : null;
  if (isRecord(reviewDocument)) {
    if (reviewDocument.reviewedContentHash !== analysisContentHash) {
      addIssue(issues, 'STALE_REVIEWED_CONTENT_HASH', questionNumber, 'reviewDocument.reviewedContentHash', '复核读取的作者内容哈希已过期。');
    }
    if (independentAnswerContentHash
      && reviewDocument.independentAnswerDocumentHash !== independentAnswerContentHash) {
      addIssue(issues, 'STALE_INDEPENDENT_ANSWER_HASH', questionNumber, 'reviewDocument.independentAnswerDocumentHash', '封存的盲审答案哈希已过期。');
    }
  }
  const reviewContentHash = isRecord(reviewDocument)
    ? computeReviewedContentHash(reviewDocument)
    : null;
  if (isRecord(adjudicationDocument)) {
    if (adjudicationDocument.analysisContentHash !== analysisContentHash
      || adjudicationDocument.reviewContentHash !== reviewContentHash) {
      addIssue(issues, 'STALE_ADJUDICATION_INPUT_HASH', questionNumber, 'adjudicationDocument', '裁决读取的分析或复核内容哈希已过期。');
    }
  }
  if (isRecord(contentDocument?.provenance)) {
    const expectedHashes = new Map([
      ['analysisContentHash', analysisContentHash],
      ['independentAnswerContentHash', independentAnswerContentHash],
      ['reviewContentHash', reviewContentHash],
      ['reviewedContentHash', analysisContentHash],
      ['adjudicationContentHash', isRecord(adjudicationDocument)
        ? computeReviewedContentHash(adjudicationDocument)
        : null],
    ]);
    for (const [hashField, expectedHash] of expectedHashes) {
      if (contentDocument.provenance[hashField] !== expectedHash) {
        addIssue(issues, 'STALE_CONTENT_PROVENANCE_HASH', questionNumber, `contentDocument.provenance.${hashField}`, '最终内容来源哈希已过期。');
      }
    }
  }
}

function correctionAuditIsComplete(correction, originalAnswer, finalAnswer, evidenceIds) {
  if (!isRecord(correction)
    || correction.originalAnswer !== originalAnswer
    || correction.newAnswer !== finalAnswer) return false;
  const answerChanged = finalAnswer !== null && finalAnswer !== originalAnswer;
  if (correction.required !== answerChanged) return false;
  if (answerChanged) {
    return typeof correction.reason === 'string'
      && correction.reason.length > 0
      && Array.isArray(correction.evidenceIds)
      && correction.evidenceIds.length > 0
      && correction.evidenceIds.every((evidenceId) => evidenceIds.has(evidenceId));
  }
  return correction.reason === null
    && Array.isArray(correction.evidenceIds)
    && correction.evidenceIds.length === 0;
}

function validateAdjudicationAnswerProvenance({
  sourceAnswer,
  authorAnswer,
  reviewerAnswer,
  adjudicationDocument,
  questionNumber,
  issues,
}) {
  if (!isRecord(adjudicationDocument)) return;
  const decision = adjudicationDocument.decision;
  if (isRecord(decision) && decision.originalAnswer !== sourceAnswer) {
    addIssue(
      issues,
      'ADJUDICATION_ORIGINAL_ANSWER_MISMATCH',
      questionNumber,
      'adjudicationDocument.decision.originalAnswer',
      '裁决记录的原答案与输入快照不一致。',
    );
  }
  if (isRecord(decision?.correction) && decision.correction.originalAnswer !== sourceAnswer) {
    addIssue(
      issues,
      'ADJUDICATION_ORIGINAL_ANSWER_MISMATCH',
      questionNumber,
      'adjudicationDocument.decision.correction.originalAnswer',
      '裁决纠错审计的原答案与输入快照不一致。',
    );
  }

  const expectedAnswerByRole = new Map([
    ['source', sourceAnswer],
    ['author', authorAnswer],
    ['reviewer', reviewerAnswer],
  ]);
  const observedRoles = new Set();
  const competingAnswers = Array.isArray(adjudicationDocument.competingAnswers)
    ? adjudicationDocument.competingAnswers
    : [];
  for (const [competingAnswerIndex, competingAnswer] of competingAnswers.entries()) {
    const roleField = `adjudicationDocument.competingAnswers[${competingAnswerIndex}].role`;
    const answerField = `adjudicationDocument.competingAnswers[${competingAnswerIndex}].answer`;
    if (observedRoles.has(competingAnswer?.role)) {
      addIssue(
        issues,
        'DUPLICATE_COMPETING_ANSWER_ROLE',
        questionNumber,
        roleField,
        '裁决竞争答案中的角色不得重复。',
      );
    } else {
      observedRoles.add(competingAnswer?.role);
    }
    if (expectedAnswerByRole.has(competingAnswer?.role)
      && competingAnswer.answer !== expectedAnswerByRole.get(competingAnswer.role)) {
      addIssue(
        issues,
        'COMPETING_ANSWER_PROVENANCE_MISMATCH',
        questionNumber,
        answerField,
        '裁决竞争答案与该角色已封存的答案不一致。',
      );
    }
  }
}

function validateAnswerSemantics({
  stage,
  questionInput,
  analysisDocument,
  independentAnswerDocument,
  reviewDocument,
  adjudicationDocument,
  contentDocument,
  questionNumber,
  issues,
}) {
  if (!isRecord(analysisDocument?.answerDecision) || !questionInput) return;
  const sourceAnswer = questionInput.sourceAnswer;
  const answerDecision = analysisDocument.answerDecision;
  const evidenceIds = new Set((analysisDocument.evidence ?? []).map((evidence) => evidence?.evidenceId));
  if (answerDecision.originalAnswer !== sourceAnswer) {
    addIssue(issues, 'ORIGINAL_ANSWER_MISMATCH', questionNumber, 'analysisDocument.answerDecision.originalAnswer', '作者记录的原答案与输入快照不一致。');
  }
  const authorAnswer = answerDecision.proposedAnswer;
  const validAnalysisState = (
    answerDecision.status === 'confirmed'
      && authorAnswer === sourceAnswer
      && answerDecision.gradingAnswer === sourceAnswer
  ) || (
    answerDecision.status === 'corrected'
      && authorAnswer !== null
      && authorAnswer !== sourceAnswer
      && answerDecision.gradingAnswer === authorAnswer
  ) || (
    answerDecision.status === 'ambiguous'
      && authorAnswer === null
      && answerDecision.gradingAnswer === null
  );
  if (!validAnalysisState) {
    addIssue(issues, 'ANSWER_DECISION_INCONSISTENT', questionNumber, 'analysisDocument.answerDecision', '作者答案状态、候选答案和计分答案不一致。');
  }
  if (!correctionAuditIsComplete(answerDecision.correction, sourceAnswer, authorAnswer, evidenceIds)) {
    addIssue(
      issues,
      authorAnswer !== null && authorAnswer !== sourceAnswer
        ? 'CORRECTION_AUDIT_REQUIRED'
        : 'INCOMPLETE_CORRECTION_AUDIT',
      questionNumber,
      'analysisDocument.answerDecision.correction',
      '作者纠错审计缺少原答案、新答案、原因或证据。',
    );
  }
  const reviewerAnswer = independentAnswerDocument?.independentAnswer;
  if (isRecord(reviewDocument)) {
    if (reviewDocument.independentAnswer !== reviewerAnswer
      || reviewDocument.authorProposedAnswer !== authorAnswer) {
      addIssue(issues, 'REVIEW_ANSWER_MISMATCH', questionNumber, 'reviewDocument', '复核文档中的作者或盲审答案与封存文档不一致。');
    }
    const expectedComparison = authorAnswer === null || reviewerAnswer === null
      ? 'ambiguous'
      : authorAnswer === reviewerAnswer ? 'agrees' : 'disagrees';
    if (reviewDocument.answerComparison !== expectedComparison) {
      addIssue(issues, 'INVALID_ANSWER_COMPARISON', questionNumber, 'reviewDocument.answerComparison', '复核答案比较状态与两方答案不一致。');
    }
    if (reviewDocument.verdict?.status === 'approved'
      && (expectedComparison !== 'agrees'
        || reviewDocument.verdict.gradingAnswer !== authorAnswer
        || authorAnswer === null)) {
      addIssue(issues, 'SILENT_REVIEW_ANSWER_CHANGE', questionNumber, 'reviewDocument.verdict', '复核者不得静默批准不同答案。');
    }
    if (reviewDocument.verdict?.status === 'ambiguous' && reviewDocument.verdict.gradingAnswer !== null) {
      addIssue(issues, 'AMBIGUOUS_QUESTION_GRADED', questionNumber, 'reviewDocument.verdict.gradingAnswer', '疑义题不得保留计分答案。');
    }
    const failedGateExists = Object.values(reviewDocument.qualityGates ?? {}).some((gate) => gate?.passed !== true);
    const unresolvedFindingExists = (reviewDocument.findings ?? []).some((finding) => ['critical', 'important'].includes(finding?.severity));
    if (reviewDocument.verdict?.status === 'approved' && (failedGateExists || unresolvedFindingExists)) {
      addIssue(issues, 'REVIEW_GATE_NOT_APPROVED', questionNumber, 'reviewDocument.verdict', '存在未通过门禁或重要问题时不能批准。');
    }
  }
  const answerDifferenceExists = authorAnswer !== sourceAnswer
    || reviewerAnswer !== authorAnswer
    || authorAnswer === null
    || reviewerAnswer === null;
  const reviewRequestsAdjudication = ['correction-required', 'needs-adjudication', 'ambiguous']
    .includes(reviewDocument?.verdict?.status);
  const adjudicationRequired = answerDifferenceExists || reviewRequestsAdjudication;
  if (adjudicationRequired && !isRecord(adjudicationDocument) && STAGE_ORDER.get(stage) >= STAGE_ORDER.get('review')) {
    addIssue(
      issues,
      stage === 'review' ? 'NEEDS_ADJUDICATION' : 'MISSING_ADJUDICATION',
      questionNumber,
      'adjudicationDocument',
      '答案差异、纠错或疑义必须由第三代理裁决。',
    );
  }
  validateAdjudicationAnswerProvenance({
    sourceAnswer,
    authorAnswer,
    reviewerAnswer,
    adjudicationDocument,
    questionNumber,
    issues,
  });
  if (isRecord(adjudicationDocument?.decision)) {
    const decision = adjudicationDocument.decision;
    const validDecisionState = decision.status === 'ambiguous'
      ? decision.finalAnswer === null && decision.gradingAnswer === null
      : decision.finalAnswer !== null && decision.finalAnswer === decision.gradingAnswer;
    if (!validDecisionState) {
      addIssue(issues, 'INVALID_ADJUDICATION_DECISION', questionNumber, 'adjudicationDocument.decision', '裁决状态与最终/计分答案不一致。');
    }
    if (!correctionAuditIsComplete(decision.correction, sourceAnswer, decision.finalAnswer, evidenceIds)) {
      addIssue(
        issues,
        decision.finalAnswer !== null && decision.finalAnswer !== sourceAnswer
          ? 'CORRECTION_AUDIT_REQUIRED'
          : 'INCOMPLETE_CORRECTION_AUDIT',
        questionNumber,
        'adjudicationDocument.decision.correction',
        '裁决纠错审计不完整。',
      );
    }
  }
  if (isRecord(contentDocument)) {
    const expectedFinalAnswer = adjudicationDocument?.decision?.finalAnswer ?? authorAnswer;
    if (contentDocument.originalAnswer !== sourceAnswer
      || contentDocument.authorAnswer !== authorAnswer
      || contentDocument.reviewerAnswer !== reviewerAnswer
      || contentDocument.finalAnswer !== expectedFinalAnswer
      || contentDocument.gradingAnswer !== expectedFinalAnswer) {
      addIssue(issues, 'ANSWER_REPRESENTATION_MISMATCH', questionNumber, 'contentDocument', '最终内容中的原始、作者、复核、最终或计分答案不同步。');
    }
    if (contentDocument.status === 'ambiguous'
      && (contentDocument.finalAnswer !== null || contentDocument.gradingAnswer !== null)) {
      addIssue(issues, 'AMBIGUOUS_QUESTION_GRADED', questionNumber, 'contentDocument.gradingAnswer', '疑义题不得保留计分答案。');
    }
    if (!correctionAuditIsComplete(contentDocument.correction, sourceAnswer, contentDocument.finalAnswer, evidenceIds)) {
      addIssue(
        issues,
        contentDocument.finalAnswer !== null && contentDocument.finalAnswer !== sourceAnswer
          ? 'CORRECTION_AUDIT_REQUIRED'
          : 'INCOMPLETE_CORRECTION_AUDIT',
        questionNumber,
        'contentDocument.correction',
        '最终纠错审计不完整。',
      );
    }
  }
}

function validateContentProjection(analysisDocument, reviewDocument, contentDocument, questionNumber, issues) {
  if (!isRecord(contentDocument)) return;
  for (const fieldName of ['classification', 'explanation', 'evidence', 'visualExplanation']) {
    let projectionMatches = false;
    try {
      projectionMatches = computeReviewedContentHash(contentDocument[fieldName])
        === computeReviewedContentHash(analysisDocument?.[fieldName]);
    } catch {
      projectionMatches = false;
    }
    if (!projectionMatches) {
      addIssue(issues, 'CONTENT_ANALYSIS_MISMATCH', questionNumber, `contentDocument.${fieldName}`, '最终内容与已复核作者内容不一致。');
    }
  }
  if (isRecord(reviewDocument)) {
    let reviewProjectionMatches = false;
    try {
      reviewProjectionMatches = computeReviewedContentHash(contentDocument.qualityGates)
        === computeReviewedContentHash(reviewDocument.qualityGates);
    } catch {
      reviewProjectionMatches = false;
    }
    if (!reviewProjectionMatches) {
      addIssue(issues, 'CONTENT_REVIEW_MISMATCH', questionNumber, 'contentDocument.qualityGates', '最终质量门禁与复核文档不一致。');
    }
  }
}

function validatePublicationGates(reviewDocument, adjudicationDocument, contentDocument, questionNumber, issues) {
  if (!isRecord(contentDocument) || !isRecord(reviewDocument)) return;
  if (!Array.isArray(reviewDocument.findings)
    || reviewDocument.findings.some((finding) => ['critical', 'important'].includes(finding?.severity))) {
    addIssue(issues, 'UNRESOLVED_REVIEW_FINDING', questionNumber, 'reviewDocument.findings', '正式发布前必须关闭全部严重或重要复核问题。');
  }
  if (!isRecord(reviewDocument.qualityGates)
    || REQUIRED_QUALITY_GATE_IDS.some((qualityGateId) => reviewDocument.qualityGates[qualityGateId]?.passed !== true)) {
    addIssue(issues, 'UNRESOLVED_QUALITY_GATE', questionNumber, 'reviewDocument.qualityGates', '正式发布前全部必要质量门禁必须通过。');
  }
  if (!isRecord(adjudicationDocument)) return;
  const adjudicationGates = adjudicationDocument.adjudicationGates;
  const isAmbiguousDecision = adjudicationDocument.decision?.status === 'ambiguous';
  const commonGatesPass = adjudicationGates?.agentIdentitySeparated === true
    && adjudicationGates?.correctionAuditComplete === true;
  const decisionSpecificGatesPass = isAmbiguousDecision
    ? adjudicationGates?.questionHasUniqueAnswer === false
    : adjudicationGates?.evidenceSufficient === true
      && adjudicationGates?.questionHasUniqueAnswer === true;
  if (!commonGatesPass || !decisionSpecificGatesPass) {
    addIssue(issues, 'INVALID_ADJUDICATION_GATES', questionNumber, 'adjudicationDocument.adjudicationGates', '非疑义裁决必须通过全部门禁；疑义裁决必须明确答案不唯一并完成身份与纠错审计。');
  }
}

function validateCompiledAnswerRepresentations(compiledQuestion, finalAnswer, optionKeys, questionNumber, issues) {
  if (finalAnswer === null) {
    if (compiledQuestion === undefined) return;
    const compiledOptions = Array.isArray(compiledQuestion?.options) ? compiledQuestion.options : [];
    const optionCoverageIsExact = compiledOptions.length === optionKeys.length
      && compiledOptions.every((compiledOption, optionIndex) => (
        compiledOption?.key === optionKeys[optionIndex]
          && compiledOption?.isReference === false
      ));
    const ambiguityRepresentationsAreNeutral = isRecord(compiledQuestion)
      && compiledQuestion.referenceAnswer === null
      && compiledQuestion.gradingEligible === false
      && compiledQuestion.answerText === AMBIGUOUS_ANSWER_TEXT
      && compiledQuestion.answerHtml === AMBIGUOUS_ANSWER_HTML
      && optionCoverageIsExact;
    if (!ambiguityRepresentationsAreNeutral) {
      addIssue(
        issues,
        'AMBIGUOUS_COMPILED_CONTENT_PRESENT',
        questionNumber,
        'compiledQuestion',
        '疑义题编译记录必须使用精确的暂不计分文案、完整原选项和全 false 答案标记。',
      );
    }
    return;
  }
  if (!isRecord(compiledQuestion)) return;
  const expectedAnswerText = `参考答案：${finalAnswer}`;
  const compiledOptions = Array.isArray(compiledQuestion.options) ? compiledQuestion.options : [];
  const representationsMatch = compiledQuestion.referenceAnswer === finalAnswer
    && compiledQuestion.answerText === expectedAnswerText
    && typeof compiledQuestion.answerHtml === 'string'
    && compiledQuestion.answerHtml.includes(expectedAnswerText)
    && !/<script|\son[a-z]+\s*=/iu.test(compiledQuestion.answerHtml)
    && optionKeys.every((optionKey) => {
      const compiledOption = compiledOptions.find((option) => option?.key === optionKey);
      return compiledOption?.isReference === finalAnswer.includes(optionKey);
    });
  if (!representationsMatch) {
    addIssue(issues, 'ANSWER_REPRESENTATION_MISMATCH', questionNumber, 'compiledQuestion', '参考答案、答案文本、答案 HTML 与选项标记必须同步。');
  }
}

function requiredDocumentsForStage(stage) {
  if (stage === 'analysis') return ['analysisDocument'];
  if (stage === 'review') return ['analysisDocument', 'independentAnswerDocument', 'reviewDocument'];
  return ['analysisDocument', 'independentAnswerDocument', 'reviewDocument', 'contentDocument'];
}

export function validateQuestionContent({
  stage = 'content',
  projectRoot = DEFAULT_PROJECT_ROOT,
  questionInput: rawQuestionInput,
  analysisDocument,
  independentAnswerDocument,
  reviewDocument,
  adjudicationDocument = null,
  contentDocument,
  compiledQuestion,
  sourceCatalog,
  requireAssets = true,
} = {}) {
  const issues = [];
  const questionInput = normalizeQuestionInput(rawQuestionInput);
  const questionNumber = Number.isInteger(questionInput?.questionNumber)
    ? questionInput.questionNumber
    : Number.isInteger(analysisDocument?.questionNumber)
      ? analysisDocument.questionNumber
      : null;
  if (!STAGE_ORDER.has(stage)) {
    addIssue(issues, 'INVALID_VALIDATION_STAGE', questionNumber, 'stage', '验证阶段只能是 analysis、review 或 content。');
    return issues;
  }
  const includesReviewDocuments = STAGE_ORDER.get(stage) >= STAGE_ORDER.get('review');
  const includesContentDocument = STAGE_ORDER.get(stage) >= STAGE_ORDER.get('content');
  const stageDocuments = {
    analysisDocument,
    independentAnswerDocument: includesReviewDocuments ? independentAnswerDocument : undefined,
    reviewDocument: includesReviewDocuments ? reviewDocument : undefined,
    adjudicationDocument: includesReviewDocuments ? adjudicationDocument : undefined,
    contentDocument: includesContentDocument ? contentDocument : undefined,
  };
  const inputValidation = validateQuestionInput(questionInput, questionNumber, issues);
  for (const documentField of requiredDocumentsForStage(stage)) {
    if (!isRecord(stageDocuments[documentField])) {
      addIssue(
        issues,
        `MISSING_${documentField.replace(/Document$/u, '').replace(/[A-Z]/gu, (character) => `_${character}`).toUpperCase()}`,
        questionNumber,
        documentField,
        `当前 ${stage} 阶段缺少必需文档。`,
      );
    }
  }
  for (const [documentField, schemaName] of DOCUMENT_SCHEMAS) {
    const document = stageDocuments[documentField];
    if (!isRecord(document)) continue;
    validateSchemaDocument(schemaName, document, documentField, questionNumber, issues);
    if (inputValidation) {
      validateDocumentIdentity(document, documentField, questionNumber, inputValidation.computedInputContentHash, issues);
    }
  }
  if (inputValidation && isRecord(analysisDocument)) {
    validateOptionCoverage(analysisDocument, inputValidation.optionKeys, questionNumber, issues);
  }
  validateEvidence({
    analysisDocument,
    sourceCatalog: sourceCatalog ?? loadDefaultSourceCatalog(projectRoot),
    projectRoot,
    requireAssets,
    questionNumber,
    issues,
  });
  validateVisualAssets({
    analysisDocument,
    projectRoot,
    requireAssets,
    questionNumber,
    issues,
  });
  validateAgentRoles({
    analysisDocument,
    independentAnswerDocument: stageDocuments.independentAnswerDocument,
    reviewDocument: stageDocuments.reviewDocument,
    adjudicationDocument: stageDocuments.adjudicationDocument,
    contentDocument: stageDocuments.contentDocument,
    questionNumber,
    issues,
  });
  validateWorkflowHashes({
    analysisDocument,
    independentAnswerDocument: stageDocuments.independentAnswerDocument,
    reviewDocument: stageDocuments.reviewDocument,
    adjudicationDocument: stageDocuments.adjudicationDocument,
    contentDocument: stageDocuments.contentDocument,
    questionNumber,
    issues,
  });
  validateAnswerSemantics({
    stage,
    questionInput,
    analysisDocument,
    independentAnswerDocument: stageDocuments.independentAnswerDocument,
    reviewDocument: stageDocuments.reviewDocument,
    adjudicationDocument: stageDocuments.adjudicationDocument,
    contentDocument: stageDocuments.contentDocument,
    questionNumber,
    issues,
  });
  validateContentProjection(
    analysisDocument,
    stageDocuments.reviewDocument,
    stageDocuments.contentDocument,
    questionNumber,
    issues,
  );
  validateAllAnswerOptionSets({
    questionInput,
    analysisDocument,
    independentAnswerDocument: stageDocuments.independentAnswerDocument,
    reviewDocument: stageDocuments.reviewDocument,
    adjudicationDocument: stageDocuments.adjudicationDocument,
    contentDocument: stageDocuments.contentDocument,
    compiledQuestion: includesContentDocument ? compiledQuestion : undefined,
    optionKeys: inputValidation?.optionKeys ?? [],
    questionNumber,
    issues,
  });
  if (includesContentDocument) {
    validatePublicationGates(
      stageDocuments.reviewDocument,
      stageDocuments.adjudicationDocument,
      stageDocuments.contentDocument,
      questionNumber,
      issues,
    );
  }
  validateCompiledAnswerRepresentations(
    includesContentDocument ? compiledQuestion : undefined,
    stageDocuments.contentDocument?.finalAnswer,
    inputValidation?.optionKeys ?? [],
    questionNumber,
    issues,
  );
  return issues;
}

function extractQuestionNumber(questionItem) {
  return questionItem?.questionInput?.questionNumber
    ?? questionItem?.analysisDocument?.questionNumber
    ?? null;
}

function createAssetContentReuseTracker() {
  return {
    declaredHashes: new Map(),
    actualHashes: new Map(),
  };
}

function registerAssetHashReuse(hashMap, sha256, questionNumber, issues, issueCode, fileField) {
  if (typeof sha256 !== 'string') return;
  const previousQuestionNumber = hashMap.get(sha256);
  if (previousQuestionNumber !== undefined && previousQuestionNumber !== questionNumber) {
    addIssue(issues, issueCode, questionNumber, fileField, '不同题号不得复用相同教学图片内容。');
  } else if (previousQuestionNumber === undefined) {
    hashMap.set(sha256, questionNumber);
  }
}

function registerAssetContentReuse({
  tracker,
  declaredSha256,
  relativePath,
  pathKind,
  questionItem,
  questionNumber,
  issues,
  issueCode,
  fileField,
}) {
  registerAssetHashReuse(
    tracker.declaredHashes,
    declaredSha256,
    questionNumber,
    issues,
    issueCode,
    fileField,
  );
  if (questionItem.requireAssets === false || typeof relativePath !== 'string') return;
  const fileInspection = verifyRepositoryFile({
    projectRoot: questionItem.projectRoot ?? DEFAULT_PROJECT_ROOT,
    relativePath,
    pathKind,
    questionNumber,
  });
  if (fileInspection.valid) {
    registerAssetHashReuse(
      tracker.actualHashes,
      fileInspection.sha256,
      questionNumber,
      issues,
      issueCode,
      fileField,
    );
  }
}

function addReuseIssues(questionItems, issues) {
  const usageByEvidencePath = new Map();
  const usageByPublishedImage = new Map();
  const usageBySourceImage = new Map();
  const publishedContentReuse = createAssetContentReuseTracker();
  const sourceContentReuse = createAssetContentReuseTracker();
  for (const questionItem of questionItems) {
    const questionNumber = extractQuestionNumber(questionItem);
    for (const evidence of questionItem?.analysisDocument?.evidence ?? []) {
      if (typeof evidence?.localRelativePath === 'string') {
        const previousQuestionNumber = usageByEvidencePath.get(evidence.localRelativePath);
        if (previousQuestionNumber !== undefined && previousQuestionNumber !== questionNumber) {
          addIssue(issues, 'CROSS_QUESTION_EVIDENCE_REUSE', questionNumber, 'analysisDocument.evidence.localRelativePath', '逐题证据文件不能跨题复用。');
        } else {
          usageByEvidencePath.set(evidence.localRelativePath, questionNumber);
        }
      }
    }
    const visualExplanation = questionItem?.analysisDocument?.visualExplanation;
    for (const [pathField, assetPath, usageMap, issueCode] of [
      ['publishedWebpPath', visualExplanation?.publishedWebpPath, usageByPublishedImage, 'CROSS_QUESTION_PUBLISHED_IMAGE_REUSE'],
      ['generatedSource.sourceAssetPath', visualExplanation?.generatedSource?.sourceAssetPath, usageBySourceImage, 'CROSS_QUESTION_SOURCE_IMAGE_REUSE'],
      ['coursewareSource.cropSourcePath', visualExplanation?.coursewareSource?.cropSourcePath, usageBySourceImage, 'CROSS_QUESTION_SOURCE_IMAGE_REUSE'],
    ]) {
      if (typeof assetPath !== 'string') continue;
      const previousQuestionNumber = usageMap.get(assetPath);
      if (previousQuestionNumber !== undefined && previousQuestionNumber !== questionNumber) {
        addIssue(issues, issueCode, questionNumber, `analysisDocument.visualExplanation.${pathField}`, '逐题教学图不能跨题复用。');
      } else {
        usageMap.set(assetPath, questionNumber);
      }
    }
    registerAssetContentReuse({
      tracker: publishedContentReuse,
      declaredSha256: visualExplanation?.publishedWebpSha256,
      relativePath: visualExplanation?.publishedWebpPath,
      pathKind: 'published-image',
      questionItem,
      questionNumber,
      issues,
      issueCode: 'CROSS_QUESTION_PUBLISHED_IMAGE_CONTENT_REUSE',
      fileField: 'analysisDocument.visualExplanation.publishedWebpPath',
    });
    for (const [sourcePath, sourceSha256, fileField] of [
      [
        visualExplanation?.generatedSource?.sourceAssetPath,
        visualExplanation?.generatedSource?.sourceAssetSha256,
        'analysisDocument.visualExplanation.generatedSource.sourceAssetPath',
      ],
      [
        visualExplanation?.coursewareSource?.cropSourcePath,
        visualExplanation?.coursewareSource?.cropSourceSha256,
        'analysisDocument.visualExplanation.coursewareSource.cropSourcePath',
      ],
    ]) {
      registerAssetContentReuse({
        tracker: sourceContentReuse,
        declaredSha256: sourceSha256,
        relativePath: sourcePath,
        pathKind: 'source-image',
        questionItem,
        questionNumber,
        issues,
        issueCode: 'CROSS_QUESTION_SOURCE_IMAGE_CONTENT_REUSE',
        fileField,
      });
    }
  }
}

export function validateQuestionCollection({
  stage = 'content',
  questionItems = [],
  expectedQuestionNumbers = [],
  expectedCount,
  validateItems = true,
  ...sharedValidationOptions
} = {}) {
  const issues = [];
  const questionNumbers = questionItems.map(extractQuestionNumber);
  const questionNumberCounts = new Map();
  for (const questionNumber of questionNumbers) {
    if (Number.isInteger(questionNumber)) {
      questionNumberCounts.set(questionNumber, (questionNumberCounts.get(questionNumber) ?? 0) + 1);
    }
  }
  for (const questionNumber of [...questionNumberCounts.keys()].sort((left, right) => left - right)) {
    if (questionNumberCounts.get(questionNumber) > 1) {
      addIssue(issues, 'DUPLICATE_QUESTION_NUMBER', questionNumber, 'collection.questionNumber', '题目集合包含重复题号。');
    }
  }
  const actualQuestionNumberSet = new Set(questionNumberCounts.keys());
  const expectedQuestionNumberSet = new Set(expectedQuestionNumbers);
  for (const questionNumber of [...expectedQuestionNumberSet].sort((left, right) => left - right)) {
    if (!actualQuestionNumberSet.has(questionNumber)) {
      addIssue(issues, 'MISSING_QUESTION_NUMBER', questionNumber, 'collection.questionNumber', '题目集合缺少预期题号。');
    }
  }
  for (const questionNumber of [...actualQuestionNumberSet].sort((left, right) => left - right)) {
    if (expectedQuestionNumberSet.size > 0 && !expectedQuestionNumberSet.has(questionNumber)) {
      addIssue(issues, 'UNEXPECTED_QUESTION_NUMBER', questionNumber, 'collection.questionNumber', '题目集合包含范围外题号。');
    }
  }
  if (Number.isInteger(expectedCount) && actualQuestionNumberSet.size !== expectedCount) {
    addIssue(issues, 'QUESTION_COUNT_MISMATCH', null, 'collection.questionCount', '题目集合数量与预期不一致。');
  }
  if (validateItems) {
    for (const questionItem of questionItems) {
      issues.push(...validateQuestionContent({
        ...sharedValidationOptions,
        ...questionItem,
        stage,
      }));
    }
    addReuseIssues(questionItems, issues);
  }
  return {
    valid: issues.length === 0,
    stage,
    questionCount: actualQuestionNumberSet.size,
    questionNumbers: [...actualQuestionNumberSet].sort((left, right) => left - right),
    issues,
  };
}

export { computeReviewedContentHash };
