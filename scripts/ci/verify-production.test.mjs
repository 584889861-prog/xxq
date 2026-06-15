import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..', '..');
const VERIFY_PRODUCTION_SCRIPT = path.join(SCRIPT_DIRECTORY, 'verify-production.mjs');
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;

test('verify-production passes when app shell and public config are safe', async () => {
  await withProductionServer({
    publicConfig: {
      ai: {
        enableExplain: true,
      },
      app: {
        name: 'xqq-study',
      },
    },
  }, async (baseUrl) => {
    const result = await runNodeScript([VERIFY_PRODUCTION_SCRIPT], {
      cwd: PROJECT_ROOT,
      env: {
        ...process.env,
        XQQ_STUDY_PRODUCTION_BASE_URL: baseUrl,
        XQQ_STUDY_VERIFY_VERSION: '20260615-automation',
      },
    });

    assert.equal(result.exitCode, SUCCESS_EXIT_CODE);
    assert.match(result.stdout, /Production verification passed/u);
    assert.equal(result.stderr, '');
  });
});

test('verify-production fails when public config exposes sensitive AI fields', async () => {
  await withProductionServer({
    publicConfig: {
      ai: {
        model: 'gpt-5.5',
        openaiBaseUrl: 'https://internal.example.test',
      },
    },
  }, async (baseUrl) => {
    const result = await runNodeScript([VERIFY_PRODUCTION_SCRIPT], {
      cwd: PROJECT_ROOT,
      env: {
        ...process.env,
        XQQ_STUDY_PRODUCTION_BASE_URL: baseUrl,
      },
    });

    assert.equal(result.exitCode, FAILURE_EXIT_CODE);
    assert.match(result.stderr, /public config exposes sensitive keys/u);
  });
});

async function withProductionServer(options, callback) {
  const server = createServer((request, response) => {
    const requestUrl = new URL(request.url, 'http://127.0.0.1');

    if (requestUrl.pathname === '/api/config') {
      writeJson(response, options.publicConfig);
      return;
    }

    if (requestUrl.pathname === '/version.json') {
      writeJson(response, {
        version: 'build.1',
        appVersion: '0.1.1',
        buildNumber: '1',
      });
      return;
    }

    if (requestUrl.pathname === '/question-images/sample.jpg') {
      response.writeHead(200, { 'content-type': 'image/jpeg' });
      response.end('sample');
      return;
    }

    response.writeHead(200, {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-cache, no-store, must-revalidate',
    });
    response.end('<!doctype html><html><head><script src="/umi.123abc.js"></script><link href="/umi.123abc.css" rel="stylesheet"></head><body><div id="root"></div></body></html>');
  });

  server.listen(0, '127.0.0.1');
  await once(server, 'listening');

  try {
    const { port } = server.address();
    await callback(`http://127.0.0.1:${port}`);
  } finally {
    server.close();
    await once(server, 'close');
  }
}

function writeJson(response, value) {
  response.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
  response.end(`${JSON.stringify(value)}\n`);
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
