import { AI_TRAINER_QUESTION_BANK_EXAM_ID } from './product-context.js';
import type { ProductContext } from './product-context.js';

export {
  ACTIVE_PRODUCT_CONTEXT,
  AI_TRAINER_QUESTION_BANK_EXAM_ID,
  resolveActiveQuestionBankId,
} from './product-context.js';
export type { ProductContext } from './product-context.js';

export const AI_MEMORY_KINDS = ['mnemonic', 'analogy', 'speed', 'knowledgeSummary', 'cheatSheet'] as const;
export const MEMORY_AID_KINDS = AI_MEMORY_KINDS;

export type AiMemoryKind = (typeof AI_MEMORY_KINDS)[number];
export type MemoryAidKind = AiMemoryKind;

export const COURSEWARE_CHAPTERS = [
  '防火墙高可靠性技术',
  '防火墙流量管理',
  '防火墙虚拟系统',
  '防火墙智能选路',
  'IPSec VPN 技术与应用',
  'SSL VPN 技术与应用',
  '网络攻击与防范',
  '漏洞防御与渗透测试',
  '内容安全过滤技术',
  '应急响应',
  '网络接入控制',
  '企业网络安全综合案例',
] as const;

export type CoursewareChapter = (typeof COURSEWARE_CHAPTERS)[number];

const UNKNOWN_COURSEWARE_CHAPTER_ORDER = Number.MAX_SAFE_INTEGER;
const COURSEWARE_CHAPTER_ORDER = new Map<string, number>(
  COURSEWARE_CHAPTERS.map((chapterName, chapterIndex) => [chapterName, chapterIndex]),
);

export function getCoursewareChapterOrder(chapterName: string): number {
  return COURSEWARE_CHAPTER_ORDER.get(chapterName) ?? UNKNOWN_COURSEWARE_CHAPTER_ORDER;
}

export function compareCoursewareChapterNames(leftChapterName: string, rightChapterName: string): number {
  const orderDifference = getCoursewareChapterOrder(leftChapterName) - getCoursewareChapterOrder(rightChapterName);
  return orderDifference !== 0 ? orderDifference : leftChapterName.localeCompare(rightChapterName, 'zh-Hans-CN');
}

export const PRACTICE_MODE_VALUES = [
  'sequential',
  'random',
  'chapter',
  'knowledge',
  'wrong',
  'favorite',
  'unattempted',
  'highFrequency',
  'highFrequencyWrong',
  'reviewDue',
  'reviewSoon',
  'cramPack',
  'repeat',
] as const;

export const QUESTION_SCOPE_VALUES = [
  'wrong',
  'favorite',
  'unattempted',
  'highFrequency',
  'highFrequencyWrong',
  'reviewDue',
  'reviewSoon',
  'cramPack',
] as const;

export type PracticeMode = (typeof PRACTICE_MODE_VALUES)[number];
export type PracticeRunMode = 'normal' | 'memorize' | 'speed';
export type QuestionScope = (typeof QUESTION_SCOPE_VALUES)[number];
export type PracticeLimitKey = 'defaultBatchSize' | 'wrongFavoriteMax' | 'cramPackMax' | 'maxBatchSize' | 'totalQuestions';

export const DEFAULT_QUESTION_BANK_EXAM_ID = 1337;

export const QUESTION_TYPE_VALUES = ['判断', '单选', '多选', '填空', '拖拽', '连线'] as const;
export type QuestionType = (typeof QUESTION_TYPE_VALUES)[number];
export const PRACTICE_QUESTION_TYPE_ORDER = ['单选', '多选', '填空', '判断', '拖拽', '连线'] as const satisfies readonly QuestionType[];

const UNKNOWN_PRACTICE_QUESTION_TYPE_ORDER = Number.MAX_SAFE_INTEGER;
const PRACTICE_QUESTION_TYPE_ORDER_MAP = new Map<string, number>(
  PRACTICE_QUESTION_TYPE_ORDER.map((questionType, questionTypeIndex) => [questionType, questionTypeIndex]),
);

export function getPracticeQuestionTypeOrder(questionType: string): number {
  return PRACTICE_QUESTION_TYPE_ORDER_MAP.get(questionType) ?? UNKNOWN_PRACTICE_QUESTION_TYPE_ORDER;
}

