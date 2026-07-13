import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  loadAiTrainerBlindInput,
  projectAiTrainerBlindInput,
} from '../print-ai-trainer-blind-input.mjs';

const QUESTION_NUMBER = 5;
const SOURCE_INPUT_DOCUMENT = {
  schemaVersion: 1,
  questionNumber: QUESTION_NUMBER,
  type: '单选',
  question: '工匠精神的基本内涵包括（ ）。',
  options: [
    { key: 'A', text: '无私', isReference: false },
    { key: 'B', text: '畏权', isReference: false },
    { key: 'C', text: '敬业', isReference: true },
    { key: 'D', text: '爱法', isReference: false },
  ],
  sourceAnswer: 'C',
  classification: {
    chapter: '职业道德',
    knowledgePoint: '工匠精神',
  },
  inputContentHash: `sha256:${'a'.repeat(64)}`,
  referenceAnswer: 'C',
  explanation: '本题答案为 C。',
};

async function createTemporaryProjectRoot() {
  const projectRoot = await mkdtemp(path.join(os.tmpdir(), 'xqq-blind-input-'));
  const questionDirectory = path.join(
    projectRoot,
    'tmp',
    'ai-trainer-content-work',
    `q${String(QUESTION_NUMBER).padStart(3, '0')}`,
  );
  await mkdir(questionDirectory, { recursive: true });
  return { projectRoot, questionDirectory };
}

test('projects only the answer-free question view', () => {
  const blindInput = projectAiTrainerBlindInput(SOURCE_INPUT_DOCUMENT, QUESTION_NUMBER);

  assert.deepEqual(blindInput, {
    schemaVersion: 1,
    questionNumber: QUESTION_NUMBER,
    type: '单选',
    question: '工匠精神的基本内涵包括（ ）。',
    options: [
      { key: 'A', text: '无私' },
      { key: 'B', text: '畏权' },
      { key: 'C', text: '敬业' },
      { key: 'D', text: '爱法' },
    ],
  });
  assert.doesNotMatch(
    JSON.stringify(blindInput),
    /sourceAnswer|referenceAnswer|isReference|explanation|classification|inputContentHash/u,
  );
});

test('returns cloned options so the answer-free view cannot mutate the sealed input', () => {
  const blindInput = projectAiTrainerBlindInput(SOURCE_INPUT_DOCUMENT, QUESTION_NUMBER);

  blindInput.options[0].text = '已修改';

  assert.equal(SOURCE_INPUT_DOCUMENT.options[0].text, '无私');
});

test('rejects an invalid or mismatched sealed input', () => {
  assert.throws(
    () => projectAiTrainerBlindInput({ ...SOURCE_INPUT_DOCUMENT, questionNumber: 6 }, QUESTION_NUMBER),
    { code: 'BLIND_INPUT_QUESTION_MISMATCH' },
  );
  assert.throws(
    () => projectAiTrainerBlindInput({ ...SOURCE_INPUT_DOCUMENT, options: [] }, QUESTION_NUMBER),
    { code: 'INVALID_BLIND_INPUT_SOURCE' },
  );
});

test('loads the fixed prepared path and strips answer-bearing fields', async (testContext) => {
  const { projectRoot, questionDirectory } = await createTemporaryProjectRoot();
  testContext.after(async () => rm(projectRoot, { recursive: true, force: true }));
  await writeFile(
    path.join(questionDirectory, 'input.json'),
    `${JSON.stringify(SOURCE_INPUT_DOCUMENT, null, 2)}\n`,
    'utf8',
  );

  const blindInput = await loadAiTrainerBlindInput({ projectRoot, questionNumber: QUESTION_NUMBER });

  assert.equal(blindInput.questionNumber, QUESTION_NUMBER);
  assert.deepEqual(blindInput.options[2], { key: 'C', text: '敬业' });
  assert.equal(Object.hasOwn(blindInput, 'sourceAnswer'), false);
});

test('rejects a symbolic-link prepared input', async (testContext) => {
  const { projectRoot, questionDirectory } = await createTemporaryProjectRoot();
  testContext.after(async () => rm(projectRoot, { recursive: true, force: true }));
  const externalInputPath = path.join(projectRoot, 'external-input.json');
  await writeFile(externalInputPath, JSON.stringify(SOURCE_INPUT_DOCUMENT), 'utf8');
  try {
    await symlink(externalInputPath, path.join(questionDirectory, 'input.json'), 'file');
  } catch (error) {
    if (error?.code === 'EPERM') {
      testContext.skip('Windows does not allow creating symbolic links in this environment.');
      return;
    }
    throw error;
  }

  await assert.rejects(
    loadAiTrainerBlindInput({ projectRoot, questionNumber: QUESTION_NUMBER }),
    { code: 'UNSAFE_BLIND_INPUT_FILE' },
  );
});
