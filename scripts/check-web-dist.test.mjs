import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const CHECK_WEB_DIST_SCRIPT = path.join(SCRIPT_DIRECTORY, 'check-web-dist.mjs');
const SUCCESS_EXIT_CODE = 0;

test('check-web-dist rejects companion draft directories in production dist', async () => {
  const temporaryProjectRoot = await mkdtemp(path.join(tmpdir(), 'web-dist-check-'));
  await createValidDistFixture(temporaryProjectRoot);
  await mkdir(
    path.join(temporaryProjectRoot, 'apps/web/dist/live2d/study-companion/layers-imagegen'),
    { recursive: true },
  );

  const result = await runNodeScript([CHECK_WEB_DIST_SCRIPT], {
    cwd: temporaryProjectRoot,
  });

  assert.notEqual(result.exitCode, SUCCESS_EXIT_CODE);
  assert.match(result.stderr, /forbidden companion dist asset directory/u);
});

test('check-web-dist accepts production companion runtime directories', async () => {
  const temporaryProjectRoot = await mkdtemp(path.join(tmpdir(), 'web-dist-check-'));
  await createValidDistFixture(temporaryProjectRoot);

  const result = await runNodeScript([CHECK_WEB_DIST_SCRIPT], {
    cwd: temporaryProjectRoot,
  });

  assert.equal(result.exitCode, SUCCESS_EXIT_CODE);
  assert.match(result.stdout, /Web dist stylesheet check passed/u);
});

async function createValidDistFixture(projectRoot) {
  const distDirectory = path.join(projectRoot, 'apps/web/dist');
  const companionDirectory = path.join(distDirectory, 'live2d/study-companion');
  await mkdir(distDirectory, { recursive: true });
  await mkdir(path.join(companionDirectory, 'base'), { recursive: true });
  await mkdir(path.join(companionDirectory, 'outfits'), { recursive: true });
  await mkdir(path.join(companionDirectory, 'layers-production'), { recursive: true });
  await mkdir(path.join(companionDirectory, 'masks'), { recursive: true });
  await writeFile(
    path.join(distDirectory, 'index.html'),
    '<html><head><link rel="stylesheet" href="/umi.css"></head><body></body></html>',
    'utf8',
  );
  await writeFile(
    path.join(distDirectory, 'umi.css'),
    '.loginShell{}\n.desktopLoginPage{}\n.proAppShell{}\n',
    'utf8',
  );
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