export function comparePracticeQuestionTypes(leftQuestionType: string, rightQuestionType: string): number {
  const orderDifference = getPracticeQuestionTypeOrder(leftQuestionType) - getPracticeQuestionTypeOrder(rightQuestionType);
  return orderDifference !== 0 ? orderDifference : leftQuestionType.localeCompare(rightQuestionType, 'zh-Hans-CN');
}

export const DEFAULT_EXAM_QUESTION_TYPE_POINTS: Record<QuestionType, number> = {
  判断: 1,
  单选: 1,
  多选: 1,
  填空: 1,
  拖拽: 1,
  连线: 1,
};

export const EXAM_QUESTION_TYPE_POINT_LIMITS = {
  MIN: 1,
  MAX: 20,
} as const;

export interface PracticeLaunchProfile {
  key: string;
  title: string;
  description: string;
  mode: PracticeMode;
  defaultLimitKey: PracticeLimitKey;
  maxLimitKey: PracticeLimitKey;
  defaultSkipMastered: boolean;
  allowSkipMastered: boolean;
  runMode?: PracticeRunMode;
  requiresDifficulty?: boolean;
  questionBankExamId?: number;
}

export const PRACTICE_LAUNCH_PROFILES = [
  {
    key: 'practice-random',
    title: '乱序刷题',
    description: '从题库中随机抽题，适合检测真实掌握情况。',
    mode: 'random',
    defaultLimitKey: 'defaultBatchSize',
    maxLimitKey: 'totalQuestions',
    defaultSkipMastered: false,
    allowSkipMastered: true,
  },
  {
    key: 'practice-unattempted',
    title: '未做题',
    description: '优先刷还没有练过的题，适合推进整体题库进度。',
    mode: 'unattempted',
    defaultLimitKey: 'defaultBatchSize',
    maxLimitKey: 'totalQuestions',
    defaultSkipMastered: false,
    allowSkipMastered: false,
  },
  {
    key: 'practice-high-frequency',
    title: '高频题',
    description: '集中练习高频标签题目，适合考前强化。',
    mode: 'highFrequency',
    defaultLimitKey: 'defaultBatchSize',
    maxLimitKey: 'totalQuestions',
    defaultSkipMastered: false,
    allowSkipMastered: true,
  },
  {
    key: 'practice-difficulty',
    title: '按难度练习',
    description: '先选择难度，再抽取对应题目，适合分层训练和补弱。',
    mode: 'random',
    defaultLimitKey: 'defaultBatchSize',
    maxLimitKey: 'totalQuestions',
    defaultSkipMastered: false,
    allowSkipMastered: true,
    requiresDifficulty: true,
  },
  {
    key: 'recite-memory',
    title: '背题模式',
    description: '先隐藏答案，查看后标记会了、模糊或不会，适合考前记忆和错题复盘。',
    mode: 'sequential',
    defaultLimitKey: 'defaultBatchSize',
    maxLimitKey: 'totalQuestions',
    defaultSkipMastered: false,
    allowSkipMastered: true,
    runMode: 'memorize',
  },
  {
    key: 'practice-ai-trainer',
    title: '人工智能题库',
    description: '刷人工智能训练师初赛理论 500 题，适合切换到 AI 方向专项练习。',
    mode: 'sequential',
    defaultLimitKey: 'defaultBatchSize',
    maxLimitKey: 'totalQuestions',
    defaultSkipMastered: false,
    allowSkipMastered: true,
    questionBankExamId: AI_TRAINER_QUESTION_BANK_EXAM_ID,
  },
  {
    key: 'practice-cram-pack',
    title: '必背题包',
    description: '综合错题、重点题、高频题和待复习题，生成考前冲刺题包。',
    mode: 'cramPack',
    defaultLimitKey: 'cramPackMax',
    maxLimitKey: 'cramPackMax',
    defaultSkipMastered: true,
    allowSkipMastered: true,
  },
  {
    key: 'review-center',
    title: '复习中心',
    description: '按错题、重点题、高频题和复习到期状态综合组题。',
    mode: 'cramPack',
    defaultLimitKey: 'defaultBatchSize',
    maxLimitKey: 'cramPackMax',
    defaultSkipMastered: true,
    allowSkipMastered: true,
  },
  {
    key: 'review-smart-repeat',
    title: '智能组题',
    description: '优先抽取未掌握和反复出错的题，自动避开已掌握题。',
    mode: 'repeat',
    defaultLimitKey: 'defaultBatchSize',
    maxLimitKey: 'totalQuestions',
    defaultSkipMastered: true,
    allowSkipMastered: true,
  },
  {
    key: 'review-ebbinghaus',
    title: '艾宾浩斯复习',
    description: '只抽取已经到复习时间的题，按记忆周期推进。',
    mode: 'reviewDue',
    defaultLimitKey: 'defaultBatchSize',
    maxLimitKey: 'totalQuestions',
    defaultSkipMastered: false,
    allowSkipMastered: true,
  },
  {
    key: 'review-soon',
    title: '快遗忘题',
    description: '抽取未来 24 小时内即将到期的题，提前处理遗忘风险。',
    mode: 'reviewSoon',
    defaultLimitKey: 'defaultBatchSize',
    maxLimitKey: 'totalQuestions',
    defaultSkipMastered: false,
    allowSkipMastered: true,
  },
] as const satisfies readonly PracticeLaunchProfile[];

