import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
  validateCompanionSourcePoseImagegenRequestPackages,
} from './validate-companion-source-pose-imagegen-request-packages.mjs';

test('passes default source-pose packages that use two input images without production writes', async () => {
  const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'source-pose-request-packages-'));
  await writeSourcePosePackageFixture({
    rootDirectory: temporaryDirectory,
    packageName: '2026-07-05-source-pose-school-q-idle-v001',
  });

  const report = await validateCompanionSourcePoseImagegenRequestPackages({
    requestPackageDirectory: temporaryDirectory,
    projectRoot: temporaryDirectory,
  });

  assert.equal(report.status, 'pass');
  assert.equal(report.packageCount, 1);
  assert.equal(report.taskCount, 1);
  assert.deepEqual(report.findings, []);
});

test('passes source-pose executor switch packages only when they use image edits with native transparent contract', async () => {
  const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'source-pose-request-packages-'));
  await writeSourcePosePackageFixture({
    rootDirectory: temporaryDirectory,
    packageName: '2026-07-05-source-pose-white-lolita-cheer-v001',
    switchGeneratorExecutorRequired: true,
  });

  const report = await validateCompanionSourcePoseImagegenRequestPackages({
    requestPackageDirectory: temporaryDirectory,
    projectRoot: temporaryDirectory,
  });

  assert.equal(report.status, 'pass');
  assert.deepEqual(report.findings, []);
});

test('fails switched source-pose packages that still use regular image generation', async () => {
  const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'source-pose-request-packages-'));
  await writeSourcePosePackageFixture({
    rootDirectory: temporaryDirectory,
    packageName: '2026-07-05-source-pose-white-lolita-cheer-v001',
    switchGeneratorExecutorRequired: true,
    jsonlUrl: '/v1/images/generations',
  });

  const report = await validateCompanionSourcePoseImagegenRequestPackages({
    requestPackageDirectory: temporaryDirectory,
    projectRoot: temporaryDirectory,
  });

  assert.equal(report.status, 'fail');
  assert.match(formatFindings(report), /source-pose-edit-endpoint-required/u);
  assert.match(formatFindings(report), /source-pose-generation-endpoint-forbidden-after-switch/u);
});

test('fails native transparent source-pose packages that still use regular image generation', async () => {
  const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'source-pose-request-packages-'));
  await writeSourcePosePackageFixture({
    rootDirectory: temporaryDirectory,
    packageName: '2026-07-05-source-pose-school-q-idle-v001',
    generatorModeRequirement: 'native-1024x1024-transparent-png-rgba',
    switchGeneratorExecutorRequired: false,
    jsonlUrl: '/v1/images/generations',
  });

  const report = await validateCompanionSourcePoseImagegenRequestPackages({
    requestPackageDirectory: temporaryDirectory,
    projectRoot: temporaryDirectory,
  });

  assert.equal(report.status, 'fail');
  assert.match(formatFindings(report), /source-pose-edit-endpoint-required/u);
  assert.match(formatFindings(report), /source-pose-generation-endpoint-forbidden-after-native-mode/u);
});

test('passes native transparent source-pose packages before executor switch when they use image edits', async () => {
  const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'source-pose-request-packages-'));
  await writeSourcePosePackageFixture({
    rootDirectory: temporaryDirectory,
    packageName: '2026-07-05-source-pose-school-q-idle-v001',
    generatorModeRequirement: 'native-1024x1024-transparent-png-rgba',
    switchGeneratorExecutorRequired: false,
  });

  const report = await validateCompanionSourcePoseImagegenRequestPackages({
    requestPackageDirectory: temporaryDirectory,
    projectRoot: temporaryDirectory,
  });

  assert.equal(report.status, 'pass');
  assert.deepEqual(report.findings, []);
});

test('fails source-pose packages with unsafe production writes or wrong input image shape', async () => {
  const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'source-pose-request-packages-'));
  await writeSourcePosePackageFixture({
    rootDirectory: temporaryDirectory,
    packageName: '2026-07-05-source-pose-school-q-idle-v001',
    packageOverrides: {
      productionCopyAllowed: true,
    },
    taskOverrides: {
      inputImages: [createOutfitImageFixture()],
      productionCopyAllowed: true,
    },
  });

  const report = await validateCompanionSourcePoseImagegenRequestPackages({
    requestPackageDirectory: temporaryDirectory,
    projectRoot: temporaryDirectory,
  });

  assert.equal(report.status, 'fail');
  assert.match(formatFindings(report), /source-pose-production-copy-forbidden/u);
  assert.match(formatFindings(report), /source-pose-two-input-images-required/u);
});

test('fails source-pose packages whose prompts name generated-clothing visual concepts', async () => {
  const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'source-pose-request-packages-'));
  await writeSourcePosePackageFixture({
    rootDirectory: temporaryDirectory,
    packageName: '2026-07-05-source-pose-school-q-idle-v001',
    taskOverrides: {
      positivePrompt: [
        'Generate a new pose-matched full-character dressed source PNG for later wardrobe extraction.',
        'Only draw front-facing worn surfaces naturally visible on the matched dressed pose.',
        'Do not show rear collar openings or hidden backside garment structure.',
      ].join('\n'),
      negativePrompt: 'nude body, standalone garment, empty clothing product',
    },
  });

  const report = await validateCompanionSourcePoseImagegenRequestPackages({
    requestPackageDirectory: temporaryDirectory,
    projectRoot: temporaryDirectory,
  });

  assert.equal(report.status, 'fail');
  assert.match(formatFindings(report), /source-pose-prompt-forbidden-visual-concepts/u);
});

