import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import {
  access,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  symlink,
  utimes,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

import sharp from 'sharp';

import {
  QUESTION_LOCK_TIMING,
  STAGING_LIMITS,
  createAiTrainerImageStagerForTesting,
  createProperQuestionLockProviderForTesting,
  stageAiTrainerTeachingImage,
} from './stage-image.mjs';

const HASH_PATTERN = /^sha256:[a-f0-9]{64}$/u;
const execFileAsync = promisify(execFile);
const stageAiTrainerTeachingImageWithTestHooks = createAiTrainerImageStagerForTesting({
  questionLockProvider: createProperQuestionLockProviderForTesting(QUESTION_LOCK_TIMING),
});

async function createSourceFiles({
  background = { r: 247, g: 244, b: 235 },
  height = 640,
  prompt = 'Use case: scientific-educational\nConstraints: arrows, hierarchy, comparison.',
  width = 960,
} = {}) {
  const sourceDirectory = await mkdtemp(path.join(tmpdir(), 'ai-trainer-image-source-'));
  const sourceImagePath = path.join(sourceDirectory, 'generated.png');
  const promptFilePath = path.join(sourceDirectory, 'prompt-v1.txt');
  await sharp({
    create: {
      width,
      height,
      channels: 3,
      background,
    },
  }).png().toFile(sourceImagePath);
  await writeFile(promptFilePath, prompt, 'utf8');
  return { promptFilePath, sourceImagePath };
}

test('stages the untouched PNG, a real WebP and the prompt under canonical paths', async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), 'ai-trainer-image-project-'));
  const { promptFilePath, sourceImagePath } = await createSourceFiles();

  const result = await stageAiTrainerTeachingImage({
    projectRoot,
    questionNumber: 39,
    sourceImagePath,
    promptFilePath,
  });

  assert.equal(
    result.sourceAssetPath,
    'data/ai-trainer-content/questions/q039/visuals/teaching-source.png',
  );
  assert.equal(result.promptRelativePath, 'data/ai-trainer-content/questions/q039/visuals/prompt-v1.txt');
  assert.equal(result.publishedWebpPath, 'data/raw/images/ai-trainer-q039-teaching.webp');
  assert.match(result.sourceAssetSha256, HASH_PATTERN);
  assert.match(result.publishedWebpSha256, HASH_PATTERN);
  assert.equal(result.width, 960);
  assert.equal(result.height, 640);

  const stagedPng = await readFile(path.join(projectRoot, ...result.sourceAssetPath.split('/')));
  const originalPng = await readFile(sourceImagePath);
  assert.deepEqual(stagedPng, originalPng);
  const publishedMetadata = await sharp(
    path.join(projectRoot, ...result.publishedWebpPath.split('/')),
  ).metadata();
  assert.equal(publishedMetadata.format, 'webp');
  assert.equal(
    await readFile(path.join(projectRoot, ...result.promptRelativePath.split('/')), 'utf8'),
    await readFile(promptFilePath, 'utf8'),
  );
});

test('rejects invalid inputs and refuses to overwrite a completed question by default', async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), 'ai-trainer-image-project-'));
  const { promptFilePath, sourceImagePath } = await createSourceFiles();

  await assert.rejects(
    stageAiTrainerTeachingImage({ projectRoot, questionNumber: 0, sourceImagePath, promptFilePath }),
    /INVALID_QUESTION_NUMBER/u,
  );

  const disguisedTextPath = path.join(path.dirname(sourceImagePath), 'not-an-image.png');
  await writeFile(disguisedTextPath, 'not a png', 'utf8');
  await assert.rejects(
    stageAiTrainerTeachingImage({
      projectRoot,
      questionNumber: 1,
      sourceImagePath: disguisedTextPath,
      promptFilePath,
    }),
    /INVALID_SOURCE_IMAGE/u,
  );

  const disguisedJpegPath = path.join(path.dirname(sourceImagePath), 'jpeg-disguised-as-png.png');
  await sharp({
    create: {
      width: 960,
      height: 640,
      channels: 3,
      background: { r: 90, g: 70, b: 50 },
    },
  }).jpeg().toFile(disguisedJpegPath);
  await assert.rejects(
    stageAiTrainerTeachingImage({
      projectRoot,
      questionNumber: 1,
      sourceImagePath: disguisedJpegPath,
      promptFilePath,
    }),
    /INVALID_SOURCE_IMAGE/u,
  );

  const invalidUtf8PromptPath = path.join(path.dirname(promptFilePath), 'invalid-utf8.txt');
  await writeFile(invalidUtf8PromptPath, Buffer.from([0xc3, 0x28]));
  await assert.rejects(
    stageAiTrainerTeachingImage({
      projectRoot,
      questionNumber: 1,
      sourceImagePath,
      promptFilePath: invalidUtf8PromptPath,
    }),
    /INVALID_PROMPT_FILE/u,
  );

  await stageAiTrainerTeachingImage({
    projectRoot,
    questionNumber: 1,
    sourceImagePath,
    promptFilePath,
  });
  await assert.rejects(
    stageAiTrainerTeachingImage({
      projectRoot,
      questionNumber: 1,
      sourceImagePath,
      promptFilePath,
    }),
    /FORMAL_ASSET_EXISTS/u,
  );
});

