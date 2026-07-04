import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
  recordCompanionImagegenCandidate,
} from './record-companion-imagegen-candidate.mjs';

test('records RGB 1254x1254 imagegen output as a failed hard gate candidate', async () => {
  const temporaryProjectRoot = await createTemporaryProjectRoot();
  const sourcePath = path.join(tmpdir(), `imagegen-rgb-${Date.now()}.png`);
  const outputDirectory = path.join(temporaryProjectRoot, 'docs', 'audits', 'retro-gym-sport');
  const summaryPath = path.join(temporaryProjectRoot, 'docs', 'audits', 'summary.json');

  await writeFile(sourcePath, createMinimalPngBuffer({ width: 1254, height: 1254, colorType: 2 }));
  await mkdir(path.dirname(summaryPath), { recursive: true });
  await writeFile(summaryPath, `${JSON.stringify({ generatedAt: '2026-07-04T00:00:00.000Z', existing: true })}\n`, 'utf8');

  const review = await recordCompanionImagegenCandidate({
    sourcePath,
    slot: 'top',
    itemId: 'retro-gym-sport',
    pose: 'idle',
    outputDirectory,
    summaryPath,
    projectRoot: temporaryProjectRoot,
    generatedAt: '2026-07-04T01:00:00.000Z',
  });

  assert.equal(review.status, 'failed-hard-gate');
  assert.equal(review.productionCopyAllowed, false);
  assert.deepEqual(review.errorCodes, ['canvas-size-mismatch', 'missing-alpha-channel']);
  assert.deepEqual(review.expected, {
    width: 1024,
    height: 1024,
    alpha: true,
  });
  assert.deepEqual(review.actual, {
    width: 1254,
    height: 1254,
    bitDepth: 8,
    colorType: 2,
    hasAlpha: false,
  });
  assert.match(review.nextAction, /image-edit extraction/u);
  assert.doesNotMatch(review.nextAction, /Regenerate|regenerate/u);
  assert.equal(review.workspaceSourcePath, 'docs/audits/retro-gym-sport/source.png');

  const copiedSource = await readFile(path.join(outputDirectory, 'source.png'));
  assert.deepEqual(copiedSource, createMinimalPngBuffer({ width: 1254, height: 1254, colorType: 2 }));

  const summary = JSON.parse(await readFile(summaryPath, 'utf8'));
  assert.equal(summary.existing, true);
  assert.equal(summary.candidateReviews.length, 1);
  assert.equal(summary.candidateReviews[0].itemId, 'retro-gym-sport');
  assert.equal(summary.candidateReviews[0].reviewPath, 'docs/audits/retro-gym-sport/imagegen-candidate-review.json');
});

test('records RGBA 1024x1024 output as hard gate passed while blocking production copy', async () => {
  const temporaryProjectRoot = await createTemporaryProjectRoot();
  const sourcePath = path.join(tmpdir(), `imagegen-rgba-${Date.now()}.png`);
  const outputDirectory = path.join(temporaryProjectRoot, 'docs', 'audits', 'rabbit-sleepwear');
  const summaryPath = path.join(temporaryProjectRoot, 'docs', 'audits', 'summary.json');

  await writeFile(sourcePath, createMinimalPngBuffer({ width: 1024, height: 1024, colorType: 6 }));

  const review = await recordCompanionImagegenCandidate({
    sourcePath,
    slot: 'top',
    itemId: 'rabbit-sleepwear',
    pose: 'thinking',
    outputDirectory,
    summaryPath,
    projectRoot: temporaryProjectRoot,
    generatedAt: '2026-07-04T02:00:00.000Z',
  });

  assert.equal(review.status, 'passed-hard-gate');
  assert.deepEqual(review.errorCodes, []);
  assert.equal(review.productionCopyAllowed, false);
  assert.match(review.nextAction, /PS layer comparison/u);

  const summary = JSON.parse(await readFile(summaryPath, 'utf8'));
  assert.equal(summary.candidateReviews[0].status, 'passed-hard-gate');
  assert.equal(summary.candidateReviews[0].productionCopyAllowed, false);
});

