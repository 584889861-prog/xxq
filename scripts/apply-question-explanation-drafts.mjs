import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..');
const ROOT_QUESTION_BANK_PATH = path.join(PROJECT_ROOT, 'xiaoqiqiao_1337_questions_with_images.json');
const RAW_QUESTION_BANK_PATH = path.join(PROJECT_ROOT, 'data', 'raw', 'xiaoqiqiao_1337_questions_with_images.json');
const DEPLOY_UPDATE_PATH = path.join(PROJECT_ROOT, 'deploy', 'question-explanation-updates.json');
const DEFAULT_DRAFT_DIRECTORY = path.join(PROJECT_ROOT, 'tmp', 'question-explanation-drafts');
const EXPECTED_QUESTION_COUNT = 910;
const MIN_QUESTION_NUMBER = 1;
const EXAM_ID = 1337;
const GENERATED_BY = 'scripts/apply-question-explanation-drafts.mjs';
const REQUIRE_COURSEWARE_EVIDENCE = process.env.REQUIRE_COURSEWARE_EVIDENCE === '1';
const REQUIRED_HEADINGS = ['考点：', '选项区别：', '为什么这样选：', '记忆方法：', '易错点：'];
const BANNED_EMPTY_PHRASES = [
  '符合题干限定范围',
  '超出范围或条件不完整',
  '对象、动作和场景',
  '对象、条件或动作少了一环',
  '最贴合题干限定',
  '范围或条件不满足',
  '表述可成立，用来排除',
  '用来排除',
  '题干整句成立才选',
];
const ANSWER_LABEL_PATTERN = /参考答案|回答正确|回答错误/u;
const ANSWER_TAIL_PATTERN = /\s*答案[：:]\s*[A-Z0-9，,、\-\s]+$/u;
const REFERENCE_ANSWER_TEXT_PATTERN = /参考答案[：:]\s*([^<\r\n]+)/u;
const ANSWER_IMAGE_PATTERN = /<img\b[^>]*>/giu;
const JUDGEMENT_ANSWER_PATTERN = /^(对|错|正确|错误)/u;
const OPTION_ANSWER_SEQUENCE_PATTERN = /^([A-Z](?:\s*[，,、;/]\s*[A-Z])*)/iu;
const COMPACT_OPTION_ANSWER_PATTERN = /^([A-Z]+)/iu;
const COURSEWARE_EVIDENCE_UNIT_TYPES = new Set(['slide', 'page']);
const SUPPORTED_EVIDENCE_UNIT_TYPES = new Set([...COURSEWARE_EVIDENCE_UNIT_TYPES, 'image']);
const UPDATE_FILE_FIELDS = [
  'explanation',
  'explanationHtml',
  'referenceAnswer',
  'answerText',
  'answerHtml',
  'optionTextCorrections',
];

async function main() {
  const draftDirectory = path.resolve(process.cwd(), process.env.QUESTION_EXPLANATION_DRAFT_DIR ?? DEFAULT_DRAFT_DIRECTORY);
  const questionNumbers = parseQuestionNumbers();
  const drafts = await readDrafts(draftDirectory, questionNumbers);
  const rootPayload = await readJson(ROOT_QUESTION_BANK_PATH);
  const rawPayload = await readJson(RAW_QUESTION_BANK_PATH);
  const rootQuestions = getQuestions(rootPayload);
  const rawQuestions = getQuestions(rawPayload);

  assertQuestionCount(rootQuestions, 'root question bank');
  assertQuestionCount(rawQuestions, 'raw question bank');

  const rootQuestionByNumber = new Map(rootQuestions.map((question) => [question.questionNumber, question]));
  const rawQuestionByNumber = new Map(rawQuestions.map((question) => [question.questionNumber, question]));
  const updates = [];

  for (const draft of drafts) {
    const question = rootQuestionByNumber.get(draft.questionNumber);
    if (!question) {
      throw new Error(`Missing root question ${draft.questionNumber}`);
    }
    const rawQuestion = rawQuestionByNumber.get(question.questionNumber);
    if (!rawQuestion) {
      throw new Error(`Missing raw question ${question.questionNumber}`);
    }

    applyDraft(question, draft);
    applyDraft(rawQuestion, draft);

    updates.push(createDeployUpdate(question, draft));
  }

  await writeJson(ROOT_QUESTION_BANK_PATH, rootPayload);
  await writeJson(RAW_QUESTION_BANK_PATH, rawPayload);
  await writeJson(DEPLOY_UPDATE_PATH, {
    version: 1,
    examId: EXAM_ID,
    total: updates.length,
    generatedBy: GENERATED_BY,
    generatedAt: new Date().toISOString(),
    fields: UPDATE_FILE_FIELDS,
    updates,
  });

  process.stdout.write(`applied ${updates.length} question explanation drafts\n`);
}

