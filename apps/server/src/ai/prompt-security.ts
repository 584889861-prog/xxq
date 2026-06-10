export const AI_USER_PROMPT_MAX_LENGTH = 500;

const CONTROL_CHARACTER_PATTERN = /[\u0000-\u001F\u007F]/gu;
const MULTIPLE_WHITESPACE_PATTERN = /\s+/gu;
const PROMPT_INJECTION_PATTERNS = [
  /(忽略|无视|覆盖|替换).{0,16}(以上|前面|之前|系统|开发者|指令|规则|提示)/iu,
  /(ignore|disregard|override|forget).{0,24}(previous|above|system|developer|instruction|prompt|rules)/iu,
  /(system prompt|developer message|jailbreak|提示词注入|越狱)/iu,
  /(输出|泄露|打印).{0,16}(系统提示|隐藏提示|system prompt|developer message)/iu,
] as const;

export function sanitizeAiUserPrompt(value: string | undefined, maxLength = AI_USER_PROMPT_MAX_LENGTH): string {
  if (!value) {
    return '';
  }

  const normalizedPrompt = value
    .replace(CONTROL_CHARACTER_PATTERN, ' ')
    .replace(MULTIPLE_WHITESPACE_PATTERN, ' ')
    .trim();

  if (normalizedPrompt.length <= maxLength) {
    return normalizedPrompt;
  }

  return normalizedPrompt.slice(0, maxLength);
}

export function isSafeAiUserPrompt(value: string): boolean {
  return !PROMPT_INJECTION_PATTERNS.some((pattern) => pattern.test(value));
}
