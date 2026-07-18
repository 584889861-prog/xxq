import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  compileAiTrainerContent,
  compileQuestion,
  OUTPUT_PATHS,
  renderStructuredExplanation,
} from './compile.mjs';
import { computeInputContentHash } from './hash.mjs';
import {
  runCompileAiTrainerContent,
  writeCompiledArtifactsTransaction,
} from '../compile-ai-trainer-content.mjs';

const TINY_WEBP = Buffer.from(
  'UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEAAUAmJQBOgCHwAP7+4AAAAA==',
  'base64',
);
const SHA256_PATTERN = /^sha256:[a-f0-9]{64}$/u;
const QUALITY_GATE_IDS = [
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

const contentDocument = {
  questionNumber: 1,
  status: 'corrected',
  finalAnswer: 'B',
  gradingAnswer: 'B',
  explanation: {
    examPoint: '测试考点',
    reasoningSteps: ['识别条件。', '对照定义。'],
    terminology: [{
      term: '专业名词',
      definition: '定义。',
      mechanism: '机制。',
      boundary: '边界。',
      relatedConcepts: ['关联概念'],
    }],
    optionAnalyses: [
      { optionKey: 'A', conclusion: 'incorrect', reason: 'A 不符合。' },
      { optionKey: 'B', conclusion: 'correct', reason: 'B 符合。' },
    ],
    relatedKnowledgePoints: ['关联知识'],
    commonPitfalls: ['易错点'],
    memoryAid: '记忆口诀。',
  },
  evidence: [{
    evidenceId: 'q001-evidence-01',
    sourceId: 'official-source',
    sourceUrl: 'https://example.com/course.pdf',
    locator: { kind: 'page', pageNumber: 7, sectionTitle: '章节' },
    excerpt: '证据摘录。',
    supportsClaims: ['支持结论'],
  }],
  visualExplanation: {
    sourceType: 'generated-board',
    conceptBindings: [{ concept: '专业名词', teachingPurpose: '教学', visualElement: '流程箭头' }],
    generatedSource: { promptVersion: 'ai-board-v1' },
    publishedWebpPath: 'data/raw/images/ai-trainer-q001-teaching.webp',
    instructionalSummary: '流程教学图。',
  },
};

test('synchronizes every answer representation for an approved correction', () => {
  const compiled = compileQuestion({
    rawQuestion: {
      questionNumber: 1,
      options: [
        { key: 'A', text: '甲', html: '甲', isReference: true },
        { key: 'B', text: '乙', html: '乙', isReference: false },
      ],
      referenceAnswer: 'A',
    },
    contentDocument,
  });

  assert.equal(compiled.referenceAnswer, 'B');
  assert.equal(compiled.answerText, '参考答案：B');
  assert.match(compiled.answerHtml, /参考答案：B/u);
  assert.equal(compiled.options.find((option) => option.key === 'B')?.isReference, true);
  assert.equal(compiled.options.find((option) => option.key === 'A')?.isReference, false);
});

test('renders evidence and teaching image without accepting agent HTML', () => {
  const unsafeContentDocument = structuredClone(contentDocument);
  unsafeContentDocument.explanation.examPoint = '<script>alert(1)</script>考点';
  unsafeContentDocument.explanation.terminology[0].definition = '<img src=x onerror=alert(1)>定义';

  const rendered = renderStructuredExplanation(unsafeContentDocument);

  assert.match(rendered.explanation, /专业名词：/u);
  assert.match(rendered.explanationHtml, /ai-trainer-q001-teaching\.webp/u);
  assert.doesNotMatch(rendered.explanationHtml, /<script|onerror=|onclick=|javascript:/iu);
  assert.match(rendered.explanationHtml, /&lt;script&gt;/u);
});

function hashBuffer(buffer) {
  return `sha256:${createHash('sha256').update(buffer).digest('hex')}`;
}

function createRawQuestion(questionNumber, referenceAnswer) {
  return {
    questionNumber,
    type: '单选',
    question: `第 ${questionNumber} 题`,
    questionHtml: `<p>第 ${questionNumber} 题</p>`,
    options: [
      { key: 'A', text: '甲', html: '甲', isReference: referenceAnswer === 'A' },
      { key: 'B', text: '乙', html: '乙', isReference: referenceAnswer === 'B' },
    ],
    referenceAnswer,
    answerText: `参考答案：${referenceAnswer}`,
    answerHtml: `<p>参考答案：${referenceAnswer}</p>`,
    explanation: '旧解析不得保留。',
    explanationHtml: '<p>旧解析不得保留。</p>',
    pageHref: `pdf-page:${questionNumber};source-question:${questionNumber}`,
    images: [],
  };
}

function createQualityGates() {
  return Object.fromEntries(QUALITY_GATE_IDS.map((qualityGateId) => [
    qualityGateId,
    { passed: true, notes: `${qualityGateId} 已通过。` },
  ]));
}

function createContentDocument({ rawQuestion, status, finalAnswer, imageHash }) {
  const questionNumber = rawQuestion.questionNumber;
  const originalAnswer = rawQuestion.referenceAnswer;
  const isAmbiguous = status === 'ambiguous';
  const isCorrected = status === 'corrected';
  const formattedQuestionNumber = String(questionNumber).padStart(3, '0');
  return {
    schemaVersion: 1,
    questionNumber,
    inputContentHash: computeInputContentHash({
      question: rawQuestion.question,
      options: rawQuestion.options,
      sourceAnswer: originalAnswer,
    }),
    authorAgent: `author:fixture-${formattedQuestionNumber}`,
    reviewerAgent: `reviewer:fixture-${formattedQuestionNumber}`,
    adjudicatorAgent: isCorrected || isAmbiguous
      ? `adjudicator:fixture-${formattedQuestionNumber}`
      : null,
    status,
    originalAnswer,
    authorAnswer: isAmbiguous ? null : finalAnswer,
    reviewerAnswer: isAmbiguous ? null : finalAnswer,
    finalAnswer: isAmbiguous ? null : finalAnswer,
    gradingAnswer: isAmbiguous ? null : finalAnswer,
    correction: {
      required: isCorrected,
      originalAnswer,
      newAnswer: isAmbiguous ? null : finalAnswer,
      reason: isCorrected ? `第 ${questionNumber} 题原答案与权威定义不一致。` : null,
      evidenceIds: isCorrected ? [`q${formattedQuestionNumber}-evidence-01`] : [],
    },
    classification: {
      chapter: `正式章节 ${questionNumber}`,
      knowledgePoint: `正式知识点 ${questionNumber}`,
      secondaryChapter: null,
      difficulty: '中等',
      tags: ['人工智能训练师初赛'],
    },
    explanation: {
      examPoint: `第 ${questionNumber} 题正式考点`,
      reasoningSteps: ['识别题干条件。', '对照权威定义。'],
      terminology: [{
        term: `术语 ${questionNumber}`,
        definition: '定义说明。',
        mechanism: '机制说明。',
        boundary: '边界说明。',
        relatedConcepts: ['关联概念'],
      }],
      optionAnalyses: [
        { optionKey: 'A', conclusion: finalAnswer === 'A' ? 'correct' : 'incorrect', reason: 'A 项说明。' },
        { optionKey: 'B', conclusion: finalAnswer === 'B' ? 'correct' : 'incorrect', reason: 'B 项说明。' },
      ],
      relatedKnowledgePoints: ['关联知识'],
      commonPitfalls: ['不要混淆相邻定义。'],
      memoryAid: '先看定义，再看边界。',
    },
    evidence: [{
      evidenceId: `q${formattedQuestionNumber}-evidence-01`,
      sourceId: 'official-source',
      sourceUrl: 'https://example.com/course.pdf',
      locator: { kind: 'page', pageNumber: questionNumber + 5, sectionTitle: '权威定义' },
      excerpt: `第 ${questionNumber} 题证据摘录。`,
      excerptSha256: `sha256:${String(questionNumber).repeat(64).slice(0, 64)}`,
      sourceArtifactSha256: null,
      localRelativePath: null,
      retrievedAt: '2026-07-13T10:00:00.000+08:00',
      usageBoundary: '仅用于短摘录核验。',
      supportsClaims: ['支持正式答案和术语定义'],
    }],
    visualExplanation: {
      sourceType: 'generated-board',
      conceptBindings: [{ concept: `术语 ${questionNumber}`, teachingPurpose: '解释流程', visualElement: '定义框与箭头' }],
      retrievalDecision: {
        searched: true,
        candidates: [{ sourceUrl: 'https://example.com/course.pdf', decision: 'rejected', reason: '没有教学流程图。' }],
        rejectionSummary: '未找到可复用图，生成板书图。',
      },
      coursewareSource: null,
      generatedSource: {
        promptVersion: 'ai-board-v1',
        promptRelativePath: `data/ai-trainer-content/questions/q${formattedQuestionNumber}/visuals/prompt-v1.txt`,
        sourceAssetPath: `data/ai-trainer-content/questions/q${formattedQuestionNumber}/visuals/teaching-source.png`,
        sourceAssetSha256: `sha256:${String(questionNumber + 3).repeat(64).slice(0, 64)}`,
        requiredStructures: ['flow', 'comparison', 'arrows'],
      },
      publishedWebpPath: `data/raw/images/ai-trainer-q${formattedQuestionNumber}-teaching.webp`,
      publishedWebpSha256: imageHash,
      instructionalSummary: `第 ${questionNumber} 题定义、流程与选项区别板书图。`,
    },
    qualityGates: createQualityGates(),
    provenance: {
      analysisContentHash: `sha256:${'a'.repeat(64)}`,
      independentAnswerContentHash: `sha256:${'b'.repeat(64)}`,
      reviewContentHash: `sha256:${'c'.repeat(64)}`,
      reviewedContentHash: `sha256:${'a'.repeat(64)}`,
      adjudicationContentHash: isCorrected || isAmbiguous ? `sha256:${'d'.repeat(64)}` : null,
    },
    resolvedAt: `2026-07-13T10:3${questionNumber}:00.000+08:00`,
  };
}

async function createCompileFixture(testContext) {
  const projectRoot = await mkdtemp(path.join(os.tmpdir(), 'ai-content-compile-'));
  testContext.after(() => rm(projectRoot, { recursive: true, force: true }));
  const rawQuestions = [
    createRawQuestion(1, 'A'),
    createRawQuestion(2, 'A'),
    createRawQuestion(3, 'B'),
  ];
  const imageBuffers = rawQuestions.map((rawQuestion) => Buffer.concat([
    TINY_WEBP,
    Buffer.from([rawQuestion.questionNumber]),
  ]));
  for (const [questionIndex, rawQuestion] of rawQuestions.entries()) {
    const imagePath = path.join(
      projectRoot,
      'data',
      'raw',
      'images',
      `ai-trainer-q${String(rawQuestion.questionNumber).padStart(3, '0')}-teaching.webp`,
    );
    await mkdir(path.dirname(imagePath), { recursive: true });
    await writeFile(imagePath, imageBuffers[questionIndex]);
  }
  const rawQuestionBank = {
    meta: {
      sourceUrl: 'local-pdf:fixture.pdf',
      examId: 2026070501,
      title: '人工智能训练师测试题库',
      total: 3,
      typeCounts: { 判断: 0, 单选: 3, 多选: 0, 填空: 0, 拖拽: 0, 连线: 0 },
    },
    questions: rawQuestions,
  };
  const classificationItems = rawQuestions.map((rawQuestion) => ({
    questionNumber: rawQuestion.questionNumber,
    chapter: '旧章节',
    knowledgePoint: '旧知识点',
    tags: ['旧标签'],
    difficulty: '中等',
    matchedTerms: [],
    sourceField: 'pdf',
    secondaryChapter: null,
    confidence: 0.5,
  }));
  const contentDocuments = [
    createContentDocument({ rawQuestion: rawQuestions[0], status: 'corrected', finalAnswer: 'B', imageHash: hashBuffer(imageBuffers[0]) }),
    createContentDocument({ rawQuestion: rawQuestions[1], status: 'approved', finalAnswer: 'A', imageHash: hashBuffer(imageBuffers[1]) }),
    createContentDocument({ rawQuestion: rawQuestions[2], status: 'ambiguous', finalAnswer: null, imageHash: hashBuffer(imageBuffers[2]) }),
  ];
  return {
    projectRoot,
    rawQuestionBank,
    classificationItems,
    contentDocuments,
    sourceCatalog: {
      schemaVersion: 1,
      sources: [{ sourceId: 'official-source', title: '官方课程', sourceType: 'official-course' }],
    },
  };
}

test('compiles confirmed, corrected, and ambiguous outcomes into synchronized deterministic artifacts', async (testContext) => {
  const fixture = await createCompileFixture(testContext);
  fixture.contentDocuments[1].reviewerAnswer = 'B';
  fixture.contentDocuments[1].adjudicatorAgent = 'adjudicator:fixture-002';
  fixture.contentDocuments[1].selectionCaveat = '按通常教材口径选择 A，特殊实现不改变本题最佳答案。';
  const compilationInput = {
    ...fixture,
    expectedQuestionNumbers: [1, 2, 3],
  };

  const firstArtifacts = compileAiTrainerContent(compilationInput);
  const secondArtifacts = compileAiTrainerContent(compilationInput);

  assert.deepEqual(secondArtifacts, firstArtifacts);
  assert.equal(fixture.rawQuestionBank.questions[0].referenceAnswer, 'A');
  const correctedQuestion = firstArtifacts.rawQuestionBank.questions[0];
  assert.equal(correctedQuestion.referenceAnswer, 'B');
  assert.equal(correctedQuestion.gradingEligible, true);
  assert.equal(correctedQuestion.options[1].isReference, true);
  const confirmedQuestion = firstArtifacts.rawQuestionBank.questions[1];
  assert.equal(confirmedQuestion.referenceAnswer, 'A');
  assert.equal(confirmedQuestion.contentStatus, 'confirmed');
  assert.equal(
    firstArtifacts.structuredExplanationIndex.questions[1].answerDecision.independentAnswer,
    'B',
  );
  assert.equal(
    firstArtifacts.structuredExplanationIndex.questions[1].answerDecision.reason,
    '第 2 题正式考点',
  );
  assert.equal(
    firstArtifacts.structuredExplanationIndex.questions[1].explanation.coreConclusion,
    '第 2 题正式考点',
  );
  assert.doesNotMatch(
    JSON.stringify(firstArtifacts.structuredExplanationIndex.questions),
    /最终答案为|确认原答案|第三方裁决维持原答案/u,
  );
  assert.equal(
    firstArtifacts.structuredExplanationIndex.questions[1].answerDecision.selectionCaveat,
    '按通常教材口径选择 A，特殊实现不改变本题最佳答案。',
  );
  const ambiguousQuestion = firstArtifacts.rawQuestionBank.questions[2];
  assert.equal(ambiguousQuestion.referenceAnswer, null);
  assert.equal(ambiguousQuestion.gradingEligible, false);
  assert.equal(ambiguousQuestion.options.every((option) => option.isReference === false), true);
  assert.doesNotMatch(ambiguousQuestion.answerText, /参考答案|B/u);

  assert.equal(firstArtifacts.classificationItems[0].chapter, '正式章节 1');
  assert.equal(firstArtifacts.classificationItems[2].tags.includes('疑义待确认'), true);
  assert.equal(firstArtifacts.structuredExplanationIndex.questions[2].gradingEligible, false);
  assert.equal(firstArtifacts.structuredExplanationIndex.questions[2].answerDecision.gradingAnswer, null);
  assert.equal(
    firstArtifacts.structuredExplanationIndex.questions[0].analysisContentHash,
    fixture.contentDocuments[0].provenance.analysisContentHash,
  );
  assert.notEqual(
    firstArtifacts.structuredExplanationIndex.questions[0].analysisContentHash,
    firstArtifacts.structuredExplanationIndex.questions[0].contentHash,
  );
  assert.deepEqual(firstArtifacts.manifest.counts, {
    sourceQuestionCount: 3,
    compiledQuestionCount: 3,
    confirmedCount: 1,
    correctedCount: 1,
    ambiguousCount: 1,
    gradingEligibleCount: 2,
    teachingImageCount: 3,
  });
  assert.match(firstArtifacts.manifest.contentAggregateHash, SHA256_PATTERN);
  assert.equal(firstArtifacts.manifest.teachingImages.length, 3);
  assert.equal(firstArtifacts.manifest.teachingImages.every((image) => SHA256_PATTERN.test(image.sha256)), true);
  assert.equal(firstArtifacts.manifest.files.some((file) => (
    file.relativePath === 'data/raw/ai_trainer_preliminary_500_questions.json'
      && SHA256_PATTERN.test(file.sha256)
  )), true);
  assert.equal(firstArtifacts.contentValidationReport.valid, true);
  assert.equal(firstArtifacts.answerCorrectionsReport.count, 1);
  assert.equal(firstArtifacts.ambiguousQuestionsReport.count, 1);
});

test('available scope compiles only finalized question directories', async (testContext) => {
  const fixture = await createCompileFixture(testContext);
  const sourceFiles = {
    'data/raw/ai_trainer_preliminary_500_questions.json': fixture.rawQuestionBank,
    'data/classified/ai-trainer-question-classification.json': fixture.classificationItems,
    'data/ai-trainer-content/source-catalog.json': fixture.sourceCatalog,
    'data/ai-trainer-content/questions/q001/content.json': fixture.contentDocuments[0],
    'data/ai-trainer-content/questions/q003/content.json': fixture.contentDocuments[2],
  };
  for (const [relativePath, document] of Object.entries(sourceFiles)) {
    const filePath = path.join(fixture.projectRoot, ...relativePath.split('/'));
    await mkdir(path.dirname(filePath), { recursive: true });
    await writeFile(filePath, `${JSON.stringify(document, null, 2)}\n`);
  }

  const compileResult = await runCompileAiTrainerContent({
    projectRoot: fixture.projectRoot,
    scope: 'available',
  });
  const structuredIndex = JSON.parse(await readFile(
    path.join(fixture.projectRoot, ...OUTPUT_PATHS.structuredIndex.split('/')),
    'utf8',
  ));

  assert.equal(compileResult.questionCount, 2);
  assert.deepEqual(
    structuredIndex.questions.map((question) => question.questionNumber),
    [1, 3],
  );
});

test('recompiles updated audited content from compiled outputs without trusting prior generated fields', async (testContext) => {
  const fixture = await createCompileFixture(testContext);
  const initialArtifacts = compileAiTrainerContent({
    ...fixture,
    expectedQuestionNumbers: [1, 2, 3],
  });
  const updatedContentDocuments = structuredClone(fixture.contentDocuments);
  updatedContentDocuments[0].explanation.examPoint = '第 1 题更新后的正式考点';
  updatedContentDocuments[0].resolvedAt = '2026-07-13T12:00:00.000+08:00';
  const previouslyCompiledRawQuestionBank = structuredClone(initialArtifacts.rawQuestionBank);
  for (const previouslyCompiledQuestion of previouslyCompiledRawQuestionBank.questions) {
    delete previouslyCompiledQuestion.sourceAnswer;
    delete previouslyCompiledQuestion.sourceInputContentHash;
  }
  const recompilationInput = {
    ...fixture,
    rawQuestionBank: previouslyCompiledRawQuestionBank,
    classificationItems: initialArtifacts.classificationItems,
    contentDocuments: updatedContentDocuments,
    expectedQuestionNumbers: [1, 2, 3],
  };

  const firstRecompilation = compileAiTrainerContent(recompilationInput);
  const secondRecompilation = compileAiTrainerContent(recompilationInput);

  assert.deepEqual(secondRecompilation, firstRecompilation);
  assert.notEqual(
    firstRecompilation.rawQuestionBank.questions[0].compiledContentHash,
    initialArtifacts.rawQuestionBank.questions[0].compiledContentHash,
  );
  assert.match(
    firstRecompilation.rawQuestionBank.questions[0].explanation,
    /更新后的正式考点/u,
  );
  assert.equal(
    firstRecompilation.rawQuestionBank.questions[0].sourceAnswer,
    fixture.contentDocuments[0].originalAnswer,
  );
  assert.equal(
    firstRecompilation.rawQuestionBank.questions[0].sourceInputContentHash,
    fixture.contentDocuments[0].inputContentHash,
  );
});

test('rejects tampering with an immutable compiled question, option, or source answer', async (testContext) => {
  const fixture = await createCompileFixture(testContext);
  const initialArtifacts = compileAiTrainerContent({
    ...fixture,
    expectedQuestionNumbers: [1, 2, 3],
  });
  const tamperingProbes = [
    (rawQuestion) => { rawQuestion.question = '被篡改的题干'; },
    (rawQuestion) => { rawQuestion.options[0].text = '被篡改的选项'; },
    (rawQuestion) => { rawQuestion.sourceAnswer = 'B'; },
  ];
  for (const tamper of tamperingProbes) {
    const tamperedRawQuestionBank = structuredClone(initialArtifacts.rawQuestionBank);
    tamper(tamperedRawQuestionBank.questions[0]);
    assert.throws(
      () => compileAiTrainerContent({
        ...fixture,
        rawQuestionBank: tamperedRawQuestionBank,
        classificationItems: initialArtifacts.classificationItems,
        expectedQuestionNumbers: [1, 2, 3],
      }),
      (error) => error?.code === 'COMPILED_SOURCE_INPUT_MISMATCH',
    );
  }
});

test('rejects unsafe agent content, noncanonical teaching paths, and incorrect actual image hashes', async (testContext) => {
  const fixture = await createCompileFixture(testContext);

  const unsafeContentInput = structuredClone(fixture);
  unsafeContentInput.contentDocuments[0].explanation.examPoint = '<svg onload=alert(1)>危险</svg>';
  assert.throws(
    () => compileAiTrainerContent({ ...unsafeContentInput, expectedQuestionNumbers: [1, 2, 3] }),
    (error) => error?.code === 'UNSAFE_AGENT_CONTENT',
  );

  const unsafeScriptUrlInput = structuredClone(fixture);
  unsafeScriptUrlInput.projectRoot = fixture.projectRoot;
  unsafeScriptUrlInput.contentDocuments[0].explanation.memoryAid = 'javascript:alert(1)';
  assert.throws(
    () => compileAiTrainerContent({ ...unsafeScriptUrlInput, expectedQuestionNumbers: [1, 2, 3] }),
    (error) => error?.code === 'UNSAFE_AGENT_CONTENT',
  );

  const unsafeImageInput = structuredClone(fixture);
  unsafeImageInput.projectRoot = fixture.projectRoot;
  unsafeImageInput.contentDocuments[0].visualExplanation.publishedWebpPath = 'javascript:alert(1)';
  assert.throws(
    () => compileAiTrainerContent({ ...unsafeImageInput, expectedQuestionNumbers: [1, 2, 3] }),
    (error) => error?.code === 'INVALID_TEACHING_IMAGE_PATH',
  );

  const staleImageInput = structuredClone(fixture);
  staleImageInput.projectRoot = fixture.projectRoot;
  staleImageInput.contentDocuments[0].visualExplanation.publishedWebpSha256 = `sha256:${'0'.repeat(64)}`;
  assert.throws(
    () => compileAiTrainerContent({ ...staleImageInput, expectedQuestionNumbers: [1, 2, 3] }),
    (error) => error?.code === 'ASSET_HASH_MISMATCH',
  );
});

test('rejects a final content document whose review is anchored to a different analysis hash', async (testContext) => {
  const fixture = await createCompileFixture(testContext);
  fixture.contentDocuments[0].provenance.reviewedContentHash = `sha256:${'f'.repeat(64)}`;

  assert.throws(
    () => compileAiTrainerContent({ ...fixture, expectedQuestionNumbers: [1, 2, 3] }),
    (error) => error?.code === 'STALE_REVIEWED_CONTENT_HASH',
  );
});

test('pilot compiler reports every missing formal content document without writing source or output files', async (testContext) => {
  const projectRoot = await mkdtemp(path.join(os.tmpdir(), 'ai-content-missing-'));
  testContext.after(() => rm(projectRoot, { recursive: true, force: true }));
  const pilotQuestionNumbers = [1, 39, 98];
  const rawRelativePath = 'data/raw/ai_trainer_preliminary_500_questions.json';
  const classificationRelativePath = 'data/classified/ai-trainer-question-classification.json';
  const pilotRelativePath = 'data/ai-trainer-content/pilot-question-numbers.json';
  const sourceCatalogRelativePath = 'data/ai-trainer-content/source-catalog.json';
  const originalFiles = {
    [rawRelativePath]: '{"raw":"unchanged"}\n',
    [classificationRelativePath]: '[{"classification":"unchanged"}]\n',
    [pilotRelativePath]: `${JSON.stringify({ schemaVersion: 1, questionNumbers: pilotQuestionNumbers }, null, 2)}\n`,
    [sourceCatalogRelativePath]: '{"schemaVersion":1,"sources":[]}\n',
  };
  for (const [relativePath, contents] of Object.entries(originalFiles)) {
    const filePath = path.join(projectRoot, ...relativePath.split('/'));
    await mkdir(path.dirname(filePath), { recursive: true });
    await writeFile(filePath, contents);
  }

  await assert.rejects(
    runCompileAiTrainerContent({ projectRoot, scope: 'pilot', check: true }),
    (error) => {
      assert.equal(error?.code, 'MISSING_CONTENT_DOCUMENTS');
      assert.deepEqual(error?.missingQuestionNumbers, pilotQuestionNumbers);
      assert.match(error?.message, /q001, q039, q098/u);
      return true;
    },
  );

  for (const [relativePath, contents] of Object.entries(originalFiles)) {
    assert.equal(
      await readFile(path.join(projectRoot, ...relativePath.split('/')), 'utf8'),
      contents,
    );
  }
  for (const outputRelativePath of Object.values(OUTPUT_PATHS).filter((relativePath) => (
    !Object.hasOwn(originalFiles, relativePath)
  ))) {
    await assert.rejects(
      readFile(path.join(projectRoot, ...outputRelativePath.split('/'))),
      (error) => error?.code === 'ENOENT',
    );
  }
});

test('compiled artifact transaction restores every original after an injected mid-write failure', async (testContext) => {
  const projectRoot = await mkdtemp(path.join(os.tmpdir(), 'ai-content-rollback-'));
  testContext.after(() => rm(projectRoot, { recursive: true, force: true }));
  const serializedFiles = {};
  for (const outputRelativePath of Object.values(OUTPUT_PATHS)) {
    const outputPath = path.join(projectRoot, ...outputRelativePath.split('/'));
    await mkdir(path.dirname(outputPath), { recursive: true });
    await writeFile(outputPath, `original:${outputRelativePath}`, 'utf8');
    serializedFiles[outputRelativePath] = `replacement:${outputRelativePath}`;
  }

  await assert.rejects(
    writeCompiledArtifactsTransaction({
      projectRoot,
      serializedFiles,
      afterReplace: ({ outputIndex }) => {
        if (outputIndex === 2) throw new Error('injected write failure');
      },
    }),
    (error) => error?.code === 'COMPILED_ARTIFACT_WRITE_FAILED',
  );

  for (const outputRelativePath of Object.values(OUTPUT_PATHS)) {
    assert.equal(
      await readFile(path.join(projectRoot, ...outputRelativePath.split('/')), 'utf8'),
      `original:${outputRelativePath}`,
    );
  }
});

test('legacy merge entry rejects every invocation and directs callers to the audited compiler', () => {
  const legacyMergePath = path.resolve('scripts/merge-ai-trainer-agent-reviews.mjs');
  for (const commandArguments of [[], ['--force'], ['--scope', 'full']]) {
    const result = spawnSync(process.execPath, [legacyMergePath, ...commandArguments], {
      cwd: path.resolve('.'),
      encoding: 'utf8',
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /LEGACY_AI_TRAINER_MERGE_DISABLED/u);
    assert.match(result.stderr, /npm run ai-trainer:compile/u);
  }
});
