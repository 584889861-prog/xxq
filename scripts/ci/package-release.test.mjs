import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..', '..');
const PACKAGE_RELEASE_SCRIPT = path.join(SCRIPT_DIRECTORY, 'package-release.mjs');
const SUCCESS_EXIT_CODE = 0;
const RELEASE_VERSION = '20260615-automation';

test('package-release creates a staging tree with required deploy files', async () => {
  const temporaryProjectRoot = await mkdtemp(path.join(tmpdir(), 'xqq-release-package-'));

  try {
    await createFakeBuiltProject(temporaryProjectRoot);

    const result = await runNodeScript([PACKAGE_RELEASE_SCRIPT], {
      cwd: PROJECT_ROOT,
      env: {
        ...process.env,
        XQQ_STUDY_PROJECT_ROOT: temporaryProjectRoot,
        XQQ_STUDY_RELEASE_ARCHIVE_ENABLED: 'false',
        XQQ_STUDY_RELEASE_VERSION: RELEASE_VERSION,
      },
    });

    assert.equal(result.exitCode, SUCCESS_EXIT_CODE);
    assert.match(result.stdout, /Release staging directory:/u);
    assert.equal(result.stderr, '');

    const manifestPath = path.join(
      temporaryProjectRoot,
      'deploy',
      '.release-staging',
      RELEASE_VERSION,
      'release-manifest.json',
    );
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));

    assert.equal(manifest.releaseVersion, RELEASE_VERSION);
    assert.equal(manifest.archiveEnabled, false);
    assert.deepEqual(manifest.requiredPaths.sort(), [
      'apps/server/dist',
      'apps/server/package.json',
      'apps/web/dist',
      'apps/web/package.json',
      'data/classified/ai-trainer-question-classification.json',
      'data/classified/question-classification.json',
      'data/compiled/ai-trainer-structured-explanations.json',
      'data/ai-trainer-content/reports',
      'data/raw/ai_trainer_preliminary_500_questions.json',
      'data/raw/images',
      'deploy',
      'docs/ai-trainer-answer-corrections.md',
      'package-lock.json',
      'package.json',
      'packages/shared/dist',
      'packages/shared/package.json',
    ].sort());

    assert.equal(
      await readFile(
        path.join(temporaryProjectRoot, 'deploy', '.release-staging', RELEASE_VERSION, 'apps', 'web', 'dist', 'index.html'),
        'utf8',
      ),
      '<div id="root"></div>',
    );
    assert.equal(
      await readFile(
        path.join(temporaryProjectRoot, 'deploy', '.release-staging', RELEASE_VERSION, 'deploy', 'deploy-host.sh'),
        'utf8',
      ),
      '#!/usr/bin/env bash\nset -Eeuo pipefail\n',
    );
    assert.equal(
      await readFile(
        path.join(temporaryProjectRoot, 'deploy', '.release-staging', RELEASE_VERSION, 'data', 'raw', 'images', 'ai-trainer-q001-teaching.webp'),
        'utf8',
      ),
      'reviewed-image',
    );
    await assert.rejects(
      readFile(path.join(
        temporaryProjectRoot,
        'deploy',
        '.release-staging',
        RELEASE_VERSION,
        'data',
        'raw',
        'images',
        'ai-trainer-q002-teaching.webp',
      )),
      (error) => error?.code === 'ENOENT',
    );
  } finally {
    await rm(temporaryProjectRoot, { force: true, recursive: true });
  }
});

