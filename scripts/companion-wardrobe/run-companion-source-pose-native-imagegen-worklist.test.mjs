import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

import {
  createNativeSourcePoseImageEditRequest,
  runCompanionSourcePoseNativeImagegenWorklist,
} from './run-companion-source-pose-native-imagegen-worklist.mjs';

const execFileAsync = promisify(execFile);
const SCRIPT_PATH = new URL('./run-companion-source-pose-native-imagegen-worklist.mjs', import.meta.url);
const MINIMAL_PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lp9S4wAAAABJRU5ErkJggg==',
  'base64',
);

test('builds a native transparent image edit request from local task images', async () => {
  const temporaryDirectory = await createNativeFixtureDirectory();
  const worklist = createWorklistFixture();
  await writeFixtureImages({ projectRoot: temporaryDirectory, worklist });

  const request = await createNativeSourcePoseImageEditRequest({
    task: worklist.tasks[0],
    projectRoot: temporaryDirectory,
    model: 'gpt-image-1.5',
  });

  assert.equal(request.endpoint, '/v1/images/edits');
  assert.equal(request.body.model, 'gpt-image-1.5');
  assert.equal(request.body.background, 'transparent');
  assert.equal(request.body.output_format, 'png');
  assert.equal(request.body.size, '1024x1024');
  assert.equal(request.body.input_fidelity, 'high');
  assert.equal(request.body.images.length, 2);
  assert.match(request.body.images[0].image_url, /^data:image\/png;base64,/u);
  assert.match(request.body.images[1].image_url, /^data:image\/png;base64,/u);
  assert.match(request.body.prompt, /full outfit source pose regeneration task/u);
  assert.match(request.body.prompt, /Avoid:/u);
  assert.match(request.body.prompt, /no crop, no resize/u);
});

test('refuses live execution without an API key, but allows dry run planning', async () => {
  const temporaryDirectory = await createNativeFixtureDirectory();
  const worklistPath = path.join(temporaryDirectory, 'worklist.json');
  const worklist = createWorklistFixture();
  await writeFixtureImages({ projectRoot: temporaryDirectory, worklist });
  await writeFile(worklistPath, `${JSON.stringify(worklist, null, 2)}\n`, 'utf8');

  const dryRunResult = await runCompanionSourcePoseNativeImagegenWorklist({
    worklistPath,
    projectRoot: temporaryDirectory,
    dryRun: true,
  });

  assert.equal(dryRunResult.status, 'dry-run');
  assert.equal(dryRunResult.taskResults[0].status, 'planned');
  assert.equal(dryRunResult.taskResults[0].apiKeyPresent, false);

  await assert.rejects(
    () => runCompanionSourcePoseNativeImagegenWorklist({
      worklistPath,
      projectRoot: temporaryDirectory,
      env: {},
    }),
    /OPENAI_API_KEY is required/u,
  );
});

test('saves generated source image and runs post-generation validation without leaking credentials', async () => {
  const temporaryDirectory = await createNativeFixtureDirectory();
  const worklistPath = path.join(temporaryDirectory, 'worklist.json');
  const outputPath = path.join(temporaryDirectory, 'execution.json');
  const worklist = createWorklistFixture();
  await writeFixtureImages({ projectRoot: temporaryDirectory, worklist });
  await writeFile(worklistPath, `${JSON.stringify(worklist, null, 2)}\n`, 'utf8');

  const validationCalls = [];
  const fetchCalls = [];
  const result = await runCompanionSourcePoseNativeImagegenWorklist({
    worklistPath,
    outputPath,
    projectRoot: temporaryDirectory,
    env: { OPENAI_API_KEY: 'sk-test-secret' },
    fetchImpl: async (url, options) => {
      fetchCalls.push({ url, options });
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            created: 1,
            background: 'transparent',
            data: [{ b64_json: MINIMAL_PNG_BYTES.toString('base64') }],
          };
        },
      };
    },
    runValidationCommand: async ({ command, argv, cwd }) => {
      validationCalls.push({ command, argv, cwd });
      return { stdout: '{"status":"failed-hard-gate"}', stderr: '', exitCode: 1 };
    },
  });

  const writtenReport = await readFile(outputPath, 'utf8');
  const writtenSourceImage = await readFile(path.join(
    temporaryDirectory,
    'docs/superpowers/audits/source-pose-imagegen-candidate-reviews/school-q-idle-native-transparent-v001/source.png',
  ));

  assert.equal(result.status, 'completed-with-validation-failures');
  assert.equal(result.taskResults[0].status, 'validation-failed');
  assert.deepEqual(writtenSourceImage, MINIMAL_PNG_BYTES);
  assert.equal(fetchCalls.length, 1);
  assert.equal(fetchCalls[0].url, 'https://api.openai.com/v1/images/edits');
  assert.equal(fetchCalls[0].options.headers.Authorization, 'Bearer sk-test-secret');
  assert.equal(validationCalls.length, 1);
  assert.equal(validationCalls[0].command, process.execPath);
  assert.equal(validationCalls[0].argv[0].endsWith('record-companion-source-pose-imagegen-candidate.mjs'), true);
  assert.equal(writtenReport.includes('sk-test-secret'), false);
});

