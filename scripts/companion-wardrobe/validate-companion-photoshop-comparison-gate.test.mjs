import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

const REQUIRED_POSES = ['idle', 'correct', 'cheer', 'thinking'];

async function loadGateModule() {
  try {
    return await import('./validate-companion-photoshop-comparison-gate.mjs');
  } catch (error) {
    assert.fail(error instanceof Error ? error.message : String(error));
  }
}

test('passes when pass evidence points at a complete Photoshop pass decision', async () => {
  const { validateCompanionPhotoshopComparisonGate } = await loadGateModule();
  const projectRoot = await createTemporaryProjectRoot();
  const decisionFixture = await writePhotoshopDecisionFixture({ projectRoot, itemId: 'school-q' });
  const evidencePath = await writeEvidenceFixture({
    projectRoot,
    items: [
      {
        itemId: 'school-q',
        finalDecision: 'pass',
        photoshopDecisionPath: decisionFixture.decisionRelativePath,
      },
    ],
  });

  const report = await validateCompanionPhotoshopComparisonGate({ evidencePath, projectRoot });

  assert.deepEqual(report, {
    status: 'pass',
    checkedPassItemCount: 1,
    violationCount: 0,
    violations: [],
  });
});

test('passes when pass evidence points at a complete Photoshop source-pixel validation', async () => {
  const { validateCompanionPhotoshopComparisonGate } = await loadGateModule();
  const projectRoot = await createTemporaryProjectRoot();
  const sourcePixelValidationFixture = await writePhotoshopSourcePixelValidationFixture({
    projectRoot,
    batchId: 'legwear-white-sport-socks-v002',
    itemId: 'white-sport-socks',
    slot: 'legwear',
  });
  const evidencePath = await writeEvidenceFixture({
    projectRoot,
    items: [
      {
        itemId: 'white-sport-socks',
        finalDecision: 'pass',
        photoshopSourcePixelValidationPath: sourcePixelValidationFixture.validationRelativePath,
      },
    ],
  });

  const report = await validateCompanionPhotoshopComparisonGate({ evidencePath, projectRoot });

  assert.deepEqual(report, {
    status: 'pass',
    checkedPassItemCount: 1,
    violationCount: 0,
    violations: [],
  });
});

test('fails pass evidence without a Photoshop decision path', async () => {
  const { validateCompanionPhotoshopComparisonGate } = await loadGateModule();
  const projectRoot = await createTemporaryProjectRoot();
  const evidencePath = await writeEvidenceFixture({
    projectRoot,
    items: [
      {
        itemId: 'school-q',
        finalDecision: 'pass',
      },
    ],
  });

  const report = await validateCompanionPhotoshopComparisonGate({ evidencePath, projectRoot });

  assert.equal(report.status, 'fail');
  assert.equal(report.checkedPassItemCount, 1);
  assert.equal(report.violationCount, 1);
  assertViolation(report, 'school-q', 'photoshop-decision-path-missing');
});

test('fails pass evidence when the Photoshop decision is rejected-regenerate', async () => {
  const { validateCompanionPhotoshopComparisonGate } = await loadGateModule();
  const projectRoot = await createTemporaryProjectRoot();
  const decisionFixture = await writePhotoshopDecisionFixture({
    projectRoot,
    itemId: 'school-q',
    decisionOverrides: {
      decision: 'rejected-regenerate',
    },
  });
  const evidencePath = await writeEvidenceFixture({
    projectRoot,
    items: [
      {
        itemId: 'school-q',
        finalDecision: 'pass',
        photoshopDecisionPath: decisionFixture.decisionRelativePath,
      },
    ],
  });

  const report = await validateCompanionPhotoshopComparisonGate({ evidencePath, projectRoot });

  assert.equal(report.status, 'fail');
  assert.equal(report.violationCount, 1);
  assertViolation(report, 'school-q', 'photoshop-decision-not-pass', decisionFixture.decisionRelativePath);
});

test('fails pass evidence when Photoshop review evidence is missing a required pose', async () => {
  const { validateCompanionPhotoshopComparisonGate } = await loadGateModule();
  const projectRoot = await createTemporaryProjectRoot();
  const decisionFixture = await writePhotoshopDecisionFixture({
    projectRoot,
    itemId: 'school-q',
    omittedReviewEvidencePose: 'thinking',
  });
  const evidencePath = await writeEvidenceFixture({
    projectRoot,
    items: [
      {
        itemId: 'school-q',
        finalDecision: 'pass',
        photoshopDecisionPath: decisionFixture.decisionRelativePath,
      },
    ],
  });

  const report = await validateCompanionPhotoshopComparisonGate({ evidencePath, projectRoot });

  assert.equal(report.status, 'fail');
  assert.equal(report.violationCount, 1);
  assertViolation(report, 'school-q', 'review-evidence-pose-missing');
});

test('fails when a provided Photoshop decision path is outside the workbench', async () => {
  const { validateCompanionPhotoshopComparisonGate } = await loadGateModule();
  const projectRoot = await createTemporaryProjectRoot();
  const outsideDecisionPath = 'docs/superpowers/audits/not-photoshop-workbench/photoshop-visual-decision.json';
  await writeJsonFile(path.join(projectRoot, outsideDecisionPath), {
    decision: 'pass',
    fitGateStatus: 'pass',
    blockingFindings: [],
    reviewEvidence: {},
  });
  const evidencePath = await writeEvidenceFixture({
    projectRoot,
    items: [
      {
        itemId: 'school-q',
        finalDecision: 'pass',
        photoshopDecisionPath: outsideDecisionPath,
      },
    ],
  });

  const report = await validateCompanionPhotoshopComparisonGate({ evidencePath, projectRoot });

  assert.equal(report.status, 'fail');
  assert.equal(report.violationCount, 1);
  assertViolation(report, 'school-q', 'photoshop-decision-path-outside-workbench', outsideDecisionPath);
});

