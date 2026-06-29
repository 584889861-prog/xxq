import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..');
const ROOT_QUESTION_BANK_PATH = path.join(PROJECT_ROOT, 'xiaoqiqiao_1337_questions_with_images.json');
const DEFAULT_DRAFT_DIRECTORY = path.join(PROJECT_ROOT, 'tmp', 'question-explanation-drafts');
const DEFAULT_OUTPUT_DIRECTORY = path.join(PROJECT_ROOT, 'tmp', 'question-explanation-image-audit');
const WORK_QUEUE_FILE_NAME = 'work-queue.json';
const README_FILE_NAME = 'README.md';
const EXPECTED_QUESTION_COUNT = 910;
const QUESTION_PREVIEW_LENGTH = 120;
const SOURCE_PRIORITY = ['courseware', 'huawei-manual', 'generated-image'];

async function main() {
  const draftDirectory = path.resolve(process.env.QUESTION_EXPLANATION_DRAFT_DIR ?? DEFAULT_DRAFT_DIRECTORY);
  const outputDirectory = path.resolve(process.env.QUESTION_EXPLANATION_IMAGE_AUDIT_DIR ?? DEFAULT_OUTPUT_DIRECTORY);
  assertPathInsideProject(outputDirectory, 'output directory');

  const questions = getQuestions(await readJson(ROOT_QUESTION_BANK_PATH));
  assertQuestionCount(questions, 'question bank');

  await mkdir(outputDirectory, { recursive: true });

  const previousQueue = await readOptionalJson(path.join(outputDirectory, WORK_QUEUE_FILE_NAME));
  const previousItemByQuestionNumber = new Map(
    (previousQueue?.items ?? []).map((item) => [item.questionNumber, item])
  );
  const draftFileNames = await readDraftFileNames(draftDirectory);
  const candidates = [];

  for (const question of questions) {
    if (hasQuestionExplanationImage(question)) {
      continue;
    }

    const draftFileName = createDraftFileName(question.questionNumber);
    const draftPath = path.join(draftDirectory, draftFileName);
    const draft = draftFileNames.has(draftFileName)
      ? await readOptionalJson(draftPath)
      : null;
    const previousItem = previousItemByQuestionNumber.get(question.questionNumber);

    candidates.push({
      questionNumber: question.questionNumber,
      type: question.type,
      questionPreview: shorten(question.question, QUESTION_PREVIEW_LENGTH),
      hasQuestionImage: (question.questionImages ?? []).length > 0,
      draftExists: Boolean(draft),
      draftExplanationLength: typeof draft?.explanation === 'string' ? draft.explanation.length : 0,
      status: previousItem?.status ?? 'pending',
      sourceType: previousItem?.sourceType ?? '',
      reviewPath: previousItem?.reviewPath ?? '',
      evidencePath: previousItem?.evidencePath ?? '',
    });
  }

  const queue = {
    version: 1,
    generatedAt: new Date().toISOString(),
    totalQuestions: questions.length,
    missingExplanationImageCount: candidates.length,
    sourcePriority: SOURCE_PRIORITY,
    items: candidates,
  };

  await writeJson(path.join(outputDirectory, WORK_QUEUE_FILE_NAME), queue);
  await writeReadme(outputDirectory, queue);
  process.stdout.write(`${JSON.stringify({
    outputDirectory,
    totalQuestions: queue.totalQuestions,
    missingExplanationImageCount: queue.missingExplanationImageCount,
    firstQuestionNumbers: queue.items.slice(0, 20).map((item) => item.questionNumber),
  }, null, 2)}\n`);
}

function hasQuestionExplanationImage(question) {
  return Boolean(
    String(question.explanationHtml ?? '').includes('<img')
      || (question.explanationImages ?? []).length > 0
      || (question.answerImages ?? []).length > 0
  );
}

function createDraftFileName(questionNumber) {
  return `q${String(questionNumber).padStart(3, '0')}.json`;
}

async function readDraftFileNames(draftDirectory) {
  try {
    const fileNames = await readdir(draftDirectory);
    return new Set(fileNames.filter((fileName) => fileName.endsWith('.json')));
  } catch (error) {
    if (error?.code === 'ENOENT') {
      return new Set();
    }
    throw error;
  }
}

function shorten(value, maxLength) {
  const text = normalizeText(value);
  return text.length > maxLength ? `${text.slice(0, maxLength - 1)}…` : text;
}

function normalizeText(value) {
  return String(value ?? '').replace(/\s+/gu, ' ').trim();
}

function getQuestions(payload) {
  return Array.isArray(payload) ? payload : payload.questions;
}

function assertQuestionCount(items, label) {
  if (!Array.isArray(items) || items.length !== EXPECTED_QUESTION_COUNT) {
    throw new Error(`${label} count mismatch: expected ${EXPECTED_QUESTION_COUNT}, received ${items?.length ?? 'unknown'}`);
  }
}

function assertPathInsideProject(targetPath, label) {
  const relativePath = path.relative(PROJECT_ROOT, targetPath);
  if (relativePath.startsWith('..') || path.isAbsolute(relativePath)) {
    throw new Error(`${label} must stay inside project root: ${targetPath}`);
  }
}

async function readOptionalJson(filePath) {
  try {
    return JSON.parse(await readFile(filePath, 'utf8'));
  } catch (error) {
    if (error?.code === 'ENOENT') {
      return null;
    }
    throw error;
  }
}

async function readJson(filePath) {
  return JSON.parse(await readFile(filePath, 'utf8'));
}

async function writeJson(filePath, payload) {
  await writeFile(filePath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
}

async function writeReadme(outputDirectory, queue) {
  const lines = [
    '# Question Explanation Image Audit',
    '',
    '本目录由 `scripts/create-question-explanation-image-audit-queue.mjs` 和单题证据流程生成。',
    '',
    `- 总题数：${queue.totalQuestions}`,
    `- 缺解析图片题数：${queue.missingExplanationImageCount}`,
    '- 来源优先级：本地课件原文截图 -> 华为官网产品手册 -> AI 生成教学图',
    '- 子代理约束：一次只审一道题，输出 `review.json`。',
    '- 单题完成标准：存在 `review.json`、`evidence.json` 和 `annotated.png`。',
    '',
    '状态值：',
    '- `pending`：尚未审题。',
    '- `reviewed`：子代理已审题，等待截图或 fallback。',
    '- `completed`：证据图和文字复核均完成。',
    '- `blocked-for-source`：本地课件不足，需要官网手册或生成图。',
    '',
  ];
  await writeFile(path.join(outputDirectory, README_FILE_NAME), `${lines.join('\n')}\n`, 'utf8');
}

void main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
  process.exitCode = 1;
});