function parseQuestionNumbers() {
  const explicitQuestionNumbers = process.env.QUESTION_EXPLANATION_QUESTION_NUMBERS;
  if (explicitQuestionNumbers?.trim()) {
    return parseExplicitQuestionNumbers(explicitQuestionNumbers);
  }

  const minQuestionNumber = parseQuestionNumberBound(
    process.env.QUESTION_EXPLANATION_MIN_QUESTION_NUMBER,
    MIN_QUESTION_NUMBER,
    'QUESTION_EXPLANATION_MIN_QUESTION_NUMBER',
  );
  const maxQuestionNumber = parseQuestionNumberBound(
    process.env.QUESTION_EXPLANATION_MAX_QUESTION_NUMBER,
    EXPECTED_QUESTION_COUNT,
    'QUESTION_EXPLANATION_MAX_QUESTION_NUMBER',
  );

  if (minQuestionNumber > maxQuestionNumber) {
    throw new Error(`Question number range is invalid: ${minQuestionNumber}-${maxQuestionNumber}`);
  }

  const questionNumbers = [];
  for (let questionNumber = minQuestionNumber; questionNumber <= maxQuestionNumber; questionNumber += 1) {
    questionNumbers.push(questionNumber);
  }

  return questionNumbers;
}

function parseExplicitQuestionNumbers(value) {
  const questionNumbers = new Set();
  for (const part of value.split(',')) {
    const trimmedPart = part.trim();
    if (!trimmedPart) {
      continue;
    }

    const rangeMatch = trimmedPart.match(/^(\d+)-(\d+)$/u);
    if (rangeMatch) {
      const startQuestionNumber = parseQuestionNumberBound(rangeMatch[1], MIN_QUESTION_NUMBER, 'QUESTION_EXPLANATION_QUESTION_NUMBERS');
      const endQuestionNumber = parseQuestionNumberBound(rangeMatch[2], EXPECTED_QUESTION_COUNT, 'QUESTION_EXPLANATION_QUESTION_NUMBERS');
      if (startQuestionNumber > endQuestionNumber) {
        throw new Error(`Question number range is invalid: ${trimmedPart}`);
      }
      for (let questionNumber = startQuestionNumber; questionNumber <= endQuestionNumber; questionNumber += 1) {
        questionNumbers.add(questionNumber);
      }
      continue;
    }

    questionNumbers.add(parseQuestionNumberBound(trimmedPart, EXPECTED_QUESTION_COUNT, 'QUESTION_EXPLANATION_QUESTION_NUMBERS'));
  }

  return [...questionNumbers].sort((left, right) => left - right);
}

function parseQuestionNumberBound(value, defaultValue, fieldName) {
  if (value === undefined || value === '') {
    return defaultValue;
  }

  const questionNumber = Number(value);
  if (!Number.isInteger(questionNumber) || questionNumber < MIN_QUESTION_NUMBER || questionNumber > EXPECTED_QUESTION_COUNT) {
    throw new Error(`${fieldName} must be an integer from ${MIN_QUESTION_NUMBER} to ${EXPECTED_QUESTION_COUNT}`);
  }

  return questionNumber;
}

