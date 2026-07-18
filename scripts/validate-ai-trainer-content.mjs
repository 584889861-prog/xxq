import {
  lstat,
  readFile,
  readdir,
} from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { computeInputContentHash } from './ai-trainer-content/hash.mjs';
import { validateQuestionCollection } from './ai-trainer-content/validate.mjs';

const DEFAULT_PROJECT_ROOT = fileURLToPath(new URL('../', import.meta.url));
const TOTAL_QUESTION_COUNT = 500;
const RAW_BANK_RELATIVE_PATH = 'data/raw/ai_trainer_preliminary_500_questions.json';
const PILOT_RELATIVE_PATH = 'data/ai-trainer-content/pilot-question-numbers.json';
const SOURCE_CATALOG_RELATIVE_PATH = 'data/ai-trainer-content/source-catalog.json';
const FORMAL_CONTENT_ROOT = 'data/ai-trainer-content/questions';
const TEMPORARY_WORK_ROOT = 'tmp/ai-trainer-content-work';
const VALID_STAGES = new Set(['analysis', 'review', 'content']);
const VALID_SCOPES = new Set(['pilot', 'full', 'completed']);
const STAGE_ANCHOR_FILE = Object.freeze({
  analysis: 'analysis.json',
  review: 'review.json',
  content: 'content.json',
});

function createValidationError(code, message, details = {}) {
  const error = new Error(message);
  error.code = code;
  Object.assign(error, details);
  return error;
}

function formatQuestionDirectory(questionNumber) {
  return `q${String(questionNumber).padStart(3, '0')}`;
}

async function readRegularJson(filePath, { optional = false } = {}) {
  try {
    const fileStats = await lstat(filePath);
    if (!fileStats.isFile() || fileStats.isSymbolicLink()) {
      throw createValidationError(
        'UNSAFE_VALIDATION_FILE',
        `Validation input must be a regular file: ${filePath}`,
      );
    }
    return JSON.parse(await readFile(filePath, 'utf8'));
  } catch (error) {
    if (optional && error?.code === 'ENOENT') return undefined;
    if (error?.code === 'UNSAFE_VALIDATION_FILE') throw error;
    throw createValidationError(
      'INVALID_VALIDATION_INPUT',
      `Validation input is missing or invalid JSON: ${filePath}`,
      { cause: error },
    );
  }
}

async function readProjectJson(projectRoot, relativePath, options) {
  return readRegularJson(path.join(projectRoot, ...relativePath.split('/')), options);
}

function normalizeQuestionNumbers(questionNumbers, sourceName) {
  if (!Array.isArray(questionNumbers)
    || questionNumbers.length === 0
    || questionNumbers.some((questionNumber) => (
      !Number.isInteger(questionNumber)
        || questionNumber < 1
        || questionNumber > TOTAL_QUESTION_COUNT
    ))) {
    throw createValidationError(
      'INVALID_QUESTION_SELECTION',
      `${sourceName} must contain question numbers from 1 through 500.`,
    );
  }
  return [...new Set(questionNumbers)].sort((leftNumber, rightNumber) => leftNumber - rightNumber);
}

async function discoverCompletedQuestionNumbers(projectRoot, stage) {
  const contentRootPath = path.join(projectRoot, ...FORMAL_CONTENT_ROOT.split('/'));
  let directoryEntries;
  try {
    directoryEntries = await readdir(contentRootPath, { withFileTypes: true });
  } catch (error) {
    if (error?.code === 'ENOENT') return [];
    throw error;
  }
  const completedQuestionNumbers = [];
  for (const directoryEntry of directoryEntries) {
    const directoryMatch = /^q([0-9]{3})$/u.exec(directoryEntry.name);
    if (!directoryMatch) continue;
    if (!directoryEntry.isDirectory() || directoryEntry.isSymbolicLink()) {
      throw createValidationError(
        'UNSAFE_QUESTION_DIRECTORY',
        `Question package must be a regular directory: ${directoryEntry.name}`,
      );
    }
    const anchorPath = path.join(contentRootPath, directoryEntry.name, STAGE_ANCHOR_FILE[stage]);
    const anchorDocument = await readRegularJson(anchorPath, { optional: true });
    if (anchorDocument !== undefined) completedQuestionNumbers.push(Number(directoryMatch[1]));
  }
  return completedQuestionNumbers.sort((leftNumber, rightNumber) => leftNumber - rightNumber);
}