test('package-release rejects stale web dist companion draft directories', async () => {
  const temporaryProjectRoot = await mkdtemp(path.join(tmpdir(), 'xqq-release-package-'));

  try {
    await createFakeBuiltProject(temporaryProjectRoot);
    await mkdir(
      path.join(temporaryProjectRoot, 'apps/web/dist/live2d/study-companion/layers-imagegen'),
      { recursive: true },
    );

    const result = await runNodeScript([PACKAGE_RELEASE_SCRIPT], {
      cwd: PROJECT_ROOT,
      env: {
        ...process.env,
        XQQ_STUDY_PROJECT_ROOT: temporaryProjectRoot,
        XQQ_STUDY_RELEASE_ARCHIVE_ENABLED: 'false',
        XQQ_STUDY_RELEASE_VERSION: RELEASE_VERSION,
      },
    });

    assert.notEqual(result.exitCode, SUCCESS_EXIT_CODE);
    assert.match(result.stderr, /forbidden companion dist asset directory/u);
  } finally {
    await rm(temporaryProjectRoot, { force: true, recursive: true });
  }
});

async function createFakeBuiltProject(projectRoot) {
  const directories = [
    'apps/server/dist',
    'apps/web/dist',
    'data/classified',
    'data/compiled',
    'data/ai-trainer-content/reports',
    'data/raw',
    'data/raw/images',
    'docs',
    'packages/shared/dist',
    'deploy',
  ];

  for (const directory of directories) {
    await mkdir(path.join(projectRoot, directory), { recursive: true });
  }

  await writeFile(path.join(projectRoot, 'package.json'), '{"name":"xqq-study"}\n');
  await writeFile(path.join(projectRoot, 'package-lock.json'), '{"lockfileVersion":3}\n');
  await writeFile(path.join(projectRoot, 'apps/server/package.json'), '{"name":"@xqq-study/server"}\n');
  await writeFile(path.join(projectRoot, 'apps/server/dist/index.js'), 'console.log("server");\n');
  await writeFile(path.join(projectRoot, 'apps/web/package.json'), '{"name":"@xqq-study/web"}\n');
  await writeFile(path.join(projectRoot, 'apps/web/dist/index.html'), '<div id="root"></div>');
  await writeFile(path.join(projectRoot, 'data/classified/ai-trainer-question-classification.json'), '[]\n');
  await writeFile(path.join(projectRoot, 'data/classified/question-classification.json'), '{}\n');
  await writeFile(path.join(projectRoot, 'data/compiled/ai-trainer-structured-explanations.json'), '{}\n');
  await writeFile(
    path.join(projectRoot, 'data/ai-trainer-content/reports/compiled-manifest.json'),
    `${JSON.stringify({
      teachingImages: [{
        questionNumber: 1,
        relativePath: 'data/raw/images/ai-trainer-q001-teaching.webp',
        publicPath: '/question-images/ai-trainer-q001-teaching.webp',
      }],
    })}\n`,
  );
  await writeFile(path.join(projectRoot, 'data/raw/ai_trainer_preliminary_500_questions.json'), '{}\n');
  await writeFile(path.join(projectRoot, 'data/raw/images/ai-trainer-q001-teaching.webp'), 'reviewed-image');
  await writeFile(path.join(projectRoot, 'data/raw/images/ai-trainer-q002-teaching.webp'), 'unreviewed-image');
  await writeFile(path.join(projectRoot, 'docs/ai-trainer-answer-corrections.md'), '# corrections\n');
  await writeFile(path.join(projectRoot, 'packages/shared/package.json'), '{"name":"@xqq-study/shared"}\n');
  await writeFile(path.join(projectRoot, 'packages/shared/dist/index.js'), 'export {};\n');
  await writeFile(path.join(projectRoot, 'deploy/deploy-host.sh'), '#!/usr/bin/env bash\r\nset -Eeuo pipefail\r\n');
}

function runNodeScript(scriptArguments, options) {
  return new Promise((resolve, reject) => {
    const childProcess = spawn(process.execPath, scriptArguments, {
      ...options,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';

    childProcess.stdout.on('data', (chunk) => {
      stdout += chunk;
    });

    childProcess.stderr.on('data', (chunk) => {
      stderr += chunk;
    });

    childProcess.on('error', reject);
    childProcess.on('close', (exitCode) => {
      resolve({ exitCode, stdout, stderr });
    });
  });
}