async function readDrafts(draftDirectory, questionNumbers) {
  await readdir(draftDirectory);
  const draftFilePaths = questionNumbers.map((questionNumber) =>
    path.join(draftDirectory, `q${String(questionNumber).padStart(3, '0')}.json`),
  );
  const drafts = [];

  for (const draftFilePath of draftFilePaths) {
    const draft = JSON.parse(await readFile(draftFilePath, 'utf8'));
    validateDraftShape(draftFilePath, draft);
    validateExplanation(draft.questionNumber, draft.explanation);
    validateCoursewareEvidence(draft.questionNumber, draft.sourceEvidence);
    drafts.push(draft);
  }

  return drafts.sort((left, right) => left.questionNumber - right.questionNumber);
}

function validateDraftShape(draftFilePath, draft) {
  if (!Number.isInteger(draft.questionNumber) || draft.questionNumber < 1) {
    throw new Error(`${draftFilePath} has invalid questionNumber`);
  }

  if (typeof draft.explanation !== 'string') {
    throw new Error(`${draftFilePath} has invalid explanation`);
  }

  if (Object.prototype.hasOwnProperty.call(draft, 'answer')) {
    throw new Error(`${draftFilePath} must use referenceAnswer and answerText instead of answer`);
  }

  const expectedFileName = `q${String(draft.questionNumber).padStart(3, '0')}.json`;
  if (path.basename(draftFilePath) !== expectedFileName) {
    throw new Error(`${draftFilePath} does not match question ${draft.questionNumber}`);
  }

  for (const fieldName of ['referenceAnswer', 'answerText', 'answerHtml']) {
    if (draft[fieldName] !== undefined && typeof draft[fieldName] !== 'string') {
      throw new Error(`${draftFilePath} has invalid ${fieldName}`);
    }
  }

  if (draft.optionTextCorrections !== undefined && !Array.isArray(draft.optionTextCorrections)) {
    throw new Error(`${draftFilePath} has invalid optionTextCorrections`);
  }
}

function validateCoursewareEvidence(questionNumber, sourceEvidence) {
  if (!REQUIRE_COURSEWARE_EVIDENCE) {
    return;
  }

  if (!Array.isArray(sourceEvidence) || sourceEvidence.length === 0) {
    throw new Error(`Question ${questionNumber} misses sourceEvidence`);
  }

  let hasCoursewareEvidence = false;
  for (const [index, evidence] of sourceEvidence.entries()) {
    if (!evidence || typeof evidence !== 'object') {
      throw new Error(`Question ${questionNumber} sourceEvidence[${index}] is invalid`);
    }

    if (typeof evidence.documentName !== 'string' || evidence.documentName.trim() === '') {
      throw new Error(`Question ${questionNumber} sourceEvidence[${index}] misses documentName`);
    }
    if (typeof evidence.unitType !== 'string' || !SUPPORTED_EVIDENCE_UNIT_TYPES.has(evidence.unitType)) {
      throw new Error(`Question ${questionNumber} sourceEvidence[${index}] misses valid unitType`);
    }
    if (COURSEWARE_EVIDENCE_UNIT_TYPES.has(evidence.unitType)) {
      hasCoursewareEvidence = true;
    }
    if (!isValidEvidenceUnitNumber(evidence)) {
      throw new Error(`Question ${questionNumber} sourceEvidence[${index}] misses valid unitNumber`);
    }
    if (typeof evidence.summary !== 'string' || evidence.summary.trim().length < 10) {
      throw new Error(`Question ${questionNumber} sourceEvidence[${index}] misses summary`);
    }
  }

  if (!hasCoursewareEvidence) {
    throw new Error(`Question ${questionNumber} misses slide/page courseware evidence`);
  }
}

