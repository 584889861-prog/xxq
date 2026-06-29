import { access, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..');
const DEFAULT_AUDIT_DIRECTORY = path.join(PROJECT_ROOT, 'tmp', 'question-explanation-image-audit');
const WORK_QUEUE_FILE_NAME = 'work-queue.json';
const PROGRESS_FILE_NAME = 'progress.json';
const COMPLETED_STATUS = 'completed';
const REVIEWED_STATUS = 'reviewed';
const BLOCKED_FOR_SOURCE_STATUS = 'blocked-for-source';
const NEEDS_TEXT_REVISION_STATUS = 'needs-text-revision';
const PENDING_STATUS = 'pending';

async function main() {
  const auditDirectory = path.resolve(process.env.QUESTION_EXPLANATION_IMAGE_AUDIT_DIR ?? DEFAULT_AUDIT_DIRECTORY);
  assertPathInsideProject(auditDirectory, 'audit directory');

  const queuePath = path.join(auditDirectory, WORK_QUEUE_FILE_NAME);
  const queue = await readJson(queuePath);
  const progressItems = [];

  for (const item of queue.items) {
    const questionDirectory = path.join(auditDirectory, createQuestionDirectoryName(item.questionNumber));
    const reviewPath = path.join(questionDirectory, 'review.json');
    const evidencePath = path.join(questionDirectory, 'evidence.json');
    const review = await readOptionalJson(reviewPath);
    const evidence = await readOptionalJson(evidencePath);
    const annotatedImagePath = evidence?.annotatedImage
      ? path.join(questionDirectory, evidence.annotatedImage)
      : path.join(questionDirectory, 'annotated.png');
    const sourceImagePath = evidence?.sourceImage
      ? path.join(questionDirectory, evidence.sourceImage)
      : path.join(questionDirectory, 'source-page.png');
    const reviewExists = Boolean(review);
    const evidenceExists = Boolean(evidence);
    const annotatedImageExists = await fileExists(annotatedImagePath);
    const sourceImageExists = await fileExists(sourceImagePath);
    const textReviewPassed = Boolean(
      review?.textReview?.natural
        && review?.textReview?.accurate
        && review?.textReview?.studentFriendly
    );
    const status = resolveStatus({
      review,
      reviewExists,
      evidenceExists,
      annotatedImageExists,
      sourceImageExists,
      textReviewPassed,
    });

    item.status = status;
    item.sourceType = evidence?.sourceType ?? review?.decision ?? item.sourceType ?? '';
    item.reviewPath = reviewExists ? path.relative(auditDirectory, reviewPath).replaceAll(path.sep, '/') : '';
    item.evidencePath = evidenceExists ? path.relative(auditDirectory, evidencePath).replaceAll(path.sep, '/') : '';

    progressItems.push({
      questionNumber: item.questionNumber,
      status,
      sourceType: item.sourceType,
      reviewExists,
      evidenceExists,
      sourceImageExists,
      annotatedImageExists,
      textReviewPassed,
      textReviewIssues: review?.textReview?.issues ?? [],
    });
  }

  const summary = createProgressSummary(progressItems);
  const progress = {
    version: 1,
    generatedAt: new Date().toISOString(),
    ...summary,
    items: progressItems,
  };

  queue.updatedAt = progress.generatedAt;
  await writeJson(queuePath, queue);
  await writeJson(path.join(auditDirectory, PROGRESS_FILE_NAME), progress);
  process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
}

function resolveStatus({
  review,
  reviewExists,
  evidenceExists,
  annotatedImageExists,
  sourceImageExists,
  textReviewPassed,
}) {
  if (reviewExists && evidenceExists && annotatedImageExists && sourceImageExists && textReviewPassed) {
    return COMPLETED_STATUS;
  }

  if (reviewExists && evidenceExists && annotatedImageExists && sourceImageExists && !textReviewPassed) {
    return NEEDS_TEXT_REVISION_STATUS;
  }

  if ((review?.needsHuaweiManual || review?.needsGeneratedImage) && !evidenceExists) {
    return BLOCKED_FOR_SOURCE_STATUS;
  }

  if (reviewExists) {
    return REVIEWED_STATUS;
  }

  return PENDING_STATUS;
}

function createProgressSummary(progressItems) {
  const summary = {
    total: progressItems.length,
    completed: 0,
    reviewed: 0,
    blockedForSource: 0,
    needsTextRevision: 0,
    pending: 0,
    sourceTypeCounts: {},
    completedQuestionNumbers: [],
    blockedQuestionNumbers: [],
    needsTextRevisionQuestionNumbers: [],
  };

  for (const item of progressItems) {
    if (item.status === COMPLETED_STATUS) {
      summary.completed += 1;
      summary.completedQuestionNumbers.push(item.questionNumber);
    } else if (item.status === REVIEWED_STATUS) {
      summary.reviewed += 1;
    } else if (item.status === BLOCKED_FOR_SOURCE_STATUS) {
      summary.blockedForSource += 1;
      summary.blockedQuestionNumbers.push(item.questionNumber);
    } else if (item.status === NEEDS_TEXT_REVISION_STATUS) {
      summary.needsTextRevision += 1;
      summary.needsTextRevisionQuestionNumbers.push(item.questionNumber);
    } else {
      summary.pending += 1;
    }

    if (item.sourceType) {
      summary.sourceTypeCounts[item.sourceType] = (summary.sourceTypeCounts[item.sourceType] ?? 0) + 1;
    }
  }

  return summary;
}

function createQuestionDirectoryName(questionNumber) {
  return `q${String(questionNumber).padStart(3, '0')}`;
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

async function fileExists(filePath) {
  try {
    await access(filePath);
    return true;
  } catch (error) {
    if (error?.code === 'ENOENT') {
      return false;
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

void main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
  process.exitCode = 1;
});