test('replaces all three generated artifacts only when explicitly requested', async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), 'ai-trainer-image-project-'));
  const firstSource = await createSourceFiles();
  await stageAiTrainerTeachingImage({
    projectRoot,
    questionNumber: 1,
    sourceImagePath: firstSource.sourceImagePath,
    promptFilePath: firstSource.promptFilePath,
  });

  const replacementSource = await createSourceFiles({
    background: { r: 20, g: 90, b: 180 },
    prompt: 'Replacement prompt with flow, arrows and comparison.',
  });
  const replacementResult = await stageAiTrainerTeachingImage({
    projectRoot,
    questionNumber: 1,
    sourceImagePath: replacementSource.sourceImagePath,
    promptFilePath: replacementSource.promptFilePath,
    replace: true,
  });

  assert.equal(
    await readFile(path.join(projectRoot, ...replacementResult.promptRelativePath.split('/')), 'utf8'),
    'Replacement prompt with flow, arrows and comparison.',
  );
  assert.deepEqual(
    await readFile(path.join(projectRoot, ...replacementResult.sourceAssetPath.split('/'))),
    await readFile(replacementSource.sourceImagePath),
  );
});

test('validates every existing parent before creation and never writes through a junction', async (testContext) => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), 'ai-trainer-image-project-'));
  const outsideRoot = await mkdtemp(path.join(tmpdir(), 'ai-trainer-image-outside-'));
  const { promptFilePath, sourceImagePath } = await createSourceFiles();
  const linkedDataDirectory = path.join(projectRoot, 'data');
  try {
    await symlink(outsideRoot, linkedDataDirectory, process.platform === 'win32' ? 'junction' : 'dir');
  } catch (error) {
    if (error?.code === 'EPERM') {
      testContext.skip('当前 Windows 权限不允许创建测试 junction');
      return;
    }
    throw error;
  }

  await assert.rejects(
    stageAiTrainerTeachingImage({
      projectRoot,
      questionNumber: 1,
      sourceImagePath,
      promptFilePath,
    }),
    /UNSAFE_OUTPUT_PATH/u,
  );
  await assert.rejects(
    access(path.join(outsideRoot, 'ai-trainer-content')),
    (error) => error?.code === 'ENOENT',
  );
});

test('admits exactly one owner for every stale-lock shape under 40-way contention', async (testContext) => {
  const { promptFilePath, sourceImagePath } = await createSourceFiles();
  const testLockTiming = {
    heartbeatMilliseconds: 1_000,
    staleMilliseconds: 5_000,
  };
  const stageWithTestLock = createAiTrainerImageStagerForTesting({
    questionLockProvider: createProperQuestionLockProviderForTesting(testLockTiming),
  });
  const staleLockScenarios = [
    { name: 'main-only', relativeLockDirectories: ['q001.lock'] },
    { name: 'guard-only', relativeLockDirectories: ['q001.acquisition.lock'] },
    {
      name: 'guard-and-main',
      relativeLockDirectories: ['q001.acquisition.lock', 'q001.lock'],
    },
  ];

  for (const staleLockScenario of staleLockScenarios) {
    for (let roundNumber = 1; roundNumber <= 20; roundNumber += 1) {
      const projectRoot = await mkdtemp(path.join(tmpdir(), 'ai-trainer-image-project-'));
      const lockRoot = path.join(projectRoot, 'tmp', 'ai-trainer-image-locks');
      const staleTimestamp = new Date(Date.now() - testLockTiming.staleMilliseconds - 2_000);
      for (const relativeLockDirectory of staleLockScenario.relativeLockDirectories) {
        const staleLockDirectory = path.join(lockRoot, relativeLockDirectory);
        await mkdir(staleLockDirectory, { recursive: true });
        await utimes(staleLockDirectory, staleTimestamp, staleTimestamp);
      }
      let activeOwnerCount = 0;
      let maximumActiveOwnerCount = 0;

      const concurrentResults = await Promise.allSettled(Array.from({ length: 40 }, () => (
        stageWithTestLock({
          projectRoot,
          questionNumber: 1,
          sourceImagePath,
          promptFilePath,
          afterLockAcquired: async () => {
            activeOwnerCount += 1;
            maximumActiveOwnerCount = Math.max(maximumActiveOwnerCount, activeOwnerCount);
            await delay(25);
            activeOwnerCount -= 1;
          },
        })
      )));

      const assertionLabel = `${staleLockScenario.name} round ${roundNumber}`;
      assert.equal(maximumActiveOwnerCount, 1, `${assertionLabel} exceeded one active owner`);
      assert.equal(
        concurrentResults.filter((result) => result.status === 'fulfilled').length,
        1,
        `${assertionLabel} did not produce exactly one successful owner`,
      );
      const rejectedResults = concurrentResults.filter((result) => result.status === 'rejected');
      assert.equal(rejectedResults.length, 39);
      for (const rejectedResult of rejectedResults) {
        assert.match(String(rejectedResult.reason), /IMAGE_STAGE_LOCKED/u);
      }
    }
    testContext.diagnostic(
      `${staleLockScenario.name}: 20 rounds x 40 contenders, exactly one owner per round`,
    );
  }
});

