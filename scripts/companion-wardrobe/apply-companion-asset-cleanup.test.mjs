import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { applyCompanionAssetCleanup } from './apply-companion-asset-cleanup.mjs';

const SOURCE_RELATIVE_PATH = 'apps/web/public/live2d/study-companion/layers-imagegen/top/orphan/q-companion-idle.png';
const TARGET_RELATIVE_PATH = `docs/superpowers/audits/public-imagegen-orphan-archive/${SOURCE_RELATIVE_PATH}`;
const SKIPPED_TARGET_RELATIVE_PATH = 'docs/superpowers/audits/public-imagegen-orphan-archive/skipped.png';

test('dry-run reports eligible operations without moving files', async () => {
  const fixture = await createCleanupFixture();
  await writeReportFixture(fixture, [createMoveOperationFixture(fixture)]);

  const summary = await applyCompanionAssetCleanup({
    projectRoot: fixture.projectRoot,
    reportPath: fixture.reportPath,
    execute: false,
  });

  assert.equal(summary.execute, false);
  assert.equal(summary.plannedCount, 1);
  assert.equal(summary.eligibleCount, 1);
  assert.equal(summary.skippedCount, 0);
  assert.equal(summary.movedCount, 0);
  assert.equal(summary.failedCount, 0);
  assert.equal(summary.operations[0].status, 'planned');
  assert.equal(await fileExists(fixture.sourcePath), true);
  assert.equal(await fileExists(fixture.targetPath), false);
});

test('dry-run reads the default cleanup report from the project audit directory', async () => {
  const fixture = await createCleanupFixture();
  await writeReportFixture(fixture, [createMoveOperationFixture(fixture)]);

  const summary = await applyCompanionAssetCleanup({
    projectRoot: fixture.projectRoot,
  });

  assert.equal(summary.execute, false);
  assert.equal(summary.plannedCount, 1);
  assert.equal(summary.operations[0].status, 'planned');
  assert.equal(await fileExists(fixture.sourcePath), true);
  assert.equal(await fileExists(fixture.targetPath), false);
});

test('--execute moves eligible archive-only operations', async () => {
  const fixture = await createCleanupFixture();
  await writeReportFixture(fixture, [createMoveOperationFixture(fixture)]);

  const summary = await applyCompanionAssetCleanup({
    projectRoot: fixture.projectRoot,
    reportPath: fixture.reportPath,
    execute: true,
  });

  assert.equal(summary.execute, true);
  assert.equal(summary.plannedCount, 1);
  assert.equal(summary.eligibleCount, 1);
  assert.equal(summary.skippedCount, 0);
  assert.equal(summary.movedCount, 1);
  assert.equal(summary.failedCount, 0);
  assert.equal(summary.operations[0].status, 'moved');
  assert.equal(await fileExists(fixture.sourcePath), false);
  assert.equal(await readFile(fixture.targetPath, 'utf8'), fixture.sourceContent);
});

test('rejects operations whose source path escapes the project root', async () => {
  const fixture = await createCleanupFixture();
  await writeReportFixture(fixture, [
    createMoveOperationFixture(fixture, {
      sourcePath: '../outside.png',
    }),
  ]);

  await assert.rejects(
    () =>
      applyCompanionAssetCleanup({
        projectRoot: fixture.projectRoot,
        reportPath: fixture.reportPath,
        execute: false,
      }),
    /source path resolves outside project root/u,
  );
  assert.equal(await fileExists(fixture.sourcePath), true);
  assert.equal(await fileExists(fixture.targetPath), false);
});

