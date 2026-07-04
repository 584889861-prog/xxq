import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { pruneCompanionDistAssets } from './prune-web-companion-dist-assets.mjs';

test('removes companion draft and evidence directories from the web dist only', async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), 'companion-dist-prune-'));
  const companionDistRoot = path.join(projectRoot, 'apps/web/dist/live2d/study-companion');
  const forbiddenDirectoryNames = ['layers-imagegen', 'layers-canonical', 'layers', 'layers-photoshop'];
  const preservedDirectoryNames = ['base', 'outfits', 'layers-production', 'masks'];

  for (const directoryName of [...forbiddenDirectoryNames, ...preservedDirectoryNames]) {
    const directoryPath = path.join(companionDistRoot, directoryName);
    await mkdir(directoryPath, { recursive: true });
    await writeFile(path.join(directoryPath, 'sample.txt'), directoryName, 'utf8');
  }

  const report = await pruneCompanionDistAssets({
    projectRoot,
    generatedAt: '2026-07-04T16:00:00.000Z',
  });

  assert.equal(report.mode, 'dist-prune');
  assert.equal(report.removedDirectories.length, forbiddenDirectoryNames.length);
  for (const directoryName of forbiddenDirectoryNames) {
    assert.equal(existsSync(path.join(companionDistRoot, directoryName)), false);
  }
  for (const directoryName of preservedDirectoryNames) {
    assert.equal(existsSync(path.join(companionDistRoot, directoryName, 'sample.txt')), true);
  }
});

test('web build prunes companion dist drafts before running the dist checker', async () => {
  const webPackageJson = JSON.parse(await readFile(path.join(process.cwd(), 'apps/web/package.json'), 'utf8'));
  const buildScript = webPackageJson.scripts?.build ?? '';
  const pruneIndex = buildScript.indexOf('node ../../scripts/prune-web-companion-dist-assets.mjs');
  const injectIndex = buildScript.indexOf('node ../../scripts/inject-web-boot-loading.mjs');
  const checkIndex = buildScript.indexOf('node ../../scripts/check-web-dist.mjs');

  assert.notEqual(pruneIndex, -1);
  assert.equal(injectIndex < pruneIndex, true);
  assert.equal(pruneIndex < checkIndex, true);
});