test('admits exactly one cross-process owner when guard and main locks are stale', async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), 'ai-trainer-image-project-'));
  const { promptFilePath, sourceImagePath } = await createSourceFiles();
  const lockRoot = path.join(projectRoot, 'tmp', 'ai-trainer-image-locks');
  const staleTimestamp = new Date(Date.now() - QUESTION_LOCK_TIMING.staleMilliseconds - 2_000);
  for (const relativeLockDirectory of ['q001.acquisition.lock', 'q001.lock']) {
    const staleLockDirectory = path.join(lockRoot, relativeLockDirectory);
    await mkdir(staleLockDirectory, { recursive: true });
    await utimes(staleLockDirectory, staleTimestamp, staleTimestamp);
  }
  const stageModuleUrl = pathToFileURL(path.resolve('scripts/ai-trainer-content/stage-image.mjs')).href;
  const activeOwnerMarkerPath = path.join(lockRoot, 'cross-process-active-owner');
  const childScript = `
    import { mkdir, rmdir } from 'node:fs/promises';
    import { setTimeout as delay } from 'node:timers/promises';
    import {
      QUESTION_LOCK_TIMING,
      createAiTrainerImageStagerForTesting,
      createProperQuestionLockProviderForTesting,
    } from ${JSON.stringify(stageModuleUrl)};
    const stageWithOwnerProbe = createAiTrainerImageStagerForTesting({
      questionLockProvider: createProperQuestionLockProviderForTesting(QUESTION_LOCK_TIMING),
    });
    try {
      await stageWithOwnerProbe({
        projectRoot: ${JSON.stringify(projectRoot)},
        questionNumber: 1,
        sourceImagePath: ${JSON.stringify(sourceImagePath)},
        promptFilePath: ${JSON.stringify(promptFilePath)},
        afterLockAcquired: async () => {
          try {
            await mkdir(${JSON.stringify(activeOwnerMarkerPath)});
          } catch (error) {
            if (error?.code === 'EEXIST') {
              const multipleOwnerError = new Error('cross-process owners overlapped');
              multipleOwnerError.code = 'MULTIPLE_ACTIVE_OWNERS';
              throw multipleOwnerError;
            }
            throw error;
          }
          try {
            await delay(250);
          } finally {
            await rmdir(${JSON.stringify(activeOwnerMarkerPath)});
          }
        },
      });
      process.stdout.write('success');
    } catch (error) {
      if (!['IMAGE_STAGE_LOCKED', 'FORMAL_ASSET_EXISTS'].includes(error?.code)) throw error;
      process.stdout.write(error.code);
    }
  `;
  const childResults = await Promise.all(Array.from({ length: 8 }, () => (
    execFileAsync(process.execPath, ['--input-type=module', '--eval', childScript])
  )));
  assert.equal(childResults.filter(({ stdout }) => stdout === 'success').length, 1);
  assert.equal(
    childResults.filter(({ stdout }) => stdout !== 'success').length,
    7,
  );
});

