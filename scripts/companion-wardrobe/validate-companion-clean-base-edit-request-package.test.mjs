import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import {
  validateCompanionCleanBaseEditRequestPackages,
} from './validate-companion-clean-base-edit-request-package.mjs';
import {
  createCompanionCleanBaseEditRequestPackage,
} from './create-companion-clean-base-edit-request-package.mjs';

const execFileAsync = promisify(execFile);
const SCRIPT_PATH = new URL('./validate-companion-clean-base-edit-request-package.mjs', import.meta.url);

test('passes clean base edit packages that use masked image edit requests only', async () => {
  const projectRoot = await createTemporaryProjectRoot();
  const packageDirectory = await writeCleanBasePackageFixture({ projectRoot });

  const report = await validateCompanionCleanBaseEditRequestPackages({
    projectRoot,
    requestPackageDirectory: packageDirectory,
    generatedAt: '2026-07-06T00:00:00.000Z',
  });

  assert.equal(report.status, 'pass');
  assert.equal(report.totalPackageCount, 1);
  assert.equal(report.totalTaskCount, 4);
  assert.equal(report.productionCopyAllowed, false);
  assert.equal(report.manifestApprovalAllowed, false);
  assert.deepEqual(report.findings, []);
});

test('blocks clean base requests that use generation endpoints or production output paths', async () => {
  const projectRoot = await createTemporaryProjectRoot();
  const requestPackage = createCompanionCleanBaseEditRequestPackage({
    batchId: '2026-07-06-clean-base-red-side-bow-removal-v001',
    generatedAt: '2026-07-06T00:00:00.000Z',
  });
  requestPackage.productionCopyAllowed = true;
  requestPackage.tasks[0].url = '/v1/images/generations';
  requestPackage.tasks[0].outputPath = 'apps/web/public/live2d/study-companion/base/q-companion-base-idle.png';
  const jsonlRequests = requestPackage.tasks.map((task) => createJsonlRequestFixture(task));
  jsonlRequests[0].url = '/v1/images/generations';
  jsonlRequests[0].body.outputPath = requestPackage.tasks[0].outputPath;
  const packageDirectory = await writePackageFiles({
    projectRoot,
    requestPackage,
    jsonlRequests,
  });

  const report = await validateCompanionCleanBaseEditRequestPackages({
    projectRoot,
    requestPackageDirectory: packageDirectory,
    generatedAt: '2026-07-06T00:00:00.000Z',
  });
  const findingCodes = report.findings.map((finding) => finding.code);

  assert.equal(report.status, 'fail');
  assert.ok(findingCodes.includes('clean-base-production-copy-forbidden'));
  assert.ok(findingCodes.includes('clean-base-edit-endpoint-required'));
  assert.ok(findingCodes.includes('clean-base-generation-endpoint-forbidden'));
  assert.ok(findingCodes.includes('clean-base-production-output-path-forbidden'));
});

test('blocks normalized traversal and backslash output paths that escape clean-base audit roots', async () => {
  const projectRoot = await createTemporaryProjectRoot();
  const requestPackage = createCompanionCleanBaseEditRequestPackage({
    batchId: '2026-07-06-clean-base-red-side-bow-removal-v001',
    generatedAt: '2026-07-06T00:00:00.000Z',
  });
  requestPackage.tasks[0].outputPath =
    'docs/superpowers/audits/clean-base-edit-candidates/../../../../apps/web/public/live2d/study-companion/base/q-companion-base-idle.png';
  requestPackage.tasks[1].maskOutputPath =
    'docs\\superpowers\\audits\\clean-base-edit-request-packages\\..\\..\\..\\apps\\web\\public\\live2d\\study-companion\\layers-production\\hairAccessory\\red-side-bow\\q-companion-correct.png';
  const jsonlRequests = requestPackage.tasks.map((task) => createJsonlRequestFixture(task));
  jsonlRequests[0].body.outputPath = requestPackage.tasks[0].outputPath;
  jsonlRequests[1].body.mask = requestPackage.tasks[1].maskOutputPath;
  const packageDirectory = await writePackageFiles({
    projectRoot,
    requestPackage,
    jsonlRequests,
  });

  const report = await validateCompanionCleanBaseEditRequestPackages({
    projectRoot,
    requestPackageDirectory: packageDirectory,
    generatedAt: '2026-07-06T00:00:00.000Z',
  });
  const findingCodes = report.findings.map((finding) => finding.code);

  assert.equal(report.status, 'fail');
  assert.ok(findingCodes.includes('clean-base-candidate-output-path-required'));
  assert.ok(findingCodes.includes('clean-base-production-output-path-forbidden'));
  assert.ok(findingCodes.includes('clean-base-mask-output-path-required'));
});

