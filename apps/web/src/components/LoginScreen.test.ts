import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const componentDirectory = dirname(fileURLToPath(import.meta.url));
const loginScreenPath = resolve(componentDirectory, 'LoginScreen.tsx');
const bootLoadingPath = resolve(componentDirectory, 'BootLoading.tsx');

describe('AI trainer unauthenticated brand contracts', () => {
  it('uses the AI trainer identity on desktop and mobile login', () => {
    const source = readFileSync(loginScreenPath, 'utf8');

    expect(source).not.toContain('HCIP 安全刷题');
    expect(source).toContain('人工智能训练师');
    expect(source).toMatch(/publicConfig\?\.product\.(?:brandName|shortName)/u);
  });

  it('builds login statistics from public configuration without placeholders', () => {
    const source = readFileSync(loginScreenPath, 'utf8');

    expect(source).not.toContain("value: '910'");
    expect(source).not.toContain("value: '14'");
    expect(source).not.toContain("value: '250'");
    expect(source).toMatch(/publicConfig\?\.practice\.defaultBatchSize/u);
    expect(source).toMatch(/publicConfig\?\.exam\.defaultQuestionCount/u);
    expect(source).toContain('activeQuestionBank.totalQuestions');
  });

  it('uses the AI trainer identity while booting', () => {
    const source = readFileSync(bootLoadingPath, 'utf8');

    expect(source).not.toContain('HCIP');
    expect(source).toContain('人工智能训练师');
  });
});