test('production entry ignores cleanup and lifecycle test hooks without leaving transaction debris', async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), 'ai-trainer-image-project-'));
  const originalSource = await createSourceFiles({ prompt: 'Original production prompt.' });
  await stageAiTrainerTeachingImage({
    projectRoot,
    questionNumber: 1,
    sourceImagePath: originalSource.sourceImagePath,
    promptFilePath: originalSource.promptFilePath,
  });
  const replacementSource = await createSourceFiles({
    background: { r: 40, g: 120, b: 180 },
    prompt: 'Replacement production prompt.',
  });
  let injectedHookCallCount = 0;
  const result = await stageAiTrainerTeachingImage({
    projectRoot,
    questionNumber: 1,
    sourceImagePath: replacementSource.sourceImagePath,
    promptFilePath: replacementSource.promptFilePath,
    replace: true,
    afterLockAcquired: () => {
      injectedHookCallCount += 1;
    },
    afterPublish: () => {
      injectedHookCallCount += 1;
    },
    removeCommittedBackup: async () => {
      injectedHookCallCount += 1;
    },
    removePublishedTemporary: async () => {
      injectedHookCallCount += 1;
    },
  });

  assert.equal(injectedHookCallCount, 0);
  assert.deepEqual(result.warnings, []);
  const visualEntries = await readdir(path.join(
    projectRoot,
    'data',
    'ai-trainer-content',
    'questions',
    'q001',
    'visuals',
  ));
  const imageEntries = await readdir(path.join(projectRoot, 'data', 'raw', 'images'));
  assert.equal(
    [...visualEntries, ...imageEntries]
      .filter((entryName) => entryName.endsWith('.tmp') || entryName.endsWith('.backup'))
      .length,
    0,
  );
});

test('keeps a live owner exclusive across a complete stale interval by heartbeat', async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), 'ai-trainer-image-project-'));
  const { promptFilePath, sourceImagePath } = await createSourceFiles();
  const testLockTiming = {
    heartbeatMilliseconds: 1_000,
    staleMilliseconds: 5_000,
  };
  const stageWithTestLock = createAiTrainerImageStagerForTesting({
    questionLockProvider: createProperQuestionLockProviderForTesting(testLockTiming),
  });
  let markLockAcquired;
  let allowFirstPublisherToContinue;
  let markStaleIntervalCrossed;
  const lockAcquired = new Promise((resolve) => {
    markLockAcquired = resolve;
  });
  const continueFirstPublisher = new Promise((resolve) => {
    allowFirstPublisherToContinue = resolve;
  });
  const staleIntervalCrossed = new Promise((resolve) => {
    markStaleIntervalCrossed = resolve;
  });
  const firstPublisher = stageWithTestLock({
    projectRoot,
    questionNumber: 1,
    sourceImagePath,
    promptFilePath,
    afterLockAcquired: async () => {
      markLockAcquired();
      await delay(testLockTiming.staleMilliseconds + testLockTiming.heartbeatMilliseconds);
      markStaleIntervalCrossed();
      await continueFirstPublisher;
    },
  });
  await lockAcquired;
  await staleIntervalCrossed;

  try {
    await assert.rejects(
      stageWithTestLock({
        projectRoot,
        questionNumber: 1,
        sourceImagePath,
        promptFilePath,
      }),
      /IMAGE_STAGE_LOCKED/u,
    );
  } finally {
    allowFirstPublisherToContinue();
  }
  await firstPublisher;
});

test('recovers a lock left by an abnormally exited child process', async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), 'ai-trainer-image-project-'));
  const { promptFilePath, sourceImagePath } = await createSourceFiles();
  const stageModuleUrl = pathToFileURL(path.resolve('scripts/ai-trainer-content/stage-image.mjs')).href;
  const childScript = `
    import {
      QUESTION_LOCK_TIMING,
      createAiTrainerImageStagerForTesting,
      createProperQuestionLockProviderForTesting,
    } from ${JSON.stringify(stageModuleUrl)};
    const stageWithCrashHook = createAiTrainerImageStagerForTesting({
      questionLockProvider: createProperQuestionLockProviderForTesting(QUESTION_LOCK_TIMING),
    });
    await stageWithCrashHook({
      projectRoot: ${JSON.stringify(projectRoot)},
      questionNumber: 1,
      sourceImagePath: ${JSON.stringify(sourceImagePath)},
      promptFilePath: ${JSON.stringify(promptFilePath)},
      afterLockAcquired: () => process.kill(process.pid, 'SIGKILL'),
    });
  `;

  await assert.rejects(
    execFileAsync(process.execPath, ['--input-type=module', '--eval', childScript]),
    () => true,
  );
  const abandonedLockDirectory = path.join(
    projectRoot,
    'tmp',
    'ai-trainer-image-locks',
    'q001.lock',
  );
  await access(abandonedLockDirectory);
  const staleTimestamp = new Date(Date.now() - QUESTION_LOCK_TIMING.staleMilliseconds - 2_000);
  await utimes(abandonedLockDirectory, staleTimestamp, staleTimestamp);
  const result = await stageAiTrainerTeachingImage({
    projectRoot,
    questionNumber: 1,
    sourceImagePath,
    promptFilePath,
  });
  assert.equal(result.questionNumber, 1);
});

