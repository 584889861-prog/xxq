import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { sealAiTrainerBlindAnswer } from '../seal-ai-trainer-blind-answer.mjs';
import { computeInputContentHash } from './hash.mjs';

const QUESTION_NUMBER = 5;
const QUESTION_TEXT = '下面属于工匠精神的基本内涵的是（ ）。';
const QUESTION_OPTIONS = [
  { key: 'A', text: '无私' },
  { key: 'B', text: '畏权' },
  { key: 'C', text: '敬业' },
  { key: 'D', text: '爱法' },
];
const SOURCE_ANSWER = 'C';
const INPUT_CONTENT_HASH = computeInputContentHash({
  question: QUESTION_TEXT,
  options: QUESTION_OPTIONS,
  sourceAnswer: SOURCE_ANSWER,
});
const DRAFT_DOCUMENT = {
  schemaVersion: 1,
  questionNumber: QUESTION_NUMBER,
  reviewerAgent: 'reviewer:q005-isolated',
  reviewStage: 'blind-independent-answer',
  independentAnswer: 'C',
  confidence: 'high',
  rationale: '题干的规范概念指向 C。',
  uncertaintyReasons: [],
  blindReviewDeclaration: {
    authorAnalysisRead: false,
    authorIdentityKnown: false,
    allowedInputs: ['question', 'questionType', 'options'],
  },
  createdAt: '2026-07-14T06:40:00.000Z',
};

async function createFixture() {
  const projectRoot = await mkdtemp(path.join(os.tmpdir(), 'xqq-seal-blind-'));
  const preparedQuestionRoot = path.join(
    projectRoot,
    'tmp',
    'ai-trainer-content-work',
    `q${String(QUESTION_NUMBER).padStart(3, '0')}`,
  );
  const formalQuestionRoot = path.join(
    projectRoot,
    'data',
    'ai-trainer-content',
    'questions',
    `q${String(QUESTION_NUMBER).padStart(3, '0')}`,
  );
  await mkdir(preparedQuestionRoot, { recursive: true });
  await mkdir(formalQuestionRoot, { recursive: true });
  await writeFile(path.join(preparedQuestionRoot, 'input.json'), `${JSON.stringify({
    schemaVersion: 1,
    questionNumber: QUESTION_NUMBER,
    type: '单选',
    question: QUESTION_TEXT,
    options: QUESTION_OPTIONS,
    sourceAnswer: SOURCE_ANSWER,
    inputContentHash: INPUT_CONTENT_HASH,
  }, null, 2)}\n`, 'utf8');
  return {
    projectRoot,
    preparedQuestionRoot,
    formalQuestionRoot,
    inputFilePath: path.join(preparedQuestionRoot, 'input.json'),
    draftFilePath: path.join(preparedQuestionRoot, 'reviewer-independent-answer.draft.json'),
    outputFilePath: path.join(formalQuestionRoot, 'reviewer-independent-answer.json'),
  };
}

test('seals a blind draft by injecting the hidden input commitment', async (testContext) => {
  const fixture = await createFixture();
  testContext.after(async () => rm(fixture.projectRoot, { recursive: true, force: true }));
  await writeFile(fixture.draftFilePath, `${JSON.stringify(DRAFT_DOCUMENT, null, 2)}\n`, 'utf8');

  const result = await sealAiTrainerBlindAnswer({
    projectRoot: fixture.projectRoot,
    questionNumber: QUESTION_NUMBER,
  });
  const sealedDocument = JSON.parse(await readFile(fixture.outputFilePath, 'utf8'));

  assert.equal(result.action, 'created');
  assert.equal(result.questionNumber, QUESTION_NUMBER);
  assert.equal(result.independentAnswer, 'C');
  assert.match(result.independentAnswerContentHash, /^sha256:[a-f0-9]{64}$/u);
  assert.equal(Object.hasOwn(result, 'inputContentHash'), false);
  assert.deepEqual(sealedDocument, {
    schemaVersion: 1,
    questionNumber: QUESTION_NUMBER,
    inputContentHash: INPUT_CONTENT_HASH,
    reviewerAgent: DRAFT_DOCUMENT.reviewerAgent,
    reviewStage: DRAFT_DOCUMENT.reviewStage,
    independentAnswer: DRAFT_DOCUMENT.independentAnswer,
    confidence: DRAFT_DOCUMENT.confidence,
    rationale: DRAFT_DOCUMENT.rationale,
    uncertaintyReasons: DRAFT_DOCUMENT.uncertaintyReasons,
    blindReviewDeclaration: DRAFT_DOCUMENT.blindReviewDeclaration,
    createdAt: DRAFT_DOCUMENT.createdAt,
  });
});

