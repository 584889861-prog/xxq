import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const examPanelPath = resolve(dirname(fileURLToPath(import.meta.url)), 'ExamPanel.tsx');

describe('ExamPanel source contracts', () => {
  it('keeps the standard exam preset ahead of advanced configuration', () => {
    const source = readFileSync(examPanelPath, 'utf8');

    expect(source).toContain('examStartPreset');
    expect(source).toContain('开始标准模考');
    expect(source).toContain('高级题型与分值配置');
    expect([...source.matchAll(/onClick=\{\(\) => void startConfiguredExam\(\)\}/gu)]).toHaveLength(1);
    expect(source).not.toContain('examStartActions');
    expect(source).not.toContain("defaultActiveKey={['rules']}");
  });
});
