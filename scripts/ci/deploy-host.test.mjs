import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..', '..');
const DEPLOY_HOST_SCRIPT_PATH = path.join(PROJECT_ROOT, 'deploy', 'deploy-host.sh');
const FORBIDDEN_COMPANION_DIST_DIRECTORIES = [
  'layers-imagegen',
  'layers-canonical',
  'layers',
  'layers-photoshop',
  'docs',
  'audits',
];

test('deploy-host prunes stale companion draft directories after publishing web dist', async () => {
  const deployHostScript = await readFile(DEPLOY_HOST_SCRIPT_PATH, 'utf8');
  const publishWebDistBody = extractShellFunctionBody(deployHostScript, 'publish_web_dist');

  assert.match(deployHostScript, /FORBIDDEN_COMPANION_DIST_DIRECTORIES=\(/u);
  for (const forbiddenDirectoryName of FORBIDDEN_COMPANION_DIST_DIRECTORIES) {
    assert.match(deployHostScript, new RegExp(`"${escapeRegExp(forbiddenDirectoryName)}"`, 'u'));
  }

  assert.match(deployHostScript, /prune_forbidden_companion_dist_assets\(\)/u);
  assert.match(publishWebDistBody, /prune_forbidden_companion_dist_assets/u);
  assert.notEqual(publishWebDistBody.indexOf('find "${WEB_DIST_NEW}"'), -1);
  assert.notEqual(publishWebDistBody.indexOf('rm -rf "${WEB_DIST_NEW}"'), -1);
  assert.equal(
    publishWebDistBody.indexOf('find "${WEB_DIST_NEW}"') < publishWebDistBody.indexOf('prune_forbidden_companion_dist_assets'),
    true,
  );
  assert.equal(
    publishWebDistBody.indexOf('prune_forbidden_companion_dist_assets') < publishWebDistBody.indexOf('rm -rf "${WEB_DIST_NEW}"'),
    true,
  );
});

function extractShellFunctionBody(scriptText, functionName) {
  const functionStart = scriptText.indexOf(`${functionName}() {`);
  assert.notEqual(functionStart, -1, `missing shell function: ${functionName}`);

  const nextFunctionStart = scriptText.indexOf('\ncleanup_old_web_assets() {', functionStart);
  assert.notEqual(nextFunctionStart, -1, `missing next function after ${functionName}`);

  return scriptText.slice(functionStart, nextFunctionStart);
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}
