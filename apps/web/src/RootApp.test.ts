import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const rootAppPath = resolve(dirname(fileURLToPath(import.meta.url)), 'RootApp.tsx');

describe('RootApp theme integration', () => {
  it('syncs dark mode to the document body for global feedback portals', () => {
    const source = readFileSync(rootAppPath, 'utf8');

    expect(source).toContain("document.body.dataset.xqqTheme = darkMode ? 'dark' : 'light';");
    expect(source).toContain("delete document.body.dataset.xqqTheme;");
  });
});