test('uses project AI OpenAI environment names for source-pose native image edit requests', async () => {
  const temporaryDirectory = await createNativeFixtureDirectory();
  const worklistPath = path.join(temporaryDirectory, 'worklist.json');
  const worklist = createWorklistFixture();
  await writeFixtureImages({ projectRoot: temporaryDirectory, worklist });
  await writeFile(worklistPath, `${JSON.stringify(worklist, null, 2)}\n`, 'utf8');

  const fetchCalls = [];
  await runCompanionSourcePoseNativeImagegenWorklist({
    worklistPath,
    projectRoot: temporaryDirectory,
    env: {
      AI_OPENAI_API_KEY: 'sk-project-secret',
      AI_OPENAI_BASE_URL: 'https://image-proxy.example.test/openai',
    },
    fetchImpl: async (url, options) => {
      fetchCalls.push({ url, options });
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            data: [{ b64_json: MINIMAL_PNG_BYTES.toString('base64') }],
          };
        },
      };
    },
    runValidationCommand: async () => ({ stdout: '{"status":"pass"}', stderr: '', exitCode: 0 }),
  });

  assert.equal(fetchCalls.length, 1);
  assert.equal(fetchCalls[0].url, 'https://image-proxy.example.test/openai/v1/images/edits');
  assert.equal(fetchCalls[0].options.headers.Authorization, 'Bearer sk-project-secret');
});

test('does not duplicate v1 when source-pose project AI base URL already points at a v1 root', async () => {
  const temporaryDirectory = await createNativeFixtureDirectory();
  const worklistPath = path.join(temporaryDirectory, 'worklist.json');
  const worklist = createWorklistFixture();
  await writeFixtureImages({ projectRoot: temporaryDirectory, worklist });
  await writeFile(worklistPath, `${JSON.stringify(worklist, null, 2)}\n`, 'utf8');

  const fetchCalls = [];
  await runCompanionSourcePoseNativeImagegenWorklist({
    worklistPath,
    projectRoot: temporaryDirectory,
    env: {
      AI_OPENAI_API_KEY: 'sk-project-secret',
      AI_OPENAI_BASE_URL: 'https://image-proxy.example.test/openai/v1',
    },
    fetchImpl: async (url, options) => {
      fetchCalls.push({ url, options });
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            data: [{ b64_json: MINIMAL_PNG_BYTES.toString('base64') }],
          };
        },
      };
    },
    runValidationCommand: async () => ({ stdout: '{"status":"pass"}', stderr: '', exitCode: 0 }),
  });

  assert.equal(fetchCalls.length, 1);
  assert.equal(fetchCalls[0].url, 'https://image-proxy.example.test/openai/v1/images/edits');
});

test('rejects unsafe source-pose image API base URLs before sending the API key', async () => {
  const temporaryDirectory = await createNativeFixtureDirectory();
  const worklistPath = path.join(temporaryDirectory, 'worklist.json');
  const worklist = createWorklistFixture();
  await writeFixtureImages({ projectRoot: temporaryDirectory, worklist });
  await writeFile(worklistPath, `${JSON.stringify(worklist, null, 2)}\n`, 'utf8');

  await assert.rejects(
    () => runCompanionSourcePoseNativeImagegenWorklist({
      worklistPath,
      projectRoot: temporaryDirectory,
      env: { AI_OPENAI_API_KEY: 'sk-project-secret' },
      baseUrl: 'http://evil.example.test',
    }),
    /baseUrl must use https and must not include credentials/u,
  );
});

test('redacts secret-like tokens from failed source-pose image API responses', async () => {
  const temporaryDirectory = await createNativeFixtureDirectory();
  const worklistPath = path.join(temporaryDirectory, 'worklist.json');
  const outputPath = path.join(temporaryDirectory, 'failed-execution.json');
  const worklist = createWorklistFixture();
  await writeFixtureImages({ projectRoot: temporaryDirectory, worklist });
  await writeFile(worklistPath, `${JSON.stringify(worklist, null, 2)}\n`, 'utf8');

  const result = await runCompanionSourcePoseNativeImagegenWorklist({
    worklistPath,
    outputPath,
    projectRoot: temporaryDirectory,
    env: { AI_OPENAI_API_KEY: 'sk-project-secret' },
    fetchImpl: async () => ({
      ok: false,
      status: 500,
      async text() {
        return 'upstream echoed sk-project-secret';
      },
    }),
  });
  const writtenReport = await readFile(outputPath, 'utf8');

  assert.equal(result.status, 'failed');
  assert.equal(result.taskResults[0].detail.includes('sk-project-secret'), false);
  assert.equal(writtenReport.includes('sk-project-secret'), false);
  assert.match(result.taskResults[0].detail, /\[REDACTED_OPENAI_API_KEY\]/u);
});

