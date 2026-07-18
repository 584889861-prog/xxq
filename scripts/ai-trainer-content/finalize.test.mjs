import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import test, { after, before } from 'node:test';

import {
  computeInputContentHash,
  computeReviewedContentHash,
  computeSha256,
} from './hash.mjs';
import {
  finalizeReviewedQuestionContent,
} from './finalize.mjs';
import * as productionFinalizerModule from './finalize.mjs';
import {
  createFinalizeReviewedQuestionContentForTesting,
} from './finalize.test-helper.mjs';
import { validateWorkflowDocumentSchema } from './validate.mjs';

const VALID_TEMPLATE_URL = new URL('__fixtures__/valid/q001/fixture-template.json', import.meta.url);
const ZERO_HASH = `sha256:${'0'.repeat(64)}`;
const PNG_ASSET = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from('fixture-png'),
]);
const WEBP_ASSET = Buffer.concat([
  Buffer.from('RIFF', 'ascii'),
  Buffer.from([0x04, 0x00, 0x00, 0x00]),
  Buffer.from('WEBP', 'ascii'),
  Buffer.from('fixture-webp'),
]);
const EVIDENCE_ASSET = Buffer.from('fixture-evidence', 'utf8');
const PROMPT_ASSET = Buffer.from('fixture teaching board prompt', 'utf8');
let validationProjectRoot;
let finalizeReviewedQuestionContentForTesting;

function computeBufferSha256(buffer) {
  return `sha256:${createHash('sha256').update(buffer).digest('hex')}`;
}

before(async () => {
  validationProjectRoot = await mkdtemp(path.join(tmpdir(), 'xqq-finalizer-'));
  const assets = new Map([
    ['data/ai-trainer-content/questions/q001/evidence/page-007.png', EVIDENCE_ASSET],
    ['data/ai-trainer-content/questions/q001/visuals/prompt-v1.txt', PROMPT_ASSET],
    ['data/ai-trainer-content/questions/q001/visuals/teaching-source.png', PNG_ASSET],
    ['data/raw/images/ai-trainer-q001-teaching.webp', WEBP_ASSET],
  ]);
  for (const [relativePath, content] of assets) {
    const absolutePath = path.join(validationProjectRoot, ...relativePath.split('/'));
    await mkdir(path.dirname(absolutePath), { recursive: true });
    await writeFile(absolutePath, content);
  }
  finalizeReviewedQuestionContentForTesting = createFinalizeReviewedQuestionContentForTesting({
    projectRoot: validationProjectRoot,
    sourceCatalog: {
      schemaVersion: 1,
      sources: [{
        sourceId: 'mohrss-ai-trainer-standard-2021',
        status: 'available',
        allowedEvidenceUses: ['answer-fact'],
        landingPageUrl: 'https://www.mohrss.gov.cn/xxgk2020/fdzdgknr/rcrs_4225/jnrc/202112/W020211227626977039770.pdf',
        artifactUrl: 'https://www.mohrss.gov.cn/xxgk2020/fdzdgknr/rcrs_4225/jnrc/202112/W020211227626977039770.pdf',
      }],
    },
  });
});

after(async () => {
  if (validationProjectRoot) await rm(validationProjectRoot, { recursive: true, force: true });
});