function isValidEvidenceUnitNumber(evidence) {
  if (evidence.unitType === 'image') {
    return typeof evidence.unitNumber === 'string'
      ? evidence.unitNumber.trim().length > 0
      : Number.isInteger(evidence.unitNumber) && evidence.unitNumber >= 1;
  }

  return Number.isInteger(evidence.unitNumber) && evidence.unitNumber >= 1;
}

function validateExplanation(questionNumber, explanation) {
  const trimmedExplanation = explanation.trim();
  for (const heading of REQUIRED_HEADINGS) {
    if (!trimmedExplanation.includes(heading)) {
      throw new Error(`Question ${questionNumber} explanation misses heading ${heading}`);
    }
  }

  if (ANSWER_LABEL_PATTERN.test(trimmedExplanation)) {
    throw new Error(`Question ${questionNumber} explanation repeats answer labels`);
  }

  for (const phrase of BANNED_EMPTY_PHRASES) {
    if (trimmedExplanation.includes(phrase)) {
      throw new Error(`Question ${questionNumber} explanation contains empty phrase: ${phrase}`);
    }
  }

  if (trimmedExplanation.length < 220) {
    throw new Error(`Question ${questionNumber} explanation is too short`);
  }
}

function applyDraft(question, draft) {
  question.explanation = draft.explanation.trim();

  const referenceAnswer = resolveReferenceAnswer(question, draft);
  question.referenceAnswer = referenceAnswer;
  question.answerText = draft.answerText?.trim() ?? referenceAnswer;
  question.answerHtml = draft.answerHtml?.trim() ?? sanitizeAnswerHtml(question.answerHtml ?? '');

  cleanAnswerTailFromOptions(question);
  applyOptionTextCorrections(question, draft.optionTextCorrections ?? []);
}

function resolveReferenceAnswer(question, draft) {
  const draftReferenceAnswer = draft.referenceAnswer?.trim();
  if (draftReferenceAnswer) {
    return draftReferenceAnswer;
  }

  const existingReferenceAnswer = question.referenceAnswer?.trim();
  if (existingReferenceAnswer) {
    return existingReferenceAnswer;
  }

  const extractedReferenceAnswer = extractReferenceAnswer(question, question.answerText)
    ?? extractReferenceAnswer(question, question.answerHtml);
  if (extractedReferenceAnswer) {
    return extractedReferenceAnswer;
  }

  const directReferenceAnswer = extractDirectReferenceAnswer(question, question.answerText)
    ?? extractDirectReferenceAnswer(question, question.answerHtml);
  if (directReferenceAnswer) {
    return directReferenceAnswer;
  }

  const referenceOptions = (question.options ?? []).filter((option) => option.isReference);
  const optionReferenceAnswer = referenceOptions
    .map((option) => question.type === '判断' ? stripHtmlText(option.text) : option.key)
    .map((value) => value.trim())
    .filter(Boolean)
    .join('，');
  if (optionReferenceAnswer) {
    return optionReferenceAnswer;
  }

  throw new Error(`Question ${question.questionNumber} misses reference answer`);
}

function extractReferenceAnswer(question, value) {
  const answerSource = stripHtmlText(value ?? '');
  const answerMatch = answerSource.match(REFERENCE_ANSWER_TEXT_PATTERN);
  if (!answerMatch) {
    return undefined;
  }

  const answerSnippet = answerMatch[1].trim();
  if (question.type === '判断') {
    const judgementMatch = answerSnippet.match(JUDGEMENT_ANSWER_PATTERN);
    return judgementMatch?.[1];
  }

  const optionKeySet = new Set((question.options ?? []).map((option) => option.key.trim().toUpperCase()).filter(Boolean));
  const separatedOptionMatch = answerSnippet.match(OPTION_ANSWER_SEQUENCE_PATTERN);
  if (separatedOptionMatch) {
    const optionKeys = normalizeOptionAnswer(separatedOptionMatch[1], optionKeySet);
    if (optionKeys) {
      return optionKeys;
    }
  }

  const compactOptionMatch = answerSnippet.match(COMPACT_OPTION_ANSWER_PATTERN);
  if (compactOptionMatch) {
    const optionKeys = normalizeOptionAnswer(compactOptionMatch[1], optionKeySet);
    if (optionKeys) {
      return optionKeys;
    }
  }

  return answerSnippet.split(/\s+/u)[0]?.trim() || undefined;
}

