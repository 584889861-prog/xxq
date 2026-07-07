import assert from 'node:assert/strict';
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..', '..');
const DEFAULT_REQUEST_PACKAGE_DIRECTORY = 'docs/superpowers/audits/clean-base-edit-request-packages';
const DEFAULT_OUTPUT_PATH = 'docs/superpowers/audits/companion-clean-base-native-imagegen-worklist.json';
const DEFAULT_CANDIDATE_GATE_OUTPUT_PATH =
  'docs/superpowers/audits/companion-clean-base-edit-candidate-gate-current.json';
const GENERATOR_MODE_REQUIREMENT = 'native-image-edit-clean-base-red-side-bow-removal';
const IMAGE_EDIT_ENDPOINT = '/v1/images/edits';
const FORBIDDEN_GENERATION_ENDPOINT = '/v1/images/generations';
const CLEAN_BASE_CANDIDATE_OUTPUT_ROOT = 'docs/superpowers/audits/clean-base-edit-candidates';
const CLEAN_BASE_MASK_ROOT = 'docs/superpowers/audits/clean-base-edit-request-packages';
const AUDIT_SCHEMA_VERSION = 1;
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;

export async function createCompanionCleanBaseNativeWorklist({
  requestPackageDirectory = DEFAULT_REQUEST_PACKAGE_DIRECTORY,
  generatedAt = new Date().toISOString(),
  projectRoot = PROJECT_ROOT,
} = {}) {
  const resolvedProjectRoot = path.resolve(projectRoot);
  const resolvedRequestPackageDirectory = resolveProjectInputPath({
    inputPath: requestPackageDirectory,
    projectRoot: resolvedProjectRoot,
    fieldName: 'requestPackageDirectory',
  });
  const requestPackages = await loadRequestPackages(resolvedRequestPackageDirectory);
  const tasks = [];
  const skippedTasks = [];

  for (const { packageDirectory, requestPackage } of requestPackages) {
    const requestPackagePath = normalizeMaybeProjectRelativePath(
      path.join(packageDirectory, 'request-package.json'),
      resolvedProjectRoot,
    );
    const requestJsonlPath = normalizeMaybeProjectRelativePath(
      path.join(packageDirectory, 'requests.jsonl'),
      resolvedProjectRoot,
    );

    for (const task of Array.isArray(requestPackage.tasks) ? requestPackage.tasks : []) {
      if (task?.generatorModeRequirement !== GENERATOR_MODE_REQUIREMENT) {
        skippedTasks.push(createSkippedTask({ requestPackage, task }));
        continue;
      }

      tasks.push(createNativeTask({
        requestJsonlPath,
        requestPackage,
        requestPackagePath,
        task,
      }));
    }
  }

  tasks.sort(compareNativeTasks);

  return {
    schemaVersion: AUDIT_SCHEMA_VERSION,
    generatedAt,
    status: tasks.length > 0 ? 'ready' : 'empty',
    generatorModeRequirement: GENERATOR_MODE_REQUIREMENT,
    requiredEndpoint: IMAGE_EDIT_ENDPOINT,
    forbiddenEndpoint: FORBIDDEN_GENERATION_ENDPOINT,
    nativeTaskCount: tasks.length,
    skippedTaskCount: skippedTasks.length,
    pathPolicy: {
      projectRelativePathsOnly: true,
      urlInputsAllowed: false,
      absoluteExternalPathsAllowed: false,
      outputRoot: CLEAN_BASE_CANDIDATE_OUTPUT_ROOT,
      maskRoot: CLEAN_BASE_MASK_ROOT,
    },
    secretsPolicy: {
      containsSecrets: false,
      apiKeysAllowedInWorklist: false,
      credentialsSource: 'execution-environment-only',
    },
    productionCopyAllowed: false,
    manifestApprovalAllowed: false,
    tasks,
    skippedTasks,
  };
}

