import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..');
const ROOT_QUESTION_BANK_PATH = path.join(PROJECT_ROOT, 'xiaoqiqiao_1337_questions_with_images.json');
const CLASSIFICATION_PATH = path.join(PROJECT_ROOT, 'data', 'classified', 'question-classification.json');
const COURSEWARE_INDEX_PATH = path.join(PROJECT_ROOT, 'tmp', 'courseware-index', 'courseware-index.jsonl');
const DEFAULT_OUTPUT_DIRECTORY = path.join(PROJECT_ROOT, 'tmp', 'question-explanation-agent-inputs');
const INSTRUCTION_FILE_NAME = '_instructions.md';
const EXPECTED_QUESTION_COUNT = 910;
const MAX_COURSEWARE_EVIDENCE_ITEMS = 6;
const MAX_COURSEWARE_SNIPPET_LENGTH = 420;
const ANSWER_TAIL_PATTERN = /\s*答案[：:]\s*[A-Z0-9，,、\-\s]+$/u;
const TECHNICAL_TOKEN_PATTERN = /[A-Za-z][A-Za-z0-9+.-]*|[\u4e00-\u9fff]{2,}/gu;
const LOW_VALUE_TERMS = new Set([
  '以下',
  '哪些',
  '描述',
  '正确',
  '错误',
  '场景',
  '功能',
  '配置',
  '技术',
  '支持',
  '协议',
  '报文',
  '设备',
  '方式',
  '使用',
  '可以',
  '需要',
  '进行',
  '属于',
  '关于',
  '如图所示',
]);

async function main() {
  const outputDirectory = path.resolve(process.cwd(), process.env.QUESTION_EXPLANATION_AGENT_INPUT_DIR ?? DEFAULT_OUTPUT_DIRECTORY);
  const questions = getQuestions(await readJson(ROOT_QUESTION_BANK_PATH));
  const classifications = await readJson(CLASSIFICATION_PATH);
  const coursewareEntries = await readCoursewareEntries(COURSEWARE_INDEX_PATH);
  const classificationByQuestionNumber = new Map(
    classifications.map((classification) => [classification.questionNumber, classification])
  );

  assertQuestionCount(questions, 'question bank');
  assertQuestionCount(classifications, 'classification file');

  await rm(outputDirectory, { recursive: true, force: true });
  await mkdir(outputDirectory, { recursive: true });
  await writeFile(path.join(outputDirectory, INSTRUCTION_FILE_NAME), createInstructionText(), 'utf8');

  for (const question of questions) {
    const classification = classificationByQuestionNumber.get(question.questionNumber);
    if (!classification) {
      throw new Error(`Missing classification for question ${question.questionNumber}`);
    }

    const input = createQuestionInput(question, classification, coursewareEntries);
    const fileName = `q${String(question.questionNumber).padStart(3, '0')}.json`;
    await writeJson(path.join(outputDirectory, fileName), input);
  }

  process.stdout.write(`prepared ${questions.length} question explanation agent inputs\n`);
}

function createQuestionInput(question, classification, coursewareEntries) {
  return {
    questionNumber: question.questionNumber,
    type: question.type,
    question: question.question,
    options: (question.options ?? []).map((option) => ({
      key: option.key,
      text: cleanOptionText(option.text),
    })),
    referenceAnswer: resolveReferenceAnswer(question),
    classification: {
      chapter: classification.chapter,
      knowledgePoint: classification.knowledgePoint,
      tags: classification.tags,
      difficulty: classification.difficulty,
      matchedTerms: classification.matchedTerms ?? [],
    },
    imageTextHint: createImageTextHint(question),
    imagePaths: collectImagePaths(question),
    coursewareEvidence: findCoursewareEvidence(question, classification, coursewareEntries),
  };
}

function cleanOptionText(text) {
  return String(text ?? '').replace(ANSWER_TAIL_PATTERN, '').trim();
}

function resolveReferenceAnswer(question) {
  const directAnswer = normalizeReferenceText(question.referenceAnswer ?? '');
  if (directAnswer) {
    return directAnswer;
  }

  const answerText = normalizeReferenceText(extractReferenceAnswer(question.answerText ?? ''));
  if (answerText) {
    return answerText;
  }

  return normalizeReferenceText(extractReferenceAnswer(stripHtml(question.answerHtml ?? '')));
}