test('fails when processedLayerDirectory points at runtime public assets', async () => {
  const { validateCompanionPhotoshopComparisonGate } = await loadGateModule();
  const projectRoot = await createTemporaryProjectRoot();
  const runtimePublicLayerDirectory = 'apps/web/public/live2d/study-companion/layers-photoshop/top/school-q';
  const decisionFixture = await writePhotoshopDecisionFixture({
    projectRoot,
    itemId: 'school-q',
    decisionOverrides: {
      processedLayerDirectory: runtimePublicLayerDirectory,
    },
  });
  const evidencePath = await writeEvidenceFixture({
    projectRoot,
    items: [
      {
        itemId: 'school-q',
        finalDecision: 'pass',
        photoshopDecisionPath: decisionFixture.decisionRelativePath,
      },
    ],
  });

  const report = await validateCompanionPhotoshopComparisonGate({ evidencePath, projectRoot });

  assert.equal(report.status, 'fail');
  assert.equal(report.violationCount, 1);
  assertViolation(report, 'school-q', 'processed-layer-directory-public-runtime', runtimePublicLayerDirectory);
});

function assertViolation(report, itemId, code, violationPath) {
  const violation = report.violations.find((candidateViolation) =>
    candidateViolation.itemId === itemId && candidateViolation.code === code,
  );

  assert.ok(violation, `Expected violation ${itemId}:${code}`);

  if (violationPath) {
    assert.equal(violation.path, violationPath);
  }
}

async function createTemporaryProjectRoot() {
  return mkdtemp(path.join(tmpdir(), 'companion-photoshop-gate-'));
}

async function writeEvidenceFixture({ projectRoot, items }) {
  const evidencePath = path.join(
    projectRoot,
    'docs',
    'superpowers',
    'audits',
    'companion-dressup-visual-review-evidence.json',
  );

  await writeJsonFile(evidencePath, {
    generatedAt: '2026-07-04T00:00:00.000Z',
    status: 'pass',
    totalEvidenceItemCount: items.length,
    items,
  });

  return evidencePath;
}

async function writePhotoshopDecisionFixture({
  projectRoot,
  itemId,
  decisionOverrides = {},
  omittedReviewEvidencePose = null,
}) {
  const decisionDirectory = path.join(
    projectRoot,
    'docs',
    'superpowers',
    'audits',
    'photoshop-fit-workbench',
    `top-${itemId}`,
  );
  const reviewDirectory = path.join(decisionDirectory, 'review');
  const reviewEvidence = {};

  await mkdir(reviewDirectory, { recursive: true });

  for (const pose of REQUIRED_POSES) {
    const reviewImagePath = path.join(reviewDirectory, `q-companion-${pose}-overlay.png`);
    await writeFile(reviewImagePath, 'png-fixture', 'utf8');

    if (pose !== omittedReviewEvidencePose) {
      reviewEvidence[pose] = toProjectRelativePath(projectRoot, reviewImagePath);
    }
  }

  const processedLayerDirectory = toProjectRelativePath(projectRoot, path.join(decisionDirectory, 'processed-layers'));
  const decisionPath = path.join(decisionDirectory, 'photoshop-visual-decision.json');
  await writeJsonFile(decisionPath, {
    generatedAt: '2026-07-04T00:00:00.000Z',
    itemId,
    slot: 'top',
    decision: 'pass',
    fitGateStatus: 'pass',
    photoshopResultPath: toProjectRelativePath(projectRoot, path.join(decisionDirectory, 'photoshop-fit-workbench-result.json')),
    processedLayerDirectory,
    reviewEvidence,
    blockingFindings: [],
    ...decisionOverrides,
  });

  return {
    decisionPath,
    decisionRelativePath: toProjectRelativePath(projectRoot, decisionPath),
  };
}

async function writePhotoshopSourcePixelValidationFixture({
  batchId,
  itemId,
  projectRoot,
  slot,
}) {
  const validationDirectory = path.join(
    projectRoot,
    'docs',
    'superpowers',
    'audits',
    'photoshop-source-pixel-workbench',
    batchId,
  );
  const validationPath = path.join(validationDirectory, 'photoshop-source-pixel-validation.json');

  await writeJsonFile(validationPath, {
    status: 'pass',
    itemId,
    slot,
    photoshopResultStatus: 'pass',
    taskCount: REQUIRED_POSES.length,
    errors: [],
    poseReports: REQUIRED_POSES.map((pose) => ({
      pose,
      sourcePixelStatus: 'pass',
      visibleLayerMatchStatus: 'pass',
      sourcePixelErrors: [],
      visibleLayerErrors: [],
    })),
  });

  return {
    validationPath,
    validationRelativePath: toProjectRelativePath(projectRoot, validationPath),
  };
}

async function writeJsonFile(filePath, value) {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function toProjectRelativePath(projectRoot, filePath) {
  return path.relative(projectRoot, filePath).split(path.sep).join('/');
}
