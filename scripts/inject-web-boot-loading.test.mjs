import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..');
const INJECT_BOOT_LOADING_SCRIPT = path.join(SCRIPT_DIRECTORY, 'inject-web-boot-loading.mjs');
const SUCCESS_EXIT_CODE = 0;

test('inject-web-boot-loading keeps a single boot placeholder with progress', async () => {
  const temporaryProjectRoot = await mkdtemp(path.join(tmpdir(), 'xqq-boot-loading-'));

  try {
    await mkdir(path.join(temporaryProjectRoot, 'apps/web/dist'), { recursive: true });
    await writeFile(
      path.join(temporaryProjectRoot, 'apps/web/dist/index.html'),
      '<!doctype html><html><body><div id="root"></div><script src="/umi.js"></script></body></html>',
    );

    const result = await runNodeScript([INJECT_BOOT_LOADING_SCRIPT], { cwd: temporaryProjectRoot });

    assert.equal(result.exitCode, SUCCESS_EXIT_CODE);
    assert.equal(result.stderr, '');

    const injectedHtml = await readFile(path.join(temporaryProjectRoot, 'apps/web/dist/index.html'), 'utf8');
    assert.equal(injectedHtml.match(/class="appBootLoading"/gu)?.length, 1);
    assert.match(injectedHtml, /aria-valuenow="12"/u);
    assert.match(injectedHtml, /class="appBootLoadingProgress">12%<\/div>/u);
    assert.match(injectedHtml, /class="appBootLoadingMark">AI<\/div>/u);
    assert.match(injectedHtml, /class="appBootLoadingText">正在加载人工智能题库<\/div>/u);
    assert.doesNotMatch(injectedHtml, /HCIP/u);
  } finally {
    await rm(temporaryProjectRoot, { force: true, recursive: true });
  }
});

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
