import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import {
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  stat,
  symlink,
  utimes,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

import {
  computeInputContentHash,
  computeReviewedContentHash,
  computeSha256,
} from './hash.mjs';
import {
  createFinalizeQuestionContentCliForTesting,
  formatSafeFinalizeQuestionCliError,
  parseFinalizeQuestionCommandArguments,
} from './finalize-cli.test-helper.mjs';

const VALID_TEMPLATE_URL = new URL('__fixtures__/valid/q001/fixture-template.json', import.meta.url);
const PRODUCTION_CLI_URL = new URL('../finalize-ai-trainer-question-content.mjs', import.meta.url);
const PRODUCTION_FINALIZER_CLI_MODULE_URL = new URL('./finalize-cli.mjs', import.meta.url);
const FINALIZER_WORKER_URL = new URL('__fixtures__/finalize-cli-worker.mjs', import.meta.url);
const FINALIZER_CRASH_WORKER_URL = new URL(
  '__fixtures__/finalize-cli-crash-worker.mjs',
  import.meta.url,
);
const PACKAGE_JSON_URL = new URL('../../package.json', import.meta.url);
const README_URL = new URL('../../data/ai-trainer-content/README.md', import.meta.url);
const TRANSACTION_JOURNAL_FILE_NAME = 'content.json.finalization-journal.json';
const TRANSACTION_COMMIT_FILE_NAME = 'content.json.finalization-commit.json';
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z7Y4AAAAASUVORK5CYII=',
  'base64',
);
const TINY_WEBP = Buffer.from(
  'UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEAAUAmJQBOgCHwAP7+4AAAAA==',
  'base64',
);
const PROMPT_TEXT = '板书图：定义框 → 行为表现；A/B/C/D 选项对比；流程与箭头方向清晰。';
const ZERO_HASH = `sha256:${'0'.repeat(64)}`;

function clone(value) {
  return structuredClone(value);
}

function hashBuffer(buffer) {
  return `sha256:${createHash('sha256').update(buffer).digest('hex')}`;
}

function replaceExactTokens(value, tokenValues) {
  if (typeof value === 'string' && Object.hasOwn(tokenValues, value)) {
    return clone(tokenValues[value]);
  }
  if (Array.isArray(value)) {
    return value.map((item) => replaceExactTokens(item, tokenValues));
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, childValue]) => [
      key,
      replaceExactTokens(childValue, tokenValues),
    ]));
  }
  return value;
}

async function writeJson(projectRoot, relativePath, document) {
  const absolutePath = path.join(projectRoot, ...relativePath.split('/'));
  await mkdir(path.dirname(absolutePath), { recursive: true });
  await writeFile(absolutePath, `${JSON.stringify(document, null, 2)}\n`, 'utf8');
  return absolutePath;
}

async function writeAsset(projectRoot, relativePath, content) {
  const absolutePath = path.join(projectRoot, ...relativePath.split('/'));
  await mkdir(path.dirname(absolutePath), { recursive: true });
  await writeFile(absolutePath, content);
}

async function createQuestionFixture(testContext) {
  const projectRoot = await mkdtemp(path.join(tmpdir(), 'xqq-finalize-cli-'));
  testContext.after(() => rm(projectRoot, { recursive: true, force: true }));
  const fixtureTemplate = JSON.parse(await readFile(VALID_TEMPLATE_URL, 'utf8'));
  fixtureTemplate.questionInput.type = fixtureTemplate.questionInput.questionType;
  delete fixtureTemplate.questionInput.questionType;
  const inputContentHash = computeInputContentHash(fixtureTemplate.questionInput);
  let workflow = replaceExactTokens(fixtureTemplate, {
    __INPUT_HASH__: inputContentHash,
    __EXCERPT_HASH__: computeSha256(fixtureTemplate.analysisDocument.evidence[0].excerpt),
    __EVIDENCE_ASSET_HASH__: hashBuffer(TINY_PNG),
    __SOURCE_IMAGE_HASH__: hashBuffer(TINY_PNG),
    __PUBLISHED_IMAGE_HASH__: hashBuffer(TINY_WEBP),
  });
  workflow = replaceExactTokens(workflow, {
    __ANALYSIS_HASH__: computeReviewedContentHash(workflow.analysisDocument),
    __INDEPENDENT_HASH__: computeReviewedContentHash(workflow.independentAnswerDocument),
  });
  workflow = replaceExactTokens(workflow, {
    __REVIEW_HASH__: computeReviewedContentHash(workflow.reviewDocument),
  });

  await Promise.all([
    writeJson(projectRoot, 'tmp/ai-trainer-content-work/q001/input.json', workflow.questionInput),
    writeJson(projectRoot, 'data/ai-trainer-content/questions/q001/analysis.json', workflow.analysisDocument),
    writeJson(
      projectRoot,
      'data/ai-trainer-content/questions/q001/reviewer-independent-answer.json',
      workflow.independentAnswerDocument,
    ),
    writeJson(projectRoot, 'data/ai-trainer-content/questions/q001/review.json', workflow.reviewDocument),
    writeAsset(
      projectRoot,
      'data/ai-trainer-content/questions/q001/evidence/page-007.png',
      TINY_PNG,
    ),
    writeAsset(
      projectRoot,
      'data/ai-trainer-content/questions/q001/visuals/prompt-v1.txt',
      PROMPT_TEXT,
    ),
    writeAsset(
      projectRoot,
      'data/ai-trainer-content/questions/q001/visuals/teaching-source.png',
      TINY_PNG,
    ),
    writeAsset(projectRoot, 'data/raw/images/ai-trainer-q001-teaching.webp', TINY_WEBP),
  ]);
  const sourceCatalog = {
    schemaVersion: 1,
    sources: [{
      sourceId: workflow.analysisDocument.evidence[0].sourceId,
      status: 'available',
      allowedEvidenceUses: ['answer-fact'],
      landingPageUrl: workflow.analysisDocument.evidence[0].sourceUrl,
      artifactUrl: workflow.analysisDocument.evidence[0].sourceUrl,
    }],
  };
  return {
    projectRoot,
    workflow,
    sourceCatalog,
    contentPath: path.join(
      projectRoot,
      'data',
      'ai-trainer-content',
      'questions',
      'q001',
      'content.json',
    ),
    createRunner: (testDependencies = {}) => createFinalizeQuestionContentCliForTesting({
      projectRoot,
      sourceCatalog,
    }, testDependencies),
    runFinalization: createFinalizeQuestionContentCliForTesting({ projectRoot, sourceCatalog }),
  };
}

async function pathExists(filePath) {
  try {
    await lstat(filePath);
    return true;
  } catch (error) {
    if (error?.code === 'ENOENT') return false;
    throw error;
  }
}

async function assertNoContentTransactionDebris(contentPath) {
  const questionDirectoryEntries = await readdir(path.dirname(contentPath));
  assert.ok(questionDirectoryEntries.every((entryName) => (
    entryName === 'content.json'
      || !entryName.startsWith('content.json.')
  )));
}

