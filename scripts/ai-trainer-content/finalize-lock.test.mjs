import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import {
  lstat,
  mkdir,
  mkdtemp,
  rm,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

import {
  createQuestionFinalizationLockProviderForTesting,
} from './finalize-lock.test-helper.mjs';

const LOCK_HOLDER_URL = new URL('__fixtures__/finalize-lock-holder.mjs', import.meta.url);
const TEST_LOCK_TIMING = Object.freeze({
  heartbeatMilliseconds: 1_000,
  staleMilliseconds: 2_000,
});

async function pathExists(filePath) {
  try {
    await lstat(filePath);
    return true;
  } catch (error) {
    if (error?.code === 'ENOENT') return false;
    throw error;
  }
}

async function waitForPath(filePath, timeoutMilliseconds = 5_000) {
  const deadline = Date.now() + timeoutMilliseconds;
  while (Date.now() < deadline) {
    if (await pathExists(filePath)) return;
    await delay(25);
  }
  assert.fail('锁持有子进程未及时就绪');
}

test('heartbeat keeps a live finalization lease exclusive beyond one stale interval', async (testContext) => {
  const temporaryRoot = await mkdtemp(path.join(tmpdir(), 'xqq-finalize-lock-live-'));
  testContext.after(() => rm(temporaryRoot, { recursive: true, force: true }));
  const lockTargetPath = path.join(temporaryRoot, 'q001');
  const ownerProvider = createQuestionFinalizationLockProviderForTesting({
    ...TEST_LOCK_TIMING,
    acquisitionTimeoutMilliseconds: 500,
  });
  const contenderProvider = createQuestionFinalizationLockProviderForTesting({
    ...TEST_LOCK_TIMING,
    acquisitionTimeoutMilliseconds: 250,
  });
  const ownerLease = await ownerProvider.acquire({ lockTargetPath });
  testContext.after(() => ownerLease.release().catch(() => {}));

  await delay(TEST_LOCK_TIMING.staleMilliseconds + 300);
  ownerLease.assertHealthy();
  await assert.rejects(
    contenderProvider.acquire({ lockTargetPath }),
    (error) => error?.code === 'FINALIZATION_LOCKED',
  );
  await ownerLease.release();
  assert.equal(await pathExists(`${lockTargetPath}.lock`), false);
});

test('recovers a cross-process finalization lock after the crashed lease becomes stale', async (testContext) => {
  const temporaryRoot = await mkdtemp(path.join(tmpdir(), 'xqq-finalize-lock-crash-'));
  testContext.after(() => rm(temporaryRoot, { recursive: true, force: true }));
  const lockTargetPath = path.join(temporaryRoot, 'q001');
  const readyPath = path.join(temporaryRoot, 'holder.ready');
  const holderProcess = spawn(process.execPath, [
    fileURLToPath(LOCK_HOLDER_URL),
    lockTargetPath,
    readyPath,
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  testContext.after(() => holderProcess.kill());
  await waitForPath(readyPath);
  holderProcess.kill();
  await new Promise((resolve, reject) => {
    holderProcess.once('error', reject);
    holderProcess.once('exit', resolve);
  });
  assert.equal(await pathExists(`${lockTargetPath}.lock`), true);

  await delay(TEST_LOCK_TIMING.staleMilliseconds + 300);
  const recoveryProvider = createQuestionFinalizationLockProviderForTesting({
    ...TEST_LOCK_TIMING,
    acquisitionTimeoutMilliseconds: 1_000,
  });
  const recoveredLease = await recoveryProvider.acquire({ lockTargetPath });
  recoveredLease.assertHealthy();
  await recoveredLease.release();
  assert.equal(await pathExists(`${lockTargetPath}.lock`), false);
});

test('surfaces heartbeat compromise through the acquired lease without raw lock errors', async () => {
  let compromiseMainLease;
  const lockImplementation = async (lockTargetPath, lockOptions) => {
    if (!lockTargetPath.endsWith('.acquisition')) {
      compromiseMainLease = lockOptions.onCompromised;
    }
    return async () => {};
  };
  const lockProvider = createQuestionFinalizationLockProviderForTesting({
    ...TEST_LOCK_TIMING,
    acquisitionTimeoutMilliseconds: 250,
    lockImplementation,
  });
  const lease = await lockProvider.acquire({ lockTargetPath: 'virtual-question-lock' });
  compromiseMainLease(new Error('absolute-path-bearing provider failure C:\\secret'));
  assert.throws(
    () => lease.assertHealthy(),
    (error) => error?.code === 'FINALIZATION_LOCK_COMPROMISED'
      && !error.message.includes('C:\\secret'),
  );
  await assert.rejects(
    lease.release(),
    (error) => error?.code === 'FINALIZATION_LOCK_COMPROMISED',
  );
});

test('serializes a same-process contention burst without overlapping lease ownership', async (testContext) => {
  const temporaryRoot = await mkdtemp(path.join(tmpdir(), 'xqq-finalize-lock-burst-'));
  testContext.after(() => rm(temporaryRoot, { recursive: true, force: true }));
  const lockTargetPath = path.join(temporaryRoot, 'q001');
  const lockProvider = createQuestionFinalizationLockProviderForTesting({
    ...TEST_LOCK_TIMING,
    acquisitionTimeoutMilliseconds: 5_000,
  });
  let activeOwnerCount = 0;
  let maximumActiveOwnerCount = 0;
  const contenderCount = 12;

  await Promise.all(Array.from({ length: contenderCount }, async () => {
    const lease = await lockProvider.acquire({ lockTargetPath });
    activeOwnerCount += 1;
    maximumActiveOwnerCount = Math.max(maximumActiveOwnerCount, activeOwnerCount);
    await delay(10);
    activeOwnerCount -= 1;
    await lease.release();
  }));

  assert.equal(maximumActiveOwnerCount, 1);
  assert.equal(activeOwnerCount, 0);
  assert.equal(await pathExists(`${lockTargetPath}.lock`), false);
  assert.equal(await pathExists(`${lockTargetPath}.acquisition.lock`), false);
});