test('refuses answer-bearing, mismatched, or invalid blind drafts', async (testContext) => {
  const fixture = await createFixture();
  testContext.after(async () => rm(fixture.projectRoot, { recursive: true, force: true }));

  for (const [draftDocument, expectedCode] of [
    [{ ...DRAFT_DOCUMENT, inputContentHash: INPUT_CONTENT_HASH }, 'INVALID_BLIND_ANSWER_DRAFT'],
    [{ ...DRAFT_DOCUMENT, questionNumber: 6 }, 'BLIND_ANSWER_QUESTION_MISMATCH'],
    [{ ...DRAFT_DOCUMENT, independentAnswer: 'Z' }, 'INVALID_BLIND_ANSWER_DRAFT'],
  ]) {
    await writeFile(fixture.draftFilePath, `${JSON.stringify(draftDocument)}\n`, 'utf8');
    await assert.rejects(
      sealAiTrainerBlindAnswer({
        projectRoot: fixture.projectRoot,
        questionNumber: QUESTION_NUMBER,
      }),
      { code: expectedCode },
    );
  }
});

test('refuses replacement unless it is explicit', async (testContext) => {
  const fixture = await createFixture();
  testContext.after(async () => rm(fixture.projectRoot, { recursive: true, force: true }));
  await writeFile(fixture.draftFilePath, `${JSON.stringify(DRAFT_DOCUMENT)}\n`, 'utf8');
  await sealAiTrainerBlindAnswer({
    projectRoot: fixture.projectRoot,
    questionNumber: QUESTION_NUMBER,
  });

  await assert.rejects(
    sealAiTrainerBlindAnswer({
      projectRoot: fixture.projectRoot,
      questionNumber: QUESTION_NUMBER,
    }),
    { code: 'BLIND_ANSWER_EXISTS' },
  );

  const result = await sealAiTrainerBlindAnswer({
    projectRoot: fixture.projectRoot,
    questionNumber: QUESTION_NUMBER,
    replace: true,
  });
  assert.equal(result.action, 'replaced');
});

test('allows only one concurrent first seal to create the formal answer', async (testContext) => {
  const fixture = await createFixture();
  testContext.after(async () => rm(fixture.projectRoot, { recursive: true, force: true }));
  await writeFile(fixture.draftFilePath, `${JSON.stringify(DRAFT_DOCUMENT)}\n`, 'utf8');

  const sealingResults = await Promise.allSettled([
    sealAiTrainerBlindAnswer({
      projectRoot: fixture.projectRoot,
      questionNumber: QUESTION_NUMBER,
    }),
    sealAiTrainerBlindAnswer({
      projectRoot: fixture.projectRoot,
      questionNumber: QUESTION_NUMBER,
    }),
  ]);

  const fulfilledResults = sealingResults.filter((result) => result.status === 'fulfilled');
  const rejectedResults = sealingResults.filter((result) => result.status === 'rejected');
  assert.equal(fulfilledResults.length, 1);
  assert.equal(rejectedResults.length, 1);
  assert.equal(rejectedResults[0].reason.code, 'BLIND_ANSWER_EXISTS');
});

test('rejects a prepared input whose answer is outside the option set', async (testContext) => {
  const fixture = await createFixture();
  testContext.after(async () => rm(fixture.projectRoot, { recursive: true, force: true }));
  const inputDocument = JSON.parse(await readFile(fixture.inputFilePath, 'utf8'));
  inputDocument.sourceAnswer = 'Z';
  inputDocument.inputContentHash = computeInputContentHash({
    question: inputDocument.question,
    options: inputDocument.options,
    sourceAnswer: inputDocument.sourceAnswer,
  });
  await writeFile(fixture.inputFilePath, `${JSON.stringify(inputDocument)}\n`, 'utf8');
  await writeFile(fixture.draftFilePath, `${JSON.stringify(DRAFT_DOCUMENT)}\n`, 'utf8');

  await assert.rejects(
    sealAiTrainerBlindAnswer({
      projectRoot: fixture.projectRoot,
      questionNumber: QUESTION_NUMBER,
    }),
    { code: 'INVALID_BLIND_ANSWER_INPUT' },
  );
});

test('rejects a draft timestamp that is not a date-time', async (testContext) => {
  const fixture = await createFixture();
  testContext.after(async () => rm(fixture.projectRoot, { recursive: true, force: true }));
  await writeFile(fixture.draftFilePath, `${JSON.stringify({
    ...DRAFT_DOCUMENT,
    createdAt: '2026-07-14',
  })}\n`, 'utf8');

  await assert.rejects(
    sealAiTrainerBlindAnswer({
      projectRoot: fixture.projectRoot,
      questionNumber: QUESTION_NUMBER,
    }),
    { code: 'INVALID_BLIND_ANSWER_DRAFT' },
  );
});
