import {
  existsSync as unsafeExistsSync,
  mkdirSync as unsafeMkdirSync,
  readFileSync as unsafeReadFileSync,
  realpathSync as unsafeRealpathSync,
  writeFileSync as unsafeWriteFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PROJECT_ROOT, PROJECT_ROOT_PATH } from './project-root.js';

const TEXT_FILE_ENCODING = 'utf8';

export { PROJECT_ROOT };

export function projectFileExists(fileUrlOrPath: URL | string): boolean {
  const projectFilePath = resolveProjectPath(fileUrlOrPath);

  // eslint-disable-next-line security/detect-non-literal-fs-filename -- resolved path is constrained to PROJECT_ROOT.
  const fileExists = unsafeExistsSync(projectFilePath);
  if (fileExists) {
    assertExistingPathWithinProjectRoot(projectFilePath);
    return true;
  }

  assertClosestExistingPathWithinProjectRoot(projectFilePath);
  return false;
}

export function readProjectTextFile(fileUrlOrPath: URL | string): string {
  const projectFilePath = resolveProjectPath(fileUrlOrPath);
  const realProjectFilePath = getRealPath(projectFilePath);
  assertWithinProjectRoot(realProjectFilePath);

  // eslint-disable-next-line security/detect-non-literal-fs-filename -- resolved path is constrained to PROJECT_ROOT.
  return unsafeReadFileSync(realProjectFilePath, TEXT_FILE_ENCODING);
}

export function writeProjectTextFile(fileUrlOrPath: URL | string, content: string): void {
  const projectFilePath = resolveProjectPath(fileUrlOrPath);
  const parentDirectoryPath = path.dirname(projectFilePath);

  assertClosestExistingPathWithinProjectRoot(parentDirectoryPath);

  // eslint-disable-next-line security/detect-non-literal-fs-filename -- resolved path is constrained to PROJECT_ROOT.
  unsafeMkdirSync(parentDirectoryPath, { recursive: true });

  const writableFilePath = resolveWritableProjectFilePath(projectFilePath);
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- writable path is constrained to PROJECT_ROOT after realpath checks.
  unsafeWriteFileSync(writableFilePath, content, TEXT_FILE_ENCODING);
}

function resolveProjectPath(fileUrlOrPath: URL | string): string {
  const projectFilePath = path.resolve(toFilePath(fileUrlOrPath));
  assertWithinProjectRoot(projectFilePath);
  return projectFilePath;
}

function toFilePath(fileUrlOrPath: URL | string): string {
  if (fileUrlOrPath instanceof URL) {
    if (fileUrlOrPath.protocol !== 'file:') {
      throw new Error(`Only file URLs are supported for project files: ${fileUrlOrPath.protocol}`);
    }

    return fileURLToPath(fileUrlOrPath);
  }

  return path.resolve(fileUrlOrPath);
}

function resolveWritableProjectFilePath(projectFilePath: string): string {
  if (projectFileExists(projectFilePath)) {
    const realProjectFilePath = getRealPath(projectFilePath);
    assertWithinProjectRoot(realProjectFilePath);
    return realProjectFilePath;
  }

  const realParentDirectoryPath = getRealPath(path.dirname(projectFilePath));
  assertWithinProjectRoot(realParentDirectoryPath);

  return path.join(realParentDirectoryPath, path.basename(projectFilePath));
}

function assertExistingPathWithinProjectRoot(projectFilePath: string): void {
  const realProjectFilePath = getRealPath(projectFilePath);
  assertWithinProjectRoot(realProjectFilePath);
}

function assertClosestExistingPathWithinProjectRoot(projectFilePath: string): void {
  const existingBoundaryPath = findClosestExistingPath(projectFilePath);
  const realBoundaryPath = getRealPath(existingBoundaryPath);

  assertWithinProjectRoot(realBoundaryPath);
}

function findClosestExistingPath(projectFilePath: string): string {
  let candidatePath = projectFilePath;

  // eslint-disable-next-line security/detect-non-literal-fs-filename -- candidate path is constrained before traversal begins.
  while (!unsafeExistsSync(candidatePath)) {
    const parentPath = path.dirname(candidatePath);

    if (parentPath === candidatePath) {
      return candidatePath;
    }

    candidatePath = parentPath;
  }

  return candidatePath;
}

function getRealPath(filePath: string): string {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- caller constrains paths to PROJECT_ROOT before resolving symlinks.
  return unsafeRealpathSync(filePath);
}

function assertWithinProjectRoot(projectFilePath: string): void {
  const relativePath = path.relative(PROJECT_ROOT_PATH, projectFilePath);
  const isInsideProjectRoot = relativePath === '' || (!relativePath.startsWith('..') && !path.isAbsolute(relativePath));

  if (!isInsideProjectRoot) {
    throw new Error(`File path is outside project root: ${projectFilePath}`);
  }
}
