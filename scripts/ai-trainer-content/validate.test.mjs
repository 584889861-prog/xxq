import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  computeInputContentHash,
  computeReviewedContentHash,
  computeSha256,
} from './hash.mjs';
import {
  validateQuestionCollection,
  validateQuestionContent,
} from './validate.mjs';

const FIXTURE_ROOT = new URL('__fixtures__/', import.meta.url);
const VALID_TEMPLATE_URL = new URL('valid/q001/fixture-template.json', FIXTURE_ROOT);
const SOURCE_CATALOG_URL = new URL('../../data/ai-trainer-content/source-catalog.json', import.meta.url);
const PROJECT_ROOT = fileURLToPath(new URL('../../', import.meta.url));
const INVALID_SCENARIOS = [
  'hash-mismatch',
  'stale-review',
  'same-agent',
  'missing-option',
  'path-traversal',
  'unsafe-url',
  'missing-visual',
  'partial-answer-correction',
  'duplicate-option',
  'unc-path',
  'encoded-traversal',
  'agent-conflict',
];
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z7Y4AAAAASUVORK5CYII=',
  'base64',
);
const TINY_WEBP = Buffer.from(
  'UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEAAUAmJQBOgCHwAP7+4AAAAA==',
  'base64',
);
const PROMPT_TEXT = '板书图：定义框 → 行为表现；A/B/C/D 选项对比；流程与箭头方向清晰。';
const ZERO_HASH = `sha256:${'0'.repeat(64)}`;

function clone(value) {
  return structuredClone(value);
}

function hashBuffer(buffer) {
  return `sha256:${createHash('sha256').update(buffer).digest('hex')}`;
}

function replaceExactTokens(value, tokenValues) {
  if (typeof value === 'string' && Object.hasOwn(tokenValues, value)) {
    return clone(tokenValues[value]);
  }
  if (Array.isArray(value)) {
    return value.map((item) => replaceExactTokens(item, tokenValues));
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, childValue]) => [
      key,
      replaceExactTokens(childValue, tokenValues),
    ]));
  }
  return value;
}

async function writeFixtureAssets(projectRoot) {
  const assetFiles = new Map([
    ['data/ai-trainer-content/questions/q001/evidence/page-007.png', TINY_PNG],
    ['data/ai-trainer-content/questions/q001/visuals/prompt-v1.txt', Buffer.from(PROMPT_TEXT, 'utf8')],
    ['data/ai-trainer-content/questions/q001/visuals/teaching-source.png', TINY_PNG],
    ['data/raw/images/ai-trainer-q001-teaching.webp', TINY_WEBP],
  ]);
  for (const [relativePath, fileBuffer] of assetFiles) {
    const absolutePath = path.join(projectRoot, ...relativePath.split('/'));
    await mkdir(path.dirname(absolutePath), { recursive: true });
    await writeFile(absolutePath, fileBuffer);
  }
}

async function createValidFixture() {
  const [fixtureTemplate, sourceCatalog] = await Promise.all([
    readFile(VALID_TEMPLATE_URL, 'utf8').then(JSON.parse),
    readFile(SOURCE_CATALOG_URL, 'utf8').then(JSON.parse),
  ]);
  const projectRoot = await mkdtemp(path.join(tmpdir(), 'ai-content-valid-'));
  await writeFixtureAssets(projectRoot);

  const inputContentHash = computeInputContentHash(fixtureTemplate.questionInput);
  let fixture = replaceExactTokens(fixtureTemplate, {
    __INPUT_HASH__: inputContentHash,
    __EXCERPT_HASH__: computeSha256(fixtureTemplate.analysisDocument.evidence[0].excerpt),
    __EVIDENCE_ASSET_HASH__: hashBuffer(TINY_PNG),
    __SOURCE_IMAGE_HASH__: hashBuffer(TINY_PNG),
    __PUBLISHED_IMAGE_HASH__: hashBuffer(TINY_WEBP),
  });
  fixture.contentDocument.classification = clone(fixture.analysisDocument.classification);
  fixture.contentDocument.explanation = clone(fixture.analysisDocument.explanation);
  fixture.contentDocument.evidence = clone(fixture.analysisDocument.evidence);
  fixture.contentDocument.visualExplanation = clone(fixture.analysisDocument.visualExplanation);
  fixture.contentDocument.qualityGates = clone(fixture.reviewDocument.qualityGates);

  const analysisContentHash = computeReviewedContentHash(fixture.analysisDocument);
  const independentAnswerContentHash = computeReviewedContentHash(fixture.independentAnswerDocument);
  fixture = replaceExactTokens(fixture, {
    __ANALYSIS_HASH__: analysisContentHash,
    __INDEPENDENT_HASH__: independentAnswerContentHash,
  });
  const reviewContentHash = computeReviewedContentHash(fixture.reviewDocument);
  fixture = replaceExactTokens(fixture, { __REVIEW_HASH__: reviewContentHash });

  return {
    ...fixture,
    projectRoot,
    sourceCatalog,
    requireAssets: true,
  };
}

async function loadScenario(scenarioName) {
  return JSON.parse(await readFile(new URL(`invalid/${scenarioName}/scenario.json`, FIXTURE_ROOT), 'utf8'));
}

