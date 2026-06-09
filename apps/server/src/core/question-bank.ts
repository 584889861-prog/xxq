import fs from 'node:fs';
import path from 'node:path';
import sanitizeHtml from 'sanitize-html';
import type {
  Question,
  QuestionBank,
  QuestionImage,
  QuestionOption,
  QuestionType,
  RawQuestion,
  RawQuestionBankFile,
  RawQuestionImage
} from './types.js';

export const QUESTION_TYPE_COUNTS: Record<QuestionType, number> = {
  判断: 271,
  单选: 271,
  多选: 273,
  填空: 50,
  拖拽: 31,
  连线: 14
};

const ANSWER_CONSTRAINT_PATTERN = /[（(]([^（）()]*?(中文|英文|大小写|缩写|标准术语|全大写|全小写)[^（）()]*)[）)]/u;

export function loadQuestionBankFromFile(fileUrlOrPath: URL | string): QuestionBank {
  const filePath = fileUrlOrPath instanceof URL ? fileUrlOrPath : path.resolve(fileUrlOrPath);
  const rawContent = fs.readFileSync(filePath, 'utf8');
  const rawQuestionBank = JSON.parse(rawContent) as RawQuestionBankFile;
  const questions = rawQuestionBank.questions.map((rawQuestion) => normalizeQuestion(rawQuestion));
  const typeCounts = countQuestionTypes(questions);

  validateTypeCounts(typeCounts);

  if (questions.length !== rawQuestionBank.meta.total || questions.length !== 910) {
    throw new Error(`Question bank total mismatch: expected 910, received ${questions.length}`);
  }

  return {
    sourceUrl: rawQuestionBank.meta.sourceUrl,
    examId: rawQuestionBank.meta.examId,
    title: rawQuestionBank.meta.title,
    questions,
    typeCounts
  };
}

export function countQuestionTypes(questions: Pick<Question, 'type'>[]): Record<QuestionType, number> {
  const typeCounts: Record<QuestionType, number> = {
    判断: 0,
    单选: 0,
    多选: 0,
    填空: 0,
    拖拽: 0,
    连线: 0
  };

  for (const question of questions) {
    typeCounts[question.type] += 1;
  }

  return typeCounts;
}

function normalizeQuestion(rawQuestion: RawQuestion): Question {
  const images = normalizeImages(rawQuestion.images ?? []);
  const questionHtml = sanitizeQuestionHtml(rewriteImageReferences(rawQuestion.questionHtml ?? rawQuestion.question, images));
  const answerHtml = sanitizeQuestionHtml(rewriteImageReferences(rawQuestion.answerHtml ?? '', images));
  const explanationHtml = sanitizeQuestionHtml(rewriteImageReferences(rawQuestion.explanationHtml ?? '', images));

  return {
    questionNumber: rawQuestion.questionNumber,
    type: rawQuestion.type,
    question: rawQuestion.question.trim(),
    questionHtml,
    options: rawQuestion.options.map(normalizeOption),
    referenceAnswer: rawQuestion.referenceAnswer.trim(),
    answerText: rawQuestion.answerText?.trim() ?? '',
    answerHtml,
    explanation: rawQuestion.explanation?.trim() ?? '',
    explanationHtml,
    answerConstraint: extractAnswerConstraint(rawQuestion.question),
    images
  };
}

function normalizeOption(rawOption: RawQuestion['options'][number]): QuestionOption {
  return {
    key: rawOption.key.trim().toUpperCase(),
    text: rawOption.text.trim(),
    html: sanitizeQuestionHtml(rawOption.html ?? rawOption.text),
    isReference: rawOption.isReference === true
  };
}

function normalizeImages(rawImages: RawQuestionImage[]): QuestionImage[] {
  const imageMap = new Map<string, QuestionImage>();

  for (const rawImage of rawImages) {
    const imageKey = rawImage.relativePath || rawImage.url;
    if (imageMap.has(imageKey)) {
      continue;
    }

    imageMap.set(imageKey, {
      field: rawImage.field,
      url: rawImage.url,
      relativePath: rawImage.relativePath,
      publicPath: `/question-images/${path.basename(rawImage.relativePath)}`
    });
  }

  return [...imageMap.values()];
}

function rewriteImageReferences(html: string, images: QuestionImage[]): string {
  let rewrittenHtml = html;

  for (const image of images) {
    rewrittenHtml = rewrittenHtml.split(image.url).join(image.publicPath);
    rewrittenHtml = rewrittenHtml.split(image.relativePath).join(image.publicPath);
  }

  return rewrittenHtml;
}

function sanitizeQuestionHtml(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: [
      'p',
      'br',
      'b',
      'strong',
      'em',
      'span',
      'div',
      'img',
      'ul',
      'ol',
      'li',
      'table',
      'thead',
      'tbody',
      'tr',
      'th',
      'td',
      'label'
    ],
    allowedAttributes: {
      img: ['src', 'alt'],
      span: ['class'],
      div: ['class'],
      p: ['class'],
      label: ['class']
    },
    allowedSchemes: ['http', 'https'],
    allowedSchemesByTag: {
      img: ['http', 'https']
    },
    transformTags: {
      img: (_tagName, attribs) => ({
        tagName: 'img',
        attribs: {
          src: attribs.src ?? '',
          alt: attribs.alt ?? ''
        }
      })
    }
  });
}

function extractAnswerConstraint(questionText: string): string | null {
  const match = questionText.match(ANSWER_CONSTRAINT_PATTERN);
  return match?.[1]?.trim() ?? null;
}

function validateTypeCounts(typeCounts: Record<QuestionType, number>): void {
  for (const [questionType, expectedCount] of Object.entries(QUESTION_TYPE_COUNTS) as [QuestionType, number][]) {
    if (typeCounts[questionType] !== expectedCount) {
      throw new Error(`Question type count mismatch for ${questionType}: expected ${expectedCount}, received ${typeCounts[questionType]}`);
    }
  }
}