test('commits the replacement before best-effort backup cleanup and reports cleanup failure safely', async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), 'ai-trainer-image-project-'));
  const originalSource = await createSourceFiles({ prompt: 'Original audited prompt.' });
  const originalResult = await stageAiTrainerTeachingImage({
    projectRoot,
    questionNumber: 1,
    sourceImagePath: originalSource.sourceImagePath,
    promptFilePath: originalSource.promptFilePath,
  });
  const replacementSource = await createSourceFiles({
    background: { r: 12, g: 80, b: 150 },
    prompt: 'Replacement audited prompt.',
  });

  const replacementResult = await stageAiTrainerTeachingImageWithTestHooks({
    projectRoot,
    questionNumber: 1,
    sourceImagePath: replacementSource.sourceImagePath,
    promptFilePath: replacementSource.promptFilePath,
    replace: true,
    removeCommittedBackup: async () => {
      throw new Error('injected backup cleanup failure');
    },
  });

  assert.deepEqual(replacementResult.warnings, ['FORMAL_ASSET_BACKUP_CLEANUP_FAILED']);
  assert.notEqual(replacementResult.sourceAssetSha256, originalResult.sourceAssetSha256);
  assert.deepEqual(
    await readFile(path.join(projectRoot, ...replacementResult.sourceAssetPath.split('/'))),
    await readFile(replacementSource.sourceImagePath),
  );
  const visualDirectoryEntries = await readdir(path.join(
    projectRoot,
    'data',
    'ai-trainer-content',
    'questions',
    'q001',
    'visuals',
  ));
  assert.equal(visualDirectoryEntries.filter((entryName) => entryName.endsWith('.backup')).length, 2);
  const imageDirectoryEntries = await readdir(path.join(projectRoot, 'data', 'raw', 'images'));
  assert.equal(imageDirectoryEntries.filter((entryName) => entryName.endsWith('.backup')).length, 1);
});

test('restores every original when publication fails before the transaction commit point', async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), 'ai-trainer-image-project-'));
  const originalSource = await createSourceFiles({ prompt: 'Original audited prompt.' });
  const originalResult = await stageAiTrainerTeachingImage({
    projectRoot,
    questionNumber: 1,
    sourceImagePath: originalSource.sourceImagePath,
    promptFilePath: originalSource.promptFilePath,
  });
  const originalPublishedWebp = await readFile(path.join(
    projectRoot,
    ...originalResult.publishedWebpPath.split('/'),
  ));
  const replacementSource = await createSourceFiles({
    background: { r: 120, g: 30, b: 40 },
    prompt: 'Replacement that must roll back.',
  });

  await assert.rejects(
    stageAiTrainerTeachingImageWithTestHooks({
      projectRoot,
      questionNumber: 1,
      sourceImagePath: replacementSource.sourceImagePath,
      promptFilePath: replacementSource.promptFilePath,
      replace: true,
      afterPublish: ({ publishedCount }) => {
        if (publishedCount === 1) throw new Error('injected publication failure');
      },
    }),
    /injected publication failure/u,
  );
  assert.deepEqual(
    await readFile(path.join(projectRoot, ...originalResult.sourceAssetPath.split('/'))),
    await readFile(originalSource.sourceImagePath),
  );
  assert.equal(
    await readFile(path.join(projectRoot, ...originalResult.promptRelativePath.split('/')), 'utf8'),
    'Original audited prompt.',
  );
  assert.deepEqual(
    await readFile(path.join(projectRoot, ...originalResult.publishedWebpPath.split('/'))),
    originalPublishedWebp,
  );
});

test('rolls back every new artifact when temporary cleanup fails after the first hard link', async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), 'ai-trainer-image-project-'));
  const { promptFilePath, sourceImagePath } = await createSourceFiles();
  let cleanupCallCount = 0;

  await assert.rejects(
    stageAiTrainerTeachingImageWithTestHooks({
      projectRoot,
      questionNumber: 1,
      sourceImagePath,
      promptFilePath,
      removePublishedTemporary: async (...removeArguments) => {
        cleanupCallCount += 1;
        if (cleanupCallCount === 1) throw new Error('injected temporary cleanup failure');
        await rm(...removeArguments);
      },
    }),
    /injected temporary cleanup failure/u,
  );

  for (const relativeOutputPath of [
    'data/ai-trainer-content/questions/q001/visuals/teaching-source.png',
    'data/ai-trainer-content/questions/q001/visuals/prompt-v1.txt',
    'data/raw/images/ai-trainer-q001-teaching.webp',
  ]) {
    await assert.rejects(
      access(path.join(projectRoot, ...relativeOutputPath.split('/'))),
      (error) => error?.code === 'ENOENT',
    );
  }
});

