import assert from 'node:assert/strict';
import {
  access,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { importLegacyAiTrainerReviews } from '../import-legacy-ai-trainer-reviews.mjs';
import { prepareAiTrainerContentWork } from '../prepare-ai-trainer-content-work.mjs';
import { loadAiTrainerBlindInput } from '../print-ai-trainer-blind-input.mjs';
import { computeInputContentHash } from './hash.mjs';

const TOTAL_QUESTION_COUNT = 500;
const WORK_ROOT_RELATIVE_PATH = path.join('tmp', 'ai-trainer-content-work');
const FORMAL_STAGE_FILE_NAMES = [
  'analysis.json',
  'reviewer-independent-answer.json',
  'review.json',
  'adjudication.json',
  'content.json',
];

function formatQuestionDirectoryName(questionNumber) {
  return `q${String(questionNumber).padStart(3, '0')}`;
}

function createNestedEncodedTraversal(encodingDepth) {
  let encodedTraversal = '%2e%2e%2foutside/source.pdf';
  for (let encodingLayer = 1; encodingLayer < encodingDepth; encodingLayer += 1) {
    encodedTraversal = encodedTraversal.replaceAll('%', '%25');
  }
  return encodedTraversal;
}

function createRawQuestion(questionNumber) {
  const optionKeys = ['A', 'B', 'C', 'D'];
  const referenceAnswer = questionNumber === 39
    ? 'D'
    : optionKeys[(questionNumber - 1) % optionKeys.length];
  return {
    questionNumber,
    type: questionNumber > 370 ? '判断' : '单选',
    question: `第 ${questionNumber} 题题干`,
    questionHtml: `<p>第 ${questionNumber} 题题干</p>`,
    options: optionKeys.map((optionKey) => ({
      key: optionKey,
      text: `选项 ${optionKey}`,
      html: `选项 ${optionKey}`,
      isReference: referenceAnswer.includes(optionKey),
    })),
    referenceAnswer,
    answerText: `参考答案：${referenceAnswer}`,
    answerHtml: `<p>参考答案：${referenceAnswer}</p>`,
    explanation: '不得进入不可变输入快照的旧流水账解析。',
    explanationHtml: '<p>不得进入不可变输入快照的旧流水账解析。</p>',
    pageHref: `pdf-page:${questionNumber};source-question:${questionNumber}`,
    images: [],
  };
}

function createClassificationItem(questionNumber) {
  return {
    questionNumber,
    chapter: questionNumber === 39 ? '计算机与网络基础' : '人工智能基础',
    knowledgePoint: questionNumber === 39 ? '计算机基础' : '训练师基础',
    tags: ['人工智能训练师初赛'],
    difficulty: '中等',
    matchedTerms: [],
    sourceField: 'pdf',
    secondaryChapter: null,
    confidence: 0.9,
  };
}

async function writeJson(filePath, value) {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

async function createFixtureProject(testContext) {
  const projectRoot = await mkdtemp(path.join(os.tmpdir(), 'xqq-ai-trainer-prepare-'));
  testContext.after(() => rm(projectRoot, { recursive: true, force: true }));
  const rawQuestionBankPath = path.join(projectRoot, 'data', 'raw', 'ai_trainer_preliminary_500_questions.json');
  const classificationPath = path.join(projectRoot, 'data', 'classified', 'ai-trainer-question-classification.json');
  const rawQuestionBank = {
    meta: {
      sourceUrl: 'local-pdf:fixture.pdf',
      examId: 2026070501,
      title: '人工智能训练师初赛理论500题库',
      total: TOTAL_QUESTION_COUNT,
      typeCounts: {
        判断: 130,
        单选: 370,
        多选: 0,
        填空: 0,
        拖拽: 0,
        连线: 0,
      },
    },
    questions: Array.from(
      { length: TOTAL_QUESTION_COUNT },
      (_, questionIndex) => createRawQuestion(questionIndex + 1),
    ),
  };
  const classificationItems = Array.from(
    { length: TOTAL_QUESTION_COUNT },
    (_, questionIndex) => createClassificationItem(questionIndex + 1),
  );
  await writeJson(rawQuestionBankPath, rawQuestionBank);
  await writeJson(classificationPath, classificationItems);
  return {
    projectRoot,
    rawQuestionBank,
    rawQuestionBankPath,
    classificationItems,
    classificationPath,
    workRoot: path.join(projectRoot, WORK_ROOT_RELATIVE_PATH),
  };
}

async function pathExists(targetPath) {
  try {
    await access(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function assertRejectsWithCode(operation, expectedCode, forbiddenAbsolutePaths = []) {
  await assert.rejects(operation, (error) => {
    assert.equal(error?.code, expectedCode);
    for (const forbiddenAbsolutePath of forbiddenAbsolutePaths) {
      assert.equal(String(error?.message).includes(forbiddenAbsolutePath), false);
    }
    return true;
  });
}

test('prepares one immutable input snapshot for all 500 questions including q039', async (testContext) => {
  const fixture = await createFixtureProject(testContext);
  const result = await prepareAiTrainerContentWork({ projectRoot: fixture.projectRoot });

  assert.equal(result.preparedCount, TOTAL_QUESTION_COUNT);
  assert.deepEqual(result.questionNumbers, Array.from({ length: TOTAL_QUESTION_COUNT }, (_, index) => index + 1));
  const questionDirectories = await readdir(fixture.workRoot);
  assert.equal(questionDirectories.length, TOTAL_QUESTION_COUNT);
  assert.equal(questionDirectories[0], 'q001');
  assert.equal(questionDirectories.at(-1), 'q500');

  const q039InputPath = path.join(fixture.workRoot, 'q039', 'input.json');
  const q039InputText = await readFile(q039InputPath, 'utf8');
  const q039Input = JSON.parse(q039InputText);
  assert.deepEqual(q039Input, {
    schemaVersion: 1,
    questionNumber: 39,
    type: '单选',
    question: '第 39 题题干',
    options: [
      { key: 'A', text: '选项 A' },
      { key: 'B', text: '选项 B' },
      { key: 'C', text: '选项 C' },
      { key: 'D', text: '选项 D' },
    ],
    sourceAnswer: 'D',
    classification: createClassificationItem(39),
    inputContentHash: computeInputContentHash({
      question: '第 39 题题干',
      options: [
        { key: 'A', text: '选项 A' },
        { key: 'B', text: '选项 B' },
        { key: 'C', text: '选项 C' },
        { key: 'D', text: '选项 D' },
      ],
      sourceAnswer: 'D',
    }),
  });
  assert.equal('explanation' in q039Input, false);
  assert.equal('questionHtml' in q039Input, false);
  assert.equal(q039Input.options.some((option) => 'html' in option || 'isReference' in option), false);

  await prepareAiTrainerContentWork({ projectRoot: fixture.projectRoot });
  assert.equal(await readFile(q039InputPath, 'utf8'), q039InputText);
  assert.equal(await pathExists(path.join(fixture.projectRoot, 'data', 'ai-trainer-content', 'questions')), false);
});

test('prepares only the requested sorted subset after validating the full inputs', async (testContext) => {
  const fixture = await createFixtureProject(testContext);
  const result = await prepareAiTrainerContentWork({
    projectRoot: fixture.projectRoot,
    questionNumbers: [39, 1],
  });

  assert.equal(result.preparedCount, 2);
  assert.deepEqual(result.questionNumbers, [1, 39]);
  assert.deepEqual(await readdir(fixture.workRoot), ['q001', 'q039']);
  assert.equal(await pathExists(path.join(fixture.workRoot, 'q002', 'input.json')), false);
});

test('preserves compiled historical answers for ambiguous and corrected questions', async (testContext) => {
  const fixture = await createFixtureProject(testContext);
  const ambiguousQuestion = fixture.rawQuestionBank.questions[0];
  const correctedQuestion = fixture.rawQuestionBank.questions[1];

  ambiguousQuestion.sourceAnswer = ambiguousQuestion.referenceAnswer;
  ambiguousQuestion.sourceInputContentHash = computeInputContentHash({
    question: ambiguousQuestion.question,
    options: ambiguousQuestion.options,
    sourceAnswer: ambiguousQuestion.sourceAnswer,
  });
  ambiguousQuestion.compiledContentHash = `sha256:${'a'.repeat(64)}`;
  ambiguousQuestion.referenceAnswer = null;
  ambiguousQuestion.options.forEach((option) => { option.isReference = false; });

  correctedQuestion.sourceAnswer = correctedQuestion.referenceAnswer;
  correctedQuestion.sourceInputContentHash = computeInputContentHash({
    question: correctedQuestion.question,
    options: correctedQuestion.options,
    sourceAnswer: correctedQuestion.sourceAnswer,
  });
  correctedQuestion.compiledContentHash = `sha256:${'b'.repeat(64)}`;
  correctedQuestion.referenceAnswer = 'D';
  correctedQuestion.options.forEach((option) => {
    option.isReference = option.key === correctedQuestion.referenceAnswer;
  });
  await writeJson(fixture.rawQuestionBankPath, fixture.rawQuestionBank);

  await prepareAiTrainerContentWork({
    projectRoot: fixture.projectRoot,
    questionNumbers: [1, 2],
  });

  const ambiguousInput = JSON.parse(await readFile(
    path.join(fixture.workRoot, 'q001', 'input.json'),
    'utf8',
  ));
  const correctedInput = JSON.parse(await readFile(
    path.join(fixture.workRoot, 'q002', 'input.json'),
    'utf8',
  ));
  assert.equal(ambiguousInput.sourceAnswer, 'A');
  assert.equal(correctedInput.sourceAnswer, 'B');
  assert.equal(correctedQuestion.referenceAnswer, 'D');
  assert.equal(ambiguousInput.inputContentHash, ambiguousQuestion.sourceInputContentHash);
  assert.equal(correctedInput.inputContentHash, correctedQuestion.sourceInputContentHash);

  const ambiguousBlindInput = await loadAiTrainerBlindInput({
    projectRoot: fixture.projectRoot,
    questionNumber: 1,
  });
  const correctedBlindInput = await loadAiTrainerBlindInput({
    projectRoot: fixture.projectRoot,
    questionNumber: 2,
  });
  assert.equal(Object.hasOwn(ambiguousBlindInput, 'sourceAnswer'), false);
  assert.equal(Object.hasOwn(correctedBlindInput, 'sourceAnswer'), false);
  assert.equal(JSON.stringify(ambiguousBlindInput).includes('referenceAnswer'), false);
  assert.equal(JSON.stringify(correctedBlindInput).includes('referenceAnswer'), false);
});

test('canonicalizes the historical simple difficulty alias to the schema enum', async (testContext) => {
  const fixture = await createFixtureProject(testContext);
  fixture.classificationItems[0].difficulty = '简单';
  await writeJson(fixture.classificationPath, fixture.classificationItems);

  await prepareAiTrainerContentWork({ projectRoot: fixture.projectRoot, questionNumbers: [1] });

  const inputDocument = JSON.parse(await readFile(
    path.join(fixture.workRoot, 'q001', 'input.json'),
    'utf8',
  ));
  assert.equal(inputDocument.classification.difficulty, '容易');
  assert.equal(fixture.classificationItems[0].difficulty, '简单');
});

test('rejects a bad classification outside the subset before replacing any input', async (testContext) => {
  const fixture = await createFixtureProject(testContext);
  await prepareAiTrainerContentWork({ projectRoot: fixture.projectRoot, questionNumbers: [39] });
  const q039InputPath = path.join(fixture.workRoot, 'q039', 'input.json');
  const originalInputText = await readFile(q039InputPath, 'utf8');

  fixture.classificationItems[499].chapter = '';
  fixture.rawQuestionBank.questions[38].question = '失败运行不得写入的新题干';
  await writeJson(fixture.classificationPath, fixture.classificationItems);
  await writeJson(fixture.rawQuestionBankPath, fixture.rawQuestionBank);

  await assertRejectsWithCode(
    () => prepareAiTrainerContentWork({ projectRoot: fixture.projectRoot, questionNumbers: [39] }),
    'INVALID_CLASSIFICATION_ITEM',
    [fixture.projectRoot],
  );
  assert.equal(await readFile(q039InputPath, 'utf8'), originalInputText);
});

test('validates the complete raw bank and rejects out-of-range subset selections without writes', async (testContext) => {
  const invalidRawFixture = await createFixtureProject(testContext);
  invalidRawFixture.rawQuestionBank.questions[499].questionNumber = 501;
  await writeJson(invalidRawFixture.rawQuestionBankPath, invalidRawFixture.rawQuestionBank);
  await assertRejectsWithCode(
    () => prepareAiTrainerContentWork({ projectRoot: invalidRawFixture.projectRoot, questionNumbers: [39] }),
    'INVALID_RAW_QUESTION_BANK',
    [invalidRawFixture.projectRoot],
  );
  assert.equal(await pathExists(invalidRawFixture.workRoot), false);

  for (const invalidQuestionNumber of [0, 501]) {
    const invalidSelectionFixture = await createFixtureProject(testContext);
    await assertRejectsWithCode(
      () => prepareAiTrainerContentWork({
        projectRoot: invalidSelectionFixture.projectRoot,
        questionNumbers: [invalidQuestionNumber],
      }),
      'INVALID_QUESTION_SELECTION',
      [invalidSelectionFixture.projectRoot],
    );
    assert.equal(await pathExists(invalidSelectionFixture.workRoot), false);
  }
});

test('rejects polluted answer keys anywhere in the complete raw bank before subset writes', async (testContext) => {
  const invalidReferenceAnswers = [
    { label: 'duplicate key', value: 'AA' },
    { label: 'unknown key', value: 'Z' },
    { label: 'noncanonical option order', value: 'BA' },
  ];

  for (const invalidReferenceAnswer of invalidReferenceAnswers) {
    const fixture = await createFixtureProject(testContext);
    fixture.rawQuestionBank.questions[499].referenceAnswer = invalidReferenceAnswer.value;
    await writeJson(fixture.rawQuestionBankPath, fixture.rawQuestionBank);

    await assertRejectsWithCode(
      () => prepareAiTrainerContentWork({ projectRoot: fixture.projectRoot, questionNumbers: [39] }),
      'INVALID_RAW_QUESTION_BANK',
      [fixture.projectRoot],
    );
    assert.equal(
      await pathExists(fixture.workRoot),
      false,
      `${invalidReferenceAnswer.label} must fail before creating the subset work root`,
    );
  }
});

test('rejects an invalid compiled source answer instead of falling back to the reference answer', async (testContext) => {
  const invalidSourceAnswers = [
    { label: 'duplicate key', value: 'AA' },
    { label: 'unknown key', value: 'Z' },
    { label: 'noncanonical option order', value: 'BA' },
  ];

  for (const invalidSourceAnswer of invalidSourceAnswers) {
    const fixture = await createFixtureProject(testContext);
    const compiledQuestion = fixture.rawQuestionBank.questions[499];
    compiledQuestion.sourceAnswer = invalidSourceAnswer.value;
    compiledQuestion.sourceInputContentHash = `sha256:${'c'.repeat(64)}`;
    compiledQuestion.compiledContentHash = `sha256:${'d'.repeat(64)}`;
    await writeJson(fixture.rawQuestionBankPath, fixture.rawQuestionBank);

    await assertRejectsWithCode(
      () => prepareAiTrainerContentWork({ projectRoot: fixture.projectRoot, questionNumbers: [39] }),
      'INVALID_RAW_QUESTION_BANK',
      [fixture.projectRoot],
    );
    assert.equal(
      await pathExists(fixture.workRoot),
      false,
      `${invalidSourceAnswer.label} must not be hidden by a valid compiled reference answer`,
    );
  }
});

test('rejects an invalid compiled reference answer while preserving a valid source answer', async (testContext) => {
  const invalidReferenceAnswers = ['Z', 'BA'];

  for (const invalidReferenceAnswer of invalidReferenceAnswers) {
    const fixture = await createFixtureProject(testContext);
    const compiledQuestion = fixture.rawQuestionBank.questions[499];
    compiledQuestion.sourceAnswer = compiledQuestion.referenceAnswer;
    compiledQuestion.sourceInputContentHash = computeInputContentHash({
      question: compiledQuestion.question,
      options: compiledQuestion.options,
      sourceAnswer: compiledQuestion.sourceAnswer,
    });
    compiledQuestion.compiledContentHash = `sha256:${'e'.repeat(64)}`;
    compiledQuestion.referenceAnswer = invalidReferenceAnswer;
    await writeJson(fixture.rawQuestionBankPath, fixture.rawQuestionBank);

    await assertRejectsWithCode(
      () => prepareAiTrainerContentWork({ projectRoot: fixture.projectRoot, questionNumbers: [39] }),
      'INVALID_RAW_QUESTION_BANK',
      [fixture.projectRoot],
    );
    assert.equal(await pathExists(fixture.workRoot), false);
  }
});

test('rejects invalid difficulty and tag boundaries anywhere before subset writes', async (testContext) => {
  const invalidClassificationMutations = [
    {
      label: 'unknown difficulty',
      mutate: (classificationItem) => { classificationItem.difficulty = '未知'; },
    },
    {
      label: 'empty tags',
      mutate: (classificationItem) => { classificationItem.tags = []; },
    },
    {
      label: 'duplicate tags',
      mutate: (classificationItem) => { classificationItem.tags = ['重复标签', '重复标签']; },
    },
    {
      label: 'too many tags',
      mutate: (classificationItem) => {
        classificationItem.tags = Array.from({ length: 13 }, (_, tagIndex) => `标签${tagIndex + 1}`);
      },
    },
  ];

  for (const invalidClassificationMutation of invalidClassificationMutations) {
    const fixture = await createFixtureProject(testContext);
    invalidClassificationMutation.mutate(fixture.classificationItems[499]);
    await writeJson(fixture.classificationPath, fixture.classificationItems);

    await assertRejectsWithCode(
      () => prepareAiTrainerContentWork({ projectRoot: fixture.projectRoot, questionNumbers: [39] }),
      'INVALID_CLASSIFICATION_ITEM',
      [fixture.projectRoot],
    );
    assert.equal(
      await pathExists(fixture.workRoot),
      false,
      `${invalidClassificationMutation.label} must fail before creating the subset work root`,
    );
  }
});

test('imports an explicitly rooted legacy review only as an unverified draft', async (testContext) => {
  const fixture = await createFixtureProject(testContext);
  await prepareAiTrainerContentWork({ projectRoot: fixture.projectRoot, questionNumbers: [39] });
  const legacyReviewRoot = path.join(fixture.projectRoot, 'external-legacy-reviews');
  const legacyReviewPath = path.join(legacyReviewRoot, 'q039.json');
  const legacyReview = {
    questionNumber: 39,
    status: 'approved',
    referenceAnswer: 'D',
    revisedExplanation: '考点、选项区别、为什么这样选、记忆方法、易错点。',
    ambiguityNotes: '原课件来源尚未建立到本题的完整证据链。',
    suggestedTags: ['计算机基础'],
    confidence: 0.7,
  };
  await writeJson(legacyReviewPath, legacyReview);
  const originalLegacyText = await readFile(legacyReviewPath, 'utf8');

  const result = await importLegacyAiTrainerReviews({
    projectRoot: fixture.projectRoot,
    legacyReviewRoot,
    questionNumbers: [39],
  });

  assert.equal(result.importedCount, 1);
  assert.deepEqual(result.questionNumbers, [39]);
  assert.equal(JSON.stringify(result).includes(legacyReviewRoot), false);
  const questionWorkRoot = path.join(fixture.workRoot, 'q039');
  const importedDraft = JSON.parse(await readFile(path.join(questionWorkRoot, 'legacy-draft.json'), 'utf8'));
  assert.equal(importedDraft.schemaVersion, 1);
  assert.equal(importedDraft.questionNumber, 39);
  assert.equal(importedDraft.status, 'unverified');
  assert.equal(importedDraft.sourceFile, 'q039.json');
  assert.equal(importedDraft.revisedExplanation, legacyReview.revisedExplanation);
  assert.deepEqual(importedDraft.ambiguityNotes, [legacyReview.ambiguityNotes]);
  assert.equal(JSON.stringify(importedDraft).includes('approved'), false);
  assert.equal(await readFile(legacyReviewPath, 'utf8'), originalLegacyText);
  for (const formalStageFileName of FORMAL_STAGE_FILE_NAMES) {
    assert.equal(await pathExists(path.join(questionWorkRoot, formalStageFileName)), false);
  }
  assert.equal(await pathExists(path.join(fixture.projectRoot, 'data', 'ai-trainer-content', 'questions')), false);
});

test('sanitizes active markup, entities, absolute paths, and traversal in legacy plain text', async (testContext) => {
  const fixture = await createFixtureProject(testContext);
  await prepareAiTrainerContentWork({ projectRoot: fixture.projectRoot, questionNumbers: [39] });
  const legacyReviewRoot = path.join(fixture.projectRoot, 'unsafe-text-legacy-reviews');
  const legacyReviewPath = path.join(legacyReviewRoot, 'q039.json');
  const fourLayerEncodedTraversal = createNestedEncodedTraversal(4);
  const overLimitEncodedTraversal = createNestedEncodedTraversal(18);
  const unsafeTextCases = [
    {
      label: 'POSIX absolute path',
      value: '课件位于 /etc/passwd，禁止写入草稿。',
      forbiddenText: '/etc/passwd',
      auditCode: 'ABSOLUTE_PATH_REDACTED',
    },
    {
      label: 'POSIX absolute directory with trailing slash',
      value: '示例 URL 路径为 /news/，禁止写入草稿。',
      forbiddenText: '/news/',
      auditCode: 'ABSOLUTE_PATH_REDACTED',
    },
    {
      label: 'Windows absolute path',
      value: '课件位于 C:\\private\\source.pdf，禁止写入草稿。',
      forbiddenText: 'C:\\private\\source.pdf',
      auditCode: 'ABSOLUTE_PATH_REDACTED',
    },
    {
      label: 'UNC path',
      value: '课件位于 \\\\server\\share\\source.pdf，禁止写入草稿。',
      forbiddenText: '\\\\server\\share\\source.pdf',
      auditCode: 'ABSOLUTE_PATH_REDACTED',
    },
    {
      label: 'file URL',
      value: '课件位于 file:///C:/private/source.pdf，禁止写入草稿。',
      forbiddenText: 'file://',
      auditCode: 'FILE_URL_REDACTED',
    },
    {
      label: 'SVG active markup',
      value: '图示 <svg onload="alert(1)"><circle /></svg> 禁止写入草稿。',
      forbiddenText: '<svg',
      auditCode: 'MARKUP_REDACTED',
    },
    {
      label: 'multiline SVG active markup',
      value: '图示 <svg\nonload="alert(1)"><circle /></svg> 禁止写入草稿。',
      forbiddenText: '<svg',
      auditCode: 'MARKUP_REDACTED',
    },
    {
      label: 'HTML entity',
      value: '实体 &lt;script&gt; 禁止写入草稿。',
      forbiddenText: '&lt;',
      auditCode: 'HTML_ENTITY_REDACTED',
    },
    {
      label: 'relative traversal',
      value: '课件位于 ../outside/source.pdf，禁止写入草稿。',
      forbiddenText: '../outside',
      auditCode: 'PATH_TRAVERSAL_REDACTED',
    },
    {
      label: 'encoded traversal',
      value: '课件位于 %252e%252e%252foutside/source.pdf，禁止写入草稿。',
      forbiddenText: '%252e%252e%252f',
      auditCode: 'PATH_TRAVERSAL_REDACTED',
    },
    {
      label: 'four-layer encoded traversal',
      value: `课件位于 ${fourLayerEncodedTraversal}，禁止写入草稿。`,
      forbiddenText: fourLayerEncodedTraversal,
      auditCode: 'PATH_TRAVERSAL_REDACTED',
    },
    {
      label: 'over-limit encoded traversal',
      value: `课件位于 ${overLimitEncodedTraversal}，禁止写入草稿。`,
      forbiddenText: overLimitEncodedTraversal,
      auditCode: 'PERCENT_ENCODING_REDACTED',
    },
    {
      label: 'control character',
      value: '解析包含\u0000隐藏控制字符。',
      forbiddenText: '\u0000',
      auditCode: 'CONTROL_CHARACTER_REDACTED',
    },
  ];

  for (const unsafeTextCase of unsafeTextCases) {
    await writeJson(legacyReviewPath, {
      questionNumber: 39,
      revisedExplanation: unsafeTextCase.value,
      ambiguityNotes: [],
    });
    await importLegacyAiTrainerReviews({
      projectRoot: fixture.projectRoot,
      legacyReviewRoot,
      questionNumbers: [39],
    });

    const importedDraft = JSON.parse(await readFile(
      path.join(fixture.workRoot, 'q039', 'legacy-draft.json'),
      'utf8',
    ));
    const serializedDraft = JSON.stringify(importedDraft);
    assert.equal(
      serializedDraft.toLowerCase().includes(unsafeTextCase.forbiddenText.toLowerCase()),
      false,
      `${unsafeTextCase.label} must not survive in the imported draft`,
    );
    assert.equal(
      importedDraft.sanitizationNotes.includes(`revisedExplanation:${unsafeTextCase.auditCode}`),
      true,
      `${unsafeTextCase.label} must leave a stable audit note`,
    );
    assert.equal(serializedDraft.includes(fixture.projectRoot), false);
    assert.equal(/<[^>]*>/u.test(importedDraft.revisedExplanation), false);
  }
});

test('requires an explicit legacy root and rejects a filename-question mismatch without path disclosure', async (testContext) => {
  const fixture = await createFixtureProject(testContext);
  await assertRejectsWithCode(
    () => importLegacyAiTrainerReviews({ projectRoot: fixture.projectRoot, questionNumbers: [39] }),
    'LEGACY_REVIEW_ROOT_REQUIRED',
    [fixture.projectRoot],
  );

  const legacyReviewRoot = path.join(fixture.projectRoot, 'mismatched-legacy-reviews');
  await writeJson(path.join(legacyReviewRoot, 'q039.json'), {
    questionNumber: 40,
    revisedExplanation: '错误题号。',
    ambiguityNotes: [],
  });
  await assertRejectsWithCode(
    () => importLegacyAiTrainerReviews({
      projectRoot: fixture.projectRoot,
      legacyReviewRoot,
      questionNumbers: [39],
    }),
    'LEGACY_QUESTION_NUMBER_MISMATCH',
    [fixture.projectRoot, legacyReviewRoot],
  );
  assert.equal(await pathExists(path.join(fixture.workRoot, 'q039', 'legacy-draft.json')), false);
});

test('rejects a qNNN symlink or junction that escapes the explicit legacy root', async (testContext) => {
  const fixture = await createFixtureProject(testContext);
  const legacyReviewRoot = path.join(fixture.projectRoot, 'linked-legacy-reviews');
  const outsideRoot = path.join(fixture.projectRoot, 'outside-legacy-root');
  await mkdir(legacyReviewRoot, { recursive: true });
  await mkdir(outsideRoot, { recursive: true });
  const legacyReviewPath = path.join(legacyReviewRoot, 'q039.json');
  if (process.platform === 'win32') {
    await writeJson(path.join(outsideRoot, 'payload.json'), { questionNumber: 39 });
    await symlink(outsideRoot, legacyReviewPath, 'junction');
  } else {
    const outsideFilePath = path.join(outsideRoot, 'q039.json');
    await writeJson(outsideFilePath, { questionNumber: 39 });
    await symlink(outsideFilePath, legacyReviewPath, 'file');
  }

  await assertRejectsWithCode(
    () => importLegacyAiTrainerReviews({
      projectRoot: fixture.projectRoot,
      legacyReviewRoot,
      questionNumbers: [39],
    }),
    'UNSAFE_LEGACY_REVIEW_FILE',
    [fixture.projectRoot, legacyReviewRoot, outsideRoot],
  );
  assert.equal(await pathExists(path.join(fixture.workRoot, 'q039', 'legacy-draft.json')), false);
});
