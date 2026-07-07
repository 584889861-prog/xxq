import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import {
  createNativeCleanBaseImageEditRequest,
  runCompanionCleanBaseNativeImagegenWorklist,
} from './run-companion-clean-base-native-imagegen-worklist.mjs';

const execFileAsync = promisify(execFile);
const SCRIPT_PATH = new URL('./run-companion-clean-base-native-imagegen-worklist.mjs', import.meta.url);
const MINIMAL_PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lp9S4wAAAABJRU5ErkJggg==',
  'base64',
);

test('builds a multipart native clean-base image edit request with image and mask files', async () => {
  const temporaryDirectory = await createTemporaryDirectory();
  const worklist = createWorklistFixture();
  await writeFixtureImages({ projectRoot: temporaryDirectory, worklist });

  const request = await createNativeCleanBaseImageEditRequest({
    projectRoot: temporaryDirectory,
    task: worklist.tasks[0],
    model: 'gpt-image-1.5',
  });

  assert.equal(request.endpoint, '/v1/images/edits');
  assert.equal(request.body.get('model'), 'gpt-image-1.5');
  assert.equal(request.body.get('prompt').includes('remove only the red side bow'), true);
  assert.equal(request.body.get('background'), 'transparent');
  assert.equal(request.body.get('output_format'), 'png');
  assert.equal(request.body.get('size'), '1024x1024');
  assert.equal(request.body.get('quality'), 'high');
  assert.equal(request.body.get('input_fidelity'), 'high');
  assert.equal(request.body.get('n'), '1');
  assert.equal(typeof request.body.get('image').arrayBuffer, 'function');
  assert.equal(typeof request.body.get('mask').arrayBuffer, 'function');
});

test('allows dry-run planning and refuses live execution without an API key', async () => {
  const temporaryDirectory = await createTemporaryDirectory();
  const worklistPath = path.join(temporaryDirectory, 'worklist.json');
  const worklist = createWorklistFixture();
  await writeFixtureImages({ projectRoot: temporaryDirectory, worklist });
  await writeFile(worklistPath, `${JSON.stringify(worklist, null, 2)}\n`, 'utf8');

  const dryRunResult = await runCompanionCleanBaseNativeImagegenWorklist({
    worklistPath,
    projectRoot: temporaryDirectory,
    dryRun: true,
  });

  assert.equal(dryRunResult.status, 'dry-run');
  assert.equal(dryRunResult.taskResults[0].status, 'planned');
  assert.equal(dryRunResult.taskResults[0].apiKeyPresent, false);

  await assert.rejects(
    () => runCompanionCleanBaseNativeImagegenWorklist({
      worklistPath,
      projectRoot: temporaryDirectory,
      env: {},
    }),
    /OPENAI_API_KEY is required/u,
  );
});

test('rejects candidate outputs outside the clean-base audit candidate root', async () => {
  const temporaryDirectory = await createTemporaryDirectory();
  const worklistPath = path.join(temporaryDirectory, 'worklist.json');
  const worklist = createWorklistFixture();
  worklist.tasks[0].candidateOutputPath =
    'apps/web/public/live2d/study-companion/base/q-companion-base-idle.png';
  await writeFixtureImages({ projectRoot: temporaryDirectory, worklist });
  await writeFile(worklistPath, `${JSON.stringify(worklist, null, 2)}\n`, 'utf8');

  await assert.rejects(
    () => runCompanionCleanBaseNativeImagegenWorklist({
      worklistPath,
      projectRoot: temporaryDirectory,
      dryRun: true,
    }),
    /candidateOutputPath must stay under docs\/superpowers\/audits\/clean-base-edit-candidates/u,
  );
});

test('rejects unsafe post-generation validation argv instead of executing arbitrary node code', async () => {
  const temporaryDirectory = await createTemporaryDirectory();
  const worklistPath = path.join(temporaryDirectory, 'worklist.json');
  const worklist = createWorklistFixture();
  worklist.tasks[0].postGenerationValidation.argv = ['node', '-e', 'console.log(process.env.OPENAI_API_KEY)'];
  await writeFixtureImages({ projectRoot: temporaryDirectory, worklist });
  await writeFile(worklistPath, `${JSON.stringify(worklist, null, 2)}\n`, 'utf8');

  await assert.rejects(
    () => runCompanionCleanBaseNativeImagegenWorklist({
      worklistPath,
      projectRoot: temporaryDirectory,
      dryRun: true,
    }),
    /postGenerationValidation script must be .\\scripts\\companion-wardrobe\\validate-companion-clean-base-edit-candidates.mjs/u,
  );
});