function extractDirectReferenceAnswer(question, value) {
  const answerText = stripHtmlText(value ?? '').trim();
  if (!answerText || answerText.length > 40 || ANSWER_LABEL_PATTERN.test(answerText)) {
    return undefined;
  }

  if (question.type === '判断') {
    const judgementMatch = answerText.match(JUDGEMENT_ANSWER_PATTERN);
    return judgementMatch?.[1];
  }

  const optionKeySet = new Set((question.options ?? []).map((option) => option.key.trim().toUpperCase()).filter(Boolean));
  return normalizeOptionAnswer(answerText, optionKeySet);
}

function normalizeOptionAnswer(value, optionKeySet) {
  const optionKeys = value
    .replace(/[，,、;/\s]+/gu, '')
    .toUpperCase()
    .split('')
    .filter(Boolean);

  if (optionKeys.length === 0 || optionKeys.some((optionKey) => !optionKeySet.has(optionKey))) {
    return undefined;
  }

  return [...new Set(optionKeys)].join('，');
}

function sanitizeAnswerHtml(value) {
  const imageTags = value.match(ANSWER_IMAGE_PATTERN) ?? [];
  return imageTags.map((imageTag) => `<p>${imageTag}</p>`).join('');
}

function stripHtmlText(value) {
  return String(value ?? '')
    .replace(/<script[\s\S]*?<\/script>/giu, '')
    .replace(/<style[\s\S]*?<\/style>/giu, '')
    .replace(/<[^>]+>/gu, ' ')
    .replace(/&nbsp;/giu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
}

function cleanAnswerTailFromOptions(question) {
  for (const option of question.options ?? []) {
    option.text = String(option.text ?? '').replace(ANSWER_TAIL_PATTERN, '').trim();
    option.html = String(option.html ?? '')
      .replace(/\s*答案[：:]\s*[A-Z0-9，,、\-\s]+(?=<\/span>)/u, '')
      .trim();
  }
}

function applyOptionTextCorrections(question, corrections) {
  for (const correction of corrections) {
    if (!correction || typeof correction.key !== 'string' || typeof correction.text !== 'string') {
      throw new Error(`Question ${question.questionNumber} has invalid option correction`);
    }

    const option = question.options?.find((item) => item.key === correction.key);
    if (!option) {
      throw new Error(`Question ${question.questionNumber} misses option ${correction.key}`);
    }

    option.text = correction.text.trim();
    option.html = correction.html?.trim() ?? option.html;
  }
}

function createDeployUpdate(question, draft) {
  return {
    questionNumber: question.questionNumber,
    explanation: question.explanation,
    explanationHtml: question.explanationHtml ?? '',
    referenceAnswer: question.referenceAnswer,
    answerText: question.answerText,
    answerHtml: question.answerHtml,
    ...(draft.optionTextCorrections !== undefined ? { optionTextCorrections: draft.optionTextCorrections } : {}),
  };
}

function getQuestions(payload) {
  return Array.isArray(payload) ? payload : payload.questions;
}

function assertQuestionCount(items, label) {
  if (!Array.isArray(items) || items.length !== EXPECTED_QUESTION_COUNT) {
    throw new Error(`${label} count mismatch: expected ${EXPECTED_QUESTION_COUNT}, received ${items?.length ?? 'unknown'}`);
  }
}

async function readJson(filePath) {
  return JSON.parse(await readFile(filePath, 'utf8'));
}

async function writeJson(filePath, payload) {
  await writeFile(filePath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
}

void main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
  process.exitCode = 1;
});
