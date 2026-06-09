import {
  existsSync as unsafeExistsSync,
  mkdirSync as unsafeMkdirSync,
  readFileSync as unsafeReadFileSync,
  realpathSync as unsafeRealpathSync,
  writeFileSync as unsafeWriteFileSync
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const PROJECT_ROOT = new URL('../../../../', import.meta.url);

const PROJECT_ROOT_PATH = path.resolve(fileURLToPath(PROJECT_ROOT));
const TEXT_FILE_ENCODING = 'utf8';

export function projectFileExists(fileUrlOrPath: URL | string): boolean {
  const projectFilePath = resolveProjectFilePath(fileUrlOrPath);

  // eslint-disable-next-line security/detect-non-literal-fs-filename -- resolved path is constrained to PROJECT_ROOT.
  return unsafeExistsSync(projectFilePath);
}

export function readProjectTextFile(fileUrlOrPath: URL | string): string {
  const projectFilePath = resolveProjectFilePath(fileUrlOrPath);

  // eslint-disable-next-line security/detect-non-literal-fs-filename -- resolved path is constrained to PROJECT_ROOT.
  return unsafeReadFileSync(projectFilePath, TEXT_FILE_ENCODING);
}

export function writeProjectTextFile(fileUrlOrPath: URL | string, content: string): void {
  const projectFilePath = resolveProjectFilePath(fileUrlOrPath);
  const parentDirectoryPath = path.dirname(projectFilePath);

  // eslint-disable-next-line security/detect-non-literal-fs-filename -- resolved path is constrained to PROJECT_ROOT.
  unsafeMkdirSync(parentDirectoryPath, { recursive: true });
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- resolved path is constrained to PROJECT_ROOT.
  unsafeWriteFileSync(projectFilePath, content, TEXT_FILE_ENCODING);
}

function resolveProjectFilePath(fileUrlOrPath: URL | string): string {
  const projectFilePath = path.resolve(toFilePath(fileUrlOrPath));
  assertWithinProjectRoot(projectFilePath);
  assertExistingBoundaryWithinProjectRoot(projectFilePath);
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

function assertExistingBoundaryWithinProjectRoot(projectFilePath: string): void {
  const existingBoundaryPath = findClosestExistingPath(projectFilePath);
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- existing path is checked again after realpath resolution.
  const realBoundaryPath = unsafeRealpathSync(existingBoundaryPath);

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

function assertWithinProjectRoot(projectFilePath: string): void {
  const relativePath = path.relative(PROJECT_ROOT_PATH, projectFilePath);
  const isInsideProjectRoot = relativePath === '' || (!relativePath.startsWith('..') && !path.isAbsolute(relativePath));

  if (!isInsideProjectRoot) {
    throw new Error(`File path is outside project root: ${projectFilePath}`);
  }
}
