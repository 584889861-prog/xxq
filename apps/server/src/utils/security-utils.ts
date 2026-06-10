/**
 * 安全防护工具函数
 * 用于防止对象原型污染等安全漏洞
 */

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const DEFAULT_JSON_SANITIZE_MAX_DEPTH = 30;

interface DeepSanitizeOptions {
  maxDepth?: number;
  currentDepth?: number;
}

/**
 * 深度清理对象，防止原型污染
 * 递归遍历对象树，创建无原型的安全副本，跳过危险键名
 * 
 * @param value - 要清理的值
 * @returns 清理后的安全值
 * @performance 对大型嵌套对象可能产生CPU开销，建议配合深度限制使用
 */
function deepSanitize(value: unknown, options: DeepSanitizeOptions = {}): unknown {
  const maxDepth = options.maxDepth ?? DEFAULT_JSON_SANITIZE_MAX_DEPTH;
  const currentDepth = options.currentDepth ?? 0;

  if (currentDepth > maxDepth) {
    throw new Error(`JSON exceeds maximum nesting depth of ${maxDepth}`);
  }

  if (value === null || value === undefined) {
    return value;
  }
  
  if (typeof value !== 'object') {
    return value;
  }
  
  if (Array.isArray(value)) {
    return value.map(item => deepSanitize(item, { maxDepth, currentDepth: currentDepth + 1 }));
  }
  
  // 创建无原型对象，彻底隔离原型链
  const sanitized = Object.create(null) as Record<string, unknown>;
  
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    // 跳过危险键，防止原型污染攻击
    if (DANGEROUS_KEYS.has(key)) {
      continue;
    }
    sanitized[key] = deepSanitize(val, { maxDepth, currentDepth: currentDepth + 1 });
  }
  
  return sanitized;
}

/**
 * 安全的 JSON 解析函数
 * 解析后执行深度清理，彻底防止原型污染攻击
 * 
// eslint-disable-next-line security/detect-object-injection -- JSDoc documentation example, not actual code
 * @param text - 要解析的 JSON 字符串，支持 null/undefined/空字符串
 * @returns 解析并清理后的对象，输入无效时返回 null
 * @throws Error 如果 JSON 格式无效（非空且非null/undefined）
 * @security 使用解析后深度清理策略，比 reviver 更可靠，因为 __proto__ 键可能不会传递给 reviver
// eslint-disable-next-line security/detect-object-injection -- JSDoc documentation example, not actual code
 * @example
 * ```typescript
 * safeJsonParse('{"name": "test", "__proto__": {"polluted": true}}')
 * // 返回: { name: "test" } （__proto__ 被过滤）
 * 
 * safeJsonParse(null) // 返回: null
 * safeJsonParse('')   // 返回: null
 * ```
 */
export function safeJsonParse(text: string | null | undefined, options?: { maxDepth?: number }): unknown {
  // 处理 NULL/undefined/空字符串，避免不必要的解析尝试
  if (text === null || text === undefined || (typeof text === 'string' && text.trim() === '')) {
    return null;
  }
  
  try {
    const parsed = JSON.parse(text);
    return deepSanitize(parsed, { maxDepth: options?.maxDepth });
  } catch (error) {
    throw new Error(`Invalid JSON: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * 清理对象中的危险键
 * 递归删除所有 __proto__、constructor、prototype 属性，创建无原型的安全副本
 * 
 * @param obj - 要清理的对象
 * @param options - 可选配置项
 * @param options.maxDepth - 最大递归深度，默认10层，防止栈溢出和性能问题
 * @param options.currentDepth - 当前递归深度（内部使用）
 * @returns 清理后的新对象
 * @performance 对大型嵌套对象会产生CPU和内存开销，建议设置合理的 maxDepth
 * @warning 超过最大深度时会输出警告并保留剩余结构不再清理
 * @example
 * ```typescript
 * sanitizeObject({ name: "test", __proto__: { polluted: true } })
 * // 返回: { name: "test" } （无原型对象）
 * 
 * sanitizeObject(deepNestedObj, { maxDepth: 5 })
 * // 最多递归5层，超出部分保留原样
 * ```
 */
export function sanitizeObject<T extends Record<string, unknown>>(
  obj: T, 
  options?: { maxDepth?: number; currentDepth?: number }
): T {
  const maxDepth = options?.maxDepth ?? 10;
  const currentDepth = options?.currentDepth ?? 0;
  
  // 深度限制保护，防止栈溢出和过度性能消耗
  if (currentDepth > maxDepth) {
    console.warn('sanitizeObject: Max depth exceeded, skipping deeper nesting');
    return obj;
  }
  
  if (obj === null || obj === undefined || typeof obj !== 'object') {
    return obj;
  }

  const sanitized = Object.create(null) as Record<string, unknown>;

  for (const [key, value] of Object.entries(obj)) {
    if (DANGEROUS_KEYS.has(key)) {
      continue;
    }

    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      sanitized[key] = sanitizeObject(value as Record<string, unknown>, {
        maxDepth,
        currentDepth: currentDepth + 1,
      });
    } else if (Array.isArray(value)) {
      sanitized[key] = value.map((item) =>
        item !== null && typeof item === 'object' && !Array.isArray(item)
          ? sanitizeObject(item as Record<string, unknown>, {
              maxDepth,
              currentDepth: currentDepth + 1,
            })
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
 * @security 用于动态属性访问前的安全检查
 * @example
 * ```typescript
 * isValidPropertyName('name')       // true
 * isValidPropertyName('__proto__')  // false
 * isValidPropertyName('constructor') // false
 * ```
 */
export function isValidPropertyName(name: string): boolean {
  return !DANGEROUS_KEYS.has(name);
}

/**
 * 安全的对象合并函数
 * 在合并前自动清理源对象中的危险键，防止原型污染
 * 
 * @param target - 目标对象
 * @param source - 源对象
 * @returns 合并后的对象
 * @security 源对象会被 sanitizeObject 清理，但目标对象不会被修改原型
 * @warning 返回的对象继承目标对象的原型，如需完全安全请使用 createSafeObject 手动合并
 * @example
 * ```typescript
 * const target = { a: 1 };
 * const source = { b: 2, __proto__: { polluted: true } };
 * safeObjectAssign(target, source);
 * // target = { a: 1, b: 2 } （__proto__ 被过滤）
 * ```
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
 * 使用 Object.create(null) 避免继承原型链，彻底隔离原型污染风险
 * 
 * @returns 一个没有原型的安全空对象
 * @security 返回的对象没有任何原型链，无法通过 __proto__ 等方式访问 Object.prototype
 * @usage 适用于需要存储用户提供的键值对的场景
 * @example
 * ```typescript
 * const safeObj = createSafeObject();
 * safeObj.toString; // undefined （没有继承 Object.prototype）
 * safeObj.__proto__; // undefined （无法访问原型）
 * ```
 */
export function createSafeObject(): Record<string, unknown> {
  return Object.create(null);
}