test('writes a dry-run execution report from the CLI', async () => {
  const temporaryDirectory = await createNativeFixtureDirectory();
  const worklistPath = path.join(temporaryDirectory, 'worklist.json');
  const outputPath = path.join(temporaryDirectory, 'cli-execution.json');
  const worklist = createWorklistFixture();
  await writeFixtureImages({ projectRoot: temporaryDirectory, worklist });
  await writeFile(worklistPath, `${JSON.stringify(worklist, null, 2)}\n`, 'utf8');

  const { stdout } = await execFileAsync(process.execPath, [
    fileURLToPath(SCRIPT_PATH),
    '--worklist',
    worklistPath,
    '--out',
    outputPath,
    '--project-root',
    temporaryDirectory,
    '--dry-run',
  ]);
  const cliResult = JSON.parse(stdout);

  assert.equal(cliResult.status, 'dry-run');
  assert.equal(cliResult.outputPath, outputPath);
  assert.equal(JSON.parse(await readFile(outputPath, 'utf8')).status, 'dry-run');
});

test('loads project .env.local for source-pose CLI dry-run planning without printing secrets', async () => {
  const temporaryDirectory = await createNativeFixtureDirectory();
  const worklistPath = path.join(temporaryDirectory, 'worklist.json');
  const outputPath = path.join(temporaryDirectory, 'cli-env-execution.json');
  const worklist = createWorklistFixture();
  await writeFixtureImages({ projectRoot: temporaryDirectory, worklist });
  await writeFile(worklistPath, `${JSON.stringify(worklist, null, 2)}\n`, 'utf8');
  await writeFile(path.join(temporaryDirectory, '.env.local'), [
    'AI_OPENAI_API_KEY=sk-project-env-secret',
    'AI_OPENAI_BASE_URL=https://image-proxy.example.test/openai',
    '',
  ].join('\n'), 'utf8');

  const { stdout } = await execFileAsync(process.execPath, [
    fileURLToPath(SCRIPT_PATH),
    '--worklist',
    worklistPath,
    '--out',
    outputPath,
    '--project-root',
    temporaryDirectory,
    '--dry-run',
  ], {
    env: createCliTestEnv(),
  });
  const writtenReport = JSON.parse(await readFile(outputPath, 'utf8'));

  assert.equal(JSON.parse(stdout).status, 'dry-run');
  assert.equal(writtenReport.taskResults[0].apiKeyPresent, true);
  assert.equal(stdout.includes('sk-project-env-secret'), false);
});

async function createNativeFixtureDirectory() {
  return mkdtemp(path.join(tmpdir(), 'source-pose-native-runner-'));
}

async function writeFixtureImages({ projectRoot, worklist }) {
  const imagePaths = worklist.tasks[0].inputImages.map((inputImage) => inputImage.path);
  for (const imagePath of imagePaths) {
    const resolvedPath = path.join(projectRoot, imagePath);
    await mkdir(path.dirname(resolvedPath), { recursive: true });
    await writeFile(resolvedPath, MINIMAL_PNG_BYTES);
  }
}

function createCliTestEnv() {
  return {
    PATH: process.env.PATH ?? '',
    SystemRoot: process.env.SystemRoot ?? '',
    COMSPEC: process.env.COMSPEC ?? '',
    TEMP: process.env.TEMP ?? '',
    TMP: process.env.TMP ?? '',
  };
}

function createWorklistFixture() {
  return {
    schemaVersion: 1,
    status: 'ready',
    generatorModeRequirement: 'native-1024x1024-transparent-png-rgba',
    requiredEndpoint: '/v1/images/edits',
    forbiddenEndpoint: '/v1/images/generations',
    productionCopyAllowed: false,
    manifestApprovalAllowed: false,
    tasks: [
      {
        taskId: '2026-07-05-source-pose-school-q-idle-v001-idle',
        sourceOutfitId: 'school-q',
        pose: 'idle',
        executorMode: 'native-1024x1024-transparent-png-rgba',
        requiredEndpoint: '/v1/images/edits',
        forbiddenEndpoint: '/v1/images/generations',
        requestPackagePath:
          'docs/superpowers/audits/source-pose-imagegen-request-packages/2026-07-05-source-pose-school-q-idle-v001/request-package.json',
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
          },
          {
            path: 'apps/web/public/live2d/study-companion/base/q-companion-base-idle.png',
            role: 'safe-neutral-opaque-geometry-authority',
          },
        ],
        positivePrompt: 'full outfit source pose regeneration task.',
        negativePrompt: 'no crop, no resize',
        outputHardSpec: {
          width: 1024,
          height: 1024,
          pngMode: 'RGBA',
          background: 'transparent',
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
            '--request-package',
            'docs\\superpowers\\audits\\source-pose-imagegen-request-packages\\2026-07-05-source-pose-school-q-idle-v001\\request-package.json',
            '--out-dir',
            'docs\\superpowers\\audits\\source-pose-imagegen-candidate-reviews\\school-q-idle-native-transparent-v001',
            '--summary',
            'docs\\superpowers\\audits\\source-pose-imagegen-candidate-summary.json',
          ],
          shellInterpolationAllowed: false,
        },
      },
    ],
  };
}