test('rejects unsafe image API base URLs before sending the API key', async () => {
  const temporaryDirectory = await createTemporaryDirectory();
  const worklistPath = path.join(temporaryDirectory, 'worklist.json');
  const worklist = createWorklistFixture();
  await writeFixtureImages({ projectRoot: temporaryDirectory, worklist });
  await writeFile(worklistPath, `${JSON.stringify(worklist, null, 2)}\n`, 'utf8');

  await assert.rejects(
    () => runCompanionCleanBaseNativeImagegenWorklist({
      worklistPath,
      projectRoot: temporaryDirectory,
      env: { OPENAI_API_KEY: 'sk-test-secret' },
      baseUrl: 'http://evil.example.test',
    }),
    /baseUrl must use https and must not include credentials/u,
  );
});

test('redacts secret-like tokens from failed image API responses', async () => {
  const temporaryDirectory = await createTemporaryDirectory();
  const worklistPath = path.join(temporaryDirectory, 'worklist.json');
  const outputPath = path.join(temporaryDirectory, 'failed-execution.json');
  const worklist = createWorklistFixture();
  await writeFixtureImages({ projectRoot: temporaryDirectory, worklist });
  await writeFile(worklistPath, `${JSON.stringify(worklist, null, 2)}\n`, 'utf8');

  const result = await runCompanionCleanBaseNativeImagegenWorklist({
    worklistPath,
    outputPath,
    projectRoot: temporaryDirectory,
    env: { OPENAI_API_KEY: 'sk-test-secret' },
    fetchImpl: async () => ({
      ok: false,
      status: 500,
      async text() {
        return 'upstream echoed sk-test-secret';
      },
    }),
  });
  const writtenReport = await readFile(outputPath, 'utf8');

  assert.equal(result.status, 'failed');
  assert.equal(result.taskResults[0].detail.includes('sk-test-secret'), false);
  assert.equal(writtenReport.includes('sk-test-secret'), false);
  assert.match(result.taskResults[0].detail, /\[REDACTED_OPENAI_API_KEY\]/u);
});

