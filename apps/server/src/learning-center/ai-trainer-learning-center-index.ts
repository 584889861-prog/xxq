import type { LearningCenterSourceSummary, LearningCoursewareEvidence } from '@xqq-study/shared';

export interface AiTrainerLearningTopicDefinition {
  topicKey: string;
  topicName: string;
  questionCount: number;
  examWeightPercent: number;
  matchTerms: readonly string[];
}

export interface AiTrainerCompiledEvidenceSummary {
  chapter: string;
  knowledgePoint: string;
  evidence: readonly LearningCoursewareEvidence[];
}

interface AiTrainerLearningTopicInput {
  topicName: string;
  questionCount: number;
  matchTerms: readonly string[];
}

const AI_TRAINER_QUESTION_COUNT = 500;
const AI_TRAINER_SOURCE_INDEX_GENERATED_AT = '2026-07-13T00:00:00.000+08:00';
const AI_TRAINER_STANDARD_SOURCE = {
  sourceName: '人工智能训练师国家职业技能标准（2021年版）',
  sourceUrl: 'https://www.mohrss.gov.cn/xxgk2020/fdzdgknr/rcrs_4225/jnrc/202112/W020211227626977039770.pdf',
} as const;
const MAX_COMPILED_EVIDENCE_SUMMARY_COUNT = 500;
const MAX_EVIDENCE_COUNT_PER_SUMMARY = 20;
const MAX_CHAPTER_TEXT_LENGTH = 200;
const MAX_KNOWLEDGE_POINT_TEXT_LENGTH = 200;
const MAX_DOCUMENT_NAME_LENGTH = 200;
const MAX_EVIDENCE_SNIPPET_LENGTH = 2_000;
const MAX_EVIDENCE_UNIT_NUMBER = 10_000;
const HISTORICAL_PRODUCT_MARKER_PATTERN = /HCIP|1337|防火墙|USG/iu;
const CONTROL_CHARACTER_PATTERN = /[\u0000-\u001f\u007f-\u009f]/u;
const HTML_TAG_PATTERN = /<[^>]+>/u;
const FILE_PATH_SEPARATOR_PATTERN = /[\\/]/u;
const WINDOWS_DRIVE_PREFIX_PATTERN = /^[a-z]:/iu;

const AI_TRAINER_LEARNING_TOPIC_INPUTS: readonly AiTrainerLearningTopicInput[] = [
  {
    topicName: '职业道德与法律法规',
    questionCount: 22,
    matchTerms: ['职业道德', '法律法规', '职业伦理', '数据合规', '隐私保护'],
  },
  {
    topicName: '人工智能训练师综合知识',
    questionCount: 138,
    matchTerms: ['人工智能基础', '人工智能训练师', '智能系统', '综合基础'],
  },
  {
    topicName: '计算机与网络基础',
    questionCount: 103,
    matchTerms: ['计算机基础', '网络基础', '操作系统', '数据库基础', '程序设计'],
  },
  {
    topicName: '机器学习与深度学习',
    questionCount: 105,
    matchTerms: ['机器学习', '深度学习', '监督学习', '非监督学习', '神经网络', '模型训练'],
  },
  {
    topicName: '数据采集清洗与标注',
    questionCount: 100,
    matchTerms: ['数据采集', '数据清洗', '数据标注', '数据处理', '数据质量'],
  },
  {
    topicName: 'AI 产品运营与培训',
    questionCount: 26,
    matchTerms: ['产品运营', '产品培训', '业务分析', '用户需求', '性能测试'],
  },
  {
    topicName: '大模型与智能体应用',
    questionCount: 6,
    matchTerms: ['大模型', '智能体', '生成式人工智能', '提示词', 'prompt', 'rag'],
  },
];

const AI_TRAINER_OFFICIAL_FALLBACK_EVIDENCE_BY_TOPIC_KEY: Readonly<Record<string, LearningCoursewareEvidence>> = {
  'ai-trainer-1': createStandardPageEvidence(
    7,
    '第 7 页列出的基本要求包括职业道德、计算机通用知识和相关法律法规知识。'
  ),
  'ai-trainer-2': createStandardPageEvidence(
    4,
    '第 4 页给出人工智能训练师的职业定义与技能等级。'
  ),
  'ai-trainer-3': createStandardPageEvidence(
    7,
    '第 7 页将计算机通用知识列入基础知识要求。'
  ),
  'ai-trainer-4': createStandardPageEvidence(
    11,
    '第 11 页的工作要求包括算法训练、测试集、测试报告和错误案例分析。'
  ),
  'ai-trainer-5': createStandardPageEvidence(
    8,
    '第 8 页的工作要求包括数据采集、数据处理、数据清洗和数据标注。'
  ),
  'ai-trainer-6': createStandardPageEvidence(
    16,
    '第 16 页的工作要求包括产品运营、平台推广、多智能产品方案以及培训与指导。'
  ),
  'ai-trainer-7': createStandardPageEvidence(
    16,
    '第 16 页涉及多智能产品方案和平台推广；这里只作为大模型与智能体应用题目的关联职业边界，不代表标准定义了大模型或智能体。'
  ),
};

