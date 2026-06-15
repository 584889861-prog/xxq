
import { AI_MEMORY_KINDS, type AiMemoryKind } from '@xqq-study/shared';

export const QUESTION_IMAGE_FIELDS = ['questionHtml', 'answerHtml', 'explanationHtml'] as const;
export const OPTION_IMAGE_FIELD_PREFIX = 'option:';
export const IMAGE_RELATIVE_PATH_PATTERN = /^images\/[^/\\]+$/u;
export const SPEED_ANSWER_KEYS = ['A', 'B', 'C', 'D'] as const;
export const NEXT_QUESTION_SHORTCUT_KEY = 'ARROWRIGHT';
export const PREVIOUS_QUESTION_SHORTCUT_KEY = 'ARROWLEFT';
export const NEXT_QUESTION_SHORTCUT_KEYS = [NEXT_QUESTION_SHORTCUT_KEY, 'ARROWDOWN'] as const;
export const PREVIOUS_QUESTION_SHORTCUT_KEYS = [PREVIOUS_QUESTION_SHORTCUT_KEY, 'ARROWUP'] as const;
export const ANSWER_SUBMIT_SHORTCUT_KEY = 'ENTER';
export const KEYBOARD_SHORTCUT_IGNORED_TARGET_SELECTOR = 'input, textarea, select';
export const ANSWER_CHOICE_GROUP_SELECTOR = '.answerChoiceGroup';
export const SPEED_MODE_NEXT_DELAY_MS = 180;
export const REVIEW_INTERVAL_TEXT = '当天 / 1天 / 3天 / 7天 / 15天 / 30天';
export const OPTION_LABEL_CODE_OFFSET = 'A'.charCodeAt(0);
export const AUTH_EXPIRED_MESSAGE_KEY = 'auth-expired';
export const AUTH_EXPIRED_MESSAGE_DURATION_SECONDS = 4;
export const DASHBOARD_CHART_ITEM_LIMIT = 6;
export const QUESTION_BANK_FIRST_PAGE = 1;
export const QUESTION_BANK_DEFAULT_PAGE_SIZE = 20;
export const QUESTION_BANK_PAGE_SIZE_OPTIONS = [10, 20, 40, 80] as const;
export const INTERACTION_PREVIEW_LIMIT = 5;
export const DEFAULT_AI_PLAN_REMAINING_DAYS = 20;
export const DEFAULT_AI_PLAN_DAILY_HOURS = 2;
export const DEFAULT_AI_PLAN_TOTAL_QUESTIONS = 900;
export const DEFAULT_STUDY_PLAN_EXAM_DATE = '2026-07-09';
export const DATE_FORMAT = 'YYYY-MM-DD';
export const TIME_FORMAT = 'HH:mm';
export const TIME_PICKER_BASE_DATE = '2000-01-01';
export const CHART_PERCENT_MAX = 100;
export const CHART_PERCENT_MIN = 0;
export const DASHBOARD_GAUGE_SIZE = 112;
export const BACK_TOP_VISIBILITY_HEIGHT = 240;
export const BACK_TOP_RIGHT_OFFSET = 20;
export const BACK_TOP_DESKTOP_BOTTOM_OFFSET = 32;
export const BACK_TOP_MOBILE_BOTTOM_OFFSET = 96;
export const BACK_TOP_MOBILE_BOTTOM_CSS_VARIABLE = '--xqq-mobile-back-top-bottom';
export const BACK_TOP_MOBILE_FLOATING_ACTION_BOTTOM_OFFSET = 154;
export const CHART_COLORS = {
  progress: '#16736f',
  accuracy: '#c9792f',
  trend: '#16736f',
  warning: '#d97706',
  danger: '#c2410c',
  info: '#2563eb',
  stable: '#475569',
  success: '#16a34a',
} as const;
export const AI_EXPLAIN_QUICK_PROMPTS = [
  { label: '考什么', prompt: '这题考什么？请指出核心考点和常见陷阱。' },
  { label: '怎么记', prompt: '这题怎么记住？请给记忆方法。' },
  { label: '口诀', prompt: '有没有口诀？请给一个适合考前背诵的口诀。' },
  { label: '做法', prompt: '这类题怎么做？请给解题步骤。' },
] as const;
export const AI_MEMORY_ACTION_LABELS: Record<AiMemoryKind, string> = {
  mnemonic: '生成口诀',
  analogy: '生成类比',
  speed: '速记法',
  knowledgeSummary: '知识点总结',
  cheatSheet: '考前小抄',
};
export const AI_MEMORY_ACTIONS = AI_MEMORY_KINDS.map((kind) => ({ label: AI_MEMORY_ACTION_LABELS[kind], kind }));
export const QUESTION_TAG_FILTER_OPTIONS = [
  { value: '', label: '全部标签' },
  { value: '高频', label: '高频' },
  { value: '重点', label: '重点' },
  { value: '易错', label: '易错' },
] as const;
export const QUESTION_IMAGE_FIELD_OPTIONS = QUESTION_IMAGE_FIELDS.map((field) => ({ value: field, label: field }));
export const MASTERY_LEVELS = [
  { score: 0, label: '未做' },
  { score: 1, label: '完全不会' },
  { score: 2, label: '有印象' },
  { score: 3, label: '模糊' },
  { score: 4, label: '基本会' },
  { score: 5, label: '已掌握' },
] as const;