function clone(value) {
  return structuredClone(value);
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

async function createApprovedWorkflow() {
  const fixtureTemplate = JSON.parse(await readFile(VALID_TEMPLATE_URL, 'utf8'));
  fixtureTemplate.questionInput.type = fixtureTemplate.questionInput.questionType;
  delete fixtureTemplate.questionInput.questionType;
  const inputContentHash = computeInputContentHash(fixtureTemplate.questionInput);
  let workflow = replaceExactTokens(fixtureTemplate, {
    __INPUT_HASH__: inputContentHash,
    __EXCERPT_HASH__: computeSha256(fixtureTemplate.analysisDocument.evidence[0].excerpt),
    __EVIDENCE_ASSET_HASH__: computeBufferSha256(EVIDENCE_ASSET),
    __SOURCE_IMAGE_HASH__: computeBufferSha256(PNG_ASSET),
    __PUBLISHED_IMAGE_HASH__: computeBufferSha256(WEBP_ASSET),
  });
  workflow.contentDocument.classification = clone(workflow.analysisDocument.classification);
  workflow.contentDocument.explanation = clone(workflow.analysisDocument.explanation);
  workflow.contentDocument.evidence = clone(workflow.analysisDocument.evidence);
  workflow.contentDocument.visualExplanation = clone(workflow.analysisDocument.visualExplanation);
  workflow.contentDocument.qualityGates = clone(workflow.reviewDocument.qualityGates);

  const analysisContentHash = computeReviewedContentHash(workflow.analysisDocument);
  const independentAnswerContentHash = computeReviewedContentHash(workflow.independentAnswerDocument);
  workflow = replaceExactTokens(workflow, {
    __ANALYSIS_HASH__: analysisContentHash,
    __INDEPENDENT_HASH__: independentAnswerContentHash,
  });
  workflow = replaceExactTokens(workflow, {
    __REVIEW_HASH__: computeReviewedContentHash(workflow.reviewDocument),
  });
  workflow.contentDocument.resolvedAt = workflow.reviewDocument.reviewedAt;
  return workflow;
}

function recomputeReviewHashes(workflow) {
  workflow.reviewDocument.reviewedContentHash = computeReviewedContentHash(workflow.analysisDocument);
  workflow.reviewDocument.independentAnswerDocumentHash = computeReviewedContentHash(
    workflow.independentAnswerDocument,
  );
}

function synchronizeInputContentHash(workflow) {
  const inputContentHash = computeInputContentHash(workflow.questionInput);
  workflow.questionInput.inputContentHash = inputContentHash;
  for (const document of [
    workflow.analysisDocument,
    workflow.independentAnswerDocument,
    workflow.reviewDocument,
  ]) {
    document.inputContentHash = inputContentHash;
  }
  recomputeReviewHashes(workflow);
}

function setConsensusAnswer(workflow, answer) {
  workflow.questionInput.sourceAnswer = answer;
  Object.assign(workflow.analysisDocument.answerDecision, {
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
  workflow.independentAnswerDocument.independentAnswer = answer;
  Object.assign(workflow.reviewDocument, {
    independentAnswer: answer,
    authorProposedAnswer: answer,
    answerComparison: 'agrees',
    verdict: {
      status: 'approved',
      gradingAnswer: answer,
      reason: '作者与盲审答案一致。',
      requiredActions: [],
    },
  });
  synchronizeInputContentHash(workflow);
}

function createAdjudication(workflow, decision) {
  return {
    schemaVersion: 1,
    questionNumber: workflow.analysisDocument.questionNumber,
    inputContentHash: workflow.analysisDocument.inputContentHash,
    authorAgent: workflow.analysisDocument.authorAgent,
    reviewerAgent: workflow.reviewDocument.reviewerAgent,
    adjudicatorAgent: 'adjudicator:fixture-charlie',
    analysisContentHash: computeReviewedContentHash(workflow.analysisDocument),
    reviewContentHash: computeReviewedContentHash(workflow.reviewDocument),
    issueSummary: '作者答案、独立答案或原答案存在差异，需要第三方裁决。',
    competingAnswers: [
      { role: 'source', answer: workflow.analysisDocument.answerDecision.originalAnswer, rationale: '输入快照原答案。' },
      { role: 'author', answer: workflow.analysisDocument.answerDecision.proposedAnswer, rationale: '作者依据证据给出的答案。' },
      { role: 'reviewer', answer: workflow.independentAnswerDocument.independentAnswer, rationale: '复核者盲审答案。' },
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

function finalizeWorkflow(workflow, overrides = {}) {
  return finalizeReviewedQuestionContentForTesting({
    questionInput: workflow.questionInput,
    analysisDocument: workflow.analysisDocument,
    independentAnswerDocument: workflow.independentAnswerDocument,
    reviewDocument: workflow.reviewDocument,
    adjudicationDocument: workflow.adjudicationDocument,
    ...overrides,
  });
}

test('production finalizer module exposes only the canonical finalization entry', () => {
  assert.deepEqual(Object.keys(productionFinalizerModule).sort(), [
    'finalizeReviewedQuestionContent',
  ]);
  assert.ok(Object.keys(productionFinalizerModule).every((exportName) => (
    !/ForTesting|internal/iu.test(exportName)
  )));
});

test('deterministically projects an approved review into content.json', async () => {
  const workflow = await createApprovedWorkflow();
  const originalInputs = clone(workflow);

  const contentDocument = finalizeWorkflow(workflow);

  assert.deepEqual(contentDocument, workflow.contentDocument);
  assert.deepEqual(workflow, originalInputs);
  assert.deepEqual(validateWorkflowDocumentSchema({
    schemaName: 'content',
    document: contentDocument,
  }), []);
});

test('projects an adjudicated answer correction with complete provenance', async () => {
  const workflow = await createApprovedWorkflow();
  Object.assign(workflow.analysisDocument.answerDecision, {
    status: 'corrected',
    proposedAnswer: 'A',
    gradingAnswer: 'A',
    correction: {
      required: true,
      originalAnswer: 'B',
      newAnswer: 'A',
      reason: '官方证据支持 A，原答案 B 与定义冲突。',
      evidenceIds: ['q001-evidence-01'],
    },
  });
  Object.assign(workflow.reviewDocument, {
    independentAnswer: 'B',
    authorProposedAnswer: 'A',
    answerComparison: 'disagrees',
    verdict: {
      status: 'needs-adjudication',
      gradingAnswer: null,
      reason: '作者纠错与盲审答案不同。',
      requiredActions: ['交由第三方核对原始证据。'],
    },
  });
  recomputeReviewHashes(workflow);
  const adjudicationDocument = createAdjudication(workflow, {
    status: 'corrected',
    originalAnswer: 'B',
    finalAnswer: 'A',
    gradingAnswer: 'A',
    correction: clone(workflow.analysisDocument.answerDecision.correction),
    rationale: '第三方核对证据后确认 A 是唯一答案。',
  });

  const contentDocument = finalizeWorkflow(workflow, { adjudicationDocument });

  assert.equal(contentDocument.status, 'corrected');
  assert.equal(contentDocument.originalAnswer, 'B');
  assert.equal(contentDocument.authorAnswer, 'A');
  assert.equal(contentDocument.reviewerAnswer, 'B');
  assert.equal(contentDocument.finalAnswer, 'A');
  assert.deepEqual(contentDocument.correction, workflow.analysisDocument.answerDecision.correction);
  assert.equal(contentDocument.adjudicatorAgent, 'adjudicator:fixture-charlie');
  assert.equal(
    contentDocument.provenance.adjudicationContentHash,
    computeReviewedContentHash(adjudicationDocument),
  );
  assert.equal(contentDocument.resolvedAt, adjudicationDocument.resolvedAt);
});

test('projects a best-answer caveat without changing a confirmed grading answer', async () => {
  const workflow = await createApprovedWorkflow();
  workflow.analysisDocument.answerDecision.selectionCaveat = '按通常教材口径选择 B，特殊实现只作为边界提示。';
  recomputeReviewHashes(workflow);

  const contentDocument = finalizeWorkflow(workflow);

  assert.equal(contentDocument.status, 'approved');
  assert.equal(contentDocument.gradingAnswer, 'B');
  assert.equal(
    contentDocument.selectionCaveat,
    '按通常教材口径选择 B，特殊实现只作为边界提示。',
  );
});

test('projects an adjudicated ambiguous question without a grading answer', async () => {
  const workflow = await createApprovedWorkflow();
  Object.assign(workflow.analysisDocument.answerDecision, {
    status: 'ambiguous',
    proposedAnswer: null,
    gradingAnswer: null,
    correction: {
      required: false,
      originalAnswer: 'B',
      newAnswer: null,
      reason: null,
      evidenceIds: [],
    },
  });
  workflow.independentAnswerDocument.independentAnswer = null;
  Object.assign(workflow.reviewDocument, {
    independentAnswer: null,
    authorProposedAnswer: null,
    answerComparison: 'ambiguous',
    verdict: {
      status: 'ambiguous',
      gradingAnswer: null,
      reason: '题干无法形成唯一答案。',
      requiredActions: [],
    },
  });
  recomputeReviewHashes(workflow);
  const adjudicationDocument = createAdjudication(workflow, {
    status: 'ambiguous',
    originalAnswer: 'B',
    finalAnswer: null,
    gradingAnswer: null,
    correction: clone(workflow.analysisDocument.answerDecision.correction),
    rationale: '选项存在上下位重叠，修订前暂停计分。',
  });

  const contentDocument = finalizeWorkflow(workflow, { adjudicationDocument });

  assert.equal(contentDocument.status, 'ambiguous');
  assert.equal(contentDocument.finalAnswer, null);
  assert.equal(contentDocument.gradingAnswer, null);
  assert.equal(contentDocument.correction.required, false);
});

test('rejects stale review hashes, unresolved findings, and missing adjudication', async () => {
  const staleWorkflow = await createApprovedWorkflow();
  staleWorkflow.reviewDocument.reviewedContentHash = ZERO_HASH;
  assert.throws(
    () => finalizeWorkflow(staleWorkflow),
    (error) => error?.code === 'STALE_ANALYSIS_REVIEW',
  );

  const findingWorkflow = await createApprovedWorkflow();
  findingWorkflow.reviewDocument.findings.push({
    severity: 'important',
    code: 'EVIDENCE_MISSING',
    message: '证据不足。',
    requiredAction: '补充证据。',
  });
  assert.throws(
    () => finalizeWorkflow(findingWorkflow),
    (error) => error?.code === 'UNRESOLVED_REVIEW_FINDING',
  );

  const disagreementWorkflow = await createApprovedWorkflow();
  disagreementWorkflow.independentAnswerDocument.independentAnswer = 'A';
  Object.assign(disagreementWorkflow.reviewDocument, {
    independentAnswer: 'A',
    answerComparison: 'disagrees',
    verdict: {
      status: 'needs-adjudication',
      gradingAnswer: null,
      reason: '两方答案不一致。',
      requiredActions: ['第三方裁决。'],
    },
  });
  recomputeReviewHashes(disagreementWorkflow);
  assert.throws(
    () => finalizeWorkflow(disagreementWorkflow),
    (error) => error?.code === 'MISSING_ADJUDICATION',
  );
});

test('anchors every workflow document to the trusted immutable question input', async (testContext) => {
  await testContext.test('rejects a stale input hash after question text drift', async () => {
    const workflow = await createApprovedWorkflow();
    workflow.questionInput.question = `${workflow.questionInput.question}（已篡改）`;
    assert.throws(
      () => finalizeWorkflow(workflow),
      (error) => error?.code === 'INPUT_HASH_MISMATCH',
    );
  });

  await testContext.test('rejects question number drift', async () => {
    const workflow = await createApprovedWorkflow();
    workflow.questionInput.questionNumber = 2;
    assert.throws(
      () => finalizeWorkflow(workflow),
      (error) => error?.code === 'WORKFLOW_IDENTITY_MISMATCH',
    );
  });

  await testContext.test('rejects an author original answer that drifted from the trusted source answer', async () => {
    const workflow = await createApprovedWorkflow();
    workflow.questionInput.sourceAnswer = 'A';
    synchronizeInputContentHash(workflow);
    assert.throws(
      () => finalizeWorkflow(workflow),
      (error) => error?.code === 'INVALID_FINAL_CONTENT'
        && error.issues.some((issue) => issue.code === 'ORIGINAL_ANSWER_MISMATCH'),
    );
  });

  await testContext.test('rejects option drift that removes the selected answer', async () => {
    const workflow = await createApprovedWorkflow();
    workflow.questionInput.options = workflow.questionInput.options.filter(({ key }) => key !== 'B');
    synchronizeInputContentHash(workflow);
    assert.throws(
      () => finalizeWorkflow(workflow),
      (error) => error?.code === 'INVALID_FINAL_CONTENT'
        && error.issues.some((issue) => issue.code === 'UNKNOWN_ANSWER_OPTION'),
    );
  });
});

test('rejects unknown, duplicate, and non-canonical answer option sets', async (testContext) => {
  for (const [answer, description] of [
    ['Z', 'unknown answer'],
    ['BB', 'duplicate multiple answer'],
    ['BA', 'non-canonical multiple answer'],
  ]) {
    await testContext.test(description, async () => {
      const workflow = await createApprovedWorkflow();
      setConsensusAnswer(workflow, answer);
      assert.throws(
        () => finalizeWorkflow(workflow),
        (error) => error?.code === 'INVALID_FINAL_CONTENT'
          && error.issues.some((issue) => [
            'UNKNOWN_ANSWER_OPTION',
            'INVALID_ANSWER_OPTION_SET',
          ].includes(issue.code)),
      );
    });
  }
});

test('requires an approved review grading answer to equal the agreed non-null answer', async () => {
  const workflow = await createApprovedWorkflow();
  workflow.reviewDocument.verdict.gradingAnswer = 'A';
  assert.throws(
    () => finalizeWorkflow(workflow),
    (error) => error?.code === 'INVALID_APPROVED_GRADING_ANSWER',
  );
});

test('rejects a non-required adjudication from overriding an agreed approved review', async () => {
  const workflow = await createApprovedWorkflow();
  const adjudicationDocument = createAdjudication(workflow, {
    status: 'approved',
    originalAnswer: 'B',
    finalAnswer: 'B',
    gradingAnswer: 'B',
    correction: clone(workflow.analysisDocument.answerDecision.correction),
    rationale: '三方答案一致，不需要改动答案。',
  });
  assert.throws(
    () => finalizeWorkflow(workflow, { adjudicationDocument }),
    (error) => error?.code === 'UNEXPECTED_ADJUDICATION',
  );
});

test('derives resolvedAt only from the sealed review or adjudication document', async () => {
  const workflow = await createApprovedWorkflow();
  const contentDocument = finalizeWorkflow(workflow);
  assert.equal(contentDocument.resolvedAt, workflow.reviewDocument.reviewedAt);
});

test('production finalizer rejects every dependency or timestamp injection', async (testContext) => {
  for (const [fieldName, injectedValue] of [
    ['validationContext', { projectRoot: validationProjectRoot }],
    ['projectRoot', validationProjectRoot],
    ['sourceCatalog', { schemaVersion: 1, sources: [] }],
    ['resolvedAt', '2099-01-01T00:00:00.000Z'],
  ]) {
    await testContext.test(fieldName, async () => {
      const workflow = await createApprovedWorkflow();
      assert.throws(
        () => finalizeReviewedQuestionContent({
          questionInput: workflow.questionInput,
          analysisDocument: workflow.analysisDocument,
          independentAnswerDocument: workflow.independentAnswerDocument,
          reviewDocument: workflow.reviewDocument,
          adjudicationDocument: workflow.adjudicationDocument,
          [fieldName]: injectedValue,
        }),
        (error) => error?.code === 'UNKNOWN_FINALIZATION_OPTION'
          && error.unknownOption === fieldName,
      );
    });
  }
});

test('testing factory keeps complete semantic and asset validation non-bypassable', async (testContext) => {
  await testContext.test('rejects a caller-provided asset validation switch', async () => {
    const finalizeWithDisabledAssetValidation = createFinalizeReviewedQuestionContentForTesting({
      projectRoot: validationProjectRoot,
      sourceCatalog: {
        schemaVersion: 1,
        sources: [],
      },
      requireAssets: false,
    });
    assert.throws(
      () => finalizeWithDisabledAssetValidation({}),
      (error) => error?.code === 'INVALID_VALIDATION_CONTEXT',
    );
  });

  await testContext.test('rejects a malformed source catalog with a stable error', async () => {
    const finalizeWithMalformedCatalog = createFinalizeReviewedQuestionContentForTesting({
      projectRoot: validationProjectRoot,
      sourceCatalog: { schemaVersion: 1, sources: {} },
    });
    assert.throws(
      () => finalizeWithMalformedCatalog({}),
      (error) => error?.code === 'INVALID_VALIDATION_CONTEXT',
    );
  });

  await testContext.test('still checks physical assets when a project root is supplied', async () => {
    const workflow = await createApprovedWorkflow();
    const finalizeWithMissingAssets = createFinalizeReviewedQuestionContentForTesting({
      projectRoot: path.join(validationProjectRoot, 'missing-project-root'),
      sourceCatalog: {
        schemaVersion: 1,
        sources: [{
          sourceId: workflow.analysisDocument.evidence[0].sourceId,
          status: 'available',
          allowedEvidenceUses: ['answer-fact'],
          landingPageUrl: workflow.analysisDocument.evidence[0].sourceUrl,
          artifactUrl: workflow.analysisDocument.evidence[0].sourceUrl,
        }],
      },
    });
    assert.throws(
      () => finalizeWithMissingAssets({
        questionInput: workflow.questionInput,
        analysisDocument: workflow.analysisDocument,
        independentAnswerDocument: workflow.independentAnswerDocument,
        reviewDocument: workflow.reviewDocument,
      }),
      (error) => error?.code === 'INVALID_FINAL_CONTENT'
        && error.issues.some((issue) => issue.code === 'FILE_UNAVAILABLE'),
    );
  });
});