async function applyScenario(validationInput, scenarioName) {
  const mutatedInput = clone(validationInput);
  if (scenarioName === 'hash-mismatch') {
    mutatedInput.questionInput.inputContentHash = ZERO_HASH;
  } else if (scenarioName === 'stale-review') {
    mutatedInput.reviewDocument.reviewedContentHash = ZERO_HASH;
  } else if (scenarioName === 'same-agent') {
    const authorAgent = mutatedInput.analysisDocument.authorAgent;
    mutatedInput.independentAnswerDocument.reviewerAgent = authorAgent;
    mutatedInput.reviewDocument.reviewerAgent = authorAgent;
    mutatedInput.contentDocument.reviewerAgent = authorAgent;
  } else if (scenarioName === 'missing-option') {
    mutatedInput.analysisDocument.explanation.optionAnalyses.pop();
  } else if (scenarioName === 'path-traversal') {
    mutatedInput.analysisDocument.evidence[0].localRelativePath = 'data/ai-trainer-content/questions/q001/evidence/../../outside.png';
  } else if (scenarioName === 'unsafe-url') {
    mutatedInput.analysisDocument.evidence[0].sourceUrl = 'http://127.0.0.1/private';
  } else if (scenarioName === 'missing-visual') {
    await rm(path.join(mutatedInput.projectRoot, 'data', 'raw', 'images', 'ai-trainer-q001-teaching.webp'));
  } else if (scenarioName === 'partial-answer-correction') {
    Object.assign(mutatedInput.contentDocument, {
      status: 'corrected',
      finalAnswer: 'A',
      gradingAnswer: 'A',
    });
    Object.assign(mutatedInput.contentDocument.correction, {
      required: true,
      newAnswer: 'A',
      reason: null,
      evidenceIds: [],
    });
  } else if (scenarioName === 'duplicate-option') {
    mutatedInput.analysisDocument.explanation.optionAnalyses[3].optionKey = 'A';
  } else if (scenarioName === 'unc-path') {
    mutatedInput.analysisDocument.evidence[0].localRelativePath = '\\\\server\\share\\q001.png';
  } else if (scenarioName === 'encoded-traversal') {
    mutatedInput.analysisDocument.evidence[0].localRelativePath = 'data/ai-trainer-content/questions/q001/evidence/%2e%2e/outside.png';
  } else if (scenarioName === 'agent-conflict') {
    mutatedInput.contentDocument.adjudicatorAgent = mutatedInput.contentDocument.reviewerAgent;
  } else {
    throw new Error(`Unknown fixture scenario: ${scenarioName}`);
  }
  return mutatedInput;
}

function recomputeWorkflowHashes(validationInput) {
  validationInput.reviewDocument.reviewedContentHash = computeReviewedContentHash(validationInput.analysisDocument);
  validationInput.reviewDocument.independentAnswerDocumentHash = computeReviewedContentHash(validationInput.independentAnswerDocument);
  if (validationInput.adjudicationDocument) {
    validationInput.adjudicationDocument.analysisContentHash = computeReviewedContentHash(validationInput.analysisDocument);
    validationInput.adjudicationDocument.reviewContentHash = computeReviewedContentHash(validationInput.reviewDocument);
  }
  validationInput.contentDocument.provenance = {
    analysisContentHash: computeReviewedContentHash(validationInput.analysisDocument),
    independentAnswerContentHash: computeReviewedContentHash(validationInput.independentAnswerDocument),
    reviewContentHash: computeReviewedContentHash(validationInput.reviewDocument),
    reviewedContentHash: computeReviewedContentHash(validationInput.analysisDocument),
    adjudicationContentHash: validationInput.adjudicationDocument
      ? computeReviewedContentHash(validationInput.adjudicationDocument)
      : null,
  };
}

function makeAdjudication(validationInput, decision) {
  return {
    schemaVersion: 1,
    questionNumber: 1,
    inputContentHash: validationInput.questionInput.inputContentHash,
    authorAgent: validationInput.analysisDocument.authorAgent,
    reviewerAgent: validationInput.reviewDocument.reviewerAgent,
    adjudicatorAgent: 'adjudicator:fixture-charlie',
    analysisContentHash: ZERO_HASH,
    reviewContentHash: ZERO_HASH,
    issueSummary: '原答案、作者答案或独立答案存在差异，需要第三方核验证据。',
    competingAnswers: [
      { role: 'source', answer: validationInput.questionInput.sourceAnswer, rationale: '原题快照答案。' },
      { role: 'author', answer: validationInput.analysisDocument.answerDecision.proposedAnswer, rationale: '作者依据证据给出的答案。' },
      { role: 'reviewer', answer: validationInput.independentAnswerDocument.independentAnswer, rationale: '复核者盲审答案。' },
    ],
    decision,
    adjudicationGates: {
      agentIdentitySeparated: true,
      evidenceSufficient: decision.status !== 'ambiguous',
      questionHasUniqueAnswer: decision.status !== 'ambiguous',
      correctionAuditComplete: true,
    },
    resolvedAt: '2026-07-13T10:25:00.000+08:00',
  };
}

function attachApprovedAdjudication(validationInput) {
  validationInput.adjudicationDocument = makeAdjudication(validationInput, {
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
    rationale: '第三方核对后确认原答案 B。',
  });
  validationInput.contentDocument.adjudicatorAgent = 'adjudicator:fixture-charlie';
  recomputeWorkflowHashes(validationInput);
  return validationInput;
}

function setConsistentAnswer(validationInput, answer) {
  validationInput.questionInput.sourceAnswer = answer;
  validationInput.questionInput.inputContentHash = computeInputContentHash(validationInput.questionInput);
  validationInput.analysisDocument.inputContentHash = validationInput.questionInput.inputContentHash;
  Object.assign(validationInput.analysisDocument.answerDecision, {
    originalAnswer: answer,
    proposedAnswer: answer,
    gradingAnswer: answer,
    status: 'confirmed',
    correction: {
      required: false,
      originalAnswer: answer,
      newAnswer: answer,
      reason: null,
      evidenceIds: [],
    },
  });
  validationInput.independentAnswerDocument.inputContentHash = validationInput.questionInput.inputContentHash;
  validationInput.independentAnswerDocument.independentAnswer = answer;
  Object.assign(validationInput.reviewDocument, {
    inputContentHash: validationInput.questionInput.inputContentHash,
    independentAnswer: answer,
    authorProposedAnswer: answer,
    answerComparison: 'agrees',
    verdict: {
      status: 'approved',
      gradingAnswer: answer,
      reason: '盲审与作者答案一致。',
      requiredActions: [],
    },
  });
  Object.assign(validationInput.contentDocument, {
    inputContentHash: validationInput.questionInput.inputContentHash,
    originalAnswer: answer,
    authorAnswer: answer,
    reviewerAnswer: answer,
    finalAnswer: answer,
    gradingAnswer: answer,
    correction: {
      required: false,
      originalAnswer: answer,
      newAnswer: answer,
      reason: null,
      evidenceIds: [],
    },
  });
  recomputeWorkflowHashes(validationInput);
  return validationInput;
}