export async function writeCompanionCleanBaseNativeWorklist({
  requestPackageDirectory = DEFAULT_REQUEST_PACKAGE_DIRECTORY,
  outputPath = DEFAULT_OUTPUT_PATH,
  generatedAt,
  projectRoot = PROJECT_ROOT,
} = {}) {
  const worklist = await createCompanionCleanBaseNativeWorklist({
    generatedAt,
    projectRoot,
    requestPackageDirectory,
  });
  const resolvedProjectRoot = path.resolve(projectRoot);
  const resolvedOutputPath = resolveProjectOutputPath({
    outputPath,
    projectRoot: resolvedProjectRoot,
    fieldName: 'outputPath',
  });

  await mkdir(path.dirname(resolvedOutputPath), { recursive: true });
  await writeFile(resolvedOutputPath, `${JSON.stringify(worklist, null, 2)}\n`, 'utf8');

  return {
    status: worklist.status,
    nativeTaskCount: worklist.nativeTaskCount,
    skippedTaskCount: worklist.skippedTaskCount,
    outputPath,
  };
}

function createNativeTask({
  requestJsonlPath,
  requestPackage,
  requestPackagePath,
  task,
}) {
  const pose = task.pose ?? requestPackage.pose;
  const candidateOutputPattern = createPosePatternFromPath({
    pose,
    pathValue: task.outputPath,
  });
  const maskPattern = createPosePatternFromPath({
    pose,
    pathValue: task.maskOutputPath,
  });

  return {
    taskId: task.taskId,
    batchId: requestPackage.batchId,
    pose,
    executorMode: GENERATOR_MODE_REQUIREMENT,
    requiredEndpoint: task.editEndpointContract?.requiredEndpoint ?? IMAGE_EDIT_ENDPOINT,
    forbiddenEndpoint: task.editEndpointContract?.forbiddenEndpoint ?? FORBIDDEN_GENERATION_ENDPOINT,
    requestPackagePath,
    requestJsonlPath,
    inputImagePath: task.baseImagePath,
    maskImagePath: task.maskOutputPath,
    candidateOutputPath: task.outputPath,
    outputPath: task.outputPath,
    candidatePattern: candidateOutputPattern,
    maskPattern,
    positivePrompt: task.positivePrompt,
    negativePrompt: task.negativePrompt,
    outputHardSpec: structuredClone(task.outputHardSpec ?? requestPackage.outputHardSpec ?? {}),
    transparentOutputRequired: task.transparentOutputRequired === true,
    maskContract: structuredClone(task.maskContract ?? {}),
    editEndpointContract: structuredClone(task.editEndpointContract ?? null),
    productionWriteAllowed: false,
    productionCopyAllowed: false,
    manifestApprovalAllowed: false,
    retrySameBuiltInGeneratorAllowed: false,
    postGenerationValidation: {
      command: 'node',
      argv: [
        'node',
        '.\\scripts\\companion-wardrobe\\validate-companion-clean-base-edit-candidates.mjs',
        '--poses',
        pose,
        '--candidate-pattern',
        candidateOutputPattern.replaceAll('/', '\\'),
        '--mask-pattern',
        maskPattern.replaceAll('/', '\\'),
        '--out',
        DEFAULT_CANDIDATE_GATE_OUTPUT_PATH.replaceAll('/', '\\'),
      ],
      shellInterpolationAllowed: false,
    },
  };
}

function createSkippedTask({ requestPackage, task }) {
  return {
    taskId: task?.taskId ?? null,
    pose: task?.pose ?? requestPackage.pose ?? null,
    reason: `generator mode is not ${GENERATOR_MODE_REQUIREMENT}`,
  };
}

async function loadRequestPackages(requestPackageDirectory) {
  if (await pathExists(path.join(requestPackageDirectory, 'request-package.json'))) {
    return [{
      packageDirectory: requestPackageDirectory,
      requestPackage: JSON.parse(await readFile(path.join(requestPackageDirectory, 'request-package.json'), 'utf8')),
    }];
  }

  const packageEntries = await readdir(requestPackageDirectory, { withFileTypes: true });
  const requestPackages = [];

  for (const packageEntry of packageEntries.filter((entry) => entry.isDirectory()).sort(compareDirectoryEntries)) {
    const packageDirectory = path.join(requestPackageDirectory, packageEntry.name);
    const requestPackagePath = path.join(packageDirectory, 'request-package.json');
    if (!(await pathExists(requestPackagePath))) {
      continue;
    }
    const requestPackage = JSON.parse(await readFile(requestPackagePath, 'utf8'));
    requestPackages.push({ packageDirectory, requestPackage });
  }

  return requestPackages;
}

