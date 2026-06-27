import { readFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..');
const ROOT_QUESTION_BANK_PATH = path.join(PROJECT_ROOT, 'xiaoqiqiao_1337_questions_with_images.json');

async function main() {
  const questions = JSON.parse(await readFile(ROOT_QUESTION_BANK_PATH, 'utf8'));
  const summary = {
    total: questions.length,
    withExplanationImages: 0,
    withoutExplanationImages: 0,
    withoutExplanationImagesByType: {},
    withoutExplanationImagesByChapter: {},
    firstMissingQuestionNumbers: [],
  };

  for (const question of questions) {
    const hasExplanationImage = hasQuestionExplanationImage(question);
    if (hasExplanationImage) {
      summary.withExplanationImages += 1;
      continue;
    }

    summary.withoutExplanationImages += 1;
    summary.withoutExplanationImagesByType[question.type] = (summary.withoutExplanationImagesByType[question.type] ?? 0) + 1;
    const chapterName = inferChapterName(question);
    summary.withoutExplanationImagesByChapter[chapterName] = (summary.withoutExplanationImagesByChapter[chapterName] ?? 0) + 1;
    if (summary.firstMissingQuestionNumbers.length < 100) {
      summary.firstMissingQuestionNumbers.push(question.questionNumber);
    }
  }

  process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
}

function hasQuestionExplanationImage(question) {
  return Boolean(
    String(question.explanationHtml ?? '').includes('<img')
      || (question.explanationImages ?? []).length > 0
      || (question.answerImages ?? []).length > 0
  );
}

function inferChapterName(question) {
  const explanation = String(question.explanation ?? '');
  const chapterMatch = explanation.match(/考点：\s*\n-?\s*([^\n]+)/u);
  return chapterMatch?.[1]?.trim() || '未分类';
}

void main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
  process.exitCode = 1;
});
