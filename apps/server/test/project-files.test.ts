import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { PROJECT_ROOT, readProjectTextFile, writeProjectTextFile } from '../src/core/project-files.js';

const PROJECT_FILES_TEST_DIR = new URL('.tmp-project-files/', import.meta.url);
const PROJECT_FILES_TEST_PATH = fileURLToPath(PROJECT_FILES_TEST_DIR);

describe('project file access', () => {
  afterEach(() => {
    fs.rmSync(PROJECT_FILES_TEST_PATH, { recursive: true, force: true });
  });

  it('writes and reads text files below the project root', () => {
    const projectTextFile = new URL('nested/file.txt', PROJECT_FILES_TEST_DIR);

    writeProjectTextFile(projectTextFile, 'ok');

    expect(readProjectTextFile(projectTextFile)).toBe('ok');
  });

  it('rejects writes through a symlinked parent directory outside the project root', () => {
    const outsideRootDirectoryPath = fs.mkdtempSync(path.join(os.tmpdir(), 'xqq-project-files-'));
    const symlinkPath = path.join(PROJECT_FILES_TEST_PATH, 'outside-link');

    fs.mkdirSync(PROJECT_FILES_TEST_PATH, { recursive: true });
    try {
      fs.symlinkSync(outsideRootDirectoryPath, symlinkPath, 'junction');

      expect(() => writeProjectTextFile(new URL('outside-link/file.txt', PROJECT_FILES_TEST_DIR), 'blocked')).toThrow(/outside project root/i);
    } finally {
      fs.rmSync(outsideRootDirectoryPath, { recursive: true, force: true });
    }
  });

  it('rejects reads outside the project root', () => {
    const outsideProjectFile = new URL('../xqq-project-files-outside.txt', PROJECT_ROOT);

    expect(() => readProjectTextFile(outsideProjectFile)).toThrow(/outside project root/i);
  });
});
