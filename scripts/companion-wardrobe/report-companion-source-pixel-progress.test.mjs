import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

import { createCompanionSourcePixelProgressReport } from './report-companion-source-pixel-progress.mjs';

const execFileAsync = promisify(execFile);
const SCRIPT_PATH = fileURLToPath(new URL('./report-companion-source-pixel-progress.mjs', import.meta.url));

test('summarizes source-pixel extraction batches by review status and blocker type', async () => {
  const temporaryProjectRoot = await createTemporaryProjectRoot();
  const extractionRoot = path.join(
    temporaryProjectRoot,
    'docs',
    'superpowers',
    'audits',
    'source-pixel-extractions',
  );

  await writeBatchFixture({
    extractionRoot,
    directoryName: 'top-school-q-v006',
    batch: {
      batchId: 'top-school-q-v006',
      slot: 'top',
      itemId: 'school-q',
      status: 'rejected-regenerate',
      productionCopyAllowed: false,
      sourcePattern: 'docs/superpowers/audits/source-pose-regeneration-candidates/school-q/q-companion-{pose}.png',
      outputDirectory: 'docs/superpowers/audits/source-pixel-extractions/top-school-q-v006',
    },
    review: {
      status: 'rejected-regenerate',
      productionCopyAllowed: false,
      blockingFindings: [
        {
          code: 'source-pose-proportion-mismatch-school-q',
          severity: 'blocking',
          detail: 'source pose candidates fail geometry gate',
        },
      ],
    },
  });
  await writeBatchFixture({
    extractionRoot,
    directoryName: 'legwear-dark-tights-white-socks-v012',
    batch: {
      batchId: 'legwear-dark-tights-white-socks-v012',
      slot: 'legwear',
      itemId: 'dark-tights-white-socks',
      status: 'pass',
      productionCopyAllowed: true,
      sourcePattern: 'apps/web/public/live2d/study-companion/outfits/school-q/q-companion-{pose}.png',
      outputDirectory: 'docs/superpowers/audits/source-pixel-extractions/legwear-dark-tights-white-socks-v012',
    },
    review: {
      status: 'approved-for-production-copy',
      productionCopyAllowed: true,
      blockingFindings: [],
    },
  });
  await writeBatchFixture({
    extractionRoot,
    directoryName: 'shoes-pink-sneakers-v001',
    batch: {
      batchId: 'shoes-pink-sneakers-v001',
      slot: 'shoes',
      itemId: 'pink-sneakers',
      status: 'fail',
      productionCopyAllowed: false,
      sourcePattern: 'apps/web/public/live2d/study-companion/outfits/casual/q-companion-{pose}.png',
      outputDirectory: 'docs/superpowers/audits/source-pixel-extractions/shoes-pink-sneakers-v001',
      fitResult: {
        status: 'fail',
        errors: [
          {
            code: 'bbox-outside-pose-fit',
          },
        ],
      },
    },
  });

  const report = await createCompanionSourcePixelProgressReport({
    generatedAt: '2026-07-06T00:00:00.000Z',
    projectRoot: temporaryProjectRoot,
    sourcePixelExtractionRoot: extractionRoot,
  });

  assert.equal(report.summary.batchCount, 3);
  assert.equal(report.summary.productionApprovedCount, 1);
  assert.equal(report.summary.rejectedRegenerateCount, 1);
  assert.equal(report.summary.failedCount, 1);
  assert.equal(report.summary.missingReviewCount, 1);
  assert.equal(report.summary.blockedBySourcePoseCount, 1);
  assert.equal(report.slots.top.rejectedRegenerateCount, 1);
  assert.equal(report.slots.legwear.productionApprovedCount, 1);
  assert.deepEqual(report.items.map((item) => item.batchId), [
    'legwear-dark-tights-white-socks-v012',
    'shoes-pink-sneakers-v001',
    'top-school-q-v006',
  ]);
  assert.deepEqual(
    report.items.find((item) => item.batchId === 'top-school-q-v006').blockerCodes,
    ['source-pose-proportion-mismatch-school-q'],
  );
  assert.equal(
    report.items.find((item) => item.batchId === 'shoes-pink-sneakers-v001').reviewStatus,
    'missing',
  );
  assert.deepEqual(
    report.items.find((item) => item.batchId === 'shoes-pink-sneakers-v001').blockerCodes,
    ['bbox-outside-pose-fit'],
  );
});