test('rejects operations when target already exists', async () => {
  const fixture = await createCleanupFixture();
  await mkdir(path.dirname(fixture.targetPath), { recursive: true });
  await writeFile(fixture.targetPath, 'existing-target', 'utf8');
  await writeReportFixture(fixture, [createMoveOperationFixture(fixture)]);

  await assert.rejects(
    () =>
      applyCompanionAssetCleanup({
        projectRoot: fixture.projectRoot,
        reportPath: fixture.reportPath,
        execute: false,
      }),
    /target already exists/u,
  );
  assert.equal(await readFile(fixture.sourcePath, 'utf8'), fixture.sourceContent);
  assert.equal(await readFile(fixture.targetPath, 'utf8'), 'existing-target');
});

test('rejects operations when sha256 does not match source content', async () => {
  const fixture = await createCleanupFixture();
  await writeReportFixture(fixture, [
    createMoveOperationFixture(fixture, {
      sha256: createSha256('different-content'),
    }),
  ]);

  await assert.rejects(
    () =>
      applyCompanionAssetCleanup({
        projectRoot: fixture.projectRoot,
        reportPath: fixture.reportPath,
        execute: false,
      }),
    /source sha256 mismatch/u,
  );
  assert.equal(await fileExists(fixture.sourcePath), true);
  assert.equal(await fileExists(fixture.targetPath), false);
});

test('skips non eligible operations without failing dry-run', async () => {
  const fixture = await createCleanupFixture();
  await writeReportFixture(fixture, [
    createMoveOperationFixture(fixture),
    createMoveOperationFixture(fixture, {
      cleanupPolicy: 'report-only',
      sourcePath: SOURCE_RELATIVE_PATH,
      targetPath: SKIPPED_TARGET_RELATIVE_PATH,
    }),
  ]);

  const summary = await applyCompanionAssetCleanup({
    projectRoot: fixture.projectRoot,
    reportPath: fixture.reportPath,
    execute: false,
  });

  assert.equal(summary.execute, false);
  assert.equal(summary.plannedCount, 2);
  assert.equal(summary.eligibleCount, 1);
  assert.equal(summary.skippedCount, 1);
  assert.equal(summary.movedCount, 0);
  assert.equal(summary.failedCount, 0);
  assert.deepEqual(summary.operations.map((operation) => operation.status), ['planned', 'skipped']);
  assert.equal(await fileExists(fixture.sourcePath), true);
  assert.equal(await fileExists(path.join(fixture.projectRoot, SKIPPED_TARGET_RELATIVE_PATH)), false);
});

async function createCleanupFixture() {
  const projectRoot = await mkdtemp(path.join(tmpdir(), 'companion-cleanup-apply-'));
  const sourcePath = path.join(projectRoot, SOURCE_RELATIVE_PATH);
  const targetPath = path.join(projectRoot, TARGET_RELATIVE_PATH);
  const reportPath = path.join(projectRoot, 'docs/superpowers/audits/companion-asset-cleanup-current.json');
  const sourceContent = 'orphan-imagegen-draft';

  await mkdir(path.dirname(sourcePath), { recursive: true });
  await mkdir(path.dirname(reportPath), { recursive: true });
  await writeFile(sourcePath, sourceContent, 'utf8');

  return {
    projectRoot,
    reportPath,
    sourcePath,
    targetPath,
    sourceContent,
  };
}

async function writeReportFixture(fixture, plannedFileOperations) {
  await writeFile(
    fixture.reportPath,
    `${JSON.stringify({ schemaVersion: 1, plannedFileOperations }, null, 2)}\n`,
    'utf8',
  );
}

function createMoveOperationFixture(fixture, overrides = {}) {
  return {
    operation: 'move',
    sourcePath: SOURCE_RELATIVE_PATH,
    targetPath: TARGET_RELATIVE_PATH,
    cleanupPolicy: 'archive-only',
    destructiveAction: false,
    executeByDefault: false,
    sha256: createSha256(fixture.sourceContent),
    ...overrides,
  };
}

function createSha256(content) {
  return `sha256:${createHash('sha256').update(content).digest('hex')}`;
}

async function fileExists(filePath) {
  try {
    await stat(filePath);
    return true;
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return false;
    }

    throw error;
  }
}
