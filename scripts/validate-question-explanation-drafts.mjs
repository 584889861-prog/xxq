import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..');
const DEFAULT_DRAFT_DIRECTORY = path.join(PROJECT_ROOT, 'tmp', 'question-explanation-drafts');
const EXPECTED_QUESTION_COUNT = 910;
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
  '对：正确',
  '错：错误',
];
const ANSWER_LABEL_PATTERN = /参考答案|回答正确|回答错误/u;
const COURSEWARE_EVIDENCE_UNIT_TYPES = new Set(['slide', 'page']);
const SUPPORTED_EVIDENCE_UNIT_TYPES = new Set([...COURSEWARE_EVIDENCE_UNIT_TYPES, 'image']);

async function main() {
  const draftDirectory = path.resolve(process.cwd(), process.env.QUESTION_EXPLANATION_DRAFT_DIR ?? DEFAULT_DRAFT_DIRECTORY);
  const draftFileNames = await readdir(draftDirectory);
  const questionNumbers = new Set();
  const errors = [];

  for (const fileName of draftFileNames.filter((name) => name.endsWith('.json'))) {
    const filePath = path.join(draftDirectory, fileName);
    try {
      const draft = JSON.parse(await readFile(filePath, 'utf8'));
      validateDraft(fileName, draft);
      if (questionNumbers.has(draft.questionNumber)) {
        errors.push(`${fileName}: duplicate question ${draft.questionNumber}`);
      }
      questionNumbers.add(draft.questionNumber);
    } catch (error) {
      errors.push(`${fileName}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  const missingQuestionNumbers = [];
  for (let questionNumber = 1; questionNumber <= EXPECTED_QUESTION_COUNT; questionNumber += 1) {
    if (!questionNumbers.has(questionNumber)) {
      missingQuestionNumbers.push(questionNumber);
    }
  }

  process.stdout.write(JSON.stringify({
    completed: questionNumbers.size,
    missing: missingQuestionNumbers.length,
    missingQuestionNumbers: missingQuestionNumbers.slice(0, 50),
    requireCoursewareEvidence: REQUIRE_COURSEWARE_EVIDENCE,
    errors,
  }, null, 2));
  process.stdout.write('\n');

  if (errors.length > 0) {
    process.exitCode = 1;
  }
}

function validateDraft(fileName, draft) {
  if (!Number.isInteger(draft.questionNumber) || draft.questionNumber < 1 || draft.questionNumber > EXPECTED_QUESTION_COUNT) {
    throw new Error('invalid questionNumber');
  }

  if (typeof draft.explanation !== 'string') {
    throw new Error('invalid explanation');
  }

  if (Object.prototype.hasOwnProperty.call(draft, 'answer')) {
    throw new Error('use referenceAnswer and answerText instead of answer');
  }

  const explanation = draft.explanation.trim();
  for (const heading of REQUIRED_HEADINGS) {
    if (!explanation.includes(heading)) {
      throw new Error(`misses heading ${heading}`);
    }
  }

  if (ANSWER_LABEL_PATTERN.test(explanation)) {
    throw new Error('repeats answer labels');
  }

  for (const phrase of BANNED_EMPTY_PHRASES) {
    if (explanation.includes(phrase)) {
      throw new Error(`contains empty phrase ${phrase}`);
    }
  }

  if (explanation.length < 220) {
    throw new Error('explanation is too short');
  }

  if (REQUIRE_COURSEWARE_EVIDENCE) {
    validateCoursewareEvidence(draft);
  }

  if (fileName !== `q${String(draft.questionNumber).padStart(3, '0')}.json`) {
    throw new Error('file name does not match questionNumber');
  }
}

function validateCoursewareEvidence(draft) {
  if (!Array.isArray(draft.sourceEvidence) || draft.sourceEvidence.length === 0) {
    throw new Error('missing sourceEvidence');
  }

  let hasCoursewareEvidence = false;
  for (const [index, evidence] of draft.sourceEvidence.entries()) {
    if (!evidence || typeof evidence !== 'object') {
      throw new Error(`sourceEvidence[${index}] is invalid`);
    }

    if (typeof evidence.documentName !== 'string' || evidence.documentName.trim() === '') {
      throw new Error(`sourceEvidence[${index}] misses documentName`);
    }
    if (typeof evidence.unitType !== 'string' || !SUPPORTED_EVIDENCE_UNIT_TYPES.has(evidence.unitType)) {
      throw new Error(`sourceEvidence[${index}] misses valid unitType`);
    }
    if (COURSEWARE_EVIDENCE_UNIT_TYPES.has(evidence.unitType)) {
      hasCoursewareEvidence = true;
    }
    if (!isValidEvidenceUnitNumber(evidence)) {
      throw new Error(`sourceEvidence[${index}] misses valid unitNumber`);
    }
    if (typeof evidence.summary !== 'string' || evidence.summary.trim().length < 10) {
      throw new Error(`sourceEvidence[${index}] misses summary`);
    }
  }

  if (!hasCoursewareEvidence) {
    throw new Error('missing slide/page courseware evidence');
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

void main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
  process.exitCode = 1;
});