test('restores PNG, prompt and WebP when replacement temporary cleanup fails', async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), 'ai-trainer-image-project-'));
  const originalSource = await createSourceFiles({ prompt: 'Original audited prompt.' });
  const originalResult = await stageAiTrainerTeachingImage({
    projectRoot,
    questionNumber: 1,
    sourceImagePath: originalSource.sourceImagePath,
    promptFilePath: originalSource.promptFilePath,
  });
  const originalArtifacts = await Promise.all([
    readFile(path.join(projectRoot, ...originalResult.sourceAssetPath.split('/'))),
    readFile(path.join(projectRoot, ...originalResult.promptRelativePath.split('/'))),
    readFile(path.join(projectRoot, ...originalResult.publishedWebpPath.split('/'))),
  ]);
  const replacementSource = await createSourceFiles({
    background: { r: 45, g: 110, b: 175 },
    prompt: 'Replacement that must be fully rolled back.',
  });

  await assert.rejects(
    stageAiTrainerTeachingImageWithTestHooks({
      projectRoot,
      questionNumber: 1,
      sourceImagePath: replacementSource.sourceImagePath,
      promptFilePath: replacementSource.promptFilePath,
      replace: true,
      removePublishedTemporary: async () => {
        throw new Error('injected temporary cleanup failure');
      },
    }),
    /injected temporary cleanup failure/u,
  );
  assert.deepEqual(
    await Promise.all([
      readFile(path.join(projectRoot, ...originalResult.sourceAssetPath.split('/'))),
      readFile(path.join(projectRoot, ...originalResult.promptRelativePath.split('/'))),
      readFile(path.join(projectRoot, ...originalResult.publishedWebpPath.split('/'))),
    ]),
    originalArtifacts,
  );
});

test('surfaces a lock-release failure without rolling back already committed assets', async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), 'ai-trainer-image-project-'));
  const { promptFilePath, sourceImagePath } = await createSourceFiles();
  const stageWithFailingRelease = createAiTrainerImageStagerForTesting({
    questionLockProvider: {
      async acquire() {
        return {
          assertHealthy() {},
          async release() {
            const releaseFailure = new Error(
              'IMAGE_STAGE_LOCK_RELEASE_FAILED: injected lock release failure',
            );
            releaseFailure.code = 'IMAGE_STAGE_LOCK_RELEASE_FAILED';
            throw releaseFailure;
          },
          warnings: [],
        };
      },
    },
  });

  await assert.rejects(
    stageWithFailingRelease({
      projectRoot,
      questionNumber: 1,
      sourceImagePath,
      promptFilePath,
    }),
    (error) => {
      assert.equal(error.code, 'IMAGE_STAGE_LOCK_RELEASE_FAILED');
      assert.match(String(error), /IMAGE_STAGE_LOCK_RELEASE_FAILED/u);
      return true;
    },
  );
  await access(path.join(
    projectRoot,
    'data',
    'ai-trainer-content',
    'questions',
    'q001',
    'visuals',
    'teaching-source.png',
  ));
  await access(path.join(projectRoot, 'data', 'raw', 'images', 'ai-trainer-q001-teaching.webp'));
});

test('preserves the transaction failure as primary when lock release also fails', async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), 'ai-trainer-image-project-'));
  const { promptFilePath, sourceImagePath } = await createSourceFiles();
  const releaseFailure = new Error(
    'IMAGE_STAGE_LOCK_RELEASE_FAILED: injected secondary release failure',
  );
  releaseFailure.code = 'IMAGE_STAGE_LOCK_RELEASE_FAILED';
  const stageWithTwoFailures = createAiTrainerImageStagerForTesting({
    questionLockProvider: {
      async acquire() {
        return {
          assertHealthy() {},
          async release() {
            throw releaseFailure;
          },
          warnings: [],
        };
      },
    },
  });
  const primaryTransactionFailure = new Error('injected primary transaction failure');
  primaryTransactionFailure.code = 'INJECTED_PRIMARY_TRANSACTION_FAILURE';

  await assert.rejects(
    stageWithTwoFailures({
      projectRoot,
      questionNumber: 1,
      sourceImagePath,
      promptFilePath,
      afterPublish: () => {
        throw primaryTransactionFailure;
      },
    }),
    (error) => {
      assert.equal(error, primaryTransactionFailure);
      assert.equal(error.code, 'INJECTED_PRIMARY_TRANSACTION_FAILURE');
      assert.equal(error.errors?.includes(releaseFailure), true);
      assert.equal(error.secondaryErrors?.includes(releaseFailure), true);
      return true;
    },
  );
});