test('blocks clean base requests without native generator mode or direct edit target metadata', async () => {
  const projectRoot = await createTemporaryProjectRoot();
  const requestPackage = createCompanionCleanBaseEditRequestPackage({
    batchId: '2026-07-06-clean-base-red-side-bow-removal-v001',
    generatedAt: '2026-07-06T00:00:00.000Z',
  });
  delete requestPackage.tasks[0].generatorModeRequirement;
  requestPackage.tasks[0].inputImages[0].directImageEditTarget = false;
  const jsonlRequests = requestPackage.tasks.map((task) => createJsonlRequestFixture(task));
  delete jsonlRequests[0].body.generatorModeRequirement;
  const packageDirectory = await writePackageFiles({
    projectRoot,
    requestPackage,
    jsonlRequests,
  });

  const report = await validateCompanionCleanBaseEditRequestPackages({
    projectRoot,
    requestPackageDirectory: packageDirectory,
    generatedAt: '2026-07-06T00:00:00.000Z',
  });
  const findingCodes = report.findings.map((finding) => finding.code);

  assert.equal(report.status, 'fail');
  assert.ok(findingCodes.includes('clean-base-native-generator-mode-required'));
  assert.ok(findingCodes.includes('clean-base-direct-edit-target-required'));
});

test('blocks prompts that can be misread as character removal or clothing extraction', async () => {
  const projectRoot = await createTemporaryProjectRoot();
  const requestPackage = createCompanionCleanBaseEditRequestPackage({
    batchId: '2026-07-06-clean-base-red-side-bow-removal-v001',
    generatedAt: '2026-07-06T00:00:00.000Z',
  });
  requestPackage.tasks[0].positivePrompt = `${requestPackage.tasks[0].positivePrompt}\nremove the character subject and keep only the clothing`;
  const packageDirectory = await writePackageFiles({
    projectRoot,
    requestPackage,
    jsonlRequests: requestPackage.tasks.map((task) => createJsonlRequestFixture(task)),
  });

  const report = await validateCompanionCleanBaseEditRequestPackages({
    projectRoot,
    requestPackageDirectory: packageDirectory,
    generatedAt: '2026-07-06T00:00:00.000Z',
  });
  const findingCodes = report.findings.map((finding) => finding.code);

  assert.equal(report.status, 'fail');
  assert.ok(findingCodes.includes('clean-base-dangerous-character-removal-prompt'));
});

test('writes a clean base edit request package gate report from the CLI', async () => {
  const projectRoot = await createTemporaryProjectRoot();
  const packageDirectory = await writeCleanBasePackageFixture({ projectRoot });
  const outputPath = path.join(projectRoot, 'docs', 'superpowers', 'audits', 'clean-base-gate.json');
  const result = await execFileAsync('node', [
    fileURLToPath(SCRIPT_PATH),
    '--project-root',
    projectRoot,
    '--request-package-dir',
    packageDirectory,
    '--out',
    outputPath,
  ]);
  const cliSummary = JSON.parse(result.stdout);
  const report = JSON.parse(await readFile(outputPath, 'utf8'));

  assert.equal(cliSummary.status, 'pass');
  assert.equal(cliSummary.findingCount, 0);
  assert.equal(report.status, 'pass');
});

async function createTemporaryProjectRoot() {
  return mkdtemp(path.join(tmpdir(), 'companion-clean-base-gate-'));
}

async function writeCleanBasePackageFixture({ projectRoot }) {
  const requestPackage = createCompanionCleanBaseEditRequestPackage({
    batchId: '2026-07-06-clean-base-red-side-bow-removal-v001',
    generatedAt: '2026-07-06T00:00:00.000Z',
  });

  return writePackageFiles({
    projectRoot,
    requestPackage,
    jsonlRequests: requestPackage.tasks.map((task) => createJsonlRequestFixture(task)),
  });
}

async function writePackageFiles({ projectRoot, requestPackage, jsonlRequests }) {
  const packageDirectory = path.join(
    projectRoot,
    'docs',
    'superpowers',
    'audits',
    'clean-base-edit-request-packages',
    requestPackage.batchId,
  );
  const promptDirectory = path.join(packageDirectory, 'prompts');

  await mkdir(promptDirectory, { recursive: true });
  await writeFile(path.join(packageDirectory, 'request-package.json'), `${JSON.stringify(requestPackage, null, 2)}\n`, 'utf8');
  await writeFile(path.join(packageDirectory, 'requests.jsonl'), `${jsonlRequests.map((request) => JSON.stringify(request)).join('\n')}\n`, 'utf8');

  for (const task of requestPackage.tasks) {
    await writeFile(path.join(promptDirectory, `${task.pose}.positive.txt`), `${task.positivePrompt}\n`, 'utf8');
    await writeFile(path.join(promptDirectory, `${task.pose}.negative.txt`), `${task.negativePrompt}\n`, 'utf8');
  }

  return packageDirectory;
}

function createJsonlRequestFixture(task) {
  return {
    custom_id: task.taskId,
    method: 'POST',
    url: task.url,
    body: {
      operationType: task.operationType,
      generationRole: task.generationRole,
      prompt: task.positivePrompt,
      negativePrompt: task.negativePrompt,
      generatorModeRequirement: task.generatorModeRequirement,
      size: task.imageSize,
      transparentBackground: task.transparentOutputRequired,
      inputImages: task.inputImages,
      image: task.baseImagePath,
      mask: task.maskOutputPath,
      outputPath: task.outputPath,
      outputHardSpec: task.outputHardSpec,
      editEndpointContract: task.editEndpointContract,
      maskContract: task.maskContract,
    },
  };
}