test('semantic rejection evidence fails the candidate even when PNG hard gates pass', async () => {
  const temporaryProjectRoot = await createTemporaryProjectRoot();
  const sourcePath = path.join(tmpdir(), `imagegen-semantic-${Date.now()}.png`);
  const outputDirectory = path.join(temporaryProjectRoot, 'docs', 'audits', 'retro-gym-sport-semantic');
  const summaryPath = path.join(temporaryProjectRoot, 'docs', 'audits', 'summary.json');
  const semanticRejectionPath = path.join(outputDirectory, 'semantic-rejection.json');

  await mkdir(outputDirectory, { recursive: true });
  await writeFile(sourcePath, createMinimalPngBuffer({ width: 1024, height: 1024, colorType: 6 }));
  await writeFile(
    semanticRejectionPath,
    `${JSON.stringify({
      status: 'failed-semantic-review',
      semanticErrorCodes: [
        'standalone-empty-shirt',
        'hidden-garment-reconstruction',
        'not-pixel-preserving-extraction',
      ],
      visualFindings: [
        'candidate invents hidden rear collar and sleeve interiors instead of preserving visible source pixels',
      ],
    })}\n`,
    'utf8',
  );

  const review = await recordCompanionImagegenCandidate({
    sourcePath,
    slot: 'top',
    itemId: 'retro-gym-sport',
    pose: 'idle',
    outputDirectory,
    summaryPath,
    semanticRejectionPath,
    projectRoot: temporaryProjectRoot,
    generatedAt: '2026-07-04T03:00:00.000Z',
  });

  assert.equal(review.status, 'failed-semantic-gate');
  assert.deepEqual(review.errorCodes, ['semantic-imagegen-rejection']);
  assert.equal(review.semanticRejectionPath, 'docs/audits/retro-gym-sport-semantic/semantic-rejection.json');
  assert.deepEqual(review.semanticRejection, {
    status: 'failed-semantic-review',
    findingCount: 4,
  });
  assert.match(review.nextAction, /not pixel-preserving/u);
  assert.match(review.nextAction, /Do not run PS layer comparison/u);

  const summary = JSON.parse(await readFile(summaryPath, 'utf8'));
  assert.equal(summary.candidateReviews[0].status, 'failed-semantic-gate');
  assert.deepEqual(summary.candidateReviews[0].errorCodes, ['semantic-imagegen-rejection']);
  assert.equal(
    summary.candidateReviews[0].semanticRejectionPath,
    'docs/audits/retro-gym-sport-semantic/semantic-rejection.json',
  );
});

test('rejects output directories outside the project root', async () => {
  const temporaryProjectRoot = await createTemporaryProjectRoot();
  const sourcePath = path.join(tmpdir(), `imagegen-outside-${Date.now()}.png`);
  const outputDirectory = path.join(tmpdir(), `outside-companion-candidate-${Date.now()}`);
  const summaryPath = path.join(temporaryProjectRoot, 'docs', 'audits', 'summary.json');

  await writeFile(sourcePath, createMinimalPngBuffer({ width: 1024, height: 1024, colorType: 6 }));

  await assert.rejects(
    () =>
      recordCompanionImagegenCandidate({
        sourcePath,
        slot: 'top',
        itemId: 'rabbit-sleepwear',
        pose: 'idle',
        outputDirectory,
        summaryPath,
        projectRoot: temporaryProjectRoot,
      }),
    /out-dir resolves outside project root/u,
  );
});

async function createTemporaryProjectRoot() {
  return await mkdtemp(path.join(tmpdir(), 'companion-imagegen-candidate-project-'));
}

function createMinimalPngBuffer({ width, height, colorType }) {
  const buffer = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buffer, 0);
  buffer.writeUInt32BE(13, 8);
  buffer.write('IHDR', 12, 'ascii');
  buffer.writeUInt32BE(width, 16);
  buffer.writeUInt32BE(height, 20);
  buffer[24] = 8;
  buffer[25] = colorType;
  buffer[26] = 0;
  buffer[27] = 0;
  buffer[28] = 0;
  return buffer;
}
