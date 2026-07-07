import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import {
  createCompanionCleanBaseNativeWorklist,
  writeCompanionCleanBaseNativeWorklist,
} from './create-companion-clean-base-native-worklist.mjs';
import {
  createCompanionCleanBaseEditRequestPackage,
} from './create-companion-clean-base-edit-request-package.mjs';

const execFileAsync = promisify(execFile);
const SCRIPT_PATH = new URL('./create-companion-clean-base-native-worklist.mjs', import.meta.url);

test('creates clean-base native worklist tasks from masked edit request packages only', async () => {
  const temporaryDirectory = await createTemporaryDirectory();
  await writeCleanBaseRequestPackageFixture({
    projectRoot: temporaryDirectory,
    nativeTaskCount: 1,
    skippedTaskCount: 1,
  });

  const worklist = await createCompanionCleanBaseNativeWorklist({
    projectRoot: temporaryDirectory,
    requestPackageDirectory: 'docs/superpowers/audits/clean-base-edit-request-packages',
    generatedAt: '2026-07-06T00:00:00.000Z',
  });

  assert.equal(worklist.schemaVersion, 1);
  assert.equal(worklist.status, 'ready');
  assert.equal(worklist.generatorModeRequirement, 'native-image-edit-clean-base-red-side-bow-removal');
  assert.equal(worklist.requiredEndpoint, '/v1/images/edits');
  assert.equal(worklist.forbiddenEndpoint, '/v1/images/generations');
  assert.equal(worklist.nativeTaskCount, 1);
  assert.equal(worklist.skippedTaskCount, 1);
  assert.equal(worklist.productionCopyAllowed, false);
  assert.equal(worklist.manifestApprovalAllowed, false);
  assert.deepEqual(worklist.pathPolicy, {
    projectRelativePathsOnly: true,
    urlInputsAllowed: false,
    absoluteExternalPathsAllowed: false,
    outputRoot: 'docs/superpowers/audits/clean-base-edit-candidates',
    maskRoot: 'docs/superpowers/audits/clean-base-edit-request-packages',
  });
  assert.deepEqual(worklist.secretsPolicy, {
    containsSecrets: false,
    apiKeysAllowedInWorklist: false,
    credentialsSource: 'execution-environment-only',
  });

  const task = worklist.tasks[0];
  assert.equal(task.taskId, '2026-07-06-clean-base-red-side-bow-removal-v001-idle');
  assert.equal(task.pose, 'idle');
  assert.equal(task.executorMode, 'native-image-edit-clean-base-red-side-bow-removal');
  assert.equal(task.requiredEndpoint, '/v1/images/edits');
  assert.equal(task.forbiddenEndpoint, '/v1/images/generations');
  assert.equal(task.inputImagePath, 'apps/web/public/live2d/study-companion/base/q-companion-base-idle.png');
  assert.equal(task.maskImagePath, 'docs/superpowers/audits/clean-base-edit-request-packages/2026-07-06-clean-base-red-side-bow-removal-v001/masks/q-companion-base-idle-red-side-bow-mask.png');
  assert.equal(task.candidateOutputPath, 'docs/superpowers/audits/clean-base-edit-candidates/red-side-bow-removal-v001/q-companion-base-idle.png');
  assert.equal(task.outputHardSpec.width, 1024);
  assert.equal(task.outputHardSpec.height, 1024);
  assert.equal(task.outputHardSpec.pngMode, 'RGBA');
  assert.equal(task.transparentOutputRequired, true);
  assert.equal(task.productionWriteAllowed, false);
  assert.equal(task.productionCopyAllowed, false);
  assert.equal(task.manifestApprovalAllowed, false);
  assert.equal(task.retrySameBuiltInGeneratorAllowed, false);
  assert.equal(task.postGenerationValidation.command, 'node');
  assert.deepEqual(task.postGenerationValidation.argv.slice(0, 2), [
    'node',
    '.\\scripts\\companion-wardrobe\\validate-companion-clean-base-edit-candidates.mjs',
  ]);
  assert.equal(task.postGenerationValidation.argv.includes('--poses'), true);
  assert.equal(task.postGenerationValidation.argv.includes('idle'), true);
  assert.equal(worklist.skippedTasks[0].reason, 'generator mode is not native-image-edit-clean-base-red-side-bow-removal');
});

test('writes clean-base native worklist from the CLI', async () => {
  const temporaryDirectory = await createTemporaryDirectory();
  const outputPath = path.join(temporaryDirectory, 'docs', 'superpowers', 'audits', 'clean-base-native-worklist.json');
  await writeCleanBaseRequestPackageFixture({
    projectRoot: temporaryDirectory,
    nativeTaskCount: 1,
    skippedTaskCount: 0,
  });

  const writeResult = await writeCompanionCleanBaseNativeWorklist({
    projectRoot: temporaryDirectory,
    requestPackageDirectory: 'docs/superpowers/audits/clean-base-edit-request-packages',
    outputPath,
    generatedAt: '2026-07-06T00:00:00.000Z',
  });
  const writtenWorklist = JSON.parse(await readFile(outputPath, 'utf8'));

  assert.equal(writeResult.status, 'ready');
  assert.equal(writeResult.nativeTaskCount, 1);
  assert.equal(writtenWorklist.tasks[0].candidateOutputPath.endsWith('q-companion-base-idle.png'), true);

  const { stdout } = await execFileAsync(process.execPath, [
    fileURLToPath(SCRIPT_PATH),
    '--project-root',
    temporaryDirectory,
    '--request-package-dir',
    'docs/superpowers/audits/clean-base-edit-request-packages',
    '--out',
    outputPath,
  ]);
  const cliResult = JSON.parse(stdout);

  assert.equal(cliResult.status, 'ready');
  assert.equal(cliResult.nativeTaskCount, 1);
  assert.equal(cliResult.skippedTaskCount, 0);
});

async function createTemporaryDirectory() {
  return mkdtemp(path.join(tmpdir(), 'clean-base-native-worklist-'));
}

async function writeCleanBaseRequestPackageFixture({
  projectRoot,
  nativeTaskCount,
  skippedTaskCount,
}) {
  const outputDirectory = path.join(
    projectRoot,
    'docs',
    'superpowers',
    'audits',
    'clean-base-edit-request-packages',
    '2026-07-06-clean-base-red-side-bow-removal-v001',
  );
  const requestPackage = createCompanionCleanBaseEditRequestPackage({
    batchId: '2026-07-06-clean-base-red-side-bow-removal-v001',
    generatedAt: '2026-07-06T00:00:00.000Z',
    poses: Array.from({ length: nativeTaskCount + skippedTaskCount }, (_, index) => index === 0 ? 'idle' : `pose-${index}`),
  });

  for (let skippedIndex = 0; skippedIndex < skippedTaskCount; skippedIndex += 1) {
    delete requestPackage.tasks[nativeTaskCount + skippedIndex].generatorModeRequirement;
  }

  await mkdir(outputDirectory, { recursive: true });
  await writeFile(path.join(outputDirectory, 'request-package.json'), `${JSON.stringify(requestPackage, null, 2)}\n`, 'utf8');
  await writeFile(path.join(outputDirectory, 'requests.jsonl'), `${requestPackage.tasks.map((task) => JSON.stringify({
    custom_id: task.taskId,
    method: 'POST',
    url: task.url,
    body: {
      generatorModeRequirement: task.generatorModeRequirement,
      image: task.baseImagePath,
      mask: task.maskOutputPath,
      outputPath: task.outputPath,
    },
  })).join('\n')}\n`, 'utf8');
}