function createPosePatternFromPath({ pathValue, pose }) {
  if (typeof pathValue !== 'string' || typeof pose !== 'string' || pose.length === 0) {
    return pathValue;
  }

  return pathValue.replace(pose, '{pose}');
}

async function pathExists(filePath) {
  try {
    await stat(filePath);
    return true;
  } catch {
    return false;
  }
}

function compareNativeTasks(leftTask, rightTask) {
  return compareAsciiStrings(leftTask.pose, rightTask.pose)
    || compareAsciiStrings(leftTask.taskId, rightTask.taskId);
}

function compareDirectoryEntries(leftEntry, rightEntry) {
  return compareAsciiStrings(leftEntry.name, rightEntry.name);
}

function compareAsciiStrings(leftValue, rightValue) {
  return String(leftValue).localeCompare(String(rightValue), 'en-US');
}

function resolveProjectInputPath({ fieldName, inputPath, projectRoot }) {
  if (typeof inputPath !== 'string' || inputPath.length === 0) {
    throw new Error(`${fieldName} must be a non-empty path`);
  }

  const resolvedPath = path.isAbsolute(inputPath)
    ? path.resolve(inputPath)
    : path.resolve(projectRoot, inputPath);

  assertPathInsideProject({ fieldName, resolvedPath, projectRoot });

  return resolvedPath;
}

function resolveProjectOutputPath({ fieldName, outputPath, projectRoot }) {
  if (typeof outputPath !== 'string' || outputPath.length === 0) {
    throw new Error(`${fieldName} must be a non-empty path`);
  }

  const resolvedPath = path.isAbsolute(outputPath)
    ? path.resolve(outputPath)
    : path.resolve(projectRoot, outputPath);

  assertPathInsideProject({ fieldName, resolvedPath, projectRoot });

  return resolvedPath;
}

function assertPathInsideProject({ fieldName, resolvedPath, projectRoot }) {
  const relativePath = path.relative(projectRoot, resolvedPath);
  if (relativePath.startsWith('..') || path.isAbsolute(relativePath)) {
    throw new Error(`${fieldName} resolves outside project root`);
  }
}

function normalizeMaybeProjectRelativePath(filePath, projectRoot) {
  const resolvedPath = path.isAbsolute(filePath)
    ? path.resolve(filePath)
    : path.resolve(projectRoot, filePath);

  return path.relative(projectRoot, resolvedPath).replace(/\\/gu, '/');
}

function parseCliOptions(args) {
  const options = {};

  for (let index = 0; index < args.length; index += 1) {
    const argumentName = args[index];
    const nextValue = args[index + 1];

    if (typeof nextValue !== 'string' || nextValue.length === 0 || nextValue.startsWith('--')) {
      throw new Error(`${argumentName} requires a value`);
    }

    if (argumentName === '--project-root') {
      options.projectRoot = nextValue;
    } else if (argumentName === '--request-package-dir') {
      options.requestPackageDirectory = nextValue;
    } else if (argumentName === '--out') {
      options.outputPath = nextValue;
    } else {
      throw new Error(`unknown argument: ${argumentName}`);
    }

    index += 1;
  }

  return options;
}

async function runCli() {
  const result = await writeCompanionCleanBaseNativeWorklist(parseCliOptions(process.argv.slice(2)));

  console.log(JSON.stringify(result, null, 2));
  process.exitCode = result.nativeTaskCount > 0 ? SUCCESS_EXIT_CODE : FAILURE_EXIT_CODE;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runCli().catch((error) => {
    assert(error instanceof Error);
    console.error(error.stack ?? error.message);
    process.exitCode = FAILURE_EXIT_CODE;
  });
}