test('uses project AI OpenAI environment names for native image edit requests', async () => {
  const temporaryDirectory = await createTemporaryDirectory();
  const worklistPath = path.join(temporaryDirectory, 'worklist.json');
  const worklist = createWorklistFixture();
  await writeFixtureImages({ projectRoot: temporaryDirectory, worklist });
  await writeFile(worklistPath, `${JSON.stringify(worklist, null, 2)}\n`, 'utf8');

  const fetchCalls = [];
  await runCompanionCleanBaseNativeImagegenWorklist({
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

test('does not duplicate v1 when project AI OpenAI base URL already points at a v1 root', async () => {
  const temporaryDirectory = await createTemporaryDirectory();
  const worklistPath = path.join(temporaryDirectory, 'worklist.json');
  const worklist = createWorklistFixture();
  await writeFixtureImages({ projectRoot: temporaryDirectory, worklist });
  await writeFile(worklistPath, `${JSON.stringify(worklist, null, 2)}\n`, 'utf8');

  const fetchCalls = [];
  await runCompanionCleanBaseNativeImagegenWorklist({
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

test('saves native clean-base candidate and runs post-generation validation without leaking credentials', async () => {
  const temporaryDirectory = await createTemporaryDirectory();
  const worklistPath = path.join(temporaryDirectory, 'worklist.json');
  const outputPath = path.join(temporaryDirectory, 'execution.json');
  const worklist = createWorklistFixture();
  await writeFixtureImages({ projectRoot: temporaryDirectory, worklist });
  await writeFile(worklistPath, `${JSON.stringify(worklist, null, 2)}\n`, 'utf8');

  const fetchCalls = [];
  const validationCalls = [];
  const result = await runCompanionCleanBaseNativeImagegenWorklist({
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
            data: [{ b64_json: MINIMAL_PNG_BYTES.toString('base64') }],
          };
        },
      };
    },
    runValidationCommand: async ({ command, argv, cwd, env }) => {
      validationCalls.push({ command, argv, cwd, env });
      return { stdout: '{"status":"pass"}', stderr: '', exitCode: 0 };
    },
  });

  const writtenCandidate = await readFile(path.join(
    temporaryDirectory,
    'docs/superpowers/audits/clean-base-edit-candidates/red-side-bow-removal-v001/q-companion-base-idle.png',
  ));
  const writtenReport = await readFile(outputPath, 'utf8');

  assert.equal(result.status, 'completed');
  assert.equal(result.taskResults[0].status, 'validated');
  assert.deepEqual(writtenCandidate, MINIMAL_PNG_BYTES);
  assert.equal(fetchCalls.length, 1);
  assert.equal(fetchCalls[0].url, 'https://api.openai.com/v1/images/edits');
  assert.equal(fetchCalls[0].options.headers.Authorization, 'Bearer sk-test-secret');
  assert.equal(fetchCalls[0].options.headers['Content-Type'], undefined);
  assert.equal(validationCalls.length, 1);
  assert.equal(validationCalls[0].command, process.execPath);
  assert.equal(validationCalls[0].argv[0].endsWith('validate-companion-clean-base-edit-candidates.mjs'), true);
  assert.equal(validationCalls[0].env.OPENAI_API_KEY, undefined);
  assert.equal(writtenReport.includes('sk-test-secret'), false);
});

test('writes a clean-base native dry-run execution report from the CLI', async () => {
  const temporaryDirectory = await createTemporaryDirectory();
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

test('loads project .env.local for CLI dry-run planning without printing secrets', async () => {
  const temporaryDirectory = await createTemporaryDirectory();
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

async function createTemporaryDirectory() {
  return mkdtemp(path.join(tmpdir(), 'clean-base-native-runner-'));
}

async function writeFixtureImages({ projectRoot, worklist }) {
  const task = worklist.tasks[0];
  for (const imagePath of [task.inputImagePath, task.maskImagePath]) {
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
    generatorModeRequirement: 'native-image-edit-clean-base-red-side-bow-removal',
    requiredEndpoint: '/v1/images/edits',
    forbiddenEndpoint: '/v1/images/generations',
    productionCopyAllowed: false,
    manifestApprovalAllowed: false,
    tasks: [
      {
        taskId: '2026-07-06-clean-base-red-side-bow-removal-v001-idle',
        pose: 'idle',
        executorMode: 'native-image-edit-clean-base-red-side-bow-removal',
        requiredEndpoint: '/v1/images/edits',
        forbiddenEndpoint: '/v1/images/generations',
        inputImagePath: 'apps/web/public/live2d/study-companion/base/q-companion-base-idle.png',
        maskImagePath:
          'docs/superpowers/audits/clean-base-edit-request-packages/2026-07-06-clean-base-red-side-bow-removal-v001/masks/q-companion-base-idle-red-side-bow-mask.png',
        candidateOutputPath:
          'docs/superpowers/audits/clean-base-edit-candidates/red-side-bow-removal-v001/q-companion-base-idle.png',
        outputPath:
          'docs/superpowers/audits/clean-base-edit-candidates/red-side-bow-removal-v001/q-companion-base-idle.png',
        positivePrompt: 'remove only the red side bow with masked edit only.',
        negativePrompt: 'red bow, changed face',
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
            '.\\scripts\\companion-wardrobe\\validate-companion-clean-base-edit-candidates.mjs',
            '--poses',
            'idle',
            '--candidate-pattern',
            'docs\\superpowers\\audits\\clean-base-edit-candidates\\red-side-bow-removal-v001\\q-companion-base-{pose}.png',
            '--mask-pattern',
            'docs\\superpowers\\audits\\clean-base-edit-request-packages\\2026-07-06-clean-base-red-side-bow-removal-v001\\masks\\q-companion-base-{pose}-red-side-bow-mask.png',
            '--out',
            'docs\\superpowers\\audits\\companion-clean-base-edit-candidate-gate-current.json',
          ],
          shellInterpolationAllowed: false,
        },
      },
    ],
  };
}