test('surfaces a compromised heartbeat lease and leaves no partial formal assets', async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), 'ai-trainer-image-project-'));
  const { promptFilePath, sourceImagePath } = await createSourceFiles();
  const testLockTiming = {
    heartbeatMilliseconds: 1_000,
    staleMilliseconds: 5_000,
  };
  const stageWithTestLock = createAiTrainerImageStagerForTesting({
    questionLockProvider: createProperQuestionLockProviderForTesting(testLockTiming),
  });
  const lockDirectory = path.join(
    projectRoot,
    'tmp',
    'ai-trainer-image-locks',
    'q001.lock',
  );

  await assert.rejects(
    stageWithTestLock({
      projectRoot,
      questionNumber: 1,
      sourceImagePath,
      promptFilePath,
      afterLockAcquired: async () => {
        await rm(lockDirectory, { recursive: true, force: true });
        await delay(testLockTiming.heartbeatMilliseconds + 500);
      },
    }),
    /IMAGE_STAGE_LOCK_COMPROMISED/u,
  );
  await assert.rejects(
    access(path.join(
      projectRoot,
      'data',
      'ai-trainer-content',
      'questions',
      'q001',
      'visuals',
      'teaching-source.png',
    )),
    (error) => error?.code === 'ENOENT',
  );
});

test('rejects each minimum-dimension boundary independently', async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), 'ai-trainer-image-project-'));
  const widthTooSmall = await createSourceFiles({ width: 799, height: 600 });
  const heightTooSmall = await createSourceFiles({ width: 800, height: 599 });

  await assert.rejects(
    stageAiTrainerTeachingImage({
      projectRoot,
      questionNumber: 1,
      sourceImagePath: widthTooSmall.sourceImagePath,
      promptFilePath: widthTooSmall.promptFilePath,
    }),
    /INVALID_SOURCE_IMAGE/u,
  );
  await assert.rejects(
    stageAiTrainerTeachingImage({
      projectRoot,
      questionNumber: 1,
      sourceImagePath: heightTooSmall.sourceImagePath,
      promptFilePath: heightTooSmall.promptFilePath,
    }),
    /INVALID_SOURCE_IMAGE/u,
  );
});

test('bounds source bytes, prompt bytes and decoded pixels before conversion', async () => {
  assert.deepEqual(STAGING_LIMITS, {
    maximumSourceImageBytes: 16 * 1024 * 1024,
    maximumPromptFileBytes: 64 * 1024,
    maximumInputPixels: 12_000_000,
  });
  const projectRoot = await mkdtemp(path.join(tmpdir(), 'ai-trainer-image-project-'));
  const sourceDirectory = await mkdtemp(path.join(tmpdir(), 'ai-trainer-image-source-'));
  const oversizedSourcePath = path.join(sourceDirectory, 'oversized.png');
  const promptFilePath = path.join(sourceDirectory, 'prompt-v1.txt');
  await writeFile(oversizedSourcePath, Buffer.alloc(STAGING_LIMITS.maximumSourceImageBytes + 1));
  await writeFile(promptFilePath, 'Bounded prompt.', 'utf8');
  await assert.rejects(
    stageAiTrainerTeachingImage({
      projectRoot,
      questionNumber: 1,
      sourceImagePath: oversizedSourcePath,
      promptFilePath,
    }),
    /SOURCE_IMAGE_TOO_LARGE/u,
  );

  const validSource = await createSourceFiles();
  const oversizedPromptPath = path.join(sourceDirectory, 'oversized-prompt.txt');
  await writeFile(oversizedPromptPath, 'x'.repeat(STAGING_LIMITS.maximumPromptFileBytes + 1), 'utf8');
  await assert.rejects(
    stageAiTrainerTeachingImage({
      projectRoot,
      questionNumber: 1,
      sourceImagePath: validSource.sourceImagePath,
      promptFilePath: oversizedPromptPath,
    }),
    /PROMPT_FILE_TOO_LARGE/u,
  );

  const oversizedPixelPath = path.join(sourceDirectory, 'oversized-pixels.png');
  await sharp({
    create: {
      width: 4_000,
      height: 4_000,
      channels: 3,
      background: { r: 10, g: 20, b: 30 },
    },
  }).png().toFile(oversizedPixelPath);
  await assert.rejects(
    stageAiTrainerTeachingImage({
      projectRoot,
      questionNumber: 1,
      sourceImagePath: oversizedPixelPath,
      promptFilePath,
    }),
    /INVALID_SOURCE_IMAGE/u,
  );
});

