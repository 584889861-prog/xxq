import assert from 'node:assert/strict';
import { mkdtemp, mkdir, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  inspectRepositoryRelativePath,
  inspectSourceUrl,
  verifyRepositoryFile,
} from './assets.mjs';

const HASH_PATTERN = /^sha256:[a-f0-9]{64}$/u;

test('accepts only project-relative POSIX paths and the canonical formal image name', () => {
  assert.deepEqual(
    inspectRepositoryRelativePath('data/ai-trainer-content/questions/q001/evidence/page-7.png'),
    { valid: true },
  );
  assert.deepEqual(
    inspectRepositoryRelativePath('data/raw/images/ai-trainer-q001-teaching.webp', {
      pathKind: 'published-image',
      questionNumber: 1,
    }),
    { valid: true },
  );

  for (const unsafePath of [
    '../outside.png',
    'data/../outside.png',
    'data/%2e%2e/outside.png',
    'data/%252e%252e/outside.png',
    '/etc/passwd',
    'C:/private/source.png',
    'C:\\private\\source.png',
    '\\\\server\\share\\source.png',
    'data\\raw\\images\\source.png',
    'data/raw/images/source\0.png',
    'data/raw/images/source\u001f.png',
  ]) {
    assert.equal(inspectRepositoryRelativePath(unsafePath).valid, false, unsafePath);
  }

  for (const invalidPublishedPath of [
    'data/raw/images/ai-trainer-q002-teaching.webp',
    'data/raw/images/nested/ai-trainer-q001-teaching.webp',
    'data/raw/images/ai-trainer-q001-teaching.png',
    'data/raw/images/ai-trainer-q1-teaching.webp',
  ]) {
    const result = inspectRepositoryRelativePath(invalidPublishedPath, {
      pathKind: 'published-image',
      questionNumber: 1,
    });
    assert.deepEqual(result, { valid: false, code: 'INVALID_PUBLISHED_IMAGE_PATH' });
  }
});

test('source URL inspection permits public HTTP(S) and rejects SSRF-capable destinations', () => {
  for (const safeUrl of [
    'https://www.mohrss.gov.cn/source.pdf',
    'http://example.com/public/course',
  ]) {
    assert.deepEqual(inspectSourceUrl(safeUrl), { valid: true }, safeUrl);
  }

  for (const unsafeUrl of [
    'file:///etc/passwd',
    'javascript:alert(1)',
    'https://user:password@example.com/source',
    'http://localhost/source',
    'http://localhost./source',
    'http://127.0.0.1/source',
    'http://2130706433/source',
    'http://10.0.0.1/source',
    'http://100.64.0.1/source',
    'http://169.254.169.254/latest/meta-data',
    'http://172.16.0.1/source',
    'http://192.168.1.1/source',
    'http://192.0.2.1/source',
    'http://224.0.0.1/source',
    'http://[::1]/source',
    'http://[fc00::1]/source',
    'http://[fe80::1]/source',
    'http://[2001:db8::1]/source',
    'http://metadata.google.internal/source',
  ]) {
    assert.deepEqual(inspectSourceUrl(unsafeUrl), { valid: false, code: 'UNSAFE_SOURCE_URL' }, unsafeUrl);
  }
});

test('verifies a non-empty repository file and returns only content metadata', async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), 'ai-content-assets-'));
  await mkdir(path.join(projectRoot, 'data', 'raw', 'images'), { recursive: true });
  await writeFile(path.join(projectRoot, 'data', 'raw', 'images', 'ai-trainer-q001-teaching.webp'), Buffer.from('RIFFtinyWEBP', 'ascii'));

  const result = verifyRepositoryFile({
    projectRoot,
    relativePath: 'data/raw/images/ai-trainer-q001-teaching.webp',
    pathKind: 'published-image',
    questionNumber: 1,
  });

  assert.equal(result.valid, true);
  assert.match(result.sha256, HASH_PATTERN);
  assert.equal(result.byteLength, 12);
  assert.equal(Object.hasOwn(result, 'absolutePath'), false);
});

test('rejects an image whose bytes do not match its constrained extension', async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), 'ai-content-format-'));
  await mkdir(path.join(projectRoot, 'data', 'raw', 'images'), { recursive: true });
  await writeFile(
    path.join(projectRoot, 'data', 'raw', 'images', 'ai-trainer-q001-teaching.webp'),
    Buffer.from('this is not a WebP image', 'utf8'),
  );

  assert.deepEqual(verifyRepositoryFile({
    projectRoot,
    relativePath: 'data/raw/images/ai-trainer-q001-teaching.webp',
    pathKind: 'published-image',
    questionNumber: 1,
  }), { valid: false, code: 'INVALID_ASSET_FORMAT' });
});

test('rejects symlink escape without disclosing either absolute path', async (testContext) => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), 'ai-content-project-'));
  const outsideRoot = await mkdtemp(path.join(tmpdir(), 'ai-content-outside-'));
  await mkdir(path.join(projectRoot, 'data', 'ai-trainer-content', 'questions', 'q001'), { recursive: true });
  await writeFile(path.join(outsideRoot, 'secret.png'), Buffer.from('not-secret', 'utf8'));
  const linkedEvidenceDirectory = path.join(projectRoot, 'data', 'ai-trainer-content', 'questions', 'q001', 'evidence');

  try {
    await symlink(outsideRoot, linkedEvidenceDirectory, process.platform === 'win32' ? 'junction' : 'dir');
  } catch (error) {
    if (error?.code === 'EPERM') {
      testContext.skip('当前 Windows 权限不允许创建测试 junction');
      return;
    }
    throw error;
  }

  const result = verifyRepositoryFile({
    projectRoot,
    relativePath: 'data/ai-trainer-content/questions/q001/evidence/secret.png',
    pathKind: 'evidence',
    questionNumber: 1,
  });

  assert.deepEqual(result, { valid: false, code: 'SYMLINK_ESCAPE' });
  assert.doesNotMatch(JSON.stringify(result), new RegExp(projectRoot.replaceAll('\\', '\\\\'), 'u'));
  assert.doesNotMatch(JSON.stringify(result), new RegExp(outsideRoot.replaceAll('\\', '\\\\'), 'u'));
});
