import { readFile, readdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const PROJECT_ROOT = process.cwd();
const QUESTION_BANK_PATH = path.join(PROJECT_ROOT, 'data', 'raw', 'ai_trainer_preliminary_500_questions.json');
const CLASSIFICATION_PATH = path.join(PROJECT_ROOT, 'data', 'classified', 'ai-trainer-question-classification.json');
const REVIEW_DIRECTORY = path.join(PROJECT_ROOT, 'tmp', 'pdfs', 'ai-trainer-500', 'agent-reviews');
const EXPECTED_QUESTION_COUNT = 500;
const AMBIGUOUS_TAG = '疑义待确认';
const MIN_EXPLANATION_LENGTH = 80;

if (!existsSync(REVIEW_DIRECTORY)) {
  throw new Error(`review directory does not exist: ${REVIEW_DIRECTORY}`);
}

const questionBank = JSON.parse(await readFile(QUESTION_BANK_PATH, 'utf8'));
const classificationItems = JSON.parse(await readFile(CLASSIFICATION_PATH, 'utf8'));
const reviews = await loadReviews();

if (reviews.size !== EXPECTED_QUESTION_COUNT) {
  const missingQuestionNumbers = [];
  for (let questionNumber = 1; questionNumber <= EXPECTED_QUESTION_COUNT; questionNumber += 1) {
    if (!reviews.has(questionNumber)) {
      missingQuestionNumbers.push(questionNumber);
    }
  }
  throw new Error(`agent review coverage mismatch: ${reviews.size}/${EXPECTED_QUESTION_COUNT}; missing ${missingQuestionNumbers.join(', ')}`);
}

for (const question of questionBank.questions) {
  const review = reviews.get(question.questionNumber);
  if (!review) {
    throw new Error(`missing review for question ${question.questionNumber}`);
  }

  question.explanation = review.revisedExplanation.trim();
  question.explanationHtml = `<p>${escapeHtml(question.explanation).replace(/\n{2,}/gu, '</p><p>').replace(/\n/gu, '<br>')}</p>`;
}

for (const classificationItem of classificationItems) {
  const review = reviews.get(classificationItem.questionNumber);
  if (!review) {
    throw new Error(`missing review for classification ${classificationItem.questionNumber}`);
  }

  const mergedTags = new Set([
    ...classificationItem.tags.filter((tag) => tag !== AMBIGUOUS_TAG),
    ...review.suggestedTags,
  ]);
  if (review.status === 'ambiguous') {
    mergedTags.add(AMBIGUOUS_TAG);
  }
  classificationItem.tags = [...mergedTags];
  classificationItem.confidence = normalizeConfidence(review.confidence);
}

await writeFile(QUESTION_BANK_PATH, `${JSON.stringify(questionBank, null, 2)}\n`);
await writeFile(CLASSIFICATION_PATH, `${JSON.stringify(classificationItems, null, 2)}\n`);

const ambiguousCount = [...reviews.values()].filter((review) => review.status === 'ambiguous').length;
console.log(JSON.stringify({
  mergedQuestionCount: questionBank.questions.length,
  reviewCount: reviews.size,
  ambiguousCount,
}, null, 2));

async function loadReviews() {
  const reviewFiles = (await readdir(REVIEW_DIRECTORY))
    .filter((fileName) => /^q\d{3}\.json$/u.test(fileName))
    .sort();
  const reviewMap = new Map();

  for (const reviewFile of reviewFiles) {
    const reviewPath = path.join(REVIEW_DIRECTORY, reviewFile);
    const review = JSON.parse(await readFile(reviewPath, 'utf8'));
    const expectedQuestionNumber = Number(reviewFile.match(/^q(\d{3})\.json$/u)?.[1]);
    validateReview(reviewFile, review, expectedQuestionNumber);
    reviewMap.set(review.questionNumber, review);
  }

  return reviewMap;
}

function validateReview(reviewFile, review, expectedQuestionNumber) {
  if (review.questionNumber !== expectedQuestionNumber) {
    throw new Error(`${reviewFile} questionNumber mismatch`);
  }
  if (review.status !== 'ok' && review.status !== 'ambiguous') {
    throw new Error(`${reviewFile} has invalid status`);
  }
  if (typeof review.revisedExplanation !== 'string' || review.revisedExplanation.trim().length < MIN_EXPLANATION_LENGTH) {
    throw new Error(`${reviewFile} explanation is too short`);
  }
  if (typeof review.ambiguityNotes !== 'string' && !Array.isArray(review.ambiguityNotes)) {
    throw new Error(`${reviewFile} ambiguityNotes must be a string or an array`);
  }
  if (!Array.isArray(review.suggestedTags)) {
    throw new Error(`${reviewFile} suggestedTags must be an array`);
  }
  if (typeof review.confidence !== 'number' || review.confidence < 0 || review.confidence > 1) {
    throw new Error(`${reviewFile} confidence must be between 0 and 1`);
  }
}

function normalizeConfidence(confidence) {
  return Number(Math.min(1, Math.max(0.1, confidence)).toFixed(2));
}

function escapeHtml(value) {
  return value
    .replace(/&/gu, '&amp;')
    .replace(/</gu, '&lt;')
    .replace(/>/gu, '&gt;')
    .replace(/"/gu, '&quot;')
    .replace(/'/gu, '&#39;');
}