export const AI_TRAINER_LEARNING_PRACTICE_LIMIT = 20;

export const AI_TRAINER_LEARNING_TOPIC_DEFINITIONS: AiTrainerLearningTopicDefinition[] =
  AI_TRAINER_LEARNING_TOPIC_INPUTS.map((topicInput, topicIndex) => ({
    topicKey: `ai-trainer-${topicIndex + 1}`,
    topicName: topicInput.topicName,
    questionCount: topicInput.questionCount,
    examWeightPercent: roundToOne((topicInput.questionCount / AI_TRAINER_QUESTION_COUNT) * 100),
    matchTerms: [topicInput.topicName, ...topicInput.matchTerms],
  }));

const FALLBACK_AI_TRAINER_TOPIC = AI_TRAINER_LEARNING_TOPIC_DEFINITIONS[1]!;

export function resolveAiTrainerLearningTopic(
  chapter: string,
  knowledgePoint: string
): AiTrainerLearningTopicDefinition {
  const normalizedChapter = normalizeMatchingText(chapter);
  const exactChapterTopic = AI_TRAINER_LEARNING_TOPIC_DEFINITIONS.find((topic) => (
    normalizeMatchingText(topic.topicName) === normalizedChapter
  ));
  if (exactChapterTopic) {
    return exactChapterTopic;
  }

  const normalizedQuestionClassification = normalizeMatchingText(`${chapter} ${knowledgePoint}`);
  return AI_TRAINER_LEARNING_TOPIC_DEFINITIONS.find((topic) => (
    topic.matchTerms.some((matchTerm) => normalizedQuestionClassification.includes(normalizeMatchingText(matchTerm)))
  )) ?? FALLBACK_AI_TRAINER_TOPIC;
}

export function resolveAiTrainerEvidence(
  chapter: string,
  knowledgePoint: string,
  compiledEvidenceSummaries: unknown = []
): LearningCoursewareEvidence[] {
  const normalizedChapter = normalizeMatchingText(chapter);
  const normalizedKnowledgePoint = normalizeMatchingText(knowledgePoint);
  const validatedCompiledEvidence = findValidatedCompiledEvidence(
    normalizedChapter,
    normalizedKnowledgePoint,
    compiledEvidenceSummaries
  );
  if (validatedCompiledEvidence.length > 0) {
    return validatedCompiledEvidence;
  }

  const fallbackTopic = resolveAiTrainerLearningTopic(chapter, knowledgePoint);
  const fallbackEvidence = AI_TRAINER_OFFICIAL_FALLBACK_EVIDENCE_BY_TOPIC_KEY[fallbackTopic.topicKey]
    ?? AI_TRAINER_OFFICIAL_FALLBACK_EVIDENCE_BY_TOPIC_KEY[FALLBACK_AI_TRAINER_TOPIC.topicKey]!;
  return [{ ...fallbackEvidence }];
}

export function createAiTrainerLearningCenterSourceSummary(
  coursewareEvidence: readonly LearningCoursewareEvidence[]
): LearningCenterSourceSummary {
  const distinctSourceKeys = new Set<string>();
  const distinctUnitKeys = new Set<string>();
  for (const evidence of coursewareEvidence) {
    const sourceKey = JSON.stringify([evidence.sourceType, evidence.documentName]);
    distinctSourceKeys.add(sourceKey);
    distinctUnitKeys.add(JSON.stringify([
      sourceKey,
      evidence.unitType,
      evidence.unitNumber,
    ]));
  }

  return {
    generatedAt: AI_TRAINER_SOURCE_INDEX_GENERATED_AT,
    versionSourceName: AI_TRAINER_STANDARD_SOURCE.sourceName,
    coursewareDocumentCount: distinctSourceKeys.size,
    coursewareUnitCount: distinctUnitKeys.size,
  };
}

function findValidatedCompiledEvidence(
  normalizedChapter: string,
  normalizedKnowledgePoint: string,
  compiledEvidenceSummaries: unknown
): LearningCoursewareEvidence[] {
  if (!Array.isArray(compiledEvidenceSummaries)
    || compiledEvidenceSummaries.length > MAX_COMPILED_EVIDENCE_SUMMARY_COUNT) {
    return [];
  }

  for (const summaryCandidate of compiledEvidenceSummaries) {
    const parsedSummary = parseCompiledEvidenceSummary(summaryCandidate);
    if (!parsedSummary
      || normalizeMatchingText(parsedSummary.chapter) !== normalizedChapter
      || normalizeMatchingText(parsedSummary.knowledgePoint) !== normalizedKnowledgePoint) {
      continue;
    }
    if (parsedSummary.evidence.length > 0) {
      return [...parsedSummary.evidence];
    }
  }
  return [];
}