test('fails source-pose packages whose prompts name repair or source-free target expansion concepts', async () => {
  const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'source-pose-request-packages-'));
  await writeSourcePosePackageFixture({
    rootDirectory: temporaryDirectory,
    packageName: '2026-07-05-source-pose-school-q-idle-v001',
    taskOverrides: {
      positivePrompt: [
        'Create a pose-matched full-character dressed source PNG for later wardrobe review.',
        'Only draw front-facing worn surfaces naturally visible on the matched dressed pose.',
        'If an anchor cannot be satisfied without adding source-free target pixels, reject the candidate.',
      ].join('\n'),
      negativePrompt: 'nude body, wardrobe layer output, CSS repair, Photoshop transform preview',
    },
  });

  const report = await validateCompanionSourcePoseImagegenRequestPackages({
    requestPackageDirectory: temporaryDirectory,
    projectRoot: temporaryDirectory,
  });

  assert.equal(report.status, 'fail');
  assert.match(formatFindings(report), /source-pose-prompt-forbidden-visual-concepts/u);
});

async function writeSourcePosePackageFixture({
  rootDirectory,
  packageName,
  generatorModeRequirement = null,
  switchGeneratorExecutorRequired = false,
  jsonlUrl = null,
  packageOverrides = {},
  taskOverrides = {},
}) {
  const packageDirectory = path.join(rootDirectory, packageName);
  await mkdir(packageDirectory, { recursive: true });

  const generatorModeUpgrade = switchGeneratorExecutorRequired
    ? {
        reason: 'repeated-generator-output-spec-failures',
        attemptCount: 7,
        generatorOutputSpecBlockedAttemptCount: 7,
        requiredGeneratorModeNotHonoredAttemptCount: 1,
        switchGeneratorExecutorRequired: true,
      }
    : null;
  const effectiveGeneratorModeRequirement = generatorModeRequirement
    ?? (switchGeneratorExecutorRequired
      ? 'native-1024x1024-transparent-png-rgba'
      : 'image-to-image-edit-with-confirmed-dressed-source-target');
  const nativeTransparentOutputRequired =
    effectiveGeneratorModeRequirement === 'native-1024x1024-transparent-png-rgba';
  const sourcePoseImageEditEndpointContract = nativeTransparentOutputRequired
    ? {
        requiredEndpoint: '/v1/images/edits',
        forbiddenEndpoint: '/v1/images/generations',
        requiredInputImageCount: 2,
        outputFormat: 'png',
        outputCanvas: '1024x1024',
        transparentBackgroundRequired: true,
        nativeTransparentRgbaRequired: true,
        rejectWhenEndpointUnavailable: true,
      }
    : null;
  const task = {
    taskId: `${packageName}-idle`,
    pose: 'idle',
    generationRole: 'full-outfit-source-pose-regeneration',
    operationType: 'full-outfit-source-pose-regeneration',
    generatorModeRequirement: effectiveGeneratorModeRequirement,
    imageSize: '1024x1024',
    transparentOutputRequired: true,
    inputImages: [createOutfitImageFixture(), createBasePoseImageFixture()],
    outputHardSpec: createOutputHardSpecFixture(),
    positivePrompt: [
      'Create a pose-matched full-character dressed source PNG for later wardrobe review.',
      'Show front-facing worn surfaces only where naturally visible on the matched dressed pose.',
    ].join('\n'),
    negativePrompt: 'nude body, wardrobe layer output, invalid output',
    generatorModeUpgrade,
    sourcePoseImageEditEndpointContract,
    productionCopyAllowed: false,
    manifestApprovalAllowed: false,
    wardrobeLayerExtractionAllowed: false,
    ...taskOverrides,
  };
  const requestPackage = {
    batchId: packageName,
    operationType: 'full-outfit-source-pose-regeneration',
    outputHardSpec: createOutputHardSpecFixture(),
    productionCopyAllowed: false,
    manifestApprovalAllowed: false,
    generatorModeUpgrade,
    tasks: [task],
    ...packageOverrides,
  };
  const jsonlRequest = {
    custom_id: task.taskId,
    method: 'POST',
    url: jsonlUrl ?? (nativeTransparentOutputRequired ? '/v1/images/edits' : '/v1/images/generations'),
    body: {
      ...task,
      generatorModeUpgrade,
      sourcePoseImageEditEndpointContract,
    },
  };

  await writeFile(path.join(packageDirectory, 'request-package.json'), `${JSON.stringify(requestPackage, null, 2)}\n`, 'utf8');
  await writeFile(path.join(packageDirectory, 'requests.jsonl'), `${JSON.stringify(jsonlRequest)}\n`, 'utf8');
}

function createOutfitImageFixture() {
  return {
    path: 'apps/web/public/live2d/study-companion/outfits/school-q/q-companion-idle.png',
    role: 'style-and-outfit-identity-reference',
    required: true,
    textureAuthority: true,
    outfitIdentityAuthority: true,
    geometryAuthority: false,
  };
}

function createBasePoseImageFixture() {
  return {
    path: 'apps/web/public/live2d/study-companion/base/q-companion-base-idle.png',
    role: 'safe-neutral-opaque-geometry-authority',
    required: true,
    textureAuthority: false,
    geometryAuthority: true,
    safeBodyReference: true,
    nudeOrUndressedBaseGenerationAllowed: false,
  };
}

function createOutputHardSpecFixture() {
  return {
    width: 1024,
    height: 1024,
    pngMode: 'RGBA',
    colorSpace: 'sRGB',
    background: 'transparent',
    noTrim: true,
    noCrop: true,
    noResize: true,
    noCoordinateShift: true,
  };
}

function formatFindings(report) {
  return report.findings.map((finding) => `${finding.code}:${finding.packageName}:${finding.taskId}`).join('\n');
}
