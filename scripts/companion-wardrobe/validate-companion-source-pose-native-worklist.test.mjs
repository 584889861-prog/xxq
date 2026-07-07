import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

import {
  validateCompanionSourcePoseNativeWorklist,
  writeCompanionSourcePoseNativeWorklistGate,
} from './validate-companion-source-pose-native-worklist.mjs';

const execFileAsync = promisify(execFile);
const SCRIPT_PATH = new URL('./validate-companion-source-pose-native-worklist.mjs', import.meta.url);

test('passes a safe native source-pose worklist', async () => {
  const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'source-pose-native-worklist-gate-'));
  const worklistPath = path.join(temporaryDirectory, 'worklist.json');
  await writeWorklistFixture({ worklistPath });

  const report = await validateCompanionSourcePoseNativeWorklist({
    worklistPath,
    projectRoot: temporaryDirectory,
  });

  assert.equal(report.status, 'pass');
  assert.equal(report.nativeTaskCount, 1);
  assert.equal(report.findingCount, 0);
  assert.deepEqual(report.findings, []);
});

test('fails unsafe native source-pose worklist fields', async () => {
  const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'source-pose-native-worklist-gate-'));
  const worklistPath = path.join(temporaryDirectory, 'worklist.json');
  const unsafeWorklist = createWorklistFixture();
  unsafeWorklist.productionCopyAllowed = true;
  unsafeWorklist.pathPolicy.urlInputsAllowed = true;
  unsafeWorklist.secretsPolicy.containsSecrets = true;
  unsafeWorklist.tasks[0].requiredEndpoint = '/v1/images/generations';
  unsafeWorklist.tasks[0].forbiddenEndpoint = '/v1/images/edits';
  unsafeWorklist.tasks[0].outputPath = 'apps/web/public/live2d/study-companion/layers-production/top/school-q/q-companion-idle.png';
  unsafeWorklist.tasks[0].sourceImageOutputPath = 'https://example.test/source.png';
  unsafeWorklist.tasks[0].inputImages[0].path = 'https://example.test/ref.png';
  unsafeWorklist.tasks[0].postGenerationValidationCommand =
    'node .\\scripts\\companion-wardrobe\\record-companion-source-pose-imagegen-candidate.mjs && echo unsafe';
  unsafeWorklist.tasks[0].postGenerationValidation.shellInterpolationAllowed = true;
  await writeFile(worklistPath, `${JSON.stringify(unsafeWorklist, null, 2)}\n`, 'utf8');

  const report = await validateCompanionSourcePoseNativeWorklist({
    worklistPath,
    projectRoot: temporaryDirectory,
  });

  assert.equal(report.status, 'fail');
  assert.match(formatFindings(report), /native-worklist-production-copy-forbidden/u);
  assert.match(formatFindings(report), /native-worklist-url-inputs-forbidden/u);
  assert.match(formatFindings(report), /native-worklist-secrets-forbidden/u);
  assert.match(formatFindings(report), /native-worklist-edit-endpoint-required/u);
  assert.match(formatFindings(report), /native-worklist-generation-endpoint-forbidden/u);
  assert.match(formatFindings(report), /native-worklist-output-path-root/u);
  assert.match(formatFindings(report), /native-worklist-url-path-forbidden/u);
  assert.match(formatFindings(report), /native-worklist-shell-command-forbidden/u);
  assert.match(formatFindings(report), /native-worklist-shell-interpolation-forbidden/u);
});

test('writes native worklist gate report from the CLI', async () => {
  const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'source-pose-native-worklist-gate-'));
  const worklistPath = path.join(temporaryDirectory, 'worklist.json');
  const outputPath = path.join(temporaryDirectory, 'gate.json');
  await writeWorklistFixture({ worklistPath });

  const writeResult = await writeCompanionSourcePoseNativeWorklistGate({
    worklistPath,
    outputPath,
    projectRoot: temporaryDirectory,
  });
  const writtenReport = JSON.parse(await readFile(outputPath, 'utf8'));

  assert.equal(writeResult.status, 'pass');
  assert.equal(writeResult.outputPath, outputPath);
  assert.equal(writtenReport.status, 'pass');

  const { stdout } = await execFileAsync(process.execPath, [
    fileURLToPath(SCRIPT_PATH),
    '--worklist',
    worklistPath,
    '--out',
    path.join(temporaryDirectory, 'cli-gate.json'),
    '--project-root',
    temporaryDirectory,
  ]);
  const cliResult = JSON.parse(stdout);
  assert.equal(cliResult.status, 'pass');
  assert.equal(cliResult.findingCount, 0);
});

