import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..');
const RUN_WITH_LOG_SCRIPT = path.join(SCRIPT_DIRECTORY, 'run-with-log.mjs');
const SUCCESS_EXIT_CODE = 0;

test('run-with-log can launch npm shims and write stdout logs', async () => {
  const logDirectory = await mkdtemp(path.join(tmpdir(), 'xqq-run-with-log-'));

  try {
    const result = await runNodeScript([
      RUN_WITH_LOG_SCRIPT,
      'npm-smoke',
      'npm',
      '--version',
    ], {
      cwd: PROJECT_ROOT,
      env: {
        ...process.env,
        LOG_DIR: logDirectory,
      },
    });

    assert.equal(result.exitCode, SUCCESS_EXIT_CODE);
    assert.match(result.stdout, /^\d+\.\d+\.\d+/);
    assert.equal(result.stderr, '');

    const stdoutLog = await readFile(path.join(logDirectory, 'npm-smoke.out.log'), 'utf8');
    const stderrLog = await readFile(path.join(logDirectory, 'npm-smoke.err.log'), 'utf8');
    assert.equal(stdoutLog, result.stdout);
    assert.equal(stderrLog, '');
  } finally {
    await rm(logDirectory, { force: true, recursive: true });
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