async function createSecondQuestionWithSameAssetBytes(firstQuestion) {
  const secondQuestion = clone(firstQuestion);
  secondQuestion.projectRoot = firstQuestion.projectRoot;
  secondQuestion.sourceCatalog = firstQuestion.sourceCatalog;
  secondQuestion.questionInput.questionNumber = 2;
  secondQuestion.analysisDocument.questionNumber = 2;
  secondQuestion.analysisDocument.evidence[0].evidenceId = 'q002-evidence-01';
  secondQuestion.analysisDocument.evidence[0].localRelativePath = 'data/ai-trainer-content/questions/q002/evidence/page-007.png';
  secondQuestion.analysisDocument.visualExplanation.generatedSource.promptRelativePath = 'data/ai-trainer-content/questions/q002/visuals/prompt-v1.txt';
  secondQuestion.analysisDocument.visualExplanation.generatedSource.sourceAssetPath = 'data/ai-trainer-content/questions/q002/visuals/teaching-source.png';
  secondQuestion.analysisDocument.visualExplanation.publishedWebpPath = 'data/raw/images/ai-trainer-q002-teaching.webp';
  const secondQuestionFiles = new Map([
    ['data/ai-trainer-content/questions/q002/evidence/page-007.png', TINY_PNG],
    ['data/ai-trainer-content/questions/q002/visuals/prompt-v1.txt', Buffer.from(PROMPT_TEXT, 'utf8')],
    ['data/ai-trainer-content/questions/q002/visuals/teaching-source.png', TINY_PNG],
    ['data/raw/images/ai-trainer-q002-teaching.webp', TINY_WEBP],
  ]);
  for (const [relativePath, fileBuffer] of secondQuestionFiles) {
    const absolutePath = path.join(secondQuestion.projectRoot, ...relativePath.split('/'));
    await mkdir(path.dirname(absolutePath), { recursive: true });
    await writeFile(absolutePath, fileBuffer);
  }
  return secondQuestion;
}

test('accepts the fully materialized q001 package with real tiny PNG, WebP, prompt, and hashes', async () => {
  const validationInput = await createValidFixture();
  assert.deepEqual(validateQuestionContent({ ...validationInput, stage: 'content' }), []);
});

test('analysis and review stages require only documents that can exist at that stage', async () => {
  const validationInput = await createValidFixture();
  validationInput.reviewDocument.reviewedContentHash = ZERO_HASH;
  assert.deepEqual(validateQuestionContent({
    ...validationInput,
    stage: 'analysis',
    independentAnswerDocument: undefined,
    reviewDocument: undefined,
    contentDocument: undefined,
  }), []);
  validationInput.reviewDocument.reviewedContentHash = computeReviewedContentHash(validationInput.analysisDocument);
  assert.deepEqual(validateQuestionContent({
    ...validationInput,
    stage: 'review',
    contentDocument: undefined,
  }), []);
});

test('evidence and generated-visual business gates validate catalog, excerpt hash, concept binding, and source assets', async () => {
  const invalidInput = await createValidFixture();
  invalidInput.analysisDocument.evidence[0].sourceId = 'unknown-official-source';
  invalidInput.analysisDocument.evidence[0].excerptSha256 = ZERO_HASH;
  invalidInput.analysisDocument.visualExplanation.conceptBindings = [];
  await rm(path.join(
    invalidInput.projectRoot,
    'data',
    'ai-trainer-content',
    'questions',
    'q001',
    'visuals',
    'teaching-source.png',
  ));

  const issues = validateQuestionContent({ ...invalidInput, stage: 'analysis' });
  for (const expectedCode of [
    'UNKNOWN_SOURCE_ID',
    'EXCERPT_HASH_MISMATCH',
    'MISSING_VISUAL_CONCEPT_BINDING',
    'FILE_UNAVAILABLE',
  ]) {
    assert.ok(issues.some((issue) => issue.code === expectedCode), `${expectedCode}: ${JSON.stringify(issues)}`);
  }
});