async function resolveQuestionNumbers({ projectRoot, scope, stage, questionNumber }) {
  if (questionNumber !== undefined) return [questionNumber];
  if (scope === 'full') {
    return Array.from({ length: TOTAL_QUESTION_COUNT }, (_, questionIndex) => questionIndex + 1);
  }
  if (scope === 'completed') {
    return discoverCompletedQuestionNumbers(projectRoot, stage);
  }
  const pilotDocument = await readProjectJson(projectRoot, PILOT_RELATIVE_PATH);
  return normalizeQuestionNumbers(pilotDocument?.questionNumbers, 'Pilot scope');
}

function createQuestionInput(rawQuestion, originalAnswer) {
  if (!rawQuestion) return undefined;
  const options = (rawQuestion.options ?? []).map((option) => ({
    key: option?.key,
    text: option?.text,
  }));
  const questionInput = {
    questionNumber: rawQuestion.questionNumber,
    question: rawQuestion.question,
    options,
    sourceAnswer: originalAnswer,
  };
  return {
    ...questionInput,
    inputContentHash: computeInputContentHash(questionInput),
  };
}

async function loadQuestionPackage({
  projectRoot,
  questionNumber,
  rawQuestion,
  stage,
  requireAssets,
}) {
  const questionDirectory = formatQuestionDirectory(questionNumber);
  const formalQuestionRoot = `${FORMAL_CONTENT_ROOT}/${questionDirectory}`;
  const contentDocument = stage === 'content'
    ? await readProjectJson(projectRoot, `${formalQuestionRoot}/content.json`, { optional: true })
    : undefined;
  const analysisDocument = await readProjectJson(
    projectRoot,
    `${formalQuestionRoot}/analysis.json`,
    { optional: true },
  );
  const originalAnswer = contentDocument?.originalAnswer
    ?? analysisDocument?.answerDecision?.originalAnswer
    ?? rawQuestion?.referenceAnswer;
  const formalInput = await readProjectJson(
    projectRoot,
    `${formalQuestionRoot}/input.json`,
    { optional: true },
  );
  const temporaryInput = formalInput === undefined
    ? await readProjectJson(
      projectRoot,
      `${TEMPORARY_WORK_ROOT}/${questionDirectory}/input.json`,
      { optional: true },
    )
    : undefined;
  const questionInput = formalInput
    ?? temporaryInput
    ?? createQuestionInput(rawQuestion, originalAnswer);
  const includesReview = stage === 'review' || stage === 'content';
  const rawQuestionIsCompiled = rawQuestion
    && (Object.hasOwn(rawQuestion, 'gradingEligible') || Object.hasOwn(rawQuestion, 'contentStatus'));
  return {
    projectRoot,
    requireAssets,
    questionInput,
    analysisDocument,
    independentAnswerDocument: includesReview
      ? await readProjectJson(
        projectRoot,
        `${formalQuestionRoot}/reviewer-independent-answer.json`,
        { optional: true },
      )
      : undefined,
    reviewDocument: includesReview
      ? await readProjectJson(projectRoot, `${formalQuestionRoot}/review.json`, { optional: true })
      : undefined,
    adjudicationDocument: includesReview
      ? await readProjectJson(
        projectRoot,
        `${formalQuestionRoot}/adjudication.json`,
        { optional: true },
      ) ?? null
      : null,
    contentDocument,
    compiledQuestion: stage === 'content' && rawQuestionIsCompiled ? rawQuestion : undefined,
  };
}

function addApprovalIssues(report, questionItems) {
  for (const questionItem of questionItems) {
    const contentStatus = questionItem.contentDocument?.status;
    if (!['approved', 'corrected', 'ambiguous'].includes(contentStatus)) {
      report.issues.push({
        code: 'CONTENT_NOT_APPROVED',
        questionNumber: questionItem.questionInput?.questionNumber ?? null,
        fileField: 'contentDocument.status',
        message: '正式内容必须完成确认、纠错或疑义裁决。',
      });
    }
  }
  report.valid = report.issues.length === 0;
}

