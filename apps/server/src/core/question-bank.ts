import path from 'node:path';
import sanitizeHtml from 'sanitize-html';
import { readProjectTextFile } from './project-files.js';
import { QUESTION_TYPES } from './types.js';
import { safeJsonParse } from '../utils/security-utils.js';
import { QUESTION_BANK_CONSTANTS, QUESTION_TYPE_COUNTS } from '../constants.js';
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

export { QUESTION_TYPE_COUNTS };

type RawQuestionBankPayload = RawQuestionBankFile | RawQuestion[];
type RawQuestionImageWithField = RawQuestionImage & { field: string; publicPath?: string };



const DEFAULT_BANK_META = {
  sourceUrl: QUESTION_BANK_CONSTANTS.SOURCE_URL,
  examId: QUESTION_BANK_CONSTANTS.EXAM_ID,
  title: QUESTION_BANK_CONSTANTS.BANK_TITLE,
  total: QUESTION_BANK_CONSTANTS.TOTAL_QUESTIONS,
  typeCounts: QUESTION_TYPE_COUNTS,
};
const QUESTION_IMAGE_FIELD = 'questionHtml';
const ANSWER_IMAGE_FIELD = 'answerHtml';
const EXPLANATION_IMAGE_FIELD = 'explanationHtml';
const OPTION_IMAGE_FIELD_PREFIX = 'option:';
const QUESTION_IMAGE_PUBLIC_PATH_PREFIX = '/question-images/';
const IMAGE_TAG_PATTERN = /<img\b[^>]*>/giu;
const IMAGE_SOURCE_ATTRIBUTE_PATTERN = /(\bsrc\s*=\s*)(?:(["'])([^"']*)\2|([^\s>]+))/giu;
const IMAGE_SOURCE_SUFFIX_PATTERN = /[?#]/u;
const ANSWER_CONSTRAINT_PATTERN = /[（(]([^（）()]*?(中文|英文|大小写|缩写|标准术语|全大写|全小写)[^（）()]*)[）)]/u;
const REFERENCE_ANSWER_PATTERN = /参考答案[：:]\s*([^<\r\n]+)/u;
const SHA256_CONTENT_HASH_PATTERN = /^sha256:[a-f0-9]{64}$/u;
const AUDITED_AMBIGUOUS_ANSWER_TEXT = '暂不计分：本题存在尚未解决的疑义。';
const AUDITED_AMBIGUOUS_ANSWER_HTML = `<p>${AUDITED_AMBIGUOUS_ANSWER_TEXT}</p>`;

export function loadQuestionBankFromFile(fileUrlOrPath: URL | string): QuestionBank {
  const rawContent = readProjectTextFile(fileUrlOrPath);
  return loadQuestionBankFromText(rawContent);
}

export function loadQuestionBankFromText(rawContent: string): QuestionBank {
  const rawQuestionBank = normalizeRawQuestionBankPayload(safeJsonParse(rawContent) as RawQuestionBankPayload);
  const questions = rawQuestionBank.questions.map((rawQuestion) => normalizeQuestion(rawQuestion));
  const typeCounts = countQuestionTypes(questions);

  validateTypeCounts(typeCounts, rawQuestionBank.meta.typeCounts);

  if (questions.length !== rawQuestionBank.meta.total) {
    throw new Error(`Question bank total mismatch: expected ${rawQuestionBank.meta.total}, received ${questions.length}`);
  }

  return {
    sourceUrl: rawQuestionBank.meta.sourceUrl,
    examId: rawQuestionBank.meta.examId,
    title: rawQuestionBank.meta.title,
    questions,
    typeCounts,
  };
}

export function normalizeQuestionImagesForStorage(rawImages: RawQuestionImageWithField[]): QuestionImage[] {
  const imageMap = new Map<string, QuestionImage>();

  for (const rawImage of rawImages) {
    const imageKeySource = rawImage.relativePath || rawImage.url;
    const imageKey = `${rawImage.field}:${imageKeySource}`;
    if (imageMap.has(imageKey)) {
      continue;
    }

    imageMap.set(imageKey, {
      field: rawImage.field,
      url: rawImage.url,
      relativePath: rawImage.relativePath,
      localPath: rawImage.localPath ?? '',
      publicPath: rawImage.publicPath ?? `${QUESTION_IMAGE_PUBLIC_PATH_PREFIX}${path.basename(rawImage.relativePath)}`,
    });
  }

  return [...imageMap.values()];
}

export function countQuestionTypes(questions: Pick<Question, 'type'>[]): Record<QuestionType, number> {
  const typeCountMap = createEmptyQuestionTypeCountMap();

  for (const question of questions) {
    const currentCount = typeCountMap.get(question.type);
    if (currentCount === undefined) {
      throw new Error(`Unsupported question type: ${String(question.type)}`);
    }

    typeCountMap.set(question.type, currentCount + 1);
  }

  return questionTypeCountMapToRecord(typeCountMap);
}

function normalizeQuestion(rawQuestion: RawQuestion): Question {
  const images = normalizeQuestionImagesForStorage(collectRawQuestionImages(rawQuestion));
  const questionImages = images.filter((image) => image.field === QUESTION_IMAGE_FIELD);
  const answerImages = images.filter((image) => image.field === ANSWER_IMAGE_FIELD);
  const explanationImages = images.filter((image) => image.field === EXPLANATION_IMAGE_FIELD);
  const questionHtml = normalizeHtmlWithImages(rawQuestion.questionHtml ?? rawQuestion.question, images, questionImages);
  const answerHtml = normalizeHtmlWithImages(rawQuestion.answerHtml ?? '', images, answerImages);
  const explanationHtml = normalizeHtmlWithImages(rawQuestion.explanationHtml ?? '', images, explanationImages);
  const normalizedRawOptions = rawQuestion.type === '连线'
    ? extractConnectionOptions(rawQuestion.options) ?? rawQuestion.options
    : rawQuestion.options;

  return {
    questionNumber: rawQuestion.questionNumber,
    type: rawQuestion.type,
    question: rawQuestion.question.trim(),
    questionHtml,
    options: normalizedRawOptions.map((rawOption) => normalizeOption(rawOption, images)),
    referenceAnswer: normalizeReferenceAnswer(rawQuestion),
    answerText: rawQuestion.answerText?.trim() ?? '',
    answerHtml,
    explanation: rawQuestion.explanation?.trim() ?? '',
    explanationHtml,
    answerConstraint: extractAnswerConstraint(rawQuestion.question),
    images,
  };
}

function extractConnectionOptions(rawOptions: RawQuestion['options']): RawQuestion['options'] | null {
  const drawOption = rawOptions.find((rawOption) => rawOption.html?.includes('draw-container'));
  if (!drawOption?.html) {
    return null;
  }

  const sourceOptions = extractConnectionListItems(drawOption.html, 'question-li', 'data-question');
  const targetOptions = extractConnectionListItems(drawOption.html, 'answer-li', 'data-answer');
  if (sourceOptions.length === 0 || targetOptions.length === 0) {
    return null;
  }

  return [...sourceOptions, ...targetOptions].map((item) => ({
    key: item.key,
    text: item.text,
    html: item.text,
    isReference: false,
  }));
}

function extractConnectionListItems(html: string, className: string, keyAttribute: string): RawQuestion['options'] {
  const items: RawQuestion['options'] = [];
  const listItemPattern = /<li\b([^>]*)>([\s\S]*?)<\/li>/giu;
  let listItemMatch: RegExpExecArray | null;

  while ((listItemMatch = listItemPattern.exec(html)) !== null) {
    const attributes = listItemMatch[1] ?? '';
    if (!hasHtmlClass(attributes, className)) {
      continue;
    }

    const itemKey = readHtmlAttribute(attributes, keyAttribute)?.trim().toUpperCase();
    const itemText = normalizeConnectionItemText(listItemMatch[2] ?? '');
    if (!itemKey || !itemText) {
      continue;
    }

    items.push({
      key: itemKey,
      text: itemText,
      html: itemText,
      isReference: false,
    });
  }

  return items;
}

function hasHtmlClass(attributes: string, className: string): boolean {
  return readHtmlAttribute(attributes, 'class')
    ?.split(/\s+/u)
    .includes(className) === true;
}

function readHtmlAttribute(attributes: string, attributeName: string): string | null {
  const attributePattern = new RegExp(`${attributeName}=["']([^"']*)["']`, 'iu');
  return attributePattern.exec(attributes)?.[1] ?? null;
}

function normalizeConnectionItemText(html: string): string {
  return decodeHtmlText(stripHtmlTags(html))
    .replace(/\s+/gu, ' ')
    .trim();
}

function stripHtmlTags(html: string): string {
  return html.replace(/<[^>]+>/gu, ' ');
}

function decodeHtmlText(text: string): string {
  return text
    .replace(/&nbsp;/giu, ' ')
    .replace(/&amp;/giu, '&')
    .replace(/&lt;/giu, '<')
    .replace(/&gt;/giu, '>')
    .replace(/&quot;/giu, '"')
    .replace(/&#39;/giu, "'");
}

function normalizeOption(rawOption: RawQuestion['options'][number], images: QuestionImage[]): QuestionOption {
  const optionKey = rawOption.key.trim().toUpperCase();
  const optionImages = images.filter((image) => image.field === optionImageField(optionKey));

  return {
    key: optionKey,
    text: rawOption.text.trim(),
    html: normalizeHtmlWithImages(rawOption.html ?? rawOption.text, images, optionImages),
    isReference: rawOption.isReference === true,
    images: optionImages,
  };
}

function normalizeRawQuestionBankPayload(rawQuestionBankPayload: RawQuestionBankPayload): RawQuestionBankFile {
  if (!Array.isArray(rawQuestionBankPayload)) {
    return rawQuestionBankPayload;
  }

  return {
    meta: DEFAULT_BANK_META,
    questions: rawQuestionBankPayload,
  };
}

function collectRawQuestionImages(rawQuestion: RawQuestion): RawQuestionImageWithField[] {
  const images: RawQuestionImageWithField[] = [];
  appendImages(images, rawQuestion.images ?? [], QUESTION_IMAGE_FIELD);
  appendImages(images, rawQuestion.questionImages ?? [], QUESTION_IMAGE_FIELD);
  appendImages(images, rawQuestion.answerImages ?? [], ANSWER_IMAGE_FIELD);
  appendImages(images, rawQuestion.explanationImages ?? [], EXPLANATION_IMAGE_FIELD);

  for (const rawOption of rawQuestion.options) {
    const optionImages = rawOption.images ?? rawOption.optionImages ?? [];
    appendImages(images, optionImages, optionImageField(rawOption.key.trim().toUpperCase()));
  }

  return images;
}

function appendImages(targetImages: RawQuestionImageWithField[], rawImages: RawQuestionImage[], fallbackField: string): void {
  for (const rawImage of rawImages) {
    targetImages.push({
      ...rawImage,
      field: rawImage.field ?? fallbackField
    });
  }
}

function optionImageField(optionKey: string): string {
  return `${OPTION_IMAGE_FIELD_PREFIX}${optionKey}`;
}

function normalizeHtmlWithImages(html: string, allImages: QuestionImage[], fieldImages: QuestionImage[]): string {
  const rewrittenHtml = rewriteImageReferences(html, allImages);
  return sanitizeQuestionHtml(appendMissingImageTags(rewrittenHtml, fieldImages));
}

function rewriteImageReferences(html: string, images: QuestionImage[]): string {
  const publicPathByImageReference = createPublicPathByImageReference(images);
  return html.replace(IMAGE_TAG_PATTERN, (imageTag) => imageTag.replace(
    IMAGE_SOURCE_ATTRIBUTE_PATTERN,
    (sourceAttribute, attributePrefix: string, quote: string | undefined, quotedSource: string | undefined, unquotedSource: string | undefined) => {
      const source = quotedSource ?? unquotedSource ?? '';
      const normalizedSource = normalizeQuestionImageSource(source, publicPathByImageReference);
      if (normalizedSource === source) {
        return sourceAttribute;
      }
      return quote
        ? `${attributePrefix}${quote}${normalizedSource}${quote}`
        : `${attributePrefix}${normalizedSource}`;
    },
  ));
}

function createPublicPathByImageReference(images: QuestionImage[]): ReadonlyMap<string, string> {
  const publicPathByImageReference = new Map<string, string>();
  for (const image of images) {
    for (const imageReference of [image.publicPath, image.relativePath, image.url]) {
      const normalizedReference = imageReference.trim();
      if (normalizedReference && !publicPathByImageReference.has(normalizedReference)) {
        publicPathByImageReference.set(normalizedReference, image.publicPath);
      }
    }
  }
  return publicPathByImageReference;
}

function normalizeQuestionImageSource(
  source: string,
  publicPathByImageReference: ReadonlyMap<string, string>,
): string {
  const normalizedSource = source.trim();
  const suffixStartIndex = normalizedSource.search(IMAGE_SOURCE_SUFFIX_PATTERN);
  const sourcePath = suffixStartIndex >= 0
    ? normalizedSource.slice(0, suffixStartIndex)
    : normalizedSource;
  const sourceSuffix = suffixStartIndex >= 0
    ? normalizedSource.slice(suffixStartIndex)
    : '';
  const publicPath = publicPathByImageReference.get(sourcePath);
  return publicPath ? `${publicPath}${sourceSuffix}` : normalizedSource;
}

function appendMissingImageTags(html: string, images: QuestionImage[]): string {
  let htmlWithImages = html;

  for (const image of images) {
    if (htmlContainsImage(htmlWithImages, image)) {
      continue;
    }

    htmlWithImages += `<p><img src="${image.publicPath}" alt=""></p>`;
  }

  return htmlWithImages;
}

function htmlContainsImage(html: string, image: QuestionImage): boolean {
  return html.includes(image.publicPath) || html.includes(image.url) || html.includes(image.relativePath);
}

export function sanitizeQuestionHtml(html: string): string {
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

function normalizeReferenceAnswer(rawQuestion: RawQuestion): string {
  const referenceAnswer = rawQuestion.referenceAnswer?.trim();
  if (referenceAnswer) {
    return referenceAnswer;
  }

  if (isAuditedAmbiguousQuestion(rawQuestion)) {
    return '';
  }

  const answerMatch = (rawQuestion.answerHtml ?? rawQuestion.answerText ?? '').match(REFERENCE_ANSWER_PATTERN);
  const extractedReferenceAnswer = answerMatch?.[1]?.trim();
  if (!extractedReferenceAnswer) {
    throw new Error(`Missing reference answer for question ${rawQuestion.questionNumber}`);
  }

  return extractedReferenceAnswer;
}

function isAuditedAmbiguousQuestion(rawQuestion: RawQuestion): boolean {
  return rawQuestion.referenceAnswer === null
    && rawQuestion.gradingEligible === false
    && rawQuestion.contentStatus === 'ambiguous'
    && rawQuestion.answerText?.trim() === AUDITED_AMBIGUOUS_ANSWER_TEXT
    && rawQuestion.answerHtml?.trim() === AUDITED_AMBIGUOUS_ANSWER_HTML
    && typeof rawQuestion.sourceAnswer === 'string'
    && rawQuestion.sourceAnswer.trim().length > 0
    && SHA256_CONTENT_HASH_PATTERN.test(rawQuestion.sourceInputContentHash ?? '')
    && SHA256_CONTENT_HASH_PATTERN.test(rawQuestion.compiledContentHash ?? '')
    && rawQuestion.options.every((option) => option.isReference !== true);
}

function extractAnswerConstraint(questionText: string): string | null {
  const match = questionText.match(ANSWER_CONSTRAINT_PATTERN);
  return match?.[1]?.trim() ?? null;
}

function validateTypeCounts(typeCounts: Record<QuestionType, number>, expectedTypeCounts: Record<QuestionType, number>): void {
  for (const questionType of QUESTION_TYPES) {
    const expectedCount = expectedTypeCounts[questionType];
    const actualCount = getQuestionTypeCount(typeCounts, questionType);
    if (actualCount !== expectedCount) {
      throw new Error(`Question type count mismatch for ${questionType}: expected ${expectedCount}, received ${actualCount}`);
    }
  }
}

function createEmptyQuestionTypeCountMap(): Map<QuestionType, number> {
  return new Map<QuestionType, number>([
    ['判断', 0],
    ['单选', 0],
    ['多选', 0],
    ['填空', 0],
    ['拖拽', 0],
    ['连线', 0]
  ]);
}

function questionTypeCountMapToRecord(typeCountMap: Map<QuestionType, number>): Record<QuestionType, number> {
  return {
    判断: typeCountMap.get('判断') ?? 0,
    单选: typeCountMap.get('单选') ?? 0,
    多选: typeCountMap.get('多选') ?? 0,
    填空: typeCountMap.get('填空') ?? 0,
    拖拽: typeCountMap.get('拖拽') ?? 0,
    连线: typeCountMap.get('连线') ?? 0,
  };
}

function getQuestionTypeCount(typeCounts: Record<QuestionType, number>, questionType: QuestionType): number {
  switch (questionType) {
    case '判断':
      return typeCounts.判断;
    case '单选':
      return typeCounts.单选;
    case '多选':
      return typeCounts.多选;
    case '填空':
      return typeCounts.填空;
    case '拖拽':
      return typeCounts.拖拽;
    case '连线':
      return typeCounts.连线;
  }
}