test('answer-fact evidence requires both an available source and an explicit catalog allowlist', async (testContext) => {
  await testContext.test('rejects the canonical unverified question-bank lead as answer-fact', async () => {
    const invalidInput = await createValidFixture();
    const catalogSource = invalidInput.sourceCatalog.sources.find((source) => (
      source.sourceId === 'shenzhen-2026-theory-question-bank-500'
    ));
    invalidInput.analysisDocument.evidence[0].sourceId = catalogSource.sourceId;
    invalidInput.analysisDocument.evidence[0].sourceUrl = catalogSource.landingPageUrl;
    const issues = validateQuestionContent({ ...invalidInput, stage: 'analysis' });
    assert.ok(
      issues.some((issue) => issue.code === 'SOURCE_NOT_AVAILABLE_FOR_ANSWER_FACT'),
      JSON.stringify(issues),
    );
    assert.ok(
      issues.some((issue) => issue.code === 'SOURCE_EVIDENCE_USE_NOT_ALLOWED'),
      JSON.stringify(issues),
    );
  });

  await testContext.test('rejects an available course landing page without answer-fact in its allowlist', async () => {
    const invalidInput = await createValidFixture();
    const catalogSource = invalidInput.sourceCatalog.sources.find((source) => (
      source.sourceId === 'mohrss-ai-trainer-open-course-167'
    ));
    invalidInput.analysisDocument.evidence[0].sourceId = catalogSource.sourceId;
    invalidInput.analysisDocument.evidence[0].sourceUrl = catalogSource.landingPageUrl;
    const issues = validateQuestionContent({ ...invalidInput, stage: 'analysis' });
    assert.ok(
      issues.some((issue) => issue.code === 'SOURCE_EVIDENCE_USE_NOT_ALLOWED'),
      JSON.stringify(issues),
    );
  });

  await testContext.test('accepts provenance evidence only within its declared catalog use but does not count it as answer-fact', async () => {
    const validationInput = await createValidFixture();
    const provenanceSource = validationInput.sourceCatalog.sources.find((source) => (
      source.sourceId === 'shenzhen-2026-theory-question-bank-500'
    ));
    const provenanceEvidence = {
      ...clone(validationInput.analysisDocument.evidence[0]),
      evidenceId: 'q001-evidence-02',
      sourceId: provenanceSource.sourceId,
      sourceUrl: provenanceSource.landingPageUrl,
      evidenceUse: 'question-provenance',
      excerpt: '官方通知说明题库在报名开始后公布，但当前未取得原始题库文件。',
      sourceArtifactSha256: null,
      localRelativePath: null,
      supportsClaims: ['当前来源仅用于记录题库发布线索。'],
    };
    provenanceEvidence.excerptSha256 = computeSha256(provenanceEvidence.excerpt);
    validationInput.analysisDocument.evidence.push(provenanceEvidence);

    const mixedIssues = validateQuestionContent({ ...validationInput, stage: 'analysis' });
    assert.ok(!mixedIssues.some((issue) => [
      'SOURCE_NOT_AVAILABLE_FOR_ANSWER_FACT',
      'SOURCE_EVIDENCE_USE_NOT_ALLOWED',
      'MISSING_ANSWER_FACT_EVIDENCE',
    ].includes(issue.code)), JSON.stringify(mixedIssues));

    validationInput.analysisDocument.evidence = [provenanceEvidence];
    const provenanceOnlyIssues = validateQuestionContent({ ...validationInput, stage: 'analysis' });
    assert.ok(
      provenanceOnlyIssues.some((issue) => issue.code === 'MISSING_ANSWER_FACT_EVIDENCE'),
      JSON.stringify(provenanceOnlyIssues),
    );
    assert.ok(!provenanceOnlyIssues.some((issue) => [
      'SOURCE_NOT_AVAILABLE_FOR_ANSWER_FACT',
      'SOURCE_EVIDENCE_USE_NOT_ALLOWED',
    ].includes(issue.code)), JSON.stringify(provenanceOnlyIssues));
  });
});

test('canonical answer-fact allowlists accept the authored q001, q039, and q098 packages', async () => {
  const sourceCatalog = JSON.parse(await readFile(SOURCE_CATALOG_URL, 'utf8'));
  for (const questionNumber of [1, 39, 98]) {
    const questionDirectory = `q${String(questionNumber).padStart(3, '0')}`;
    const [questionInput, analysisDocument] = await Promise.all([
      readFile(path.join(PROJECT_ROOT, 'tmp', 'ai-trainer-content-work', questionDirectory, 'input.json'), 'utf8').then(JSON.parse),
      readFile(path.join(PROJECT_ROOT, 'data', 'ai-trainer-content', 'questions', questionDirectory, 'analysis.json'), 'utf8').then(JSON.parse),
    ]);
    const issues = validateQuestionContent({
      stage: 'analysis',
      projectRoot: PROJECT_ROOT,
      questionInput,
      analysisDocument,
      sourceCatalog,
      requireAssets: true,
    });
    assert.deepEqual(issues, [], `${questionDirectory}: ${JSON.stringify(issues)}`);
  }
});