export async function runValidateAiTrainerContent({
  projectRoot = DEFAULT_PROJECT_ROOT,
  stage = 'content',
  scope = 'full',
  questionNumber,
  expectedCount,
  requireApproved = false,
  requireAssets = true,
} = {}) {
  if (!VALID_STAGES.has(stage)) {
    throw createValidationError('INVALID_VALIDATION_STAGE', 'Stage must be analysis, review, or content.');
  }
  if (!VALID_SCOPES.has(scope)) {
    throw createValidationError('INVALID_VALIDATION_SCOPE', 'Scope must be pilot, full, or completed.');
  }
  if (questionNumber !== undefined
    && (!Number.isInteger(questionNumber)
      || questionNumber < 1
      || questionNumber > TOTAL_QUESTION_COUNT)) {
    throw createValidationError('INVALID_QUESTION_SELECTION', 'Question number must be from 1 through 500.');
  }
  if (expectedCount !== undefined && (!Number.isInteger(expectedCount) || expectedCount < 0)) {
    throw createValidationError('INVALID_EXPECTED_COUNT', 'Expected count must be a non-negative integer.');
  }
  const resolvedProjectRoot = path.resolve(projectRoot);
  const [rawQuestionBank, sourceCatalog, expectedQuestionNumbers] = await Promise.all([
    readProjectJson(resolvedProjectRoot, RAW_BANK_RELATIVE_PATH),
    readProjectJson(resolvedProjectRoot, SOURCE_CATALOG_RELATIVE_PATH),
    resolveQuestionNumbers({
      projectRoot: resolvedProjectRoot,
      scope,
      stage,
      questionNumber,
    }),
  ]);
  const rawQuestionsByNumber = new Map((rawQuestionBank?.questions ?? []).map((rawQuestion) => (
    [rawQuestion?.questionNumber, rawQuestion]
  )));
  const questionItems = await Promise.all(expectedQuestionNumbers.map((selectedQuestionNumber) => (
    loadQuestionPackage({
      projectRoot: resolvedProjectRoot,
      questionNumber: selectedQuestionNumber,
      rawQuestion: rawQuestionsByNumber.get(selectedQuestionNumber),
      stage,
      requireAssets,
    })
  )));
  const report = validateQuestionCollection({
    stage,
    questionItems,
    expectedQuestionNumbers,
    expectedCount: expectedCount ?? expectedQuestionNumbers.length,
    sourceCatalog,
  });
  if (requireApproved && stage === 'content') addApprovalIssues(report, questionItems);
  return report;
}

function parseIntegerArgument(argumentName, argumentValue) {
  if (!/^[0-9]+$/u.test(argumentValue ?? '')) {
    throw createValidationError('INVALID_ARGUMENT', `${argumentName} requires an integer.`);
  }
  return Number(argumentValue);
}

function parseCommandArguments(commandArguments) {
  const options = {};
  for (let argumentIndex = 0; argumentIndex < commandArguments.length; argumentIndex += 1) {
    const argument = commandArguments[argumentIndex];
    if (argument === '--require-approved') {
      options.requireApproved = true;
      continue;
    }
    if (argument === '--require-assets') {
      options.requireAssets = true;
      continue;
    }
    if (argument === '--stage' || argument === '--scope') {
      const optionName = argument.slice(2);
      options[optionName] = commandArguments[argumentIndex + 1];
      argumentIndex += 1;
      continue;
    }
    if (argument === '--question-number' || argument === '--expected-count') {
      const optionName = argument === '--question-number' ? 'questionNumber' : 'expectedCount';
      options[optionName] = parseIntegerArgument(argument, commandArguments[argumentIndex + 1]);
      argumentIndex += 1;
      continue;
    }
    throw createValidationError('INVALID_ARGUMENT', `Unknown argument: ${argument}`);
  }
  return options;
}

async function runCli() {
  const options = parseCommandArguments(process.argv.slice(2));
  const report = await runValidateAiTrainerContent(options);
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  if (!report.valid) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runCli().catch((error) => {
    process.stderr.write(`${error?.code ?? 'AI_TRAINER_VALIDATION_FAILED'}: ${error?.message ?? 'Validation failed.'}\n`);
    process.exitCode = 1;
  });
}