function extractReferenceAnswer(text) {
  const match = String(text).match(/参考答案[：:]\s*([^<\r\n]+)/u);
  return match?.[1] ?? '';
}

function normalizeReferenceText(value) {
  return normalizeText(value)
    .replace(/^参考答案[：:]\s*/u, '')
    .replace(/^答案[：:]\s*/u, '')
    .replace(/[。；;]$/u, '')
    .trim();
}

function createImageTextHint(question) {
  const questionNumber = Number(question.questionNumber);
  if (questionNumber === 108) {
    return '解析图文字：上下行带宽独立控制和整体控制中，最大带宽、保证带宽和连接数限制均支持上下行分别配置；流量传输方向与带宽策略同向时定义为上行，反向时定义为下行。';
  }

  return '';
}

function collectImagePaths(question) {
  const images = [
    ...(question.explanationImages ?? []),
    ...(question.answerImages ?? []),
    ...(question.questionImages ?? []),
  ];
  const seenImagePaths = new Set();
  const imagePaths = [];

  for (const image of images) {
    const imagePath = image.relativePath ? path.join(PROJECT_ROOT, 'data', 'raw', image.relativePath) : '';
    if (!imagePath || seenImagePaths.has(imagePath)) {
      continue;
    }
    seenImagePaths.add(imagePath);
    imagePaths.push(imagePath);
  }

  return imagePaths;
}

function createInstructionText() {
  return [
    '# 单题解析要求',
    '',
    '你是 HCIP 安全刷题解析专家。一次只处理一个输入文件中的一道题。',
    '',
    '输出必须是 JSON：{"questionNumber":数字,"explanation":"...","sourceEvidence":[...]}。如果发现题库参考答案明显与课件定义冲突，可以额外输出 referenceAnswer、answerText、answerHtml、optionTextCorrections，并在 explanation 中按课件概念解释。',
    '',
    '必须优先依据输入中的 coursewareEvidence。sourceEvidence 至少保留 1 条实际使用的课件来源，格式为 {"documentName":"...","unitType":"slide/page","unitNumber":数字,"summary":"..."}。',
    '',
    '如果 coursewareEvidence 不足以判断答案，必须明确说明缺证据，不要凭常识硬编；可以只输出需要人工复核的 sourceEvidence 和 explanation 草稿。',
    '',
    '解析必须保留五个标题，且标题一字不差：考点：、选项区别：、为什么这样选：、记忆方法：、易错点：。',
    '',
    '写法要求：',
    '- 面向学生理解，解释定义、规则、边界和选项差异。',
    '- 每个选项都要说明概念差异和误判原因，错误原因要落到具体定义、方向、阈值、阶段、对象或限制条件。',
    '- 选项区别不要只写“对：正确”“错：错误”“符合定义”“不符合定义”，必须解释学生为什么容易误选，以及该选项和正确概念差在哪里。',
    '- “为什么这样选”必须从定义推导答案，说明正确选项命中了哪条规则，不能重复答案或带着答案找问题。',
    '- “记忆方法”要给关键词、口诀或中心思想，能帮助下次避错。',
    '- 记忆方法不要复述选项，要告诉学生抓哪个关键词、如何区分相近概念、下次看到什么信号该想到什么规则。',
    '- 短句换行，适合手机刷题阅读。',
    '',
    '禁止空话：',
    '- 不要写“符合题干限定范围”。',
    '- 不要写“超出范围或条件不完整”。',
    '- 不要写“对象、动作和场景”。',
    '- 不要写“最贴合题干限定”。',
    '- 不要写“表述可成立，用来排除”。',
    '- 不要写“对：正确”。',
    '- 不要写“错：错误”。',
    '- 不要用答案反推解释。学生不知道哪里错，所以要讲清楚为什么错。',
  ].join('\n');
}

async function readCoursewareEntries(filePath) {
  try {
    const content = await readFile(filePath, 'utf8');
    return content
      .split(/\r?\n/u)
      .filter(Boolean)
      .map((line) => JSON.parse(line))
      .filter((entry) => typeof entry.text === 'string');
  } catch (error) {
    if (error?.code === 'ENOENT') {
      return [];
    }
    throw error;
  }
}

