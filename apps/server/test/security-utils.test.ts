import { describe, expect, it } from 'vitest';
import { safeJsonParse } from '../src/utils/security-utils.js';

describe('security utils', () => {
  it('removes prototype pollution keys after parsing JSON', () => {
    const parsedValue = safeJsonParse('{"name":"safe","__proto__":{"polluted":true},"nested":{"constructor":{"bad":true}}}');

    expect(parsedValue).toEqual({
      name: 'safe',
      nested: {},
    });
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('rejects JSON that exceeds the sanitize depth limit', () => {
    const deeplyNestedJson = `${'{"value":'.repeat(31)}"end"${'}'.repeat(31)}`;

    expect(() => safeJsonParse(deeplyNestedJson, { maxDepth: 30 })).toThrow(/maximum nesting depth/i);
  });
});
