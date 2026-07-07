import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..', '..');
const DEFAULT_REQUEST_PACKAGE_DIRECTORY = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'source-pose-imagegen-request-packages',
);
const DEFAULT_OUTPUT_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'companion-source-pose-native-imagegen-worklist.json',
);
const DEFAULT_CANDIDATE_SUMMARY_PATH =
  'docs/superpowers/audits/source-pose-imagegen-candidate-summary.json';
const NATIVE_TRANSPARENT_GENERATOR_MODE = 'native-1024x1024-transparent-png-rgba';
const IMAGE_EDIT_ENDPOINT = '/v1/images/edits';
const FORBIDDEN_GENERATION_ENDPOINT = '/v1/images/generations';
const SOURCE_POSE_CANDIDATE_OUTPUT_ROOT = 'docs/superpowers/audits/source-pose-regeneration-candidates';
const SOURCE_POSE_REVIEW_OUTPUT_ROOT = 'docs/superpowers/audits/source-pose-imagegen-candidate-reviews';
const AUDIT_SCHEMA_VERSION = 1;
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;

export async function createCompanionSourcePoseNativeWorklist({
  requestPackageDirectory = DEFAULT_REQUEST_PACKAGE_DIRECTORY,
  generatedAt = new Date().toISOString(),
  projectRoot = PROJECT_ROOT,
} = {}) {
  const resolvedProjectRoot = path.resolve(projectRoot);
  const resolvedRequestPackageDirectory = resolveProjectInputPath({
    inputPath: requestPackageDirectory,
    projectRoot: resolvedProjectRoot,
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
      if (task?.generatorModeRequirement !== NATIVE_TRANSPARENT_GENERATOR_MODE) {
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
    generatorModeRequirement: NATIVE_TRANSPARENT_GENERATOR_MODE,
    requiredEndpoint: IMAGE_EDIT_ENDPOINT,
    forbiddenEndpoint: FORBIDDEN_GENERATION_ENDPOINT,
    nativeTaskCount: tasks.length,
    skippedTaskCount: skippedTasks.length,
    summary: {
      executorSwitchRequiredCount: tasks.filter((task) => task.switchGeneratorExecutorRequired).length,
      directNativeModeCount: tasks.filter((task) => !task.switchGeneratorExecutorRequired).length,
    },
    pathPolicy: {
      projectRelativePathsOnly: true,
      urlInputsAllowed: false,
      absoluteExternalPathsAllowed: false,
      outputRoot: SOURCE_POSE_CANDIDATE_OUTPUT_ROOT,
      reviewOutputRoot: SOURCE_POSE_REVIEW_OUTPUT_ROOT,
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

export async function writeCompanionSourcePoseNativeWorklist({
  requestPackageDirectory = DEFAULT_REQUEST_PACKAGE_DIRECTORY,
  outputPath = DEFAULT_OUTPUT_PATH,
  generatedAt,
  projectRoot = PROJECT_ROOT,
} = {}) {
  const worklist = await createCompanionSourcePoseNativeWorklist({
    requestPackageDirectory,
    generatedAt,
    projectRoot,
  });
  const resolvedProjectRoot = path.resolve(projectRoot);
  const resolvedOutputPath = resolveProjectOutputPath({
    outputPath,
    projectRoot: resolvedProjectRoot,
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
  const sourceOutfitId = task.sourceOutfitId ?? requestPackage.sourceOutfitId;
  const pose = task.pose ?? requestPackage.pose;
  const reviewOutputDirectory =
    `${SOURCE_POSE_REVIEW_OUTPUT_ROOT}/${sourceOutfitId}-${pose}-native-transparent-v001`;
  const switchGeneratorExecutorRequired =
    task.generatorModeUpgrade?.switchGeneratorExecutorRequired === true
    || requestPackage.generatorModeUpgrade?.switchGeneratorExecutorRequired === true
    || requestPackage.modelConfig?.switchGeneratorExecutorRequired === true;

  return {
    taskId: task.taskId,
    batchId: requestPackage.batchId,
    sourceOutfitId,
    pose,
    priorityRank: requestPackage.priority?.priorityRank ?? null,
    priorityScore: requestPackage.priority?.priorityScore ?? null,
    executorMode: NATIVE_TRANSPARENT_GENERATOR_MODE,
    switchGeneratorExecutorRequired,
    requiredEndpoint: task.sourcePoseImageEditEndpointContract?.requiredEndpoint ?? IMAGE_EDIT_ENDPOINT,
    forbiddenEndpoint: task.sourcePoseImageEditEndpointContract?.forbiddenEndpoint ?? FORBIDDEN_GENERATION_ENDPOINT,
    requestPackagePath,
    requestJsonlPath,
    outputPath: task.outputPath,
    sourcePoseCandidateOutputPath: task.sourcePoseCandidateOutputPath ?? task.outputPath,
    reviewOutputDirectory,
    sourceImageOutputPath: `${reviewOutputDirectory}/source.png`,
    inputImages: structuredClone(task.inputImages ?? []),
    positivePrompt: task.positivePrompt,
    negativePrompt: task.negativePrompt,
    outputHardSpec: structuredClone(task.outputHardSpec ?? requestPackage.outputHardSpec ?? {}),
    transparentOutputRequired: task.transparentOutputRequired === true,
    sourcePoseImageEditEndpointContract: structuredClone(task.sourcePoseImageEditEndpointContract ?? null),
    generatorModeUpgrade: structuredClone(task.generatorModeUpgrade ?? requestPackage.generatorModeUpgrade ?? null),
    productionWriteAllowed: false,
    productionCopyAllowed: false,
    manifestApprovalAllowed: false,
    retrySameBuiltInGeneratorAllowed: false,
    postGenerationValidation: {
      command: 'node',
      argv: [
        'node',
        '.\\scripts\\companion-wardrobe\\record-companion-source-pose-imagegen-candidate.mjs',
        '--source',
        `${reviewOutputDirectory}\\source.png`,
        '--request-package',
        requestPackagePath.replaceAll('/', '\\'),
        '--out-dir',
        reviewOutputDirectory.replaceAll('/', '\\'),
        '--summary',
        DEFAULT_CANDIDATE_SUMMARY_PATH.replaceAll('/', '\\'),
      ],
      shellInterpolationAllowed: false,
    },
  };
}

function createSkippedTask({ requestPackage, task }) {
  return {
    taskId: task?.taskId ?? null,
    sourceOutfitId: task?.sourceOutfitId ?? requestPackage.sourceOutfitId ?? null,
    pose: task?.pose ?? requestPackage.pose ?? null,
    reason: `generator mode is not ${NATIVE_TRANSPARENT_GENERATOR_MODE}`,
  };
}

async function loadRequestPackages(requestPackageDirectory) {
  const packageEntries = await readdir(requestPackageDirectory, { withFileTypes: true });
  const requestPackages = [];

  for (const packageEntry of packageEntries.filter((entry) => entry.isDirectory()).sort(compareDirectoryEntries)) {
    const packageDirectory = path.join(requestPackageDirectory, packageEntry.name);
    const requestPackage = JSON.parse(await readFile(path.join(packageDirectory, 'request-package.json'), 'utf8'));
    requestPackages.push({ packageDirectory, requestPackage });
  }

  return requestPackages;
}

function compareNativeTasks(leftTask, rightTask) {
  return compareNullableNumbers(leftTask.priorityRank, rightTask.priorityRank)
    || compareAsciiStrings(leftTask.sourceOutfitId, rightTask.sourceOutfitId)
    || compareAsciiStrings(leftTask.pose, rightTask.pose);
}

function compareNullableNumbers(leftValue, rightValue) {
  const normalizedLeftValue = Number.isInteger(leftValue) ? leftValue : Number.MAX_SAFE_INTEGER;
  const normalizedRightValue = Number.isInteger(rightValue) ? rightValue : Number.MAX_SAFE_INTEGER;
  return normalizedLeftValue - normalizedRightValue;
}

function compareDirectoryEntries(leftEntry, rightEntry) {
  return compareAsciiStrings(leftEntry.name, rightEntry.name);
}

function compareAsciiStrings(leftValue, rightValue) {
  return String(leftValue).localeCompare(String(rightValue), 'en-US');
}

function resolveProjectInputPath({ inputPath, projectRoot }) {
  const resolvedPath = path.resolve(projectRoot, inputPath);
  assertPathInsideProject({ fieldName: 'inputPath', resolvedPath, projectRoot });
  return resolvedPath;
}

function resolveProjectOutputPath({ outputPath, projectRoot }) {
  const resolvedPath = path.resolve(projectRoot, outputPath);
  assertPathInsideProject({ fieldName: 'outputPath', resolvedPath, projectRoot });
  return resolvedPath;
}

function assertPathInsideProject({ fieldName, resolvedPath, projectRoot }) {
  const relativePath = path.relative(projectRoot, resolvedPath);

  if (relativePath.startsWith('..') || path.isAbsolute(relativePath)) {
    throw new Error(`${fieldName} must stay inside the project root`);
  }
}

function normalizeMaybeProjectRelativePath(filePath, projectRoot) {
  const relativePath = path.relative(projectRoot, path.resolve(filePath));

  if (!relativePath.startsWith('..') && !path.isAbsolute(relativePath)) {
    return relativePath.split(path.sep).join('/');
  }

  return filePath.split(path.sep).join('/');
}

function parseCliArguments(argv) {
  const options = {};

  for (let argumentIndex = 0; argumentIndex < argv.length; argumentIndex += 1) {
    const argument = argv[argumentIndex];
    const nextValue = argv[argumentIndex + 1];

    if (argument === '--request-package-directory') {
      options.requestPackageDirectory = nextValue;
      argumentIndex += 1;
    } else if (argument === '--out') {
      options.outputPath = nextValue;
      argumentIndex += 1;
    } else if (argument === '--generated-at') {
      options.generatedAt = nextValue;
      argumentIndex += 1;
    } else {
      throw new Error(`Unknown argument: ${argument}`);
    }
  }

  return options;
}

async function main() {
  try {
    const result = await writeCompanionSourcePoseNativeWorklist(parseCliArguments(process.argv.slice(2)));
    console.log(JSON.stringify(result, null, 2));
    process.exitCode = SUCCESS_EXIT_CODE;
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = FAILURE_EXIT_CODE;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
