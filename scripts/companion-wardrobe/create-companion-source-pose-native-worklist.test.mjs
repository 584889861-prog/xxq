import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

import {
  createCompanionSourcePoseNativeWorklist,
  writeCompanionSourcePoseNativeWorklist,
} from './create-companion-source-pose-native-worklist.mjs';

const execFileAsync = promisify(execFile);
const SCRIPT_PATH = new URL('./create-companion-source-pose-native-worklist.mjs', import.meta.url);

test('creates a native transparent source-pose worklist from upgraded request packages only', async () => {
  const temporaryDirectory = await mkdtemp(
    path.join(process.cwd(), 'docs', 'superpowers', 'audits', 'source-pose-native-worklist-test-'),
  );
  const packageDirectory = path.join(temporaryDirectory, 'packages');
  try {
    await writeRequestPackage({
      packageDirectory,
      packageName: '2026-07-05-source-pose-school-q-idle-v001',
      sourceOutfitId: 'school-q',
      pose: 'idle',
      priorityRank: 22,
      generatorModeRequirement: 'native-1024x1024-transparent-png-rgba',
      switchGeneratorExecutorRequired: false,
    });
    await writeRequestPackage({
      packageDirectory,
      packageName: '2026-07-05-source-pose-rabbit-sleepwear-correct-v001',
      sourceOutfitId: 'rabbit-sleepwear',
      pose: 'correct',
      priorityRank: 3,
      generatorModeRequirement: 'image-to-image-edit-with-confirmed-dressed-source-target',
      switchGeneratorExecutorRequired: false,
    });

    const worklist = await createCompanionSourcePoseNativeWorklist({
      requestPackageDirectory: packageDirectory,
      generatedAt: '2026-07-06T00:00:00.000Z',
    });

    assert.equal(worklist.status, 'ready');
    assert.equal(worklist.nativeTaskCount, 1);
    assert.equal(worklist.skippedTaskCount, 1);
    assert.equal(worklist.productionCopyAllowed, false);
    assert.equal(worklist.manifestApprovalAllowed, false);
    assert.deepEqual(worklist.pathPolicy, {
      projectRelativePathsOnly: true,
      urlInputsAllowed: false,
      absoluteExternalPathsAllowed: false,
      outputRoot: 'docs/superpowers/audits/source-pose-regeneration-candidates',
      reviewOutputRoot: 'docs/superpowers/audits/source-pose-imagegen-candidate-reviews',
    });
    assert.deepEqual(worklist.secretsPolicy, {
      containsSecrets: false,
      apiKeysAllowedInWorklist: false,
      credentialsSource: 'execution-environment-only',
    });
    assert.equal(worklist.tasks[0].taskId, '2026-07-05-source-pose-school-q-idle-v001-idle');
    assert.equal(worklist.tasks[0].sourceOutfitId, 'school-q');
    assert.equal(worklist.tasks[0].pose, 'idle');
    assert.equal(worklist.tasks[0].executorMode, 'native-1024x1024-transparent-png-rgba');
    assert.equal(worklist.tasks[0].requiredEndpoint, '/v1/images/edits');
    assert.equal(worklist.tasks[0].forbiddenEndpoint, '/v1/images/generations');
    assert.equal(worklist.tasks[0].outputHardSpec.width, 1024);
    assert.equal(worklist.tasks[0].outputHardSpec.pngMode, 'RGBA');
    assert.equal(worklist.tasks[0].transparentOutputRequired, true);
    assert.equal(worklist.tasks[0].productionWriteAllowed, false);
    assert.equal(worklist.tasks[0].retrySameBuiltInGeneratorAllowed, false);
    assert.equal(worklist.tasks[0].inputImages.length, 2);
    assert.equal('postGenerationValidationCommand' in worklist.tasks[0], false);
    assert.deepEqual(worklist.tasks[0].postGenerationValidation.argv.slice(0, 2), [
      'node',
      '.\\scripts\\companion-wardrobe\\record-companion-source-pose-imagegen-candidate.mjs',
    ]);
    assert.equal(worklist.tasks[0].postGenerationValidation.argv.includes('docs\\superpowers\\audits\\source-pose-imagegen-candidate-summary.json'), true);
    assert.deepEqual(worklist.skippedTasks[0], {
      taskId: '2026-07-05-source-pose-rabbit-sleepwear-correct-v001-correct',
      sourceOutfitId: 'rabbit-sleepwear',
      pose: 'correct',
      reason: 'generator mode is not native-1024x1024-transparent-png-rgba',
    });
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
});

test('marks executor switches and writes a CLI worklist file', async () => {
  const temporaryDirectory = await mkdtemp(
    path.join(process.cwd(), 'docs', 'superpowers', 'audits', 'source-pose-native-worklist-test-'),
  );
  const packageDirectory = path.join(temporaryDirectory, 'packages');
  const outputPath = path.join(temporaryDirectory, 'worklist.json');
  try {
    await writeRequestPackage({
      packageDirectory,
      packageName: '2026-07-05-source-pose-white-lolita-cheer-v001',
      sourceOutfitId: 'white-lolita',
      pose: 'cheer',
      priorityRank: 1,
      generatorModeRequirement: 'native-1024x1024-transparent-png-rgba',
      switchGeneratorExecutorRequired: true,
    });

    const writeResult = await writeCompanionSourcePoseNativeWorklist({
      requestPackageDirectory: packageDirectory,
      outputPath,
      generatedAt: '2026-07-06T00:00:00.000Z',
    });
    const writtenWorklist = JSON.parse(await readFile(outputPath, 'utf8'));

    assert.equal(writeResult.outputPath, outputPath);
    assert.equal(writtenWorklist.summary.executorSwitchRequiredCount, 1);
    assert.equal(writtenWorklist.tasks[0].switchGeneratorExecutorRequired, true);
    assert.equal(writtenWorklist.tasks[0].reviewOutputDirectory.endsWith('white-lolita-cheer-native-transparent-v001'), true);

    const { stdout } = await execFileAsync(process.execPath, [
      fileURLToPath(SCRIPT_PATH),
      '--request-package-directory',
      packageDirectory,
      '--out',
      path.join(temporaryDirectory, 'cli-worklist.json'),
      '--generated-at',
      '2026-07-06T00:00:00.000Z',
    ]);
    const cliResult = JSON.parse(stdout);
    assert.equal(cliResult.status, 'ready');
    assert.equal(cliResult.nativeTaskCount, 1);
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
});

async function writeRequestPackage({
  packageDirectory,
  packageName,
  sourceOutfitId,
  pose,
  priorityRank,
  generatorModeRequirement,
  switchGeneratorExecutorRequired,
}) {
  const targetDirectory = path.join(packageDirectory, packageName);
  await mkdir(targetDirectory, { recursive: true });
  const taskId = `${packageName}-${pose}`;
  const task = {
    taskId,
    sourceOutfitId,
    pose,
    operationType: 'full-outfit-source-pose-regeneration',
    generationRole: 'full-outfit-source-pose-regeneration',
    generatorModeRequirement,
    imageSize: '1024x1024',
    transparentOutputRequired: true,
    outputPath: `docs/superpowers/audits/source-pose-regeneration-candidates/${sourceOutfitId}/q-companion-${pose}.png`,
    sourcePoseCandidateOutputPath: `docs/superpowers/audits/source-pose-regeneration-candidates/${sourceOutfitId}/q-companion-${pose}.png`,
    requestPackagePath: `docs/superpowers/audits/source-pose-imagegen-request-packages/${packageName}/request-package.json`,
    inputImages: [
      {
        path: `apps/web/public/live2d/study-companion/outfits/${sourceOutfitId}/q-companion-${pose}.png`,
        role: 'style-and-outfit-identity-reference',
        outfitIdentityAuthority: true,
        geometryAuthority: false,
      },
      {
        path: `apps/web/public/live2d/study-companion/base/q-companion-base-${pose}.png`,
        role: 'safe-neutral-opaque-geometry-authority',
        geometryAuthority: true,
        safeBodyReference: true,
      },
    ],
    positivePrompt: 'full outfit source pose regeneration task.',
    negativePrompt: 'no crop, no resize, no production layer',
    outputHardSpec: {
      width: 1024,
      height: 1024,
      pngMode: 'RGBA',
      colorSpace: 'sRGB',
      background: 'transparent',
      noTrim: true,
      noCrop: true,
      noResize: true,
      noCoordinateShift: true,
    },
    sourcePoseImageEditEndpointContract: {
      requiredEndpoint: '/v1/images/edits',
      forbiddenEndpoint: '/v1/images/generations',
      requiredInputImageCount: 2,
      outputFormat: 'png',
      outputCanvas: '1024x1024',
      transparentBackgroundRequired: true,
      nativeTransparentRgbaRequired: true,
    },
    generatorModeUpgrade: {
      reason: 'repeated-generator-output-spec-failures',
      attemptCount: 4,
      generatorOutputSpecBlockedAttemptCount: 3,
      requiredGeneratorModeNotHonoredAttemptCount: switchGeneratorExecutorRequired ? 1 : 0,
      switchGeneratorExecutorRequired,
      latestReviewPath: `docs/superpowers/audits/source-pose-imagegen-candidate-reviews/${sourceOutfitId}-${pose}-v001/source-pose-imagegen-candidate-review.json`,
    },
    productionCopyAllowed: false,
    manifestApprovalAllowed: false,
  };
  const requestPackage = {
    batchId: packageName,
    sourceOutfitId,
    pose,
    operationType: 'full-outfit-source-pose-regeneration',
    priority: {
      priorityRank,
      priorityScore: 1000,
      affectedItemCount: 1,
      affectedSlotCount: 1,
    },
    modelConfig: {
      mode: generatorModeRequirement,
      requiredNativeTransparentOutput: generatorModeRequirement === 'native-1024x1024-transparent-png-rgba',
      switchGeneratorExecutorRequired,
    },
    outputPath: task.outputPath,
    outputHardSpec: task.outputHardSpec,
    productionCopyAllowed: false,
    manifestApprovalAllowed: false,
    tasks: [task],
  };

  await writeFile(path.join(targetDirectory, 'request-package.json'), `${JSON.stringify(requestPackage, null, 2)}\n`, 'utf8');
  await writeFile(path.join(targetDirectory, 'requests.jsonl'), `${JSON.stringify({
    custom_id: taskId,
    method: 'POST',
    url: task.sourcePoseImageEditEndpointContract.requiredEndpoint,
    body: task,
  })}\n`, 'utf8');
}