test('reports review paths, gate statuses, and next action for actionable extraction batches', async () => {
  const temporaryProjectRoot = await createTemporaryProjectRoot();
  const extractionRoot = path.join(
    temporaryProjectRoot,
    'docs',
    'superpowers',
    'audits',
    'source-pixel-extractions',
  );

  await writeBatchFixture({
    extractionRoot,
    directoryName: 'shoes-uwabaki-v002',
    batch: {
      batchId: 'shoes-uwabaki-v002',
      slot: 'shoes',
      itemId: 'uwabaki',
      status: 'pass',
      productionCopyAllowed: false,
      sourcePattern: 'apps/web/public/live2d/study-companion/outfits/school-q/q-companion-{pose}.png',
      outputDirectory: 'docs/superpowers/audits/source-pixel-extractions/shoes-uwabaki-v002',
      fitResult: {
        status: 'pass',
      },
      semanticGate: {
        status: 'pass',
      },
      sourcePixelAnchorCoverageGate: {
        status: 'pass',
      },
      sourcePixelDeletionGate: {
        status: 'pass',
      },
      sourceVisibleFragmentGate: {
        status: 'fail',
      },
      reviewGate: {
        status: 'fail',
        reviewPath: 'docs/superpowers/audits/source-pixel-extractions/shoes-uwabaki-v002/source-pixel-extraction-review.json',
        errors: [
          {
            code: 'source-pixel-review-missing',
          },
        ],
      },
    },
  });

  const report = await createCompanionSourcePixelProgressReport({
    generatedAt: '2026-07-06T00:00:00.000Z',
    projectRoot: temporaryProjectRoot,
    sourcePixelExtractionRoot: extractionRoot,
  });
  const item = report.items.find((progressItem) => progressItem.batchId === 'shoes-uwabaki-v002');

  assert.equal(item.reviewPath, 'docs/superpowers/audits/source-pixel-extractions/shoes-uwabaki-v002/source-pixel-extraction-review.json');
  assert.deepEqual(item.gateStatuses, {
    fit: 'pass',
    review: 'fail',
    semantic: 'pass',
    sourcePixelAnchorCoverage: 'pass',
    sourcePixelDeletion: 'pass',
    sourceVisibleFragment: 'fail',
  });
  assert.equal(item.readyForPhotoshopSourcePixelReview, true);
  assert.equal(item.nextAction, 'create-photoshop-source-pixel-review-decision');
  assert.equal(report.summary.readyForPhotoshopSourcePixelReviewCount, 1);
  assert.equal(report.summary.nextActionCounts['create-photoshop-source-pixel-review-decision'], 1);
});

test('writes report JSON from the CLI', async () => {
  const temporaryProjectRoot = await createTemporaryProjectRoot();
  const extractionRoot = path.join(
    temporaryProjectRoot,
    'docs',
    'superpowers',
    'audits',
    'source-pixel-extractions',
  );
  const outputPath = path.join(temporaryProjectRoot, 'docs', 'superpowers', 'audits', 'source-pixel-progress.json');

  await writeBatchFixture({
    extractionRoot,
    directoryName: 'headwear-yellow-cloche-v010',
    batch: {
      batchId: 'headwear-yellow-cloche-v010',
      slot: 'headwear',
      itemId: 'yellow-cloche',
      status: 'pass',
      productionCopyAllowed: true,
      sourcePattern: 'apps/web/public/live2d/study-companion/outfits/yellow-cloche/q-companion-{pose}.png',
      outputDirectory: 'docs/superpowers/audits/source-pixel-extractions/headwear-yellow-cloche-v010',
    },
    review: {
      status: 'approved-for-production-copy',
      productionCopyAllowed: true,
      blockingFindings: [],
    },
  });

  const { stdout } = await execFileAsync('node', [
    SCRIPT_PATH,
    '--project-root',
    temporaryProjectRoot,
    '--root',
    extractionRoot,
    '--out',
    outputPath,
  ]);
  const cliSummary = JSON.parse(stdout);
  const report = JSON.parse(await readFile(outputPath, 'utf8'));

  assert.equal(cliSummary.status, 'pass');
  assert.equal(cliSummary.batchCount, 1);
  assert.equal(cliSummary.productionApprovedCount, 1);
  assert.equal(report.items[0].batchId, 'headwear-yellow-cloche-v010');
});

test('rejects extraction roots outside the project root', async () => {
  const temporaryProjectRoot = await createTemporaryProjectRoot();
  const outsideRoot = await mkdtemp(path.join(tmpdir(), 'outside-source-pixel-root-'));

  await assert.rejects(
    () =>
      createCompanionSourcePixelProgressReport({
        projectRoot: temporaryProjectRoot,
        sourcePixelExtractionRoot: outsideRoot,
      }),
    /sourcePixelExtractionRoot resolves outside project root/u,
  );
});

async function createTemporaryProjectRoot() {
  return await mkdtemp(path.join(tmpdir(), 'companion-source-pixel-progress-'));
}

async function writeBatchFixture({
  batch,
  directoryName,
  extractionRoot,
  review = null,
}) {
  const batchDirectory = path.join(extractionRoot, directoryName);

  await mkdir(batchDirectory, { recursive: true });
  await writeFile(
    path.join(batchDirectory, 'source-pixel-extraction-batch.json'),
    `${JSON.stringify(batch, null, 2)}\n`,
    'utf8',
  );

  if (review) {
    await writeFile(
      path.join(batchDirectory, 'source-pixel-extraction-review.json'),
      `${JSON.stringify(review, null, 2)}\n`,
      'utf8',
    );
  }
}