async function waitForPath(filePath, timeoutMilliseconds = 5_000) {
  const deadline = Date.now() + timeoutMilliseconds;
  while (Date.now() < deadline) {
    if (await pathExists(filePath)) return;
    await delay(25);
  }
  assert.fail('子进程未在时限内进入题级锁');
}

function runFinalizerWorker(workerArguments) {
  const childProcess = spawn(process.execPath, [
    fileURLToPath(FINALIZER_WORKER_URL),
    ...workerArguments,
  ], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let standardOutput = '';
  let standardError = '';
  childProcess.stdout.setEncoding('utf8');
  childProcess.stderr.setEncoding('utf8');
  childProcess.stdout.on('data', (chunk) => { standardOutput += chunk; });
  childProcess.stderr.on('data', (chunk) => { standardError += chunk; });
  const completion = new Promise((resolve, reject) => {
    childProcess.once('error', reject);
    childProcess.once('exit', (exitCode) => {
      try {
        assert.equal(exitCode, 0, standardError);
        resolve(JSON.parse(standardOutput));
      } catch (error) {
        reject(error);
      }
    });
  });
  return { childProcess, completion };
}

function runFinalizerCrashWorker(workerArguments) {
  const childProcess = spawn(process.execPath, [
    fileURLToPath(FINALIZER_CRASH_WORKER_URL),
    ...workerArguments,
  ], {
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  let standardError = '';
  childProcess.stderr.setEncoding('utf8');
  childProcess.stderr.on('data', (chunk) => { standardError += chunk; });
  const completion = new Promise((resolve, reject) => {
    childProcess.once('error', reject);
    childProcess.once('exit', (exitCode) => resolve({ exitCode, standardError }));
  });
  return { childProcess, completion };
}

async function markFinalizationLockStale(projectRoot, questionNumber = 1) {
  const lockNodePath = path.join(
    projectRoot,
    'tmp',
    'ai-trainer-finalization-locks',
    `q${String(questionNumber).padStart(3, '0')}.lock`,
  );
  const staleTimestamp = new Date(Date.now() - 10_000);
  await utimes(lockNodePath, staleTimestamp, staleTimestamp);
}

async function forceCrashWorker(crashWorker, readyPath) {
  await waitForPath(readyPath);
  crashWorker.childProcess.kill();
  const crashResult = await crashWorker.completion;
  assert.notEqual(crashResult.exitCode, 87, crashResult.standardError);
}

function createCompromisableQuestionLockProvider() {
  const compromisedError = Object.assign(new Error('controlled compromised lease'), {
    code: 'FINALIZATION_LOCK_COMPROMISED',
  });
  let compromised = false;
  return {
    compromisedError,
    compromise() {
      compromised = true;
    },
    questionLockProvider: {
      async acquire({ lockTargetPath }) {
        const lockNodePath = `${lockTargetPath}.lock`;
        await mkdir(lockNodePath);
        return {
          assertHealthy() {
            if (compromised) throw compromisedError;
          },
          async release() {
            await rm(lockNodePath, { recursive: true, force: true });
          },
        };
      },
    },
  };
}

function createTransactionRecordForTesting({
  status,
  transactionId,
  operation,
  inputContentHash,
  originalContentBytes,
  candidateContentBytes,
}) {
  return {
    schemaVersion: 1,
    status,
    transactionId,
    questionNumber: 1,
    inputContentHash,
    operation,
    originalContentSha256: originalContentBytes === null
      ? null
      : hashBuffer(originalContentBytes),
    candidateContentSha256: hashBuffer(candidateContentBytes),
    temporaryFileName: `content.json.${transactionId}.tmp`,
    backupFileName: operation === 'replace'
      ? `content.json.${transactionId}.backup`
      : null,
    journalTemporaryFileName: `content.json.${transactionId}.journal.tmp`,
    commitTemporaryFileName: `content.json.${transactionId}.commit.tmp`,
  };
}

test('parses exactly one question number and mutually exclusive check or replace modes', () => {
  assert.deepEqual(parseFinalizeQuestionCommandArguments(['--question-number', '1']), {
    questionNumber: 1,
    check: false,
    replace: false,
  });
  assert.deepEqual(parseFinalizeQuestionCommandArguments(['--check', '--question-number', '500']), {
    questionNumber: 500,
    check: true,
    replace: false,
  });
  assert.deepEqual(parseFinalizeQuestionCommandArguments(['--question-number', '39', '--replace']), {
    questionNumber: 39,
    check: false,
    replace: true,
  });

  for (const invalidArguments of [
    [],
    ['--question-number'],
    ['--question-number', '0'],
    ['--question-number', '501'],
    ['--question-number', '1.5'],
    ['--question-number', '1', '--question-number', '2'],
    ['--question-number', '1', '--check', '--replace'],
    ['--question-number', '1', '--check', '--check'],
    ['--question-number', '1', '--project-root', 'elsewhere'],
    ['--question-number', '1', '--source-catalog', 'fake.json'],
    ['--question-number', '1', '--path', 'content.json'],
  ]) {
    assert.throws(
      () => parseFinalizeQuestionCommandArguments(invalidArguments),
      (error) => ['INVALID_ARGUMENT', 'INVALID_QUESTION_NUMBER'].includes(error?.code),
      invalidArguments.join(' '),
    );
  }
});

test('production CLI imports only the canonical finalizer and exposes the npm command', async () => {
  const [cliSource, productionModuleSource, packageJson, readme] = await Promise.all([
    readFile(PRODUCTION_CLI_URL, 'utf8'),
    readFile(PRODUCTION_FINALIZER_CLI_MODULE_URL, 'utf8'),
    readFile(PACKAGE_JSON_URL, 'utf8').then(JSON.parse),
    readFile(README_URL, 'utf8'),
  ]);
  assert.match(cliSource, /from '\.\/ai-trainer-content\/finalize-cli\.mjs'/u);
  assert.match(productionModuleSource, /from '\.\/finalize\.mjs'/u);
  assert.match(productionModuleSource, /finalizeReviewedQuestionContent/u);
  assert.doesNotMatch(
    `${cliSource}\n${productionModuleSource}`,
    /test-helper|ForTesting|afterPublish|afterBackupCreated|afterRecovery|afterLockAcquired|afterCommitTemporaryWritten|lockProvider.*finalizationOptions/iu,
  );
  assert.equal(
    packageJson.scripts['ai-trainer:finalize'],
    'node scripts/finalize-ai-trainer-question-content.mjs',
  );
  assert.match(readme, /npm run ai-trainer:finalize -- --question-number 39/u);
  assert.match(readme, /--check.*--replace|--replace.*--check/su);
  const productionModule = await import(PRODUCTION_FINALIZER_CLI_MODULE_URL);
  assert.deepEqual(Object.keys(productionModule), ['finalizeQuestionContent']);
  for (const injectedOptions of [
    { questionNumber: 1, projectRoot: 'forbidden' },
    { questionNumber: 1, sourceCatalog: {} },
    { questionNumber: 1, afterPublish() {} },
    { questionNumber: 1, questionLockProvider: {} },
  ]) {
    await assert.rejects(
      productionModule.finalizeQuestionContent(injectedOptions),
      (error) => error?.code === 'INVALID_ARGUMENT',
    );
  }
});

test('creates content atomically and treats byte-identical reruns as idempotent', async (testContext) => {
  const fixture = await createQuestionFixture(testContext);
  const createdResult = await fixture.runFinalization({ questionNumber: 1 });
  assert.equal(createdResult.action, 'created');
  const originalBytes = await readFile(fixture.contentPath, 'utf8');
  const originalStats = await stat(fixture.contentPath);
  assert.ok(originalBytes.endsWith('\n'));

  const unchangedResult = await fixture.runFinalization({ questionNumber: 1 });
  const unchangedStats = await stat(fixture.contentPath);
  assert.equal(unchangedResult.action, 'unchanged');
  assert.equal(await readFile(fixture.contentPath, 'utf8'), originalBytes);
  assert.equal(unchangedStats.mtimeMs, originalStats.mtimeMs);
  assert.ok((await readdir(path.dirname(fixture.contentPath))).every((entry) => !entry.endsWith('.tmp')));
});

test('check mode requires exact deterministic bytes and never writes', async (testContext) => {
  const fixture = await createQuestionFixture(testContext);
  await assert.rejects(
    fixture.runFinalization({ questionNumber: 1, check: true }),
    (error) => error?.code === 'CONTENT_MISSING',
  );
  assert.equal(await pathExists(fixture.contentPath), false);

  await fixture.runFinalization({ questionNumber: 1 });
  const originalStats = await stat(fixture.contentPath);
  const checkedResult = await fixture.runFinalization({ questionNumber: 1, check: true });
  const checkedStats = await stat(fixture.contentPath);
  assert.equal(checkedResult.action, 'checked');
  assert.equal(checkedStats.mtimeMs, originalStats.mtimeMs);

  await writeFile(fixture.contentPath, `${await readFile(fixture.contentPath, 'utf8')} `, 'utf8');
  const driftedBytes = await readFile(fixture.contentPath, 'utf8');
  await assert.rejects(
    fixture.runFinalization({ questionNumber: 1, check: true }),
    (error) => error?.code === 'CONTENT_DRIFT',
  );
  assert.equal(await readFile(fixture.contentPath, 'utf8'), driftedBytes);
});

test('default refuses drift while replace atomically restores only the same input anchor', async (testContext) => {
  const fixture = await createQuestionFixture(testContext);
  await fixture.runFinalization({ questionNumber: 1 });
  const canonicalBytes = await readFile(fixture.contentPath, 'utf8');
  const driftedDocument = JSON.parse(canonicalBytes);
  driftedDocument.explanation.memoryAid = '同一输入锚点下的人为漂移。';
  await writeFile(fixture.contentPath, `${JSON.stringify(driftedDocument, null, 2)}\n`, 'utf8');
  const driftedBytes = await readFile(fixture.contentPath, 'utf8');

  await assert.rejects(
    fixture.runFinalization({ questionNumber: 1 }),
    (error) => error?.code === 'CONTENT_DRIFT',
  );
  assert.equal(await readFile(fixture.contentPath, 'utf8'), driftedBytes);

  const replacedResult = await fixture.runFinalization({ questionNumber: 1, replace: true });
  assert.equal(replacedResult.action, 'replaced');
  assert.equal(await readFile(fixture.contentPath, 'utf8'), canonicalBytes);

  const wrongAnchorDocument = JSON.parse(canonicalBytes);
  wrongAnchorDocument.questionNumber = 2;
  await writeFile(fixture.contentPath, `${JSON.stringify(wrongAnchorDocument, null, 2)}\n`, 'utf8');
  const wrongAnchorBytes = await readFile(fixture.contentPath, 'utf8');
  await assert.rejects(
    fixture.runFinalization({ questionNumber: 1, replace: true }),
    (error) => error?.code === 'CONTENT_REPLACEMENT_ANCHOR_MISMATCH',
  );
  assert.equal(await readFile(fixture.contentPath, 'utf8'), wrongAnchorBytes);
});

test('rejects missing or unsafe workflow documents without creating partial content', async (testContext) => {
  await testContext.test('missing required review', async (subtestContext) => {
    const fixture = await createQuestionFixture(subtestContext);
    await rm(path.join(path.dirname(fixture.contentPath), 'review.json'));
    await assert.rejects(
      fixture.runFinalization({ questionNumber: 1 }),
      (error) => error?.code === 'MISSING_REVIEW_DOCUMENT',
    );
    assert.equal(await pathExists(fixture.contentPath), false);
  });

  await testContext.test('symlinked required document', async (subtestContext) => {
    const fixture = await createQuestionFixture(subtestContext);
    const reviewPath = path.join(path.dirname(fixture.contentPath), 'review.json');
    const outsideReviewPath = path.join(fixture.projectRoot, 'outside-review.json');
    await rename(reviewPath, outsideReviewPath);
    try {
      await symlink(outsideReviewPath, reviewPath, 'file');
    } catch (error) {
      if (process.platform === 'win32' && ['EPERM', 'EACCES'].includes(error?.code)) {
        subtestContext.skip('当前 Windows 权限不允许创建文件符号链接');
        return;
      }
      throw error;
    }
    await assert.rejects(
      fixture.runFinalization({ questionNumber: 1 }),
      (error) => error?.code === 'UNSAFE_FINALIZATION_PATH',
    );
    assert.equal(await pathExists(fixture.contentPath), false);
  });

  await testContext.test('junction escape in the formal question directory', async (subtestContext) => {
    const fixture = await createQuestionFixture(subtestContext);
    const formalQuestionRoot = path.dirname(fixture.contentPath);
    const outsideRoot = await mkdtemp(path.join(tmpdir(), 'xqq-finalize-cli-outside-'));
    subtestContext.after(() => rm(outsideRoot, { recursive: true, force: true }));
    const outsideQuestionRoot = path.join(outsideRoot, 'q001');
    await rename(formalQuestionRoot, outsideQuestionRoot);
    try {
      await symlink(
        outsideQuestionRoot,
        formalQuestionRoot,
        process.platform === 'win32' ? 'junction' : 'dir',
      );
    } catch (error) {
      if (process.platform === 'win32' && ['EPERM', 'EACCES'].includes(error?.code)) {
        subtestContext.skip('当前 Windows 权限不允许创建目录联接');
        return;
      }
      throw error;
    }
    await assert.rejects(
      fixture.runFinalization({ questionNumber: 1 }),
      (error) => error?.code === 'UNSAFE_FINALIZATION_PATH',
    );
  });
});

test('finalizer failure leaves the target absent and no temporary file behind', async (testContext) => {
  const fixture = await createQuestionFixture(testContext);
  fixture.workflow.reviewDocument.reviewedContentHash = ZERO_HASH;
  await writeJson(
    fixture.projectRoot,
    'data/ai-trainer-content/questions/q001/review.json',
    fixture.workflow.reviewDocument,
  );
  await assert.rejects(
    fixture.runFinalization({ questionNumber: 1 }),
    (error) => error?.code === 'STALE_ANALYSIS_REVIEW',
  );
  assert.equal(await pathExists(fixture.contentPath), false);
  assert.ok((await readdir(path.dirname(fixture.contentPath))).every((entry) => !entry.endsWith('.tmp')));
});

test('safe CLI errors never expose absolute paths', async (testContext) => {
  const fixture = await createQuestionFixture(testContext);
  const unsafeError = new Error(`Cannot read ${fixture.projectRoot}`);
  unsafeError.code = 'MISSING_REVIEW_DOCUMENT';
  const formattedError = formatSafeFinalizeQuestionCliError(unsafeError);
  assert.match(formattedError, /^MISSING_REVIEW_DOCUMENT: /u);
  assert.ok(!formattedError.includes(fixture.projectRoot));
  assert.doesNotMatch(formattedError, /[A-Za-z]:[\\/]/u);
});

test('rolls back a newly published content file when locked post-write revalidation fails', async (testContext) => {
  const fixture = await createQuestionFixture(testContext);
  const reviewPath = path.join(path.dirname(fixture.contentPath), 'review.json');
  const runWithWorkflowMutation = fixture.createRunner({
    async afterPublish() {
      const changedReview = JSON.parse(await readFile(reviewPath, 'utf8'));
      changedReview.reviewedContentHash = ZERO_HASH;
      await writeFile(reviewPath, `${JSON.stringify(changedReview, null, 2)}\n`, 'utf8');
    },
  });

  await assert.rejects(
    runWithWorkflowMutation({ questionNumber: 1 }),
    (error) => error?.code === 'STALE_ANALYSIS_REVIEW',
  );
  assert.equal(await pathExists(fixture.contentPath), false);
  await assertNoContentTransactionDebris(fixture.contentPath);
});

test('restores exact previous bytes when replacement post-write revalidation fails', async (testContext) => {
  const fixture = await createQuestionFixture(testContext);
  await fixture.runFinalization({ questionNumber: 1 });
  const driftedContent = JSON.parse(await readFile(fixture.contentPath, 'utf8'));
  driftedContent.explanation.memoryAid = '需要在事务失败时恢复的原始漂移字节。';
  const driftedBytes = `${JSON.stringify(driftedContent, null, 2)}\n`;
  await writeFile(fixture.contentPath, driftedBytes, 'utf8');
  const reviewPath = path.join(path.dirname(fixture.contentPath), 'review.json');
  const runWithWorkflowMutation = fixture.createRunner({
    async afterPublish() {
      const changedReview = JSON.parse(await readFile(reviewPath, 'utf8'));
      changedReview.reviewedContentHash = ZERO_HASH;
      await writeFile(reviewPath, `${JSON.stringify(changedReview, null, 2)}\n`, 'utf8');
    },
  });

  await assert.rejects(
    runWithWorkflowMutation({ questionNumber: 1, replace: true }),
    (error) => error?.code === 'STALE_ANALYSIS_REVIEW',
  );
  assert.equal(await readFile(fixture.contentPath, 'utf8'), driftedBytes);
  await assertNoContentTransactionDebris(fixture.contentPath);
});

test('keeps publication failure primary and attaches rollback failures as secondary errors', async (testContext) => {
  const fixture = await createQuestionFixture(testContext);
  await fixture.runFinalization({ questionNumber: 1 });
  const driftedContent = JSON.parse(await readFile(fixture.contentPath, 'utf8'));
  driftedContent.explanation.memoryAid = '回滚失败测试锚点。';
  await writeFile(fixture.contentPath, `${JSON.stringify(driftedContent, null, 2)}\n`, 'utf8');
  const primaryFailure = Object.assign(new Error('injected publication verification failure'), {
    code: 'INJECTED_POST_PUBLISH_FAILURE',
  });
  const secondaryFailure = Object.assign(new Error('injected restore failure'), {
    code: 'INJECTED_RESTORE_FAILURE',
  });
  const runWithRollbackFailure = fixture.createRunner({
    afterPublish() {
      throw primaryFailure;
    },
    fileOperations: {
      async restoreBackup() {
        throw secondaryFailure;
      },
    },
  });

  await assert.rejects(
    runWithRollbackFailure({ questionNumber: 1, replace: true }),
    (error) => {
      assert.equal(error, primaryFailure);
      assert.ok(error.secondaryErrors?.includes(secondaryFailure));
      return true;
    },
  );
});

test('rolls back create when temporary cleanup fails after publication', async (testContext) => {
  const fixture = await createQuestionFixture(testContext);
  const cleanupFailure = Object.assign(new Error('injected temporary cleanup failure'), {
    code: 'INJECTED_TEMPORARY_CLEANUP_FAILURE',
  });
  let cleanupAttemptCount = 0;
  const runWithCleanupFailure = fixture.createRunner({
    fileOperations: {
      async removeTemporary(temporaryPath) {
        cleanupAttemptCount += 1;
        if (cleanupAttemptCount === 1) throw cleanupFailure;
        await rm(temporaryPath, { force: true });
      },
    },
  });

  await assert.rejects(
    runWithCleanupFailure({ questionNumber: 1 }),
    (error) => error === cleanupFailure,
  );
  assert.equal(await pathExists(fixture.contentPath), false);
  await assertNoContentTransactionDebris(fixture.contentPath);
});

test('commits with a cleanup warning and lets the next locked run remove committed orphans', async (testContext) => {
  const fixture = await createQuestionFixture(testContext);
  await fixture.runFinalization({ questionNumber: 1 });
  const driftedContent = JSON.parse(await readFile(fixture.contentPath, 'utf8'));
  driftedContent.explanation.memoryAid = '备份清理失败时必须恢复的旧字节。';
  const driftedBytes = `${JSON.stringify(driftedContent, null, 2)}\n`;
  await writeFile(fixture.contentPath, driftedBytes, 'utf8');
  const cleanupFailure = Object.assign(new Error('injected backup cleanup failure'), {
    code: 'INJECTED_BACKUP_CLEANUP_FAILURE',
  });
  const runWithBackupCleanupFailure = fixture.createRunner({
    fileOperations: {
      async removeCommittedBackup() {
        throw cleanupFailure;
      },
    },
  });

  const replacementResult = await runWithBackupCleanupFailure({
    questionNumber: 1,
    replace: true,
  });
  assert.equal(replacementResult.action, 'replaced');
  assert.deepEqual(replacementResult.warnings, ['CONTENT_TRANSACTION_CLEANUP_FAILED']);
  assert.notEqual(await readFile(fixture.contentPath, 'utf8'), driftedBytes);

  const recoveryResult = await fixture.runFinalization({ questionNumber: 1, check: true });
  assert.equal(recoveryResult.action, 'checked');
  await assertNoContentTransactionDebris(fixture.contentPath);
});

test('rolls back publication when the held finalization lease becomes compromised', async (testContext) => {
  const fixture = await createQuestionFixture(testContext);
  const compromisedError = Object.assign(new Error('safe compromised lease'), {
    code: 'FINALIZATION_LOCK_COMPROMISED',
  });
  let compromised = false;
  const questionLockProvider = {
    async acquire({ lockTargetPath }) {
      const lockNodePath = `${lockTargetPath}.lock`;
      await mkdir(lockNodePath);
      return {
        assertHealthy() {
          if (compromised) throw compromisedError;
        },
        async release() {
          await rm(lockNodePath, { recursive: true, force: true });
        },
      };
    },
  };
  const runWithCompromisedLease = fixture.createRunner({
    questionLockProvider,
    afterPublish() {
      compromised = true;
    },
  });

  await assert.rejects(
    runWithCompromisedLease({ questionNumber: 1 }),
    (error) => error === compromisedError,
  );
  assert.equal(await pathExists(fixture.contentPath), false);
  await assertNoContentTransactionDebris(fixture.contentPath);
});

test('rechecks the lease after commit metadata fsync and before creating the commit marker', async (testContext) => {
  for (const operation of ['create', 'replace']) {
    await testContext.test(operation, async (subtestContext) => {
      const fixture = await createQuestionFixture(subtestContext);
      let previousBytes = null;
      if (operation === 'replace') {
        await fixture.runFinalization({ questionNumber: 1 });
        const previousContent = JSON.parse(await readFile(fixture.contentPath, 'utf8'));
        previousContent.explanation.memoryAid = 'commit marker 前失锁必须恢复的旧字节。';
        previousBytes = `${JSON.stringify(previousContent, null, 2)}\n`;
        await writeFile(fixture.contentPath, previousBytes, 'utf8');
      }
      const compromiseController = createCompromisableQuestionLockProvider();
      const finalizationRunner = fixture.createRunner({
        questionLockProvider: compromiseController.questionLockProvider,
        afterCommitTemporaryWritten() {
          compromiseController.compromise();
        },
      });

      await assert.rejects(
        finalizationRunner({
          questionNumber: 1,
          replace: operation === 'replace',
        }),
        (error) => error === compromiseController.compromisedError,
      );
      const currentBytes = await pathExists(fixture.contentPath)
        ? await readFile(fixture.contentPath, 'utf8')
        : null;
      assert.equal(currentBytes, previousBytes);
      await assertNoContentTransactionDebris(fixture.contentPath);
    });
  }
});

test('rejects an unsafe finalization lock node before reading or publishing content', async (testContext) => {
  const fixture = await createQuestionFixture(testContext);
  const lockRoot = path.join(
    fixture.projectRoot,
    'tmp',
    'ai-trainer-finalization-locks',
  );
  await mkdir(lockRoot, { recursive: true });
  await writeFile(path.join(lockRoot, 'q001.lock'), 'unsafe lock node', 'utf8');

  await assert.rejects(
    fixture.runFinalization({ questionNumber: 1 }),
    (error) => error?.code === 'FINALIZATION_LOCK_FAILED',
  );
  assert.equal(await pathExists(fixture.contentPath), false);
});

test('rejects a finalization lock directory junction that escapes the project root', async (testContext) => {
  const fixture = await createQuestionFixture(testContext);
  const outsideLockRoot = await mkdtemp(path.join(tmpdir(), 'xqq-finalize-lock-outside-'));
  testContext.after(() => rm(outsideLockRoot, { recursive: true, force: true }));
  const lockRoot = path.join(
    fixture.projectRoot,
    'tmp',
    'ai-trainer-finalization-locks',
  );
  try {
    await symlink(
      outsideLockRoot,
      lockRoot,
      process.platform === 'win32' ? 'junction' : 'dir',
    );
  } catch (error) {
    if (process.platform === 'win32' && ['EPERM', 'EACCES'].includes(error?.code)) {
      testContext.skip('当前 Windows 权限不允许创建目录联接');
      return;
    }
    throw error;
  }

  await assert.rejects(
    fixture.runFinalization({ questionNumber: 1 }),
    (error) => error?.code === 'FINALIZATION_LOCK_FAILED',
  );
  assert.equal(await pathExists(fixture.contentPath), false);
});

test('serializes same-process replacement so the later caller observes committed bytes', async (testContext) => {
  const fixture = await createQuestionFixture(testContext);
  await fixture.runFinalization({ questionNumber: 1 });
  const driftedContent = JSON.parse(await readFile(fixture.contentPath, 'utf8'));
  driftedContent.explanation.memoryAid = '同进程并发替换锚点。';
  await writeFile(fixture.contentPath, `${JSON.stringify(driftedContent, null, 2)}\n`, 'utf8');
  let releaseFirstLock;
  const firstLockCanFinish = new Promise((resolve) => { releaseFirstLock = resolve; });
  let firstLockAcquired;
  const firstLockWasAcquired = new Promise((resolve) => { firstLockAcquired = resolve; });
  const firstRunner = fixture.createRunner({
    async afterLockAcquired() {
      firstLockAcquired();
      await firstLockCanFinish;
    },
  });

  const firstFinalization = firstRunner({ questionNumber: 1, replace: true });
  await firstLockWasAcquired;
  const secondFinalization = fixture.runFinalization({ questionNumber: 1, replace: true });
  releaseFirstLock();
  const results = await Promise.all([firstFinalization, secondFinalization]);
  assert.deepEqual(results.map((result) => result.action).sort(), ['replaced', 'unchanged']);
  await assertNoContentTransactionDebris(fixture.contentPath);
});

test('serializes cross-process replacement without allowing stale writers to overwrite', async (testContext) => {
  const fixture = await createQuestionFixture(testContext);
  await fixture.runFinalization({ questionNumber: 1 });
  const driftedContent = JSON.parse(await readFile(fixture.contentPath, 'utf8'));
  driftedContent.explanation.memoryAid = '跨进程并发替换锚点。';
  await writeFile(fixture.contentPath, `${JSON.stringify(driftedContent, null, 2)}\n`, 'utf8');
  const sourceCatalogPath = path.join(fixture.projectRoot, 'source-catalog.test.json');
  const firstReadyPath = path.join(fixture.projectRoot, 'first-worker.ready');
  const releaseFirstPath = path.join(fixture.projectRoot, 'release-first-worker');
  await writeFile(sourceCatalogPath, `${JSON.stringify(fixture.sourceCatalog)}\n`, 'utf8');

  const firstWorker = runFinalizerWorker([
    fixture.projectRoot,
    sourceCatalogPath,
    '1',
    'replace',
    firstReadyPath,
    releaseFirstPath,
  ]);
  testContext.after(() => firstWorker.childProcess.kill());
  await waitForPath(firstReadyPath);
  const secondWorker = runFinalizerWorker([
    fixture.projectRoot,
    sourceCatalogPath,
    '1',
    'replace',
    '-',
    '-',
  ]);
  testContext.after(() => secondWorker.childProcess.kill());
  let secondWorkerCompleted = false;
  secondWorker.completion.then(() => { secondWorkerCompleted = true; });
  await delay(200);
  assert.equal(secondWorkerCompleted, false);
  assert.equal(await readFile(fixture.contentPath, 'utf8'), `${JSON.stringify(driftedContent, null, 2)}\n`);
  await writeFile(releaseFirstPath, 'release', 'utf8');
  const firstResult = await firstWorker.completion;
  const secondResult = await secondWorker.completion;

  assert.equal(firstResult.action, 'replaced');
  assert.equal(secondResult.action, 'unchanged');
  await assertNoContentTransactionDebris(fixture.contentPath);
});

test('keeps committed create and replace successful when lock release reports a structured warning', async (testContext) => {
  for (const operation of ['create', 'replace']) {
    for (const releaseErrorCode of [
      'FINALIZATION_LOCK_RELEASE_FAILED',
      'FINALIZATION_LOCK_COMPROMISED',
    ]) {
      await testContext.test(`${operation} ${releaseErrorCode}`, async (subtestContext) => {
        const fixture = await createQuestionFixture(subtestContext);
        let previousBytes = null;
        if (operation === 'replace') {
          await fixture.runFinalization({ questionNumber: 1 });
          const driftedContent = JSON.parse(await readFile(fixture.contentPath, 'utf8'));
          driftedContent.explanation.memoryAid = `${releaseErrorCode} 释放测试旧字节。`;
          previousBytes = `${JSON.stringify(driftedContent, null, 2)}\n`;
          await writeFile(fixture.contentPath, previousBytes, 'utf8');
        }
        const releaseError = Object.assign(new Error('safe injected release failure'), {
          code: releaseErrorCode,
        });
        const questionLockProvider = {
          async acquire({ lockTargetPath }) {
            const lockNodePath = `${lockTargetPath}.lock`;
            await mkdir(lockNodePath);
            return {
              assertHealthy() {},
              async release() {
                await rm(lockNodePath, { recursive: true, force: true });
                throw releaseError;
              },
            };
          },
        };
        const runWithReleaseFailure = fixture.createRunner({ questionLockProvider });

        const result = await runWithReleaseFailure({
          questionNumber: 1,
          replace: operation === 'replace',
        });
        assert.equal(result.action, operation === 'replace' ? 'replaced' : 'created');
        assert.deepEqual(result.warnings, [releaseErrorCode]);
        assert.notEqual(await readFile(fixture.contentPath, 'utf8'), previousBytes);
        await assertNoContentTransactionDebris(fixture.contentPath);
      });
    }
  }
});

test('throws lock release failures for check and unchanged outcomes without a publication commit', async (testContext) => {
  for (const outcome of ['check', 'unchanged']) {
    await testContext.test(outcome, async (subtestContext) => {
      const fixture = await createQuestionFixture(subtestContext);
      await fixture.runFinalization({ questionNumber: 1 });
      const expectedBytes = await readFile(fixture.contentPath, 'utf8');
      const releaseError = Object.assign(new Error('controlled release failure'), {
        code: 'FINALIZATION_LOCK_RELEASE_FAILED',
      });
      const questionLockProvider = {
        async acquire({ lockTargetPath }) {
          const lockNodePath = `${lockTargetPath}.lock`;
          await mkdir(lockNodePath);
          return {
            assertHealthy() {},
            async release() {
              await rm(lockNodePath, { recursive: true, force: true });
              throw releaseError;
            },
          };
        },
      };
      const finalizationRunner = fixture.createRunner({ questionLockProvider });

      await assert.rejects(
        finalizationRunner({
          questionNumber: 1,
          check: outcome === 'check',
        }),
        (error) => error === releaseError,
      );
      assert.equal(await readFile(fixture.contentPath, 'utf8'), expectedBytes);
      await assertNoContentTransactionDebris(fixture.contentPath);
    });
  }
});

test('never exposes a missing content path while replacement pauses after preserving the old inode', async (testContext) => {
  const fixture = await createQuestionFixture(testContext);
  await fixture.runFinalization({ questionNumber: 1 });
  const driftedContent = JSON.parse(await readFile(fixture.contentPath, 'utf8'));
  driftedContent.explanation.memoryAid = '无路径缺口观察测试旧字节。';
  const driftedBytes = `${JSON.stringify(driftedContent, null, 2)}\n`;
  await writeFile(fixture.contentPath, driftedBytes, 'utf8');
  let continueAfterBackup;
  const backupMayContinue = new Promise((resolve) => { continueAfterBackup = resolve; });
  let backupCreated;
  const backupWasCreated = new Promise((resolve) => { backupCreated = resolve; });
  const runWithPausedBackup = fixture.createRunner({
    async afterBackupCreated() {
      backupCreated();
      await backupMayContinue;
    },
  });
  let stopObserving = false;
  let missingObservationCount = 0;
  const observedBytes = new Set();
  const observer = (async () => {
    while (!stopObserving) {
      try {
        observedBytes.add(await readFile(fixture.contentPath, 'utf8'));
      } catch (error) {
        if (error?.code === 'ENOENT') missingObservationCount += 1;
        else throw error;
      }
      await delay(1);
    }
  })();

  const replacement = runWithPausedBackup({ questionNumber: 1, replace: true });
  await backupWasCreated;
  await delay(150);
  assert.equal(await readFile(fixture.contentPath, 'utf8'), driftedBytes);
  continueAfterBackup();
  const result = await replacement;
  stopObserving = true;
  await observer;
  assert.equal(result.action, 'replaced');
  assert.equal(missingObservationCount, 0);
  assert.ok(observedBytes.has(driftedBytes));
  assert.ok(observedBytes.has(await readFile(fixture.contentPath, 'utf8')));
});

test('recovers a replace crash after backup creation before starting a new transaction', async (testContext) => {
  const fixture = await createQuestionFixture(testContext);
  await fixture.runFinalization({ questionNumber: 1 });
  const driftedContent = JSON.parse(await readFile(fixture.contentPath, 'utf8'));
  driftedContent.explanation.memoryAid = 'backup 后崩溃恢复旧字节。';
  const driftedBytes = `${JSON.stringify(driftedContent, null, 2)}\n`;
  await writeFile(fixture.contentPath, driftedBytes, 'utf8');
  const sourceCatalogPath = path.join(fixture.projectRoot, 'source-catalog.crash.test.json');
  const crashReadyPath = path.join(fixture.projectRoot, 'crash-after-backup.ready');
  await writeFile(sourceCatalogPath, `${JSON.stringify(fixture.sourceCatalog)}\n`, 'utf8');
  const crashWorker = runFinalizerCrashWorker([
    fixture.projectRoot,
    sourceCatalogPath,
    '1',
    'replace',
    'after-backup',
    crashReadyPath,
  ]);
  testContext.after(() => crashWorker.childProcess.kill());
  await forceCrashWorker(crashWorker, crashReadyPath);
  assert.equal(await readFile(fixture.contentPath, 'utf8'), driftedBytes);
  await markFinalizationLockStale(fixture.projectRoot);
  let bytesAfterRecovery;
  const recoveryRunner = fixture.createRunner({
    async afterRecovery() {
      bytesAfterRecovery = await readFile(fixture.contentPath, 'utf8');
    },
  });

  const result = await recoveryRunner({ questionNumber: 1, replace: true });
  assert.equal(bytesAfterRecovery, driftedBytes);
  assert.equal(result.action, 'replaced');
  await assertNoContentTransactionDebris(fixture.contentPath);
});

for (const crashOperation of ['create', 'replace']) {
  test(`recovers a ${crashOperation} crash after atomic publication before validation`, async (testContext) => {
    const fixture = await createQuestionFixture(testContext);
    let previousBytes = null;
    if (crashOperation === 'replace') {
      await fixture.runFinalization({ questionNumber: 1 });
      const driftedContent = JSON.parse(await readFile(fixture.contentPath, 'utf8'));
      driftedContent.explanation.memoryAid = 'publish 后崩溃恢复旧字节。';
      previousBytes = `${JSON.stringify(driftedContent, null, 2)}\n`;
      await writeFile(fixture.contentPath, previousBytes, 'utf8');
    }
    const sourceCatalogPath = path.join(fixture.projectRoot, 'source-catalog.crash.test.json');
    const crashReadyPath = path.join(
      fixture.projectRoot,
      `crash-${crashOperation}-after-publish.ready`,
    );
    await writeFile(sourceCatalogPath, `${JSON.stringify(fixture.sourceCatalog)}\n`, 'utf8');
    const crashWorker = runFinalizerCrashWorker([
      fixture.projectRoot,
      sourceCatalogPath,
      '1',
      crashOperation,
      'after-publish',
      crashReadyPath,
    ]);
    testContext.after(() => crashWorker.childProcess.kill());
    await forceCrashWorker(crashWorker, crashReadyPath);
    await markFinalizationLockStale(fixture.projectRoot);
    let observedRecoveryState = 'not-observed';
    const recoveryRunner = fixture.createRunner({
      async afterRecovery() {
        observedRecoveryState = await pathExists(fixture.contentPath)
          ? await readFile(fixture.contentPath, 'utf8')
          : null;
      },
    });

    const result = await recoveryRunner({
      questionNumber: 1,
      replace: crashOperation === 'replace',
    });
    assert.equal(observedRecoveryState, previousBytes);
    assert.equal(result.action, crashOperation === 'replace' ? 'replaced' : 'created');
    await assertNoContentTransactionDebris(fixture.contentPath);
  });
}

test('restores a lone orphan backup and removes orphan temporary files before finalizing', async (testContext) => {
  const fixture = await createQuestionFixture(testContext);
  await fixture.runFinalization({ questionNumber: 1 });
  const driftedContent = JSON.parse(await readFile(fixture.contentPath, 'utf8'));
  driftedContent.explanation.memoryAid = '无 journal 的孤儿备份恢复字节。';
  const driftedBytes = `${JSON.stringify(driftedContent, null, 2)}\n`;
  await writeFile(fixture.contentPath, driftedBytes, 'utf8');
  const orphanBackupPath = path.join(
    path.dirname(fixture.contentPath),
    `content.json.${randomUUID()}.backup`,
  );
  const orphanTemporaryPath = path.join(
    path.dirname(fixture.contentPath),
    `content.json.${randomUUID()}.tmp`,
  );
  await rename(fixture.contentPath, orphanBackupPath);
  await writeFile(orphanTemporaryPath, 'unpublished candidate', 'utf8');
  let observedRecoveryBytes;
  const recoveryRunner = fixture.createRunner({
    async afterRecovery() {
      observedRecoveryBytes = await readFile(fixture.contentPath, 'utf8');
    },
  });

  const result = await recoveryRunner({ questionNumber: 1, replace: true });
  assert.equal(observedRecoveryBytes, driftedBytes);
  assert.equal(result.action, 'replaced');
  await assertNoContentTransactionDebris(fixture.contentPath);
});

test('ignores transaction-like files whose identifier is not a canonical UUID v4', async (testContext) => {
  const fixture = await createQuestionFixture(testContext);
  await fixture.runFinalization({ questionNumber: 1 });
  const malformedTransactionArtifactPath = path.join(
    path.dirname(fixture.contentPath),
    'content.json.00000000-0000-0000-0000-000000000000.tmp',
  );
  await writeFile(malformedTransactionArtifactPath, 'unrelated bytes', 'utf8');

  const result = await fixture.runFinalization({ questionNumber: 1, check: true });

  assert.equal(result.action, 'checked');
  assert.equal(await pathExists(malformedTransactionArtifactPath), true);
});

test('maps an orphan-backup restore failure to the stable transaction recovery error', async (testContext) => {
  const fixture = await createQuestionFixture(testContext);
  await fixture.runFinalization({ questionNumber: 1 });
  const orphanBackupPath = path.join(
    path.dirname(fixture.contentPath),
    `content.json.${randomUUID()}.backup`,
  );
  await rename(fixture.contentPath, orphanBackupPath);
  const rawRestoreError = Object.assign(new Error('injected platform restore failure'), {
    code: 'EACCES',
  });
  const recoveryRunner = fixture.createRunner({
    fileOperations: {
      async restoreBackup() {
        throw rawRestoreError;
      },
    },
  });

  await assert.rejects(
    recoveryRunner({ questionNumber: 1, replace: true }),
    (error) => error?.code === 'CONTENT_TRANSACTION_RECOVERY_FAILED'
      && error.cause === rawRestoreError,
  );
  assert.equal(await pathExists(fixture.contentPath), false);
  assert.equal(await pathExists(orphanBackupPath), true);
});

test('stops pending-create recovery immediately after the lease becomes compromised', async (testContext) => {
  const fixture = await createQuestionFixture(testContext);
  await fixture.runFinalization({ questionNumber: 1 });
  const candidateContentBytes = await readFile(fixture.contentPath, 'utf8');
  const candidateContent = JSON.parse(candidateContentBytes);
  const transactionId = randomUUID();
  const transactionRecord = createTransactionRecordForTesting({
    status: 'pending',
    transactionId,
    operation: 'create',
    inputContentHash: candidateContent.inputContentHash,
    originalContentBytes: null,
    candidateContentBytes,
  });
  const questionDirectoryPath = path.dirname(fixture.contentPath);
  const journalPath = path.join(questionDirectoryPath, TRANSACTION_JOURNAL_FILE_NAME);
  const temporaryPath = path.join(questionDirectoryPath, transactionRecord.temporaryFileName);
  await writeFile(journalPath, `${JSON.stringify(transactionRecord, null, 2)}\n`, 'utf8');
  await writeFile(temporaryPath, candidateContentBytes, 'utf8');
  const compromiseController = createCompromisableQuestionLockProvider();
  const observedMutations = [];
  const recoveryRunner = fixture.createRunner({
    questionLockProvider: compromiseController.questionLockProvider,
    afterRecoveryMutation(mutationName) {
      observedMutations.push(mutationName);
      compromiseController.compromise();
    },
  });

  await assert.rejects(
    recoveryRunner({ questionNumber: 1 }),
    (error) => error === compromiseController.compromisedError,
  );
  assert.deepEqual(observedMutations, ['remove-pending-created-content']);
  assert.equal(await pathExists(fixture.contentPath), false);
  assert.equal(await pathExists(journalPath), true);
  assert.equal(await pathExists(temporaryPath), true);

  const recoveredResult = await fixture.runFinalization({ questionNumber: 1 });
  assert.equal(recoveredResult.action, 'created');
  await assertNoContentTransactionDebris(fixture.contentPath);
});

test('stops pending-replace recovery immediately after the lease becomes compromised', async (testContext) => {
  const fixture = await createQuestionFixture(testContext);
  await fixture.runFinalization({ questionNumber: 1 });
  const candidateContentBytes = await readFile(fixture.contentPath, 'utf8');
  const candidateContent = JSON.parse(candidateContentBytes);
  const originalContent = clone(candidateContent);
  originalContent.explanation.memoryAid = 'pending replace 失锁后必须保留的旧字节。';
  const originalContentBytes = `${JSON.stringify(originalContent, null, 2)}\n`;
  const transactionId = randomUUID();
  const transactionRecord = createTransactionRecordForTesting({
    status: 'pending',
    transactionId,
    operation: 'replace',
    inputContentHash: candidateContent.inputContentHash,
    originalContentBytes,
    candidateContentBytes,
  });
  const questionDirectoryPath = path.dirname(fixture.contentPath);
  const journalPath = path.join(questionDirectoryPath, TRANSACTION_JOURNAL_FILE_NAME);
  const temporaryPath = path.join(questionDirectoryPath, transactionRecord.temporaryFileName);
  const backupPath = path.join(questionDirectoryPath, transactionRecord.backupFileName);
  await writeFile(journalPath, `${JSON.stringify(transactionRecord, null, 2)}\n`, 'utf8');
  await writeFile(temporaryPath, candidateContentBytes, 'utf8');
  await writeFile(backupPath, originalContentBytes, 'utf8');
  const compromiseController = createCompromisableQuestionLockProvider();
  const observedMutations = [];
  const recoveryRunner = fixture.createRunner({
    questionLockProvider: compromiseController.questionLockProvider,
    afterRecoveryMutation(mutationName) {
      observedMutations.push(mutationName);
      compromiseController.compromise();
    },
  });

  await assert.rejects(
    recoveryRunner({ questionNumber: 1, replace: true }),
    (error) => error === compromiseController.compromisedError,
  );
  assert.deepEqual(observedMutations, ['restore-pending-replacement-backup']);
  assert.equal(await readFile(fixture.contentPath, 'utf8'), originalContentBytes);
  assert.equal(await pathExists(journalPath), true);
  assert.equal(await pathExists(temporaryPath), true);
  assert.equal(await pathExists(backupPath), false);

  const recoveredResult = await fixture.runFinalization({ questionNumber: 1, replace: true });
  assert.equal(recoveredResult.action, 'replaced');
  await assertNoContentTransactionDebris(fixture.contentPath);
});

test('stops committed recovery cleanup immediately after the lease becomes compromised', async (testContext) => {
  const fixture = await createQuestionFixture(testContext);
  await fixture.runFinalization({ questionNumber: 1 });
  const candidateContentBytes = await readFile(fixture.contentPath, 'utf8');
  const candidateContent = JSON.parse(candidateContentBytes);
  const transactionId = randomUUID();
  const pendingRecord = createTransactionRecordForTesting({
    status: 'pending',
    transactionId,
    operation: 'create',
    inputContentHash: candidateContent.inputContentHash,
    originalContentBytes: null,
    candidateContentBytes,
  });
  const committedRecord = { ...pendingRecord, status: 'committed' };
  const questionDirectoryPath = path.dirname(fixture.contentPath);
  const journalPath = path.join(questionDirectoryPath, TRANSACTION_JOURNAL_FILE_NAME);
  const commitPath = path.join(questionDirectoryPath, TRANSACTION_COMMIT_FILE_NAME);
  const temporaryPath = path.join(questionDirectoryPath, pendingRecord.temporaryFileName);
  await writeFile(journalPath, `${JSON.stringify(pendingRecord, null, 2)}\n`, 'utf8');
  await writeFile(commitPath, `${JSON.stringify(committedRecord, null, 2)}\n`, 'utf8');
  await writeFile(temporaryPath, candidateContentBytes, 'utf8');
  const compromiseController = createCompromisableQuestionLockProvider();
  const observedMutations = [];
  const recoveryRunner = fixture.createRunner({
    questionLockProvider: compromiseController.questionLockProvider,
    afterRecoveryMutation(mutationName) {
      observedMutations.push(mutationName);
      compromiseController.compromise();
    },
  });

  await assert.rejects(
    recoveryRunner({ questionNumber: 1, check: true }),
    (error) => error === compromiseController.compromisedError,
  );
  assert.deepEqual(observedMutations, ['remove-transaction-artifact']);
  assert.equal(await pathExists(temporaryPath), false);
  assert.equal(await pathExists(journalPath), true);
  assert.equal(await pathExists(commitPath), true);
  assert.equal(await readFile(fixture.contentPath, 'utf8'), candidateContentBytes);

  const recoveredResult = await fixture.runFinalization({ questionNumber: 1, check: true });
  assert.equal(recoveredResult.action, 'checked');
  await assertNoContentTransactionDebris(fixture.contentPath);
});

test('stops orphan recovery immediately after the lease becomes compromised', async (testContext) => {
  const fixture = await createQuestionFixture(testContext);
  await fixture.runFinalization({ questionNumber: 1 });
  const originalContent = JSON.parse(await readFile(fixture.contentPath, 'utf8'));
  originalContent.explanation.memoryAid = 'orphan restore 失锁后必须保留的旧字节。';
  const originalContentBytes = `${JSON.stringify(originalContent, null, 2)}\n`;
  await writeFile(fixture.contentPath, originalContentBytes, 'utf8');
  const questionDirectoryPath = path.dirname(fixture.contentPath);
  const orphanBackupPath = path.join(
    questionDirectoryPath,
    `content.json.${randomUUID()}.backup`,
  );
  const orphanTemporaryPath = path.join(
    questionDirectoryPath,
    `content.json.${randomUUID()}.tmp`,
  );
  await rename(fixture.contentPath, orphanBackupPath);
  await writeFile(orphanTemporaryPath, 'orphan candidate', 'utf8');
  const compromiseController = createCompromisableQuestionLockProvider();
  const observedMutations = [];
  const recoveryRunner = fixture.createRunner({
    questionLockProvider: compromiseController.questionLockProvider,
    afterRecoveryMutation(mutationName) {
      observedMutations.push(mutationName);
      compromiseController.compromise();
    },
  });

  await assert.rejects(
    recoveryRunner({ questionNumber: 1, replace: true }),
    (error) => error === compromiseController.compromisedError,
  );
  assert.deepEqual(observedMutations, ['restore-orphan-backup']);
  assert.equal(await readFile(fixture.contentPath, 'utf8'), originalContentBytes);
  assert.equal(await pathExists(orphanBackupPath), false);
  assert.equal(await pathExists(orphanTemporaryPath), true);

  const recoveredResult = await fixture.runFinalization({ questionNumber: 1, replace: true });
  assert.equal(recoveredResult.action, 'replaced');
  await assertNoContentTransactionDebris(fixture.contentPath);
});