function parseCompiledEvidenceSummary(summaryCandidate: unknown): AiTrainerCompiledEvidenceSummary | null {
  try {
    if (!isUnknownRecord(summaryCandidate)) {
      return null;
    }
    const chapter = summaryCandidate.chapter;
    const knowledgePoint = summaryCandidate.knowledgePoint;
    const evidenceCandidates = summaryCandidate.evidence;
    if (!isSafeMatchingText(chapter, MAX_CHAPTER_TEXT_LENGTH)
      || !isSafeMatchingText(knowledgePoint, MAX_KNOWLEDGE_POINT_TEXT_LENGTH)
      || !Array.isArray(evidenceCandidates)
      || evidenceCandidates.length > MAX_EVIDENCE_COUNT_PER_SUMMARY) {
      return null;
    }

    const validatedEvidence = evidenceCandidates.flatMap((evidenceCandidate) => {
      const parsedEvidence = parseCompiledEvidence(evidenceCandidate);
      return parsedEvidence ? [parsedEvidence] : [];
    });
    return {
      chapter: chapter.trim(),
      knowledgePoint: knowledgePoint.trim(),
      evidence: validatedEvidence,
    };
  } catch {
    return null;
  }
}

function parseCompiledEvidence(evidenceCandidate: unknown): LearningCoursewareEvidence | null {
  if (!isUnknownRecord(evidenceCandidate)) {
    return null;
  }

  const documentName = evidenceCandidate.documentName;
  const sourceType = evidenceCandidate.sourceType;
  const unitType = evidenceCandidate.unitType;
  const unitNumber = evidenceCandidate.unitNumber;
  const snippet = evidenceCandidate.snippet;
  const evidenceLocator = parseEvidenceLocator(sourceType, unitType);
  if (!isSafeEvidenceText(documentName, MAX_DOCUMENT_NAME_LENGTH)
    || !isSafeEvidenceText(snippet, MAX_EVIDENCE_SNIPPET_LENGTH)
    || isPathLikeDocumentName(documentName)
    || !evidenceLocator
    || typeof unitNumber !== 'number'
    || !Number.isInteger(unitNumber)
    || unitNumber <= 0
    || unitNumber > MAX_EVIDENCE_UNIT_NUMBER
    || HISTORICAL_PRODUCT_MARKER_PATTERN.test(`${documentName} ${snippet}`)) {
    return null;
  }

  return {
    documentName: documentName.trim(),
    ...evidenceLocator,
    unitNumber,
    snippet: snippet.trim(),
  };
}

function isUnknownRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isSafeMatchingText(value: unknown, maximumLength: number): value is string {
  return isSafeText(value, maximumLength)
    && !HISTORICAL_PRODUCT_MARKER_PATTERN.test(value);
}

function isSafeEvidenceText(value: unknown, maximumLength: number): value is string {
  return isSafeText(value, maximumLength);
}

function isSafeText(value: unknown, maximumLength: number): value is string {
  return typeof value === 'string'
    && value.trim().length > 0
    && value.length <= maximumLength
    && !CONTROL_CHARACTER_PATTERN.test(value)
    && !HTML_TAG_PATTERN.test(value);
}

function isPathLikeDocumentName(documentName: string): boolean {
  const trimmedDocumentName = documentName.trim();
  return FILE_PATH_SEPARATOR_PATTERN.test(trimmedDocumentName)
    || WINDOWS_DRIVE_PREFIX_PATTERN.test(trimmedDocumentName)
    || trimmedDocumentName === '.'
    || trimmedDocumentName === '..';
}

function parseEvidenceLocator(
  sourceType: unknown,
  unitType: unknown
): Pick<LearningCoursewareEvidence, 'sourceType' | 'unitType'> | null {
  if (sourceType === 'pdf' && unitType === 'page') {
    return { sourceType, unitType };
  }
  if (sourceType === 'pptx' && unitType === 'slide') {
    return { sourceType, unitType };
  }
  return null;
}

function createStandardPageEvidence(
  unitNumber: number,
  snippet: string
): LearningCoursewareEvidence {
  return {
    documentName: AI_TRAINER_STANDARD_SOURCE.sourceName,
    sourceType: 'pdf',
    unitType: 'page',
    unitNumber,
    snippet,
  };
}

function normalizeMatchingText(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/gu, ' ');
}

function roundToOne(value: number): number {
  return Math.round(value * 10) / 10;
}