function findCoursewareEvidence(question, classification, coursewareEntries) {
  if (coursewareEntries.length === 0) {
    return [];
  }

  const queryTerms = createCoursewareQueryTerms(question, classification);
  if (queryTerms.length === 0) {
    return [];
  }

  return coursewareEntries
    .map((entry) => ({
      entry,
      score: scoreCoursewareEntry(entry, queryTerms),
    }))
    .filter((item) => item.score > 0)
    .sort((left, right) => right.score - left.score || left.entry.documentName.localeCompare(right.entry.documentName, 'zh-Hans-CN'))
    .slice(0, MAX_COURSEWARE_EVIDENCE_ITEMS)
    .map(({ entry, score }) => ({
      documentName: entry.documentName,
      sourceType: entry.sourceType,
      unitType: entry.unitType,
      unitNumber: entry.unitNumber,
      score,
      snippet: createCoursewareSnippet(entry.text, queryTerms),
    }));
}

function createCoursewareQueryTerms(question, classification) {
  const rawTerms = [
    classification.chapter,
    classification.knowledgePoint,
    ...(classification.matchedTerms ?? []),
    question.question,
    ...(question.options ?? []).map((option) => option.text),
  ];
  const terms = new Map();

  for (const rawTerm of rawTerms) {
    for (const token of extractTechnicalTokens(rawTerm)) {
      const normalizedToken = normalizeCoursewareTerm(token);
      if (!normalizedToken || LOW_VALUE_TERMS.has(normalizedToken)) {
        continue;
      }

      const weight = resolveTermWeight(normalizedToken, classification);
      terms.set(normalizedToken, Math.max(terms.get(normalizedToken) ?? 0, weight));
    }
  }

  return [...terms.entries()].map(([term, weight]) => ({ term, weight }));
}

function extractTechnicalTokens(value) {
  return String(value ?? '').match(TECHNICAL_TOKEN_PATTERN) ?? [];
}

function normalizeCoursewareTerm(value) {
  return String(value ?? '')
    .replace(/^以下/u, '')
    .replace(/协议$/u, '协议')
    .trim();
}

function resolveTermWeight(term, classification) {
  const matchedTerms = new Set((classification.matchedTerms ?? []).map((item) => normalizeCoursewareTerm(item)));
  if (matchedTerms.has(term)) {
    return 6;
  }

  if (/^[A-Za-z0-9+.-]+$/u.test(term)) {
    return 5;
  }

  if (term.length >= 6) {
    return 3;
  }

  return 2;
}

function scoreCoursewareEntry(entry, queryTerms) {
  const normalizedText = String(entry.text ?? '').toLowerCase();
  let score = 0;

  for (const { term, weight } of queryTerms) {
    const normalizedTerm = term.toLowerCase();
    if (!normalizedTerm || !normalizedText.includes(normalizedTerm)) {
      continue;
    }

    score += weight;
    if (entry.documentName.includes('培训教材')) {
      score += 1;
    }
    if (entry.documentName.includes('IPSec') && /ipsec|gre|ike|sa|证书|nat/iu.test(term)) {
      score += 2;
    }
  }

  return score;
}

function createCoursewareSnippet(text, queryTerms) {
  const sourceText = normalizeText(text);
  const matchedTerm = queryTerms.find(({ term }) => sourceText.toLowerCase().includes(term.toLowerCase()))?.term ?? '';
  const matchedIndex = matchedTerm ? sourceText.toLowerCase().indexOf(matchedTerm.toLowerCase()) : 0;
  const startIndex = Math.max(0, matchedIndex - Math.floor(MAX_COURSEWARE_SNIPPET_LENGTH / 3));
  const snippet = sourceText.slice(startIndex, startIndex + MAX_COURSEWARE_SNIPPET_LENGTH);

  return `${startIndex > 0 ? '...' : ''}${snippet}${startIndex + MAX_COURSEWARE_SNIPPET_LENGTH < sourceText.length ? '...' : ''}`;
}

function stripHtml(html) {
  return String(html)
    .replace(/<[^>]+>/gu, ' ')
    .replace(/&nbsp;/giu, ' ')
    .replace(/&amp;/giu, '&')
    .replace(/&lt;/giu, '<')
    .replace(/&gt;/giu, '>');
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