export type PracticeLaunchProfileKey = (typeof PRACTICE_LAUNCH_PROFILES)[number]['key'];

export type LearningKnowledgePointStatus = 'notStarted' | 'learning' | 'weak' | 'mastered';

export interface LearningPracticeAction {
  mode: PracticeMode;
  runMode: PracticeRunMode;
  extra: {
    knowledgePoint: string;
    skipMastered: boolean;
    limit: number;
  };
}

export interface LearningCoursewareEvidence {
  documentName: string;
  sourceType: 'pptx' | 'pdf';
  unitType: 'slide' | 'page';
  unitNumber: number;
  snippet: string;
}

export interface LearningCenterOverview {
  totalQuestionCount: number;
  totalKnowledgePointCount: number;
  masteredKnowledgePointCount: number;
  weakKnowledgePointCount: number;
  averageMasteryRate: number;
  recommendedKnowledgePointCount: number;
}

export interface LearningCenterTopic {
  topicKey: string;
  topicName: string;
  examWeightPercent: number;
  questionCount: number;
  masteryRate: number;
  weakQuestionCount: number;
}

export interface LearningCenterKnowledgePoint {
  key: string;
  chapter: string;
  knowledgePoint: string;
  topicKey: string;
  topicName: string;
  examWeightPercent: number;
  estimatedExamSharePercent: number;
  questionCount: number;
  answeredQuestionCount: number;
  answeredCount: number;
  correctRate: number;
  masteryRate: number;
  masteredQuestionCount: number;
  weakQuestionCount: number;
  priorityScore: number;
  status: LearningKnowledgePointStatus;
  sampleQuestionNumbers: number[];
  coursewareEvidence: LearningCoursewareEvidence[];
  action: LearningPracticeAction;
}

export interface LearningCenterSourceSummary {
  generatedAt: string;
  versionSourceName: string;
  coursewareDocumentCount: number;
  coursewareUnitCount: number;
}

export interface LearningCenterResponse {
  overview: LearningCenterOverview;
  topics: LearningCenterTopic[];
  knowledgePoints: LearningCenterKnowledgePoint[];
  sourceSummary: LearningCenterSourceSummary;
}

export interface PublicQuestionBankOption {
  id: number;
  examId: number;
  title: string;
  totalQuestions: number;
  description: string;
}

export interface PublicAppConfig {
  product: ProductContext;
  practice: {
    totalQuestions: number;
    questionBanks: readonly PublicQuestionBankOption[];
    defaultBatchSize: number;
    wrongFavoriteMax: number;
    cramPackMax: number;
    maxBatchSize: number;
    modes: readonly PracticeLaunchProfile[];
  };
  exam: {
    defaultQuestionCount: number;
    minQuestionCount: number;
    maxQuestionCount: number;
    defaultDurationMinutes: number;
    maxDurationMinutes: number;
    questionTypes: readonly QuestionType[];
    defaultQuestionTypePoints: Record<QuestionType, number>;
    minQuestionTypePoint: number;
    maxQuestionTypePoint: number;
  };
  studyPlan: {
    defaultDailyGoal: number;
    maxDailyGoal: number;
    defaultTargetScore: number;
    maxTargetScore: number;
    defaultReminderTime: string;
  };
  ai: {
    memoryAidKinds: readonly AiMemoryKind[];
  };
}
