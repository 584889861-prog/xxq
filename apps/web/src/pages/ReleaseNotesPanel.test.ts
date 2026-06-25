import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const releaseNotesPanelPath = resolve(dirname(fileURLToPath(import.meta.url)), 'ReleaseNotesPanel.tsx');

describe('ReleaseNotesPanel source contracts', () => {
  it('keeps production release notes user-facing', () => {
    const source = readFileSync(releaseNotesPanelPath, 'utf8');

    expect(source).toContain('版本状态');
    expect(source).toContain('当前版本 ${version}');
    expect(source).toContain('aria-label="版本信息"');
    expect(source).toContain('HTTP_NOT_FOUND_STATUS');
    expect(source).toContain('已读取当前应用版本信息');
    expect(source).toContain('createUserFacingChanges');
    expect(source).not.toContain('title="构建来源"');
    expect(source).not.toContain('title="提交记录"');
    expect(source).not.toContain('<ReleaseMeta');
  });
});