async function writeWorklistFixture({ worklistPath }) {
  await writeFile(worklistPath, `${JSON.stringify(createWorklistFixture(), null, 2)}\n`, 'utf8');
}

function createWorklistFixture() {
  return {
    schemaVersion: 1,
    generatedAt: '2026-07-06T00:00:00.000Z',
    status: 'ready',
    generatorModeRequirement: 'native-1024x1024-transparent-png-rgba',
    requiredEndpoint: '/v1/images/edits',
    forbiddenEndpoint: '/v1/images/generations',
    nativeTaskCount: 1,
    skippedTaskCount: 0,
    summary: {
      executorSwitchRequiredCount: 0,
      directNativeModeCount: 1,
    },
    pathPolicy: {
      projectRelativePathsOnly: true,
      urlInputsAllowed: false,
      absoluteExternalPathsAllowed: false,
      outputRoot: 'docs/superpowers/audits/source-pose-regeneration-candidates',
      reviewOutputRoot: 'docs/superpowers/audits/source-pose-imagegen-candidate-reviews',
    },
    secretsPolicy: {
      containsSecrets: false,
      apiKeysAllowedInWorklist: false,
      credentialsSource: 'execution-environment-only',
    },
    productionCopyAllowed: false,
    manifestApprovalAllowed: false,
    tasks: [
      {
        taskId: '2026-07-05-source-pose-school-q-idle-v001-idle',
        batchId: '2026-07-05-source-pose-school-q-idle-v001',
        sourceOutfitId: 'school-q',
        pose: 'idle',
        executorMode: 'native-1024x1024-transparent-png-rgba',
        switchGeneratorExecutorRequired: false,
        requiredEndpoint: '/v1/images/edits',
        forbiddenEndpoint: '/v1/images/generations',
        requestPackagePath:
          'docs/superpowers/audits/source-pose-imagegen-request-packages/2026-07-05-source-pose-school-q-idle-v001/request-package.json',
        requestJsonlPath:
          'docs/superpowers/audits/source-pose-imagegen-request-packages/2026-07-05-source-pose-school-q-idle-v001/requests.jsonl',
        outputPath: 'docs/superpowers/audits/source-pose-regeneration-candidates/school-q/q-companion-idle.png',
        sourcePoseCandidateOutputPath:
          'docs/superpowers/audits/source-pose-regeneration-candidates/school-q/q-companion-idle.png',
        reviewOutputDirectory:
          'docs/superpowers/audits/source-pose-imagegen-candidate-reviews/school-q-idle-native-transparent-v001',
        sourceImageOutputPath:
          'docs/superpowers/audits/source-pose-imagegen-candidate-reviews/school-q-idle-native-transparent-v001/source.png',
        inputImages: [
          {
            path: 'apps/web/public/live2d/study-companion/outfits/school-q/q-companion-idle.png',
            role: 'style-and-outfit-identity-reference',
            required: true,
            outfitIdentityAuthority: true,
            geometryAuthority: false,
          },
          {
            path: 'apps/web/public/live2d/study-companion/base/q-companion-base-idle.png',
            role: 'safe-neutral-opaque-geometry-authority',
            required: true,
            geometryAuthority: true,
            safeBodyReference: true,
          },
        ],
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
        transparentOutputRequired: true,
        productionWriteAllowed: false,
        productionCopyAllowed: false,
        manifestApprovalAllowed: false,
        retrySameBuiltInGeneratorAllowed: false,
        postGenerationValidation: {
          command: 'node',
          argv: [
            'node',
            '.\\scripts\\companion-wardrobe\\record-companion-source-pose-imagegen-candidate.mjs',
            '--source',
            'docs/superpowers/audits/source-pose-imagegen-candidate-reviews/school-q-idle-native-transparent-v001\\source.png',
          ],
          shellInterpolationAllowed: false,
        },
      },
    ],
    skippedTasks: [],
  };
}

function formatFindings(report) {
  return report.findings.map((finding) => `${finding.code}:${finding.taskId ?? 'root'}:${finding.detail}`).join('\n');
}
