import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const CONTENT_ROOT = new URL('../../data/ai-trainer-content/', import.meta.url);
const SCHEMA_ROOT = new URL('schemas/', CONTENT_ROOT);
const PROMPT_ROOT = new URL('prompts/', CONTENT_ROOT);
const HASH_VALUE = `sha256:${'a'.repeat(64)}`;
const SECOND_HASH_VALUE = `sha256:${'b'.repeat(64)}`;
const SCHEMA_NAMES = [
  'analysis',
  'reviewer-independent-answer',
  'review',
  'adjudication',
  'content',
];
const EXPECTED_SCHEMA_IDS = new Map(SCHEMA_NAMES.map((schemaName) => [
  schemaName,
  `https://yvzhu.cn/schemas/ai-trainer-content/v1/${schemaName}.schema.json`,
]));
const EXPECTED_PILOT_QUESTION_NUMBERS = [
  1,
  39,
  98,
  237,
  244,
  310,
  318,
  346,
  353,
  442,
  459,
  468,
  476,
  484,
  489,
];
const EXPECTED_GATE_IDS = [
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
const ALLOWED_EVIDENCE_USES = new Set([
  'answer-fact',
  'question-provenance',
  'curriculum-scope',
]);

async function readJson(relativeUrl) {
  return JSON.parse(await readFile(new URL(relativeUrl, CONTENT_ROOT), 'utf8'));
}

async function loadSchemaRegistry() {
  const schemas = await Promise.all(SCHEMA_NAMES.map(async (schemaName) => {
    const schema = JSON.parse(await readFile(new URL(`${schemaName}.schema.json`, SCHEMA_ROOT), 'utf8'));
    return [schemaName, schema];
  }));
  return new Map(schemas);
}

function validateDocument(schemaName, document, schemaRegistry) {
  const schema = schemaRegistry.get(schemaName);
  assert.ok(schema, `unknown schema: ${schemaName}`);
  const issues = [];
  validateSchemaNode({
    schema,
    value: document,
    path: '$',
    rootSchema: schema,
    schemaRegistry,
    issues,
  });
  validateContractSemantics(schemaName, schema, document, issues);
  return issues;
}

function validateSchemaNode({ schema, value, path, rootSchema, schemaRegistry, issues }) {
  if (typeof schema === 'boolean') {
    if (!schema) {
      issues.push(`${path}: disallowed by schema`);
    }
    return;
  }
  if (schema.$ref) {
    const resolvedReference = resolveSchemaReference(schema.$ref, rootSchema, schemaRegistry);
    validateSchemaNode({
      schema: resolvedReference.schema,
      value,
      path,
      rootSchema: resolvedReference.rootSchema,
      schemaRegistry,
      issues,
    });
    return;
  }
  if (schema.allOf) {
    for (const childSchema of schema.allOf) {
      validateSchemaNode({ schema: childSchema, value, path, rootSchema, schemaRegistry, issues });
    }
  }
  if (schema.if) {
    const conditionalIssues = [];
    validateSchemaNode({
      schema: schema.if,
      value,
      path,
      rootSchema,
      schemaRegistry,
      issues: conditionalIssues,
    });
    const selectedConditionalSchema = conditionalIssues.length === 0 ? schema.then : schema.else;
    if (selectedConditionalSchema) {
      validateSchemaNode({
        schema: selectedConditionalSchema,
        value,
        path,
        rootSchema,
        schemaRegistry,
        issues,
      });
    }
  }
  if (schema.anyOf) {
    const matchCount = countMatchingSchemas(schema.anyOf, value, path, rootSchema, schemaRegistry);
    if (matchCount === 0) {
      issues.push(`${path}: does not match anyOf`);
      return;
    }
  }
  if (schema.oneOf) {
    const matchCount = countMatchingSchemas(schema.oneOf, value, path, rootSchema, schemaRegistry);
    if (matchCount !== 1) {
      issues.push(`${path}: must match exactly one oneOf branch, matched ${matchCount}`);
      return;
    }
  }
  if (Object.hasOwn(schema, 'const') && !isDeepEqual(value, schema.const)) {
    issues.push(`${path}: must equal const ${JSON.stringify(schema.const)}`);
  }
  if (schema.enum && !schema.enum.some((allowedValue) => isDeepEqual(value, allowedValue))) {
    issues.push(`${path}: must be one of ${schema.enum.join(', ')}`);
  }
  if (schema.type && !matchesType(value, schema.type)) {
    issues.push(`${path}: expected ${JSON.stringify(schema.type)}`);
    return;
  }
  if (typeof value === 'string') {
    validateString(schema, value, path, issues);
  }
  if (typeof value === 'number') {
    validateNumber(schema, value, path, issues);
  }
  if (Array.isArray(value)) {
    validateArray(schema, value, path, rootSchema, schemaRegistry, issues);
  }
  if (isRecord(value)) {
    validateObject(schema, value, path, rootSchema, schemaRegistry, issues);
  }
}

function countMatchingSchemas(schemas, value, path, rootSchema, schemaRegistry) {
  return schemas.filter((candidateSchema) => {
    const candidateIssues = [];
    validateSchemaNode({
      schema: candidateSchema,
      value,
      path,
      rootSchema,
      schemaRegistry,
      issues: candidateIssues,
    });
    return candidateIssues.length === 0;
  }).length;
}

function resolveSchemaReference(reference, rootSchema, schemaRegistry) {
  const [baseId, fragment = ''] = reference.split('#', 2);
  let referencedRootSchema = rootSchema;
  if (baseId) {
    referencedRootSchema = [...schemaRegistry.values()].find((candidateSchema) => candidateSchema.$id === baseId);
    assert.ok(referencedRootSchema, `unregistered schema reference: ${baseId}`);
  }
  if (!fragment) {
    return { schema: referencedRootSchema, rootSchema: referencedRootSchema };
  }
  assert.match(fragment, /^\//u, `unsupported schema reference fragment: #${fragment}`);
  const schema = fragment.slice(1).split('/').reduce((currentValue, encodedSegment) => {
    const segment = encodedSegment.replaceAll('~1', '/').replaceAll('~0', '~');
    return currentValue?.[segment];
  }, referencedRootSchema);
  assert.ok(schema, `unresolved schema reference: ${reference}`);
  return { schema, rootSchema: referencedRootSchema };
}

function validateString(schema, value, path, issues) {
  if (schema.minLength !== undefined && value.length < schema.minLength) {
    issues.push(`${path}: shorter than minLength ${schema.minLength}`);
  }
  if (schema.maxLength !== undefined && value.length > schema.maxLength) {
    issues.push(`${path}: longer than maxLength ${schema.maxLength}`);
  }
  if (schema.pattern !== undefined && !(new RegExp(schema.pattern, 'u')).test(value)) {
    issues.push(`${path}: does not match pattern ${schema.pattern}`);
  }
  if (schema.format === 'date-time' && Number.isNaN(Date.parse(value))) {
    issues.push(`${path}: invalid date-time`);
  }
  if (schema.format === 'uri') {
    try {
      new URL(value);
    } catch {
      issues.push(`${path}: invalid URI`);
    }
  }
}

function validateNumber(schema, value, path, issues) {
  if (schema.minimum !== undefined && value < schema.minimum) {
    issues.push(`${path}: below minimum ${schema.minimum}`);
  }
  if (schema.maximum !== undefined && value > schema.maximum) {
    issues.push(`${path}: above maximum ${schema.maximum}`);
  }
}

function validateArray(schema, value, path, rootSchema, schemaRegistry, issues) {
  if (schema.minItems !== undefined && value.length < schema.minItems) {
    issues.push(`${path}: fewer than ${schema.minItems} items`);
  }
  if (schema.maxItems !== undefined && value.length > schema.maxItems) {
    issues.push(`${path}: more than ${schema.maxItems} items`);
  }
  if (schema.uniqueItems) {
    const uniqueItemCount = new Set(value.map((item) => JSON.stringify(item))).size;
    if (uniqueItemCount !== value.length) {
      issues.push(`${path}: items must be unique`);
    }
  }
  if (schema.items) {
    value.forEach((item, itemIndex) => validateSchemaNode({
      schema: schema.items,
      value: item,
      path: `${path}[${itemIndex}]`,
      rootSchema,
      schemaRegistry,
      issues,
    }));
  }
  if (schema.contains) {
    const matchingItemCount = value.filter((item, itemIndex) => {
      const candidateIssues = [];
      validateSchemaNode({
        schema: schema.contains,
        value: item,
        path: `${path}[${itemIndex}]`,
        rootSchema,
        schemaRegistry,
        issues: candidateIssues,
      });
      return candidateIssues.length === 0;
    }).length;
    const minimumContains = schema.minContains ?? 1;
    if (matchingItemCount < minimumContains) {
      issues.push(`${path}: contains matched ${matchingItemCount}, expected at least ${minimumContains}`);
    }
  }
}

function validateObject(schema, value, path, rootSchema, schemaRegistry, issues) {
  for (const requiredProperty of schema.required ?? []) {
    if (!Object.hasOwn(value, requiredProperty)) {
      issues.push(`${path}.${requiredProperty}: required property missing`);
    }
  }
  const declaredProperties = schema.properties ?? {};
  for (const [propertyName, propertyValue] of Object.entries(value)) {
    if (declaredProperties[propertyName]) {
      validateSchemaNode({
        schema: declaredProperties[propertyName],
        value: propertyValue,
        path: `${path}.${propertyName}`,
        rootSchema,
        schemaRegistry,
        issues,
      });
      continue;
    }
    if (schema.additionalProperties === false) {
      issues.push(`${path}.${propertyName}: additional property is not allowed`);
    } else if (isRecord(schema.additionalProperties)) {
      validateSchemaNode({
        schema: schema.additionalProperties,
        value: propertyValue,
        path: `${path}.${propertyName}`,
        rootSchema,
        schemaRegistry,
        issues,
      });
    }
  }
}

function validateContractSemantics(schemaName, schema, document, issues) {
  for (const distinctPropertyGroup of schema['x-distinctProperties'] ?? []) {
    const propertyValues = distinctPropertyGroup
      .map((propertyName) => document[propertyName])
      .filter((propertyValue) => propertyValue !== null && propertyValue !== undefined);
    if (new Set(propertyValues).size !== propertyValues.length) {
      issues.push(`$: properties must identify distinct agents: ${distinctPropertyGroup.join(', ')}`);
    }
  }
  if (schemaName === 'analysis') {
    validateAnswerDecisionConsistency(document.answerDecision, issues);
  }
  if (schemaName === 'review') {
    validateReviewAnswerConsistency(document, issues);
  }
  if (schemaName === 'adjudication') {
    validateAdjudicationDecisionConsistency(document.decision, issues);
  }
  if (schemaName === 'content') {
    validateFinalAnswerConsistency(document, issues);
  }
}

function validateAnswerDecisionConsistency(answerDecision, issues) {
  if (!isRecord(answerDecision)) {
    return;
  }
  if (answerDecision.status === 'confirmed'
    && (answerDecision.proposedAnswer !== answerDecision.originalAnswer
      || answerDecision.gradingAnswer !== answerDecision.originalAnswer)) {
    issues.push('$.answerDecision: confirmed answers must equal originalAnswer');
  }
  if (answerDecision.status === 'corrected'
    && (answerDecision.proposedAnswer === null
      || answerDecision.proposedAnswer === answerDecision.originalAnswer
      || answerDecision.gradingAnswer !== answerDecision.proposedAnswer)) {
    issues.push('$.answerDecision: corrected proposed and grading answers must be equal and differ from originalAnswer');
  }
  if (answerDecision.status === 'ambiguous'
    && (answerDecision.proposedAnswer !== null || answerDecision.gradingAnswer !== null)) {
    issues.push('$.answerDecision: ambiguous proposed and grading answers must be null');
  }
  validateCorrectionAudit({
    correction: answerDecision.correction,
    originalAnswer: answerDecision.originalAnswer,
    finalAnswer: answerDecision.proposedAnswer,
    path: '$.answerDecision.correction',
    issues,
  });
}

function validateReviewAnswerConsistency(document, issues) {
  if (!isRecord(document) || !isRecord(document.verdict)) {
    return;
  }
  if (document.verdict.status === 'approved'
    && (document.answerComparison !== 'agrees'
      || document.independentAnswer === null
      || document.independentAnswer !== document.authorProposedAnswer
      || document.verdict.gradingAnswer !== document.authorProposedAnswer)) {
    issues.push('$.verdict: approved review cannot silently change the author answer');
  }
  if (document.verdict.status === 'ambiguous' && document.verdict.gradingAnswer !== null) {
    issues.push('$.verdict.gradingAnswer: ambiguous review must not grade the question');
  }
}

function validateAdjudicationDecisionConsistency(decision, issues) {
  if (!isRecord(decision)) {
    return;
  }
  if (decision.status === 'ambiguous') {
    if (decision.finalAnswer !== null || decision.gradingAnswer !== null) {
      issues.push('$.decision: ambiguous adjudication must have null final and grading answers');
    }
  } else if (decision.finalAnswer === null || decision.finalAnswer !== decision.gradingAnswer) {
    issues.push('$.decision: resolved adjudication must have equal non-null final and grading answers');
  }
  if (decision.status === 'corrected' && decision.finalAnswer === decision.originalAnswer) {
    issues.push('$.decision: corrected adjudication must change the original answer');
  }
  validateCorrectionAudit({
    correction: decision.correction,
    originalAnswer: decision.originalAnswer,
    finalAnswer: decision.finalAnswer,
    path: '$.decision.correction',
    issues,
  });
}

function validateFinalAnswerConsistency(document, issues) {
  if (document.status === 'ambiguous') {
    if (document.finalAnswer !== null || document.gradingAnswer !== null) {
      issues.push('$: ambiguous content must have null finalAnswer and gradingAnswer');
    }
  } else if (document.finalAnswer === null || document.finalAnswer !== document.gradingAnswer) {
    issues.push('$.gradingAnswer: gradable content must have equal non-null final and grading answers');
  }
  if (document.status === 'corrected' && document.finalAnswer === document.originalAnswer) {
    issues.push('$: corrected content must change the original answer');
  }
  validateCorrectionAudit({
    correction: document.correction,
    originalAnswer: document.originalAnswer,
    finalAnswer: document.finalAnswer,
    path: '$.correction',
    issues,
  });
}

function validateCorrectionAudit({ correction, originalAnswer, finalAnswer, path, issues }) {
  if (!isRecord(correction)) {
    return;
  }
  if (correction.originalAnswer !== originalAnswer || correction.newAnswer !== finalAnswer) {
    issues.push(`${path}: must preserve the original and final answer values`);
  }
  const answerChanged = finalAnswer !== null && finalAnswer !== originalAnswer;
  if (correction.required !== answerChanged) {
    issues.push(`${path}.required: must equal whether the final answer differs from originalAnswer`);
  }
  if (answerChanged && (!correction.reason || correction.evidenceIds.length === 0)) {
    issues.push(`${path}: changed answer requires reason and evidence`);
  }
  if (!answerChanged && (correction.reason !== null || correction.evidenceIds.length !== 0)) {
    issues.push(`${path}: unchanged or ambiguous answer cannot claim correction approval`);
  }
}

function matchesType(value, expectedType) {
  const expectedTypes = Array.isArray(expectedType) ? expectedType : [expectedType];
  return expectedTypes.some((candidateType) => {
    if (candidateType === 'null') return value === null;
    if (candidateType === 'array') return Array.isArray(value);
    if (candidateType === 'object') return isRecord(value);
    if (candidateType === 'integer') return Number.isInteger(value);
    return typeof value === candidateType;
  });
}

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isDeepEqual(leftValue, rightValue) {
  return JSON.stringify(leftValue) === JSON.stringify(rightValue);
}

function clone(value) {
  return structuredClone(value);
}

const validClassification = {
  chapter: '职业道德与法律法规',
  knowledgePoint: '职业道德',
  secondaryChapter: null,
  difficulty: '中等',
  tags: ['人工智能训练师初赛'],
};

const validEvidence = {
  evidenceId: 'q001-evidence-01',
  sourceId: 'mohrss-ai-trainer-standard-2021',
  sourceUrl: 'https://www.mohrss.gov.cn/example.pdf',
  locator: {
    kind: 'page',
    pageNumber: 7,
    sectionTitle: '基本要求',
  },
  excerpt: '职业道德、计算机通用知识和相关法律法规知识属于基本要求。',
  excerptSha256: HASH_VALUE,
  sourceArtifactSha256: null,
  localRelativePath: null,
  retrievedAt: '2026-07-13T10:00:00.000+08:00',
  usageBoundary: '仅作短摘录、页码定位和学习解析引用，不再分发源文件。',
  supportsClaims: ['诚实守信属于职业道德考查范围'],
};

const validGeneratedBoardVisualExplanation = {
  sourceType: 'generated-board',
  conceptBindings: [
    {
      concept: '诚实守信',
      teachingPurpose: '区分职业道德概念与相邻干扰项',
      visualElement: '中心定义框到行为表现框的箭头',
    },
  ],
  retrievalDecision: {
    searched: true,
    candidates: [
      {
        sourceUrl: 'https://www.mohrss.gov.cn/example.pdf',
        decision: 'rejected',
        reason: '原页只有规范文字，没有可直接复用的教学流程或对比结构。',
      },
    ],
    rejectionSummary: '未找到兼具定义、选项对比和关系箭头的官方教学图，改用板书图。',
  },
  coursewareSource: null,
  generatedSource: {
    promptVersion: 'ai-board-v1',
    promptRelativePath: 'data/ai-trainer-content/questions/q001/visuals/prompt-v1.txt',
    sourceAssetPath: 'data/ai-trainer-content/questions/q001/visuals/teaching-source.png',
    sourceAssetSha256: HASH_VALUE,
    requiredStructures: ['flow', 'comparison', 'arrows'],
  },
  publishedWebpPath: 'data/raw/images/ai-trainer-q001-teaching.webp',
  publishedWebpSha256: SECOND_HASH_VALUE,
  instructionalSummary: '用定义、行为表现、选项差异和方向箭头说明诚实守信。',
};

const validCoursewareVisualExplanation = {
  sourceType: 'courseware-crop',
  conceptBindings: [
    {
      concept: '诚实守信',
      teachingPurpose: '用职业标准原页标注职业道德的知识边界。',
      visualElement: '页内职业道德条目与高亮标注框。',
    },
  ],
  retrievalDecision: {
    searched: true,
    candidates: [
      {
        sourceUrl: 'https://www.mohrss.gov.cn/example.pdf',
        decision: 'selected',
        reason: '官方课件原页包含可直接标注的定义和知识范围。',
      },
    ],
    rejectionSummary: null,
  },
  coursewareSource: {
    evidenceId: 'q001-evidence-01',
    sourceId: 'mohrss-ai-trainer-standard-2021',
    pageNumber: 7,
    cropSourcePath: 'data/ai-trainer-content/questions/q001/visuals/courseware-page-007.png',
    cropSourceSha256: HASH_VALUE,
  },
  generatedSource: null,
  publishedWebpPath: 'data/raw/images/ai-trainer-q001-teaching.webp',
  publishedWebpSha256: SECOND_HASH_VALUE,
  instructionalSummary: '通过官方课件第 7 页裁剪和标注解释职业道德知识边界。',
};

const validVisualExplanation = validGeneratedBoardVisualExplanation;

const validExplanation = {
  examPoint: '职业道德中诚实守信的内涵与行为表现',
  reasoningSteps: [
    '识别题干中的言行一致和身体力行。',
    '把行为特征映射到诚实守信，而不是奉献或团队协作。',
  ],
  terminology: [
    {
      term: '诚实守信',
      definition: '如实表达并履行承诺的职业道德要求。',
      mechanism: '通过言行一致、兑现承诺建立稳定信任。',
      boundary: '强调真实与履约，不等同于无条件奉献或团队协同。',
      relatedConcepts: ['职业道德', '契约意识'],
    },
  ],
  optionAnalyses: [
    {
      optionKey: 'A',
      conclusion: 'incorrect',
      reason: '乐于奉献强调投入和付出，不以言行一致为核心判据。',
    },
    {
      optionKey: 'B',
      conclusion: 'correct',
      reason: '言行一致和身体力行直接体现真实表达与履行承诺。',
    },
  ],
  relatedKnowledgePoints: ['职业守则', '职业伦理'],
  commonPitfalls: ['把积极品质都视为同义概念，忽略题干中的判别词。'],
  memoryAid: '诚实看真实，守信看履约，言行一致同时命中两点。',
};

const validAnalysis = {
  schemaVersion: 1,
  questionNumber: 1,
  inputContentHash: HASH_VALUE,
  authorAgent: 'author:agent-alpha',
  classification: validClassification,
  answerDecision: {
    originalAnswer: 'B',
    proposedAnswer: 'B',
    gradingAnswer: 'B',
    status: 'confirmed',
    reason: '题干的言行一致与履行规范直接对应诚实守信。',
    correction: {
      required: false,
      originalAnswer: 'B',
      newAnswer: 'B',
      reason: null,
      evidenceIds: [],
    },
  },
  explanation: validExplanation,
  evidence: [validEvidence],
  visualExplanation: validVisualExplanation,
  createdAt: '2026-07-13T10:00:00.000+08:00',
};

const validIndependentAnswer = {
  schemaVersion: 1,
  questionNumber: 1,
  inputContentHash: HASH_VALUE,
  reviewerAgent: 'reviewer:agent-bravo',
  reviewStage: 'blind-independent-answer',
  independentAnswer: 'B',
  confidence: 'high',
  rationale: '言行一致和履行规范对应诚实守信。',
  uncertaintyReasons: [],
  blindReviewDeclaration: {
    authorAnalysisRead: false,
    authorIdentityKnown: false,
    allowedInputs: ['question', 'questionType', 'options'],
  },
  createdAt: '2026-07-13T10:10:00.000+08:00',
};

function createPassedQualityGates() {
  return Object.fromEntries(EXPECTED_GATE_IDS.map((gateId) => [
    gateId,
    {
      passed: true,
      notes: `已核对 ${gateId}。`,
    },
  ]));
}

const validReview = {
  schemaVersion: 1,
  questionNumber: 1,
  inputContentHash: HASH_VALUE,
  authorAgent: 'author:agent-alpha',
  reviewerAgent: 'reviewer:agent-bravo',
  reviewedContentHash: SECOND_HASH_VALUE,
  independentAnswerDocumentHash: HASH_VALUE,
  independentAnswer: 'B',
  authorProposedAnswer: 'B',
  answerComparison: 'agrees',
  qualityGates: createPassedQualityGates(),
  findings: [],
  verdict: {
    status: 'approved',
    gradingAnswer: 'B',
    reason: '独立作答与作者结论一致，证据、选项和教学图门禁均通过。',
    requiredActions: [],
  },
  reviewedAt: '2026-07-13T10:20:00.000+08:00',
};

const validAdjudication = {
  schemaVersion: 1,
  questionNumber: 1,
  inputContentHash: HASH_VALUE,
  authorAgent: 'author:agent-alpha',
  reviewerAgent: 'reviewer:agent-bravo',
  adjudicatorAgent: 'adjudicator:agent-charlie',
  analysisContentHash: HASH_VALUE,
  reviewContentHash: SECOND_HASH_VALUE,
  issueSummary: '复核者对题干是否具有唯一答案提出疑问。',
  competingAnswers: [
    {
      role: 'author',
      answer: 'B',
      rationale: '言行一致对应诚实守信。',
    },
    {
      role: 'reviewer',
      answer: 'B',
      rationale: '独立判断同样选择诚实守信。',
    },
  ],
  decision: {
    status: 'approved',
    originalAnswer: 'B',
    finalAnswer: 'B',
    gradingAnswer: 'B',
    correction: {
      required: false,
      originalAnswer: 'B',
      newAnswer: 'B',
      reason: null,
      evidenceIds: [],
    },
    rationale: '权威标准和题干判别词共同支持 B，答案具有唯一性。',
  },
  adjudicationGates: {
    agentIdentitySeparated: true,
    evidenceSufficient: true,
    questionHasUniqueAnswer: true,
    correctionAuditComplete: true,
  },
  resolvedAt: '2026-07-13T10:30:00.000+08:00',
};

const validContent = {
  schemaVersion: 1,
  questionNumber: 1,
  inputContentHash: HASH_VALUE,
  authorAgent: 'author:agent-alpha',
  reviewerAgent: 'reviewer:agent-bravo',
  adjudicatorAgent: null,
  status: 'approved',
  originalAnswer: 'B',
  authorAnswer: 'B',
  reviewerAnswer: 'B',
  finalAnswer: 'B',
  gradingAnswer: 'B',
  correction: {
    required: false,
    originalAnswer: 'B',
    newAnswer: 'B',
    reason: null,
    evidenceIds: [],
  },
  classification: validClassification,
  explanation: validExplanation,
  evidence: [validEvidence],
  visualExplanation: validVisualExplanation,
  qualityGates: createPassedQualityGates(),
  provenance: {
    analysisContentHash: HASH_VALUE,
    independentAnswerContentHash: SECOND_HASH_VALUE,
    reviewContentHash: HASH_VALUE,
    reviewedContentHash: SECOND_HASH_VALUE,
    adjudicationContentHash: null,
  },
  resolvedAt: '2026-07-13T10:40:00.000+08:00',
};

test('defines five strict versioned schemas with stable ids', async () => {
  const schemaRegistry = await loadSchemaRegistry();
  assert.equal(schemaRegistry.size, 5);
  for (const [schemaName, schema] of schemaRegistry) {
    assert.equal(schema.$schema, 'https://json-schema.org/draft/2020-12/schema');
    assert.equal(schema.$id, EXPECTED_SCHEMA_IDS.get(schemaName));
    assert.equal(schema.type, 'object');
    assert.equal(schema.additionalProperties, false);
    assert.ok(schema.required.includes('schemaVersion'));
    assert.equal(schema.properties.schemaVersion.const, 1);
  }

  const analysisSchema = schemaRegistry.get('analysis');
  const reviewSchema = schemaRegistry.get('review');
  const adjudicationSchema = schemaRegistry.get('adjudication');
  const contentSchema = schemaRegistry.get('content');
  assert.equal(analysisSchema['x-answerDecisionConsistency'], undefined);
  assert.equal(adjudicationSchema['x-adjudicationDecisionConsistency'], undefined);
  assert.equal(contentSchema['x-finalAnswerConsistency'], undefined);
  for (const conditionalSchema of [
    analysisSchema.$defs.answerDecision.allOf[0],
    analysisSchema.$defs.correctionAudit.allOf[0],
    reviewSchema.allOf[0],
    adjudicationSchema.$defs.decision.allOf[0],
    adjudicationSchema.$defs.correctionAudit.allOf[0],
    contentSchema.allOf[0],
    contentSchema.$defs.correctionAudit.allOf[0],
    analysisSchema.$defs.visualExplanation.allOf[0],
  ]) {
    assert.ok(conditionalSchema.if, 'conditional schema must define if');
    assert.ok(conditionalSchema.then, 'conditional schema must define then');
    assert.ok(conditionalSchema.else, 'conditional schema must define else');
  }
});

test('accepts a valid minimal document for every workflow stage', async () => {
  const schemaRegistry = await loadSchemaRegistry();
  const documentsBySchemaName = new Map([
    ['analysis', validAnalysis],
    ['reviewer-independent-answer', validIndependentAnswer],
    ['review', validReview],
    ['adjudication', validAdjudication],
    ['content', validContent],
  ]);
  for (const [schemaName, document] of documentsBySchemaName) {
    assert.deepEqual(validateDocument(schemaName, document, schemaRegistry), [], schemaName);
  }
});

test('rejects terminology without all four explanatory dimensions or related concepts', async () => {
  const schemaRegistry = await loadSchemaRegistry();
  for (const missingField of ['definition', 'mechanism', 'boundary', 'relatedConcepts']) {
    const invalidAnalysis = clone(validAnalysis);
    delete invalidAnalysis.explanation.terminology[0][missingField];
    const issues = validateDocument('analysis', invalidAnalysis, schemaRegistry);
    assert.ok(issues.some((issue) => issue.includes(missingField)), `${missingField}: ${issues.join('\n')}`);
  }
});

test('rejects option analysis without a key, conclusion, or reason', async () => {
  const schemaRegistry = await loadSchemaRegistry();
  for (const missingField of ['optionKey', 'conclusion', 'reason']) {
    const invalidAnalysis = clone(validAnalysis);
    delete invalidAnalysis.explanation.optionAnalyses[0][missingField];
    const issues = validateDocument('analysis', invalidAnalysis, schemaRegistry);
    assert.ok(issues.some((issue) => issue.includes(missingField)), `${missingField}: ${issues.join('\n')}`);
  }
});

test('rejects the same agent acting as author and reviewer or adjudicator', async () => {
  const schemaRegistry = await loadSchemaRegistry();
  const invalidReview = clone(validReview);
  invalidReview.reviewerAgent = invalidReview.authorAgent;
  assert.ok(validateDocument('review', invalidReview, schemaRegistry).some((issue) => issue.includes('distinct agents')));

  const invalidAdjudication = clone(validAdjudication);
  invalidAdjudication.adjudicatorAgent = invalidAdjudication.reviewerAgent;
  assert.ok(validateDocument('adjudication', invalidAdjudication, schemaRegistry).some((issue) => issue.includes('distinct agents')));
});

test('rejects unsafe evidence URLs and absolute or traversing local paths', async () => {
  const schemaRegistry = await loadSchemaRegistry();
  for (const unsafeSourceUrl of ['file:///etc/passwd', 'javascript:alert(1)', 'http://example.com/source.pdf']) {
    const invalidAnalysis = clone(validAnalysis);
    invalidAnalysis.evidence[0].sourceUrl = unsafeSourceUrl;
    const issues = validateDocument('analysis', invalidAnalysis, schemaRegistry);
    assert.ok(issues.some((issue) => issue.includes('sourceUrl')), `${unsafeSourceUrl}: ${issues.join('\n')}`);
  }
  for (const unsafeLocalPath of ['Z:\\private\\source.pdf', '/etc/passwd', '../outside.pdf']) {
    const invalidAnalysis = clone(validAnalysis);
    invalidAnalysis.evidence[0].sourceArtifactSha256 = HASH_VALUE;
    invalidAnalysis.evidence[0].localRelativePath = unsafeLocalPath;
    const issues = validateDocument('analysis', invalidAnalysis, schemaRegistry);
    assert.ok(issues.some((issue) => issue.includes('localRelativePath') || issue.includes('oneOf')), `${unsafeLocalPath}: ${issues.join('\n')}`);
  }
});

test('evidence declares a machine-readable use without accepting arbitrary purposes', async () => {
  const schemaRegistry = await loadSchemaRegistry();
  const answerFactAnalysis = clone(validAnalysis);
  answerFactAnalysis.evidence[0].evidenceUse = 'answer-fact';
  assert.deepEqual(validateDocument('analysis', answerFactAnalysis, schemaRegistry), []);

  const provenanceAnalysis = clone(validAnalysis);
  provenanceAnalysis.evidence[0].evidenceUse = 'question-provenance';
  assert.deepEqual(validateDocument('analysis', provenanceAnalysis, schemaRegistry), []);

  const invalidUseAnalysis = clone(validAnalysis);
  invalidUseAnalysis.evidence[0].evidenceUse = 'marketing-claim';
  assert.notDeepEqual(validateDocument('analysis', invalidUseAnalysis, schemaRegistry), []);
});

test('enforces confirmed, corrected, and ambiguous author answer states', async () => {
  const schemaRegistry = await loadSchemaRegistry();

  const correctedAnalysis = clone(validAnalysis);
  correctedAnalysis.answerDecision = {
    originalAnswer: 'B',
    proposedAnswer: 'A',
    gradingAnswer: 'A',
    status: 'corrected',
    reason: '权威证据支持 A。',
    correction: {
      required: true,
      originalAnswer: 'B',
      newAnswer: 'A',
      reason: '原答案与权威定义冲突。',
      evidenceIds: ['q001-evidence-01'],
    },
  };
  assert.deepEqual(validateDocument('analysis', correctedAnalysis, schemaRegistry), []);

  const ambiguousAnalysis = clone(validAnalysis);
  ambiguousAnalysis.answerDecision = {
    originalAnswer: 'B',
    proposedAnswer: null,
    gradingAnswer: null,
    status: 'ambiguous',
    reason: '题干缺少形成唯一答案的条件。',
    correction: {
      required: false,
      originalAnswer: 'B',
      newAnswer: null,
      reason: null,
      evidenceIds: [],
    },
  };
  assert.deepEqual(validateDocument('analysis', ambiguousAnalysis, schemaRegistry), []);

  const invalidConfirmed = clone(validAnalysis);
  invalidConfirmed.answerDecision.proposedAnswer = 'A';
  assert.ok(validateDocument('analysis', invalidConfirmed, schemaRegistry).some((issue) => issue.includes('confirmed')));

  const invalidConfirmedCorrection = clone(validAnalysis);
  invalidConfirmedCorrection.answerDecision.correction = correctedAnalysis.answerDecision.correction;
  assert.notDeepEqual(validateDocument('analysis', invalidConfirmedCorrection, schemaRegistry), []);

  const invalidCorrected = clone(correctedAnalysis);
  invalidCorrected.answerDecision.proposedAnswer = 'B';
  invalidCorrected.answerDecision.gradingAnswer = 'B';
  invalidCorrected.answerDecision.correction.newAnswer = 'B';
  assert.ok(validateDocument('analysis', invalidCorrected, schemaRegistry).some((issue) => issue.includes('corrected')));

  const invalidCorrectedAudit = clone(correctedAnalysis);
  invalidCorrectedAudit.answerDecision.correction.required = false;
  invalidCorrectedAudit.answerDecision.correction.reason = null;
  invalidCorrectedAudit.answerDecision.correction.evidenceIds = [];
  assert.notDeepEqual(validateDocument('analysis', invalidCorrectedAudit, schemaRegistry), []);

  const invalidAmbiguous = clone(ambiguousAnalysis);
  invalidAmbiguous.answerDecision.proposedAnswer = 'B';
  assert.ok(validateDocument('analysis', invalidAmbiguous, schemaRegistry).some((issue) => issue.includes('ambiguous')));

  const disguisedAmbiguousCorrection = clone(ambiguousAnalysis);
  disguisedAmbiguousCorrection.answerDecision.correction = correctedAnalysis.answerDecision.correction;
  assert.notDeepEqual(validateDocument('analysis', disguisedAmbiguousCorrection, schemaRegistry), []);
});

test('prevents reviewers from silently approving a changed answer', async () => {
  const schemaRegistry = await loadSchemaRegistry();
  const silentlyChangedReview = clone(validReview);
  silentlyChangedReview.verdict.gradingAnswer = 'A';
  assert.ok(validateDocument('review', silentlyChangedReview, schemaRegistry).some((issue) => issue.includes('silently change')));
});

test('enforces adjudication correction audits for every resolved answer state', async () => {
  const schemaRegistry = await loadSchemaRegistry();

  const approvedCorrection = clone(validAdjudication);
  approvedCorrection.decision.finalAnswer = 'A';
  approvedCorrection.decision.gradingAnswer = 'A';
  approvedCorrection.decision.correction = {
    required: true,
    originalAnswer: 'B',
    newAnswer: 'A',
    reason: '原答案与权威证据冲突。',
    evidenceIds: ['q001-evidence-01'],
  };
  assert.deepEqual(validateDocument('adjudication', approvedCorrection, schemaRegistry), []);

  const correctedAdjudication = clone(approvedCorrection);
  correctedAdjudication.decision.status = 'corrected';
  assert.deepEqual(validateDocument('adjudication', correctedAdjudication, schemaRegistry), []);

  const ambiguousAdjudication = clone(validAdjudication);
  ambiguousAdjudication.decision.status = 'ambiguous';
  ambiguousAdjudication.decision.finalAnswer = null;
  ambiguousAdjudication.decision.gradingAnswer = null;
  ambiguousAdjudication.decision.correction.newAnswer = null;
  ambiguousAdjudication.adjudicationGates.questionHasUniqueAnswer = false;
  assert.deepEqual(validateDocument('adjudication', ambiguousAdjudication, schemaRegistry), []);

  const silentAdjudicationCorrection = clone(approvedCorrection);
  silentAdjudicationCorrection.decision.correction = clone(validAdjudication.decision.correction);
  silentAdjudicationCorrection.decision.correction.newAnswer = 'A';
  assert.notDeepEqual(validateDocument('adjudication', silentAdjudicationCorrection, schemaRegistry), []);

  const falseAdjudicationCorrection = clone(validAdjudication);
  falseAdjudicationCorrection.decision.correction = clone(approvedCorrection.decision.correction);
  falseAdjudicationCorrection.decision.correction.newAnswer = 'B';
  assert.notDeepEqual(validateDocument('adjudication', falseAdjudicationCorrection, schemaRegistry), []);

  const invalidAmbiguousAdjudication = clone(ambiguousAdjudication);
  invalidAmbiguousAdjudication.decision.gradingAnswer = 'B';
  assert.notDeepEqual(validateDocument('adjudication', invalidAmbiguousAdjudication, schemaRegistry), []);
});

test('enforces final content correction audits for approved, corrected, and ambiguous states', async () => {
  const schemaRegistry = await loadSchemaRegistry();
  assert.deepEqual(validateDocument('content', validContent, schemaRegistry), []);

  const approvedCorrection = clone(validContent);
  approvedCorrection.finalAnswer = 'A';
  approvedCorrection.gradingAnswer = 'A';
  approvedCorrection.correction = {
    required: true,
    originalAnswer: 'B',
    newAnswer: 'A',
    reason: '原答案与权威定义冲突。',
    evidenceIds: ['q001-evidence-01'],
  };
  assert.deepEqual(validateDocument('content', approvedCorrection, schemaRegistry), []);

  const correctedContent = clone(validContent);
  correctedContent.status = 'corrected';
  correctedContent.finalAnswer = 'A';
  correctedContent.gradingAnswer = 'A';
  correctedContent.correction = {
    required: true,
    originalAnswer: 'B',
    newAnswer: 'A',
    reason: '原答案与权威定义冲突。',
    evidenceIds: ['q001-evidence-01'],
  };
  assert.deepEqual(validateDocument('content', correctedContent, schemaRegistry), []);

  const ambiguousContent = clone(validContent);
  ambiguousContent.status = 'ambiguous';
  ambiguousContent.finalAnswer = null;
  ambiguousContent.gradingAnswer = null;
  ambiguousContent.correction.newAnswer = null;
  assert.deepEqual(validateDocument('content', ambiguousContent, schemaRegistry), []);

  const silentApprovedCorrection = clone(approvedCorrection);
  silentApprovedCorrection.correction = clone(validContent.correction);
  silentApprovedCorrection.correction.newAnswer = 'A';
  assert.notDeepEqual(validateDocument('content', silentApprovedCorrection, schemaRegistry), []);

  const falseApprovedCorrection = clone(validContent);
  falseApprovedCorrection.correction = clone(approvedCorrection.correction);
  falseApprovedCorrection.correction.newAnswer = 'B';
  assert.notDeepEqual(validateDocument('content', falseApprovedCorrection, schemaRegistry), []);

  const invalidCorrectedContent = clone(correctedContent);
  invalidCorrectedContent.correction.reason = null;
  assert.notDeepEqual(validateDocument('content', invalidCorrectedContent, schemaRegistry), []);

  const invalidAmbiguousContent = clone(ambiguousContent);
  invalidAmbiguousContent.gradingAnswer = 'B';
  assert.notDeepEqual(validateDocument('content', invalidAmbiguousContent, schemaRegistry), []);
});

test('distinguishes pure courseware, generated boards, and generated hybrids', async () => {
  const schemaRegistry = await loadSchemaRegistry();

  const coursewareAnalysis = clone(validAnalysis);
  coursewareAnalysis.visualExplanation = clone(validCoursewareVisualExplanation);
  assert.deepEqual(validateDocument('analysis', coursewareAnalysis, schemaRegistry), []);

  const officialDiagramAnalysis = clone(coursewareAnalysis);
  officialDiagramAnalysis.visualExplanation.sourceType = 'official-diagram';
  assert.deepEqual(validateDocument('analysis', officialDiagramAnalysis, schemaRegistry), []);

  const hybridAnalysis = clone(validAnalysis);
  hybridAnalysis.visualExplanation = {
    ...clone(validGeneratedBoardVisualExplanation),
    sourceType: 'hybrid',
    coursewareSource: clone(validCoursewareVisualExplanation.coursewareSource),
  };
  assert.deepEqual(validateDocument('analysis', hybridAnalysis, schemaRegistry), []);

  const fakePromptCourseware = clone(coursewareAnalysis);
  fakePromptCourseware.visualExplanation.generatedSource = clone(validGeneratedBoardVisualExplanation.generatedSource);
  assert.notDeepEqual(validateDocument('analysis', fakePromptCourseware, schemaRegistry), []);

  for (const missingField of ['sourceId', 'pageNumber', 'cropSourcePath', 'cropSourceSha256']) {
    const invalidCourseware = clone(coursewareAnalysis);
    delete invalidCourseware.visualExplanation.coursewareSource[missingField];
    assert.ok(validateDocument('analysis', invalidCourseware, schemaRegistry).some((issue) => issue.includes(missingField)));
  }

  const missingHybridGenerationAudit = clone(hybridAnalysis);
  missingHybridGenerationAudit.visualExplanation.generatedSource = null;
  assert.notDeepEqual(validateDocument('analysis', missingHybridGenerationAudit, schemaRegistry), []);

  const weakGeneratedBoard = clone(validAnalysis);
  weakGeneratedBoard.visualExplanation.generatedSource.requiredStructures = ['flow', 'arrows'];
  assert.notDeepEqual(validateDocument('analysis', weakGeneratedBoard, schemaRegistry), []);

  const nonPngGeneratedSource = clone(validAnalysis);
  nonPngGeneratedSource.visualExplanation.generatedSource.sourceAssetPath = 'data/ai-trainer-content/questions/q001/visuals/teaching-source.jpg';
  assert.notDeepEqual(validateDocument('analysis', nonPngGeneratedSource, schemaRegistry), []);
});

test('defines the exact fixed fifteen-question pilot', async () => {
  const pilotQuestionNumbers = await readJson('pilot-question-numbers.json');
  assert.deepEqual(pilotQuestionNumbers, {
    schemaVersion: 1,
    questionNumbers: EXPECTED_PILOT_QUESTION_NUMBERS,
  });
});

test('catalogs verifiable official sources without inventing question-bank provenance', async () => {
  const sourceCatalog = await readJson('source-catalog.json');
  assert.equal(sourceCatalog.schemaVersion, 1);
  assert.equal(sourceCatalog.additionalProperties, undefined);
  assert.ok(Array.isArray(sourceCatalog.sources));
  const sourceIds = sourceCatalog.sources.map((source) => source.sourceId);
  assert.equal(new Set(sourceIds).size, sourceIds.length);
  assert.ok(sourceIds.every((sourceId) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(sourceId)));
  for (const source of sourceCatalog.sources) {
    assert.match(source.landingPageUrl, /^https:\/\//u);
    if (source.artifactUrl !== null) {
      assert.match(source.artifactUrl, /^https:\/\//u);
    }
    if (source.artifactSha256 !== null) {
      assert.match(source.artifactSha256, /^sha256:[a-f0-9]{64}$/u);
      assert.equal(
        Number.isNaN(Date.parse(source.retrievedAt)),
        false,
        `${source.sourceId}: artifact retrieval must include a valid date-time`,
      );
    }
    if (source.localRelativePath !== null) {
      assert.match(
        source.localRelativePath,
        /^data\/ai-trainer-content\/questions\/q\d{3}\/evidence\/[a-zA-Z0-9][a-zA-Z0-9._-]*$/u,
      );
    }
    assert.ok(source.authorizationOrUseBoundary.length >= 20);
    assert.ok(source.verification.reason.length >= 10);
    assert.ok(Array.isArray(source.allowedEvidenceUses));
    assert.equal(new Set(source.allowedEvidenceUses).size, source.allowedEvidenceUses.length);
    assert.ok(source.allowedEvidenceUses.every((evidenceUse) => ALLOWED_EVIDENCE_USES.has(evidenceUse)));
    if (source.status !== 'available') {
      assert.ok(!source.allowedEvidenceUses.includes('answer-fact'));
    }
  }
  const nestedCatalogValues = [sourceCatalog];
  while (nestedCatalogValues.length > 0) {
    const catalogValue = nestedCatalogValues.pop();
    if (typeof catalogValue === 'string') {
      assert.doesNotMatch(catalogValue, /^(?:[A-Za-z]:[\\/]|\/(?!\/))/u);
      continue;
    }
    if (catalogValue !== null && typeof catalogValue === 'object') {
      nestedCatalogValues.push(...Object.values(catalogValue));
    }
  }

  const originalQuestionSource = sourceCatalog.sources.find((source) => source.sourceId === 'shenzhen-2026-theory-question-bank-500');
  assert.equal(originalQuestionSource?.status, 'unverified');
  assert.equal(originalQuestionSource?.artifactUrl, null);
  assert.equal(originalQuestionSource?.artifactSha256, null);
  assert.deepEqual(originalQuestionSource?.allowedEvidenceUses, ['question-provenance']);
  assert.match(originalQuestionSource?.verification.reason ?? '', /未取得.*原始.*题库/u);

  const nationalStandard = sourceCatalog.sources.find((source) => source.sourceId === 'mohrss-ai-trainer-standard-2021');
  assert.equal(nationalStandard?.publisher, '中华人民共和国人力资源和社会保障部、中华人民共和国工业和信息化部');
  assert.equal(nationalStandard?.status, 'available');
  assert.match(nationalStandard?.artifactSha256 ?? '', /^sha256:[a-f0-9]{64}$/u);

  const trainingPackage = sourceCatalog.sources.find((source) => source.sourceId === 'guangdong-ai-trainer-training-package');
  assert.equal(trainingPackage?.status, 'available');
  assert.equal(trainingPackage?.artifactSha256, 'sha256:bd965b6a5b5c2b0b333374b652682a39a475e774069c6d0d59de20d230f17768');

  const mohrssOpenCourse = sourceCatalog.sources.find((source) => source.sourceId === 'mohrss-ai-trainer-open-course-167');
  assert.equal(mohrssOpenCourse?.title, '人工智能训练师');
  assert.equal(mohrssOpenCourse?.landingPageUrl, 'https://xzy.mohrss.gov.cn/lesson/167');
  assert.equal(mohrssOpenCourse?.verification.httpStatus, 200);
  assert.equal(mohrssOpenCourse?.verification.verifiedTitle, '人工智能训练师');
  assert.equal(mohrssOpenCourse?.artifactUrl, null);
  assert.equal(mohrssOpenCourse?.artifactSha256, null);
  assert.equal(mohrssOpenCourse?.localRelativePath, null);
  assert.deepEqual(mohrssOpenCourse?.allowedEvidenceUses, ['curriculum-scope']);

  const shenzhenTechnicalFile = sourceCatalog.sources.find((source) => source.sourceId === 'shenzhen-2026-ai-trainer-technical-file');
  assert.equal(shenzhenTechnicalFile?.status, 'available');
  assert.equal(shenzhenTechnicalFile?.artifactUrl, 'https://hrss.sz.gov.cn/attachment/1/1725/1725162/12861257.docx');
  assert.equal(shenzhenTechnicalFile?.artifactSha256, 'sha256:bfb00f8324846988bb80fa74bcd9a34f0734d37ee8ef814bc404c860df64791d');
  assert.ok(!shenzhenTechnicalFile?.allowedEvidenceUses.includes('answer-fact'));

  for (const answerFactSourceId of [
    'mohrss-ai-trainer-standard-2021',
    'mof-accounting-ethics-syllabus-2014',
    'chinajob-university-career-adaptation-courseware-2020',
    'intel-sdm-volume-1-2025',
    'amd-software-optimization-guide-40546',
    'mit-15-097-naive-bayes-lecture-2012',
    'neurips-ng-jordan-discriminative-generative-2001',
    'scikit-learn-naive-bayes-user-guide',
    'stanford-cs229-generative-learning-notes',
  ]) {
    const answerFactSource = sourceCatalog.sources.find((source) => source.sourceId === answerFactSourceId);
    assert.equal(answerFactSource?.status, 'available');
    assert.ok(answerFactSource?.allowedEvidenceUses.includes('answer-fact'), answerFactSourceId);
  }
});

test('prompts enforce one-question agents, blind two-stage review, evidence priority, and non-decorative board diagrams', async () => {
  const promptFileNames = [
    'author.md',
    'reviewer-independent-answer.md',
    'reviewer.md',
    'adjudicator.md',
  ];
  const promptContents = await Promise.all(promptFileNames.map((promptFileName) => readFile(new URL(promptFileName, PROMPT_ROOT), 'utf8')));
  for (const promptContent of promptContents) {
    assert.match(promptContent, /一次只处理一道题/u);
    assert.match(promptContent, /纯文本.*结构化/u);
    assert.doesNotMatch(promptContent, /允许.*HTML/iu);
  }
  const authorPrompt = promptContents[0];
  assert.match(authorPrompt, /原始题源.*本地.*课件.*国家职业技能标准.*官方.*技术文件.*生图/su);
  assert.match(authorPrompt, /生图.*不能作为事实证据/su);
  assert.match(authorPrompt, /流程.*结构.*层级.*对比.*箭头/su);
  assert.match(authorPrompt, /禁止.*纯文字海报/su);
  assert.match(authorPrompt, /原答案.*新答案.*修正原因.*依据/su);
  assert.match(authorPrompt, /requiredStructures.*arrows.*至少.*两种非箭头/su);
  assert.match(authorPrompt, /\[flow, arrows\].*不合格/su);
  assert.match(authorPrompt, /课件图.*不得.*伪造提示词/su);
  assert.match(authorPrompt, /generated-board.*PNG/su);
  assert.match(authorPrompt, /confirmed.*correction\.required=false/su);
  assert.match(authorPrompt, /corrected.*correction\.required=true/su);

  const independentAnswerPrompt = promptContents[1];
  assert.match(independentAnswerPrompt, /不得读取.*analysis/u);
  assert.match(independentAnswerPrompt, /不得读取.*作者/u);
  assert.match(independentAnswerPrompt, /ai-trainer:blind-input/u);
  assert.match(independentAnswerPrompt, /ai-trainer:seal-blind/u);
  assert.match(independentAnswerPrompt, /不得直接读取.*raw.*input\.json/su);

  const reviewerPrompt = promptContents[2];
  assert.match(reviewerPrompt, /第一阶段.*盲审.*第二阶段/su);
  assert.match(reviewerPrompt, /不能复核自己/u);
  assert.match(reviewerPrompt, /reviewedContentHash/u);
  assert.match(reviewerPrompt, /approved.*禁止.*静默改答案/su);

  const adjudicatorPrompt = promptContents[3];
  assert.match(adjudicatorPrompt, /作者、复核者和裁决者.*不同/u);
  assert.match(adjudicatorPrompt, /疑义.*不得计分/su);
  assert.match(adjudicatorPrompt, /approved.*correction\.required=true/su);
});

test('README documents the auditable state machine, hashes, privacy, assets, and compile gates', async () => {
  const readme = await readFile(new URL('README.md', CONTENT_ROOT), 'utf8');
  for (const requiredText of [
    'prepared → authored → blind-answered → reviewed → adjudicated → compiled',
    'inputContentHash',
    'reviewedContentHash',
    '每道题使用不同代理',
    'gradingAnswer=null',
    'data/ai-trainer-content/questions/qNNN/evidence/',
    'data/raw/images/ai-trainer-qNNN-teaching.webp',
    'official-diagram',
    'courseware-crop',
    'generated-board',
    'hybrid',
    'requiredStructures',
    '[flow, arrows]',
    'approved verdict',
    '隐私与安全',
    '编译门禁',
    'allowedEvidenceUses',
    'answer-fact',
  ]) {
    assert.ok(readme.includes(requiredText), `README missing: ${requiredText}`);
  }
  assert.doesNotMatch(readme, /[A-Za-z]:[\\/]/u);
});

test('package scripts expose only the planned content pipeline commands', async () => {
  const packageJson = JSON.parse(await readFile(new URL('../../package.json', import.meta.url), 'utf8'));
  assert.equal(packageJson.scripts['test:ai-trainer-content'], 'node --test scripts/ai-trainer-content/*.test.mjs');
  assert.equal(packageJson.scripts['ai-trainer:prepare'], 'node scripts/prepare-ai-trainer-content-work.mjs');
  assert.equal(packageJson.scripts['ai-trainer:blind-input'], 'node scripts/print-ai-trainer-blind-input.mjs');
  assert.equal(packageJson.scripts['ai-trainer:seal-blind'], 'node scripts/seal-ai-trainer-blind-answer.mjs');
  assert.equal(packageJson.scripts['ai-trainer:validate'], 'node scripts/validate-ai-trainer-content.mjs');
  assert.equal(packageJson.scripts['ai-trainer:compile'], 'node scripts/compile-ai-trainer-content.mjs');
});
