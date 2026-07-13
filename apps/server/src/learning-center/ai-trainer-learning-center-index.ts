import type { LearningCenterSourceSummary, LearningCoursewareEvidence } from '@xqq-study/shared';

export interface AiTrainerLearningTopicDefinition {
  topicKey: string;
  topicName: string;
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
const AI_TRAINER_STANDARD_SOURCE_NAME = '人工智能训练师国家职业技能标准（2021年版）';
const HISTORICAL_PRODUCT_MARKER_PATTERN = /HCIP|1337|防火墙|USG/iu;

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

const VERIFIED_AI_TRAINER_SOURCE_LOCATORS = [
  {
    sourceName: AI_TRAINER_STANDARD_SOURCE_NAME,
    sourceUrl: 'https://www.mohrss.gov.cn/xxgk2020/fdzdgknr/rcrs_4225/jnrc/202112/W020211227626977039770.pdf',
    locator: '说明、职业概况、基本要求与工作要求',
  },
  {
    sourceName: '人工智能训练师（初级）',
    sourceUrl: 'https://jc.mohrss.gov.cn/lesson/834',
    locator: '课程概述、课程目标与详细介绍',
  },
  {
    sourceName: '人工智能通识课程',
    sourceUrl: 'https://xzy.mohrss.gov.cn/lesson/117',
    locator: '课程详细介绍与课程目录',
  },
] as const;

const AI_TRAINER_OFFICIAL_FALLBACK_EVIDENCE: LearningCoursewareEvidence = {
  documentName: AI_TRAINER_STANDARD_SOURCE_NAME,
  sourceType: 'pdf',
  unitType: 'page',
  unitNumber: 1,
  snippet: '国家职业技能标准从职业概况、基本要求、工作要求和权重表规范人工智能训练师的知识与技能。',
};

export const AI_TRAINER_LEARNING_PRACTICE_LIMIT = 20;

export const AI_TRAINER_LEARNING_TOPIC_DEFINITIONS: AiTrainerLearningTopicDefinition[] =
  AI_TRAINER_LEARNING_TOPIC_INPUTS.map((topicInput, topicIndex) => ({
    topicKey: `ai-trainer-${topicIndex + 1}`,
    topicName: topicInput.topicName,
    examWeightPercent: roundToOne((topicInput.questionCount / AI_TRAINER_QUESTION_COUNT) * 100),
    matchTerms: [topicInput.topicName, ...topicInput.matchTerms],
  }));

const FALLBACK_AI_TRAINER_TOPIC = AI_TRAINER_LEARNING_TOPIC_DEFINITIONS[1]!;

export const AI_TRAINER_LEARNING_CENTER_SOURCE_SUMMARY: LearningCenterSourceSummary = {
  generatedAt: AI_TRAINER_SOURCE_INDEX_GENERATED_AT,
  versionSourceName: AI_TRAINER_STANDARD_SOURCE_NAME,
  coursewareDocumentCount: VERIFIED_AI_TRAINER_SOURCE_LOCATORS.length,
  coursewareUnitCount: VERIFIED_AI_TRAINER_SOURCE_LOCATORS.length,
};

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
  compiledEvidenceSummaries: readonly AiTrainerCompiledEvidenceSummary[] = []
): LearningCoursewareEvidence[] {
  const normalizedChapter = normalizeMatchingText(chapter);
  const normalizedKnowledgePoint = normalizeMatchingText(knowledgePoint);
  const compiledEvidenceSummary = compiledEvidenceSummaries.find((summary) => (
    normalizeMatchingText(summary.chapter) === normalizedChapter
    && normalizeMatchingText(summary.knowledgePoint) === normalizedKnowledgePoint
  ));
  const validatedCompiledEvidence = compiledEvidenceSummary?.evidence
    .filter(isValidAiTrainerEvidence)
    .map((evidence) => ({ ...evidence })) ?? [];

  return validatedCompiledEvidence.length > 0
    ? validatedCompiledEvidence
    : [{ ...AI_TRAINER_OFFICIAL_FALLBACK_EVIDENCE }];
}

function isValidAiTrainerEvidence(evidence: LearningCoursewareEvidence): boolean {
  return evidence.documentName.trim().length > 0
    && evidence.snippet.trim().length > 0
    && Number.isInteger(evidence.unitNumber)
    && evidence.unitNumber > 0
    && !HISTORICAL_PRODUCT_MARKER_PATTERN.test(`${evidence.documentName} ${evidence.snippet}`);
}

function normalizeMatchingText(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/gu, ' ');
}

function roundToOne(value: number): number {
  return Math.round(value * 10) / 10;
}