test('every declared invalid fixture produces its stable expected code', async (testContext) => {
  for (const scenarioName of INVALID_SCENARIOS) {
    await testContext.test(scenarioName, async () => {
      const [scenario, validInput] = await Promise.all([
        loadScenario(scenarioName),
        createValidFixture(),
      ]);
      const invalidInput = await applyScenario(validInput, scenarioName);
      const issues = validateQuestionContent({ ...invalidInput, stage: 'content' });
      for (const expectedCode of scenario.expectedCodes) {
        assert.ok(issues.some((issue) => issue.code === expectedCode), `${scenarioName}: ${JSON.stringify(issues)}`);
      }
      assert.ok(issues.every((issue) => issue.questionNumber === 1));
      assert.ok(issues.every((issue) => issue.fileField && !path.isAbsolute(issue.fileField)));
      assert.doesNotMatch(JSON.stringify(issues), /[A-Za-z]:[\\/]|\\\\[^\\]+\\|\/Users\//u);
    });
  }
});

test('review stage detects sealed blind-answer drift and an unadjudicated answer difference', async () => {
  const staleBlindAnswerInput = await createValidFixture();
  staleBlindAnswerInput.reviewDocument.independentAnswerDocumentHash = ZERO_HASH;
  assert.ok(validateQuestionContent({ ...staleBlindAnswerInput, stage: 'review' })
    .some((issue) => issue.code === 'STALE_INDEPENDENT_ANSWER_HASH'));

  const disputedInput = await createValidFixture();
  disputedInput.independentAnswerDocument.independentAnswer = 'A';
  disputedInput.reviewDocument.independentAnswer = 'A';
  disputedInput.reviewDocument.answerComparison = 'disagrees';
  disputedInput.reviewDocument.verdict = {
    status: 'needs-adjudication',
    gradingAnswer: null,
    reason: '独立答案与作者答案不同，需要裁决。',
    requiredActions: ['交给第三方裁决。'],
  };
  recomputeWorkflowHashes(disputedInput);
  assert.ok(validateQuestionContent({ ...disputedInput, stage: 'review' })
    .some((issue) => issue.code === 'NEEDS_ADJUDICATION'));
});

test('production semantics reject the four answer-state violations ignored by ordinary schema validators', async () => {
  const inconsistentAuthorInput = await createValidFixture();
  inconsistentAuthorInput.analysisDocument.answerDecision.proposedAnswer = 'A';
  inconsistentAuthorInput.analysisDocument.answerDecision.gradingAnswer = 'A';
  assert.ok(validateQuestionContent({ ...inconsistentAuthorInput, stage: 'analysis' })
    .some((issue) => issue.code === 'ANSWER_DECISION_INCONSISTENT'));

  const silentReviewInput = await createValidFixture();
  silentReviewInput.independentAnswerDocument.independentAnswer = 'A';
  Object.assign(silentReviewInput.reviewDocument, {
    independentAnswer: 'A',
    answerComparison: 'disagrees',
    verdict: {
      status: 'approved',
      gradingAnswer: 'A',
      reason: '错误地批准不同答案。',
      requiredActions: [],
    },
  });
  recomputeWorkflowHashes(silentReviewInput);
  assert.ok(validateQuestionContent({ ...silentReviewInput, stage: 'review' })
    .some((issue) => issue.code === 'SILENT_REVIEW_ANSWER_CHANGE'));

  const unauditedCorrectionInput = await createValidFixture();
  unauditedCorrectionInput.analysisDocument.answerDecision = {
    originalAnswer: 'B',
    proposedAnswer: 'A',
    gradingAnswer: 'A',
    status: 'corrected',
    reason: '作者提出修正。',
    correction: {
      required: true,
      originalAnswer: 'B',
      newAnswer: 'A',
      reason: '证据支持 A。',
      evidenceIds: ['q001-evidence-01'],
    },
  };
  unauditedCorrectionInput.independentAnswerDocument.independentAnswer = 'A';
  Object.assign(unauditedCorrectionInput.reviewDocument, {
    independentAnswer: 'A',
    authorProposedAnswer: 'A',
    answerComparison: 'agrees',
    verdict: {
      status: 'needs-adjudication',
      gradingAnswer: null,
      reason: '原答案发生变化，交第三方裁决。',
      requiredActions: ['第三方裁决。'],
    },
  });
  unauditedCorrectionInput.adjudicationDocument = makeAdjudication(unauditedCorrectionInput, {
    status: 'approved',
    originalAnswer: 'B',
    finalAnswer: 'A',
    gradingAnswer: 'A',
    correction: {
      required: false,
      originalAnswer: 'B',
      newAnswer: 'B',
      reason: null,
      evidenceIds: [],
    },
    rationale: '错误地在未留纠错审计时批准新答案。',
  });
  Object.assign(unauditedCorrectionInput.contentDocument, {
    adjudicatorAgent: 'adjudicator:fixture-charlie',
    status: 'approved',
    authorAnswer: 'A',
    reviewerAnswer: 'A',
    finalAnswer: 'A',
    gradingAnswer: 'A',
    correction: {
      required: false,
      originalAnswer: 'B',
      newAnswer: 'B',
      reason: null,
      evidenceIds: [],
    },
  });
  recomputeWorkflowHashes(unauditedCorrectionInput);
  const unauditedIssues = validateQuestionContent({ ...unauditedCorrectionInput, stage: 'content' });
  assert.ok(unauditedIssues.some((issue) => (
    issue.code === 'CORRECTION_AUDIT_REQUIRED'
      && issue.fileField === 'adjudicationDocument.decision.correction'
  )));
  assert.ok(unauditedIssues.some((issue) => (
    issue.code === 'CORRECTION_AUDIT_REQUIRED'
      && issue.fileField === 'contentDocument.correction'
  )));
});

test('accepts a fully adjudicated correction and rejects any unsynchronized compiled answer representation', async () => {
  const correctedInput = await createValidFixture();
  correctedInput.analysisDocument.answerDecision = {
    originalAnswer: 'B',
    proposedAnswer: 'A',
    gradingAnswer: 'A',
    status: 'corrected',
    reason: '权威证据支持 A，原答案 B 需要修正。',
    correction: {
      required: true,
      originalAnswer: 'B',
      newAnswer: 'A',
      reason: '原答案与权威定义不一致。',
      evidenceIds: ['q001-evidence-01'],
    },
  };
  correctedInput.independentAnswerDocument.independentAnswer = 'A';
  Object.assign(correctedInput.reviewDocument, {
    independentAnswer: 'A',
    authorProposedAnswer: 'A',
    answerComparison: 'agrees',
    verdict: {
      status: 'needs-adjudication',
      gradingAnswer: null,
      reason: '作者和复核者均要求修正原答案，仍需第三方裁决。',
      requiredActions: ['完成第三方裁决。'],
    },
  });
  correctedInput.adjudicationDocument = makeAdjudication(correctedInput, {
    status: 'corrected',
    originalAnswer: 'B',
    finalAnswer: 'A',
    gradingAnswer: 'A',
    correction: {
      required: true,
      originalAnswer: 'B',
      newAnswer: 'A',
      reason: '原答案与权威定义不一致。',
      evidenceIds: ['q001-evidence-01'],
    },
    rationale: '作者与独立复核意见一致，证据足以支持修正。',
  });
  Object.assign(correctedInput.contentDocument, {
    adjudicatorAgent: 'adjudicator:fixture-charlie',
    status: 'corrected',
    authorAnswer: 'A',
    reviewerAnswer: 'A',
    finalAnswer: 'A',
    gradingAnswer: 'A',
    correction: {
      required: true,
      originalAnswer: 'B',
      newAnswer: 'A',
      reason: '原答案与权威定义不一致。',
      evidenceIds: ['q001-evidence-01'],
    },
  });
  recomputeWorkflowHashes(correctedInput);
  const compiledQuestion = {
    referenceAnswer: 'A',
    answerText: '参考答案：A',
    answerHtml: '<p>参考答案：A</p>',
    options: correctedInput.questionInput.options.map((option) => ({
      ...option,
      isReference: option.key === 'A',
    })),
  };
  assert.deepEqual(validateQuestionContent({
    ...correctedInput,
    stage: 'content',
    compiledQuestion,
  }), []);

  compiledQuestion.options[0].isReference = false;
  assert.ok(validateQuestionContent({
    ...correctedInput,
    stage: 'content',
    compiledQuestion,
  }).some((issue) => issue.code === 'ANSWER_REPRESENTATION_MISMATCH'));
});

test('accepts adjudicated ambiguity only with all grading answers null', async () => {
  const ambiguousInput = await createValidFixture();
  ambiguousInput.analysisDocument.answerDecision = {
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
  ambiguousInput.independentAnswerDocument.independentAnswer = null;
  ambiguousInput.independentAnswerDocument.confidence = 'low';
  ambiguousInput.independentAnswerDocument.uncertaintyReasons = ['题干条件不足。'];
  Object.assign(ambiguousInput.reviewDocument, {
    independentAnswer: null,
    authorProposedAnswer: null,
    answerComparison: 'ambiguous',
    verdict: {
      status: 'ambiguous',
      gradingAnswer: null,
      reason: '作者与盲审均无法形成唯一答案。',
      requiredActions: ['第三方裁决是否暂不计分。'],
    },
  });
  ambiguousInput.adjudicationDocument = makeAdjudication(ambiguousInput, {
    status: 'ambiguous',
    originalAnswer: 'B',
    finalAnswer: null,
    gradingAnswer: null,
    correction: {
      required: false,
      originalAnswer: 'B',
      newAnswer: null,
      reason: null,
      evidenceIds: [],
    },
    rationale: '现有证据不能消除题干歧义，暂不计分。',
  });
  Object.assign(ambiguousInput.contentDocument, {
    adjudicatorAgent: 'adjudicator:fixture-charlie',
    status: 'ambiguous',
    authorAnswer: null,
    reviewerAnswer: null,
    finalAnswer: null,
    gradingAnswer: null,
    correction: {
      required: false,
      originalAnswer: 'B',
      newAnswer: null,
      reason: null,
      evidenceIds: [],
    },
  });
  recomputeWorkflowHashes(ambiguousInput);
  assert.deepEqual(validateQuestionContent({ ...ambiguousInput, stage: 'content' }), []);

  ambiguousInput.contentDocument.gradingAnswer = 'B';
  assert.ok(validateQuestionContent({ ...ambiguousInput, stage: 'content' })
    .some((issue) => ['AMBIGUOUS_QUESTION_GRADED', 'SCHEMA_VIOLATION'].includes(issue.code)));
});

test('rejects unknown, duplicate, and non-canonical option sets in every answer-bearing stage', async (testContext) => {
  const canonicalMultiAnswerInput = setConsistentAnswer(await createValidFixture(), 'AC');
  const canonicalCompiledQuestion = {
    referenceAnswer: 'AC',
    answerText: '参考答案：AC',
    answerHtml: '<p>参考答案：AC</p>',
    options: canonicalMultiAnswerInput.questionInput.options.map((option) => ({
      ...option,
      isReference: ['A', 'C'].includes(option.key),
    })),
  };
  assert.deepEqual(validateQuestionContent({
    ...canonicalMultiAnswerInput,
    stage: 'content',
    compiledQuestion: canonicalCompiledQuestion,
  }), []);

  const answerProbes = [
    ['author proposed unknown', 'analysis', (input) => { input.analysisDocument.answerDecision.proposedAnswer = 'Z'; }],
    ['author grading duplicate', 'analysis', (input) => { input.analysisDocument.answerDecision.gradingAnswer = 'BB'; }],
    ['blind answer unknown', 'review', (input) => { input.independentAnswerDocument.independentAnswer = 'Z'; }],
    ['review grading unknown', 'review', (input) => { input.reviewDocument.verdict.gradingAnswer = 'Z'; }],
    ['adjudication final unknown', 'content', (input) => { attachApprovedAdjudication(input).adjudicationDocument.decision.finalAnswer = 'Z'; }],
    ['adjudication grading duplicate', 'content', (input) => { attachApprovedAdjudication(input).adjudicationDocument.decision.gradingAnswer = 'BB'; }],
    ['content final unknown', 'content', (input) => { input.contentDocument.finalAnswer = 'Z'; }],
    ['content grading duplicate', 'content', (input) => { input.contentDocument.gradingAnswer = 'BB'; }],
    ['compiled reference unknown', 'content', (input) => {
      input.compiledQuestion = {
        referenceAnswer: 'Z',
        answerText: '参考答案：Z',
        answerHtml: '<p>参考答案：Z</p>',
        options: input.questionInput.options.map((option) => ({ ...option, isReference: false })),
      };
    }],
    ['source answer non-canonical order', 'analysis', (input) => {
      input.questionInput.sourceAnswer = 'BA';
      input.questionInput.inputContentHash = computeInputContentHash(input.questionInput);
      input.analysisDocument.inputContentHash = input.questionInput.inputContentHash;
    }],
  ];
  for (const [name, stage, mutate] of answerProbes) {
    await testContext.test(name, async () => {
      const input = await createValidFixture();
      mutate(input);
      const issues = validateQuestionContent({ ...input, stage, compiledQuestion: input.compiledQuestion });
      assert.ok(issues.some((issue) => issue.code === 'INVALID_ANSWER_OPTION_SET'), JSON.stringify(issues));
    });
  }
});

test('adjudication preserves source provenance and unique competing-answer roles', async (testContext) => {
  const provenanceProbes = [
    [
      'decision original answer drift',
      'ADJUDICATION_ORIGINAL_ANSWER_MISMATCH',
      (input) => { input.adjudicationDocument.decision.originalAnswer = 'A'; },
    ],
    [
      'correction original answer drift',
      'ADJUDICATION_ORIGINAL_ANSWER_MISMATCH',
      (input) => { input.adjudicationDocument.decision.correction.originalAnswer = 'A'; },
    ],
    [
      'duplicate competing role',
      'DUPLICATE_COMPETING_ANSWER_ROLE',
      (input) => { input.adjudicationDocument.competingAnswers[2].role = 'author'; },
    ],
    [
      'author answer mapped to wrong value',
      'COMPETING_ANSWER_PROVENANCE_MISMATCH',
      (input) => { input.adjudicationDocument.competingAnswers[1].answer = 'A'; },
    ],
    [
      'reviewer answer mapped to wrong value',
      'COMPETING_ANSWER_PROVENANCE_MISMATCH',
      (input) => { input.adjudicationDocument.competingAnswers[2].answer = 'A'; },
    ],
  ];

  for (const [name, expectedCode, mutate] of provenanceProbes) {
    await testContext.test(name, async () => {
      const input = attachApprovedAdjudication(await createValidFixture());
      mutate(input);
      recomputeWorkflowHashes(input);
      const issues = validateQuestionContent({ ...input, stage: 'content' });
      assert.ok(issues.some((issue) => issue.code === expectedCode), JSON.stringify(issues));
    });
  }
});

test('rejects any compiled answer residue when finalAnswer is null', async () => {
  const input = await createValidFixture();
  input.contentDocument.finalAnswer = null;
  input.contentDocument.gradingAnswer = null;
  const compiledQuestion = {
    referenceAnswer: 'B',
    answerText: '参考答案：B',
    answerHtml: '<p>参考答案：B</p>',
    options: input.questionInput.options.map((option) => ({ ...option, isReference: option.key === 'B' })),
  };
  const issues = validateQuestionContent({ ...input, stage: 'content', compiledQuestion });
  assert.ok(issues.some((issue) => issue.code === 'AMBIGUOUS_COMPILED_CONTENT_PRESENT'));
});

test('accepts a compiled ambiguous question only after every answer representation is neutralized', async () => {
  const input = await createValidFixture();
  input.contentDocument.status = 'ambiguous';
  input.contentDocument.authorAnswer = null;
  input.contentDocument.reviewerAnswer = null;
  input.contentDocument.finalAnswer = null;
  input.contentDocument.gradingAnswer = null;
  input.contentDocument.correction = {
    required: false,
    originalAnswer: 'B',
    newAnswer: null,
    reason: null,
    evidenceIds: [],
  };
  const compiledQuestion = {
    referenceAnswer: null,
    gradingEligible: false,
    answerText: '暂不计分：本题存在尚未解决的疑义。',
    answerHtml: '<p>暂不计分：本题存在尚未解决的疑义。</p>',
    options: input.questionInput.options.map((option) => ({ ...option, isReference: false })),
  };
  const issues = validateQuestionContent({ ...input, stage: 'content', compiledQuestion });
  assert.equal(
    issues.some((issue) => issue.code === 'AMBIGUOUS_COMPILED_CONTENT_PRESENT'),
    false,
    JSON.stringify(issues),
  );
});

test('rejects ambiguous compiled output with answer residue or non-exact option coverage', async (testContext) => {
  const createAmbiguousValidationInput = async () => {
    const input = await createValidFixture();
    input.contentDocument.status = 'ambiguous';
    input.contentDocument.authorAnswer = null;
    input.contentDocument.reviewerAnswer = null;
    input.contentDocument.finalAnswer = null;
    input.contentDocument.gradingAnswer = null;
    input.contentDocument.correction = {
      required: false,
      originalAnswer: 'B',
      newAnswer: null,
      reason: null,
      evidenceIds: [],
    };
    input.compiledQuestion = {
      referenceAnswer: null,
      gradingEligible: false,
      answerText: '暂不计分：本题存在尚未解决的疑义。',
      answerHtml: '<p>暂不计分：本题存在尚未解决的疑义。</p>',
      options: input.questionInput.options.map((option) => ({ ...option, isReference: false })),
    };
    return input;
  };
  const probes = [
    [
      'neutral text containing an answer leak',
      (input) => {
        input.compiledQuestion.answerText = '暂不计分；参考答案B';
        input.compiledQuestion.answerHtml = '<p>暂不计分；参考答案B</p>';
      },
    ],
    [
      'an extra option',
      (input) => {
        input.compiledQuestion.options.push({ key: 'C', text: '额外选项', isReference: false });
      },
    ],
    [
      'a duplicate option retaining a true reference flag',
      (input) => {
        input.compiledQuestion.options.push({
          ...input.compiledQuestion.options[0],
          isReference: true,
        });
      },
    ],
  ];
  for (const [probeName, mutate] of probes) {
    await testContext.test(probeName, async () => {
      const input = await createAmbiguousValidationInput();
      mutate(input);
      const issues = validateQuestionContent({ ...input, stage: 'content' });
      assert.ok(
        issues.some((issue) => issue.code === 'AMBIGUOUS_COMPILED_CONTENT_PRESENT'),
        JSON.stringify(issues),
      );
    });
  }
});

test('adjudication cannot publish unresolved important review findings or failed gates', async () => {
  const input = attachApprovedAdjudication(await createValidFixture());
  input.reviewDocument.findings = [{
    severity: 'important',
    code: 'EVIDENCE_GAP',
    message: '关键证据仍缺失。',
    requiredAction: '补齐证据后重新复核。',
  }];
  input.reviewDocument.qualityGates.evidenceSupportsClaims.passed = false;
  input.contentDocument.qualityGates = clone(input.reviewDocument.qualityGates);
  input.adjudicationDocument.adjudicationGates.evidenceSufficient = false;
  recomputeWorkflowHashes(input);

  const issues = validateQuestionContent({ ...input, stage: 'content' });
  assert.ok(issues.some((issue) => issue.code === 'UNRESOLVED_REVIEW_FINDING'));
  assert.ok(issues.some((issue) => issue.code === 'UNRESOLVED_QUALITY_GATE'));
  assert.ok(issues.some((issue) => issue.code === 'INVALID_ADJUDICATION_GATES'));
});

test('collection rejects equal generated and published image bytes under different valid question paths', async () => {
  const firstQuestion = await createValidFixture();
  const secondQuestion = await createSecondQuestionWithSameAssetBytes(firstQuestion);
  secondQuestion.analysisDocument.visualExplanation.publishedWebpSha256 = ZERO_HASH;
  const report = validateQuestionCollection({
    stage: 'analysis',
    questionItems: [firstQuestion, secondQuestion],
    expectedQuestionNumbers: [1, 2],
  });
  assert.ok(report.issues.some((issue) => issue.code === 'ASSET_HASH_MISMATCH'));
  assert.ok(report.issues.some((issue) => issue.code === 'CROSS_QUESTION_SOURCE_IMAGE_CONTENT_REUSE'));
  assert.ok(report.issues.some((issue) => issue.code === 'CROSS_QUESTION_PUBLISHED_IMAGE_CONTENT_REUSE'));
  assert.equal(report.issues.some((issue) => issue.code === 'CROSS_QUESTION_SOURCE_URL_REUSE'), false);
});

test('requires questionInput.questionNumber in range and immutable across every workflow stage', async () => {
  for (const invalidQuestionNumber of [undefined, 0, 501]) {
    const input = await createValidFixture();
    if (invalidQuestionNumber === undefined) delete input.questionInput.questionNumber;
    else input.questionInput.questionNumber = invalidQuestionNumber;
    assert.ok(validateQuestionContent({ ...input, stage: 'analysis' })
      .some((issue) => issue.code === 'INVALID_QUESTION_NUMBER'));
  }

  const input = attachApprovedAdjudication(await createValidFixture());
  for (const documentField of [
    'analysisDocument',
    'independentAnswerDocument',
    'reviewDocument',
    'adjudicationDocument',
    'contentDocument',
  ]) {
    const probe = clone(input);
    probe[documentField].questionNumber = 2;
    assert.ok(validateQuestionContent({ ...probe, stage: 'content' })
      .some((issue) => issue.code === 'QUESTION_NUMBER_MISMATCH'), documentField);
  }
});

test('collection numbering remains linear for the full 500-question scope', () => {
  const questionItems = Array.from({ length: 500 }, (_, questionIndex) => ({
    questionInput: { questionNumber: questionIndex + 1 },
  }));
  const expectedQuestionNumbers = questionItems.map((item) => item.questionInput.questionNumber);
  const startedAt = performance.now();
  const report = validateQuestionCollection({
    stage: 'analysis',
    questionItems,
    expectedQuestionNumbers,
    expectedCount: 500,
    validateItems: false,
  });
  const elapsedMilliseconds = performance.now() - startedAt;
  assert.equal(report.valid, true);
  assert.ok(elapsedMilliseconds < 1_000, `500-question collection took ${elapsedMilliseconds}ms`);
});

test('collection rejects cross-question evidence and images but permits a shared official source URL', async () => {
  const firstQuestion = await createValidFixture();
  const secondQuestion = clone(firstQuestion);
  secondQuestion.questionInput.questionNumber = 2;
  secondQuestion.analysisDocument.questionNumber = 2;
  secondQuestion.contentDocument.questionNumber = 2;

  const report = validateQuestionCollection({
    stage: 'analysis',
    questionItems: [firstQuestion, secondQuestion],
    expectedQuestionNumbers: [1, 2],
  });
  assert.ok(report.issues.some((issue) => issue.code === 'CROSS_QUESTION_EVIDENCE_REUSE'));
  assert.ok(report.issues.some((issue) => issue.code === 'CROSS_QUESTION_PUBLISHED_IMAGE_REUSE'));
  assert.ok(report.issues.some((issue) => issue.code === 'CROSS_QUESTION_SOURCE_IMAGE_REUSE'));
  assert.equal(report.issues.some((issue) => issue.code === 'CROSS_QUESTION_SOURCE_URL_REUSE'), false);
});

test('collection reports duplicate, missing, and extra question numbers deterministically', () => {
  const report = validateQuestionCollection({
    stage: 'analysis',
    questionItems: [
      { questionInput: { questionNumber: 1 } },
      { questionInput: { questionNumber: 1 } },
      { questionInput: { questionNumber: 3 } },
    ],
    expectedQuestionNumbers: [1, 2],
    validateItems: false,
  });

  assert.equal(report.valid, false);
  assert.deepEqual(report.issues.map(({ code, questionNumber }) => ({ code, questionNumber })), [
    { code: 'DUPLICATE_QUESTION_NUMBER', questionNumber: 1 },
    { code: 'MISSING_QUESTION_NUMBER', questionNumber: 2 },
    { code: 'UNEXPECTED_QUESTION_NUMBER', questionNumber: 3 },
  ]);
});

test('question validation rejects a real junction escape as SYMLINK_ESCAPE', async (testContext) => {
  const validationInput = await createValidFixture();
  const evidenceDirectory = path.join(
    validationInput.projectRoot,
    'data',
    'ai-trainer-content',
    'questions',
    'q001',
    'evidence',
  );
  const outsideDirectory = await mkdtemp(path.join(tmpdir(), 'ai-content-evidence-outside-'));
  await rm(evidenceDirectory, { recursive: true });
  await writeFile(path.join(outsideDirectory, 'page-007.png'), TINY_PNG);
  try {
    await symlink(outsideDirectory, evidenceDirectory, process.platform === 'win32' ? 'junction' : 'dir');
  } catch (error) {
    if (error?.code === 'EPERM') {
      testContext.skip('当前 Windows 权限不允许创建测试 junction');
      return;
    }
    throw error;
  }
  const issues = validateQuestionContent({ ...validationInput, stage: 'analysis' });
  assert.ok(issues.some((issue) => issue.code === 'SYMLINK_ESCAPE'));
});