test('CLI errors expose stable codes without duplicate codes or absolute paths', async () => {
  const sourceDirectory = await mkdtemp(path.join(tmpdir(), 'ai-trainer-image-cli-'));
  const promptFilePath = path.join(sourceDirectory, 'prompt-v1.txt');
  const missingSourcePath = path.join(sourceDirectory, 'missing-generated.png');
  await writeFile(promptFilePath, 'Valid prompt.', 'utf8');

  await assert.rejects(
    execFileAsync(process.execPath, [
      path.resolve('scripts/stage-ai-trainer-teaching-image.mjs'),
      '--question-number',
      '1',
      '--source-image',
      missingSourcePath,
      '--prompt-file',
      promptFilePath,
    ], { cwd: path.resolve('.') }),
    (error) => {
      assert.equal(error.code, 1);
      assert.equal(
        error.stderr,
        'INVALID_SOURCE_IMAGE: Source image is invalid or unavailable.\n',
      );
      assert.doesNotMatch(error.stderr, /[A-Za-z]:[\\/]/u);
      return true;
    },
  );
});

test('CLI formats compromised and release failures with stable path-free messages', async () => {
  const { formatSafeCliError } = await import('../stage-ai-trainer-teaching-image.mjs');
  const sensitivePath = path.join(tmpdir(), 'private-lock-location', 'q001.lock');
  const expectedMessages = new Map([
    [
      'IMAGE_STAGE_LOCK_COMPROMISED',
      'IMAGE_STAGE_LOCK_COMPROMISED: Question staging lock heartbeat was compromised.',
    ],
    [
      'IMAGE_STAGE_LOCK_RELEASE_FAILED',
      'IMAGE_STAGE_LOCK_RELEASE_FAILED: Question staging lock could not be released.',
    ],
  ]);

  for (const [errorCode, expectedMessage] of expectedMessages) {
    const lockError = new Error(`${errorCode}: failed at ${sensitivePath}`);
    lockError.code = errorCode;
    const formattedError = formatSafeCliError(lockError);
    assert.equal(formattedError, expectedMessage);
    assert.doesNotMatch(formattedError, /[A-Za-z]:[\\/]|private-lock-location/u);
  }
});

test('rejects an unsafe existing output node even when replacement is requested', async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), 'ai-trainer-image-project-'));
  const { promptFilePath, sourceImagePath } = await createSourceFiles();
  const unsafeOutputPath = path.join(
    projectRoot,
    'data',
    'ai-trainer-content',
    'questions',
    'q001',
    'visuals',
    'teaching-source.png',
  );
  await mkdir(unsafeOutputPath, { recursive: true });

  await assert.rejects(
    stageAiTrainerTeachingImage({
      projectRoot,
      questionNumber: 1,
      sourceImagePath,
      promptFilePath,
      replace: true,
    }),
    /UNSAFE_OUTPUT_PATH/u,
  );
});

test('rejects symbolic-link inputs and outputs without touching their targets', async (testContext) => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), 'ai-trainer-image-project-'));
  const { promptFilePath, sourceImagePath } = await createSourceFiles();
  const linkedSourcePath = path.join(path.dirname(sourceImagePath), 'linked-source.png');
  try {
    await symlink(sourceImagePath, linkedSourcePath, 'file');
  } catch (error) {
    if (error?.code === 'EPERM') {
      testContext.skip('当前 Windows 权限不允许创建测试文件符号链接');
      return;
    }
    throw error;
  }
  await assert.rejects(
    stageAiTrainerTeachingImage({
      projectRoot,
      questionNumber: 1,
      sourceImagePath: linkedSourcePath,
      promptFilePath,
    }),
    /INVALID_SOURCE_IMAGE/u,
  );

  const outsideTargetPath = path.join(path.dirname(sourceImagePath), 'outside-target.png');
  await writeFile(outsideTargetPath, 'outside target must remain unchanged', 'utf8');
  const outputDirectory = path.join(
    projectRoot,
    'data',
    'ai-trainer-content',
    'questions',
    'q001',
    'visuals',
  );
  await mkdir(outputDirectory, { recursive: true });
  await symlink(outsideTargetPath, path.join(outputDirectory, 'teaching-source.png'), 'file');
  await assert.rejects(
    stageAiTrainerTeachingImage({
      projectRoot,
      questionNumber: 1,
      sourceImagePath,
      promptFilePath,
      replace: true,
    }),
    /UNSAFE_OUTPUT_PATH/u,
  );
  assert.equal(await readFile(outsideTargetPath, 'utf8'), 'outside target must remain unchanged');
});
