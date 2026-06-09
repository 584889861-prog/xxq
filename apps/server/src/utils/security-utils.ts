/**
 * 安全防护工具函数
 * 用于防止对象原型污染等安全漏洞
 */

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * 安全的 JSON 解析函数
 * 过滤危险的原型污染键名
 * 
 * @param text - 要解析的 JSON 字符串
 * @returns 解析后的对象
 * @throws Error 如果 JSON 格式无效
 */
export function safeJsonParse(text: string): unknown {
  return JSON.parse(text, (key, value) => {
    if (DANGEROUS_KEYS.has(key)) {
      return undefined;
    }
    return value;
  });
}

/**
 * 清理对象中的危险键
 * 递归删除所有 __proto__、constructor、prototype 属性
 * 
 * @param obj - 要清理的对象
 * @returns 清理后的新对象
 */
export function sanitizeObject<T extends Record<string, unknown>>(obj: T): T {
  if (obj === null || obj === undefined || typeof obj !== 'object') {
    return obj;
  }

  const sanitized = Object.create(null) as Record<string, unknown>;

  for (const [key, value] of Object.entries(obj)) {
    if (DANGEROUS_KEYS.has(key)) {
      continue;
    }

    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      sanitized[key] = sanitizeObject(value as Record<string, unknown>);
    } else if (Array.isArray(value)) {
      sanitized[key] = value.map((item) =>
        item !== null && typeof item === 'object' && !Array.isArray(item)
          ? sanitizeObject(item as Record<string, unknown>)
          : item
      );
    } else {
      sanitized[key] = value;
    }
  }

  return sanitized as T;
}

/**
 * 验证属性名的合法性
 * 检查属性名是否为危险的原型污染键名
 * 
 * @param name - 要验证的属性名
 * @returns 如果属性名合法返回 true，否则返回 false
 */
export function isValidPropertyName(name: string): boolean {
  return !DANGEROUS_KEYS.has(name);
}

/**
 * 安全的对象合并函数
 * 在合并前自动清理源对象中的危险键
 * 
 * @param target - 目标对象
 * @param source - 源对象
 * @returns 合并后的对象
 */
export function safeObjectAssign<T extends Record<string, unknown>, U extends Record<string, unknown>>(
  target: T,
  source: U
): T & U {
  const sanitizedSource = sanitizeObject(source);
  return Object.assign(target, sanitizedSource);
}

/**
 * 创建安全的空对象
 * 使用 Object.create(null) 避免继承原型链
 * 
 * @returns 一个没有原型的安全空对象
 */
export function createSafeObject(): Record<string, unknown> {
  return Object.create(null);
}
