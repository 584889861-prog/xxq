import assert from 'node:assert/strict';
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..', '..');
const DEFAULT_REQUEST_PACKAGE_DIRECTORY = 'docs/superpowers/audits/clean-base-edit-request-packages';
const DEFAULT_OUTPUT_PATH = 'docs/superpowers/audits/companion-clean-base-edit-request-package-gate-current.json';
const REQUIRED_ENDPOINT = '/v1/images/edits';
const FORBIDDEN_ENDPOINT = '/v1/images/generations';
const REQUIRED_OPERATION_TYPE = 'clean-base-red-side-bow-removal';
const REQUIRED_GENERATOR_MODE_REQUIREMENT = 'native-image-edit-clean-base-red-side-bow-removal';
const REQUIRED_CANVAS_SIZE = '1024x1024';
const CLEAN_BASE_CANDIDATE_ROOT = 'docs/superpowers/audits/clean-base-edit-candidates/';
const CLEAN_BASE_REQUEST_MASK_ROOT = 'docs/superpowers/audits/clean-base-edit-request-packages/';
const BASE_IMAGE_ROOT = 'apps/web/public/live2d/study-companion/base/';
const RED_SIDE_BOW_LAYER_ROOT =
  'apps/web/public/live2d/study-companion/layers-production/hairAccessory/red-side-bow/';
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;
const DANGEROUS_PROMPT_PATTERNS = [
  /remove the character subject/iu,
  /keep only the clothing/iu,
  /standalone garment/iu,
  /clothing-only output/iu,
  /transparent wardrobe layer/iu,
];

export async function validateCompanionCleanBaseEditRequestPackages({
  projectRoot = PROJECT_ROOT,
  requestPackageDirectory = DEFAULT_REQUEST_PACKAGE_DIRECTORY,
  generatedAt = new Date().toISOString(),
} = {}) {
  const resolvedProjectRoot = path.resolve(projectRoot);
  const resolvedRequestPackageDirectory = resolveProjectInputPath({
    fieldName: 'requestPackageDirectory',
    inputPath: requestPackageDirectory,
    projectRoot: resolvedProjectRoot,
  });
  const packageDirectories = await collectPackageDirectories(resolvedRequestPackageDirectory);
  const packageReports = [];
  const findings = [];
  let totalTaskCount = 0;

  for (const packageDirectory of packageDirectories) {
    const packageName = path.basename(packageDirectory);
    const requestPackage = await loadJsonFile(path.join(packageDirectory, 'request-package.json'));
    const jsonlRequests = await loadJsonlRequests(path.join(packageDirectory, 'requests.jsonl'));
    const packageFindings = [
      ...validatePackage({ packageName, requestPackage }),
      ...validateTasks({
        jsonlRequests,
        packageName,
        requestPackage,
      }),
    ];

    totalTaskCount += Array.isArray(requestPackage.tasks) ? requestPackage.tasks.length : 0;
    findings.push(...packageFindings);
    packageReports.push({
      packageName,
      packagePath: normalizeProjectRelativePath(path.join(packageDirectory, 'request-package.json'), resolvedProjectRoot),
      requestJsonlPath: normalizeProjectRelativePath(path.join(packageDirectory, 'requests.jsonl'), resolvedProjectRoot),
      status: packageFindings.length > 0 ? 'fail' : 'pass',
      taskCount: Array.isArray(requestPackage.tasks) ? requestPackage.tasks.length : 0,
      findingCount: packageFindings.length,
    });
  }

  return {
    schemaVersion: 1,
    generatedAt,
    status: findings.length > 0 ? 'fail' : 'pass',
    requestPackageDirectory: normalizeProjectRelativePath(resolvedRequestPackageDirectory, resolvedProjectRoot),
    totalPackageCount: packageReports.length,
    totalTaskCount,
    findingCount: findings.length,
    productionCopyAllowed: false,
    manifestApprovalAllowed: false,
    packages: packageReports,
    findings,
  };
}

function validatePackage({ packageName, requestPackage }) {
  const findings = [];

  if (requestPackage?.productionCopyAllowed === true) {
    findings.push(createFinding({
      code: 'clean-base-production-copy-forbidden',
      packageName,
      detail: 'clean-base edit request packages must never permit production copy before neutral-base review',
    }));
  }

  if (requestPackage?.manifestApprovalAllowed === true) {
    findings.push(createFinding({
      code: 'clean-base-manifest-approval-forbidden',
      packageName,
      detail: 'clean-base edit request packages must never permit manifest approval before neutral-base review',
    }));
  }

  if (requestPackage?.operationType !== REQUIRED_OPERATION_TYPE) {
    findings.push(createFinding({
      code: 'clean-base-operation-type-required',
      packageName,
      detail: `operationType must be ${REQUIRED_OPERATION_TYPE}`,
    }));
  }

  if (!Array.isArray(requestPackage?.tasks) || requestPackage.tasks.length === 0) {
    findings.push(createFinding({
      code: 'clean-base-tasks-required',
      packageName,
      detail: 'request package must include at least one clean-base edit task',
    }));
  }

  return findings;
}

function validateTasks({ jsonlRequests, packageName, requestPackage }) {
  if (!Array.isArray(requestPackage?.tasks)) {
    return [];
  }

  const jsonlRequestById = new Map(
    jsonlRequests
      .filter((jsonlRequest) => typeof jsonlRequest?.custom_id === 'string')
      .map((jsonlRequest) => [jsonlRequest.custom_id, jsonlRequest]),
  );

  return requestPackage.tasks.flatMap((task) => validateTask({
    jsonlRequest: jsonlRequestById.get(task.taskId),
    packageName,
    task,
  }));
}

function validateTask({ jsonlRequest, packageName, task }) {
  const taskId = typeof task?.taskId === 'string' ? task.taskId : 'unknown-task';
  const findings = [];

  if (task?.url !== REQUIRED_ENDPOINT || jsonlRequest?.url !== REQUIRED_ENDPOINT) {
    findings.push(createFinding({
      code: 'clean-base-edit-endpoint-required',
      packageName,
      taskId,
      detail: 'clean-base removal must use /v1/images/edits for both task and JSONL request',
    }));
  }

  if (task?.url === FORBIDDEN_ENDPOINT || jsonlRequest?.url === FORBIDDEN_ENDPOINT) {
    findings.push(createFinding({
      code: 'clean-base-generation-endpoint-forbidden',
      packageName,
      taskId,
      detail: 'clean-base removal must not use /v1/images/generations',
    }));
  }

  if (task?.productionCopyAllowed === true) {
    findings.push(createFinding({
      code: 'clean-base-task-production-copy-forbidden',
      packageName,
      taskId,
      detail: 'clean-base task must not permit production copy',
    }));
  }

  if (task?.manifestApprovalAllowed === true) {
    findings.push(createFinding({
      code: 'clean-base-task-manifest-approval-forbidden',
      packageName,
      taskId,
      detail: 'clean-base task must not permit manifest approval',
    }));
  }

  if (
    task?.generatorModeRequirement !== REQUIRED_GENERATOR_MODE_REQUIREMENT
    || jsonlRequest?.body?.generatorModeRequirement !== REQUIRED_GENERATOR_MODE_REQUIREMENT
  ) {
    findings.push(createFinding({
      code: 'clean-base-native-generator-mode-required',
      packageName,
      taskId,
      detail: `clean-base edit requests must declare ${REQUIRED_GENERATOR_MODE_REQUIREMENT} in task and JSONL body`,
    }));
  }

  findings.push(...validateOutputPath({ packageName, task, taskId }));
  findings.push(...validateInputAndMaskPaths({ jsonlRequest, packageName, task, taskId }));
  findings.push(...validateOutputHardSpec({ packageName, task, taskId }));
  findings.push(...validatePromptContract({ packageName, task, taskId }));

  return findings;
}

function validateOutputPath({ packageName, task, taskId }) {
  const findings = [];
  const outputPath = task?.outputPath;
  const normalizedOutputPath = normalizePackagePathForPolicy(outputPath);

  if (!isPathUnderPolicyRoot(normalizedOutputPath, CLEAN_BASE_CANDIDATE_ROOT)) {
    findings.push(createFinding({
      code: 'clean-base-candidate-output-path-required',
      packageName,
      taskId,
      detail: `outputPath must stay under ${CLEAN_BASE_CANDIDATE_ROOT}`,
    }));
  }

  if (
    isPathUnderPolicyRoot(normalizedOutputPath, 'apps/web/public/live2d/study-companion/base')
    || isPathUnderPolicyRoot(normalizedOutputPath, 'apps/web/public/live2d/study-companion/layers-production')
  ) {
    findings.push(createFinding({
      code: 'clean-base-production-output-path-forbidden',
      packageName,
      taskId,
      detail: 'clean-base candidates must not write directly to base or production layer roots',
    }));
  }

  return findings;
}

function validateInputAndMaskPaths({ jsonlRequest, packageName, task, taskId }) {
  const findings = [];
  const baseImagePath = task?.baseImagePath;
  const redSideBowLayerPath = task?.redSideBowLayerPath;
  const maskOutputPath = task?.maskOutputPath;
  const normalizedBaseImagePath = normalizePackagePathForPolicy(baseImagePath);
  const normalizedRedSideBowLayerPath = normalizePackagePathForPolicy(redSideBowLayerPath);
  const normalizedMaskOutputPath = normalizePackagePathForPolicy(maskOutputPath);
  const editTargetCount = Array.isArray(task?.inputImages)
    ? task.inputImages.filter((inputImage) => inputImage?.editTarget === true).length
    : 0;
  const directEditTargetCount = Array.isArray(task?.inputImages)
    ? task.inputImages.filter((inputImage) => inputImage?.editTarget === true && inputImage?.directImageEditTarget === true && inputImage?.required === true).length
    : 0;

  if (!isPathUnderPolicyRoot(normalizedBaseImagePath, BASE_IMAGE_ROOT)) {
    findings.push(createFinding({
      code: 'clean-base-edit-target-base-path-required',
      packageName,
      taskId,
      detail: `baseImagePath must stay under ${BASE_IMAGE_ROOT}`,
    }));
  }

  if (!isPathUnderPolicyRoot(normalizedRedSideBowLayerPath, RED_SIDE_BOW_LAYER_ROOT)) {
    findings.push(createFinding({
      code: 'clean-base-red-bow-mask-source-required',
      packageName,
      taskId,
      detail: `redSideBowLayerPath must stay under ${RED_SIDE_BOW_LAYER_ROOT}`,
    }));
  }

  if (!isPathUnderPolicyRoot(normalizedMaskOutputPath, CLEAN_BASE_REQUEST_MASK_ROOT)) {
    findings.push(createFinding({
      code: 'clean-base-mask-output-path-required',
      packageName,
      taskId,
      detail: `maskOutputPath must stay under ${CLEAN_BASE_REQUEST_MASK_ROOT}`,
    }));
  }

  if (editTargetCount !== 1) {
    findings.push(createFinding({
      code: 'clean-base-single-edit-target-required',
      packageName,
      taskId,
      detail: 'clean-base edit requests must declare exactly one edit target image',
    }));
  }

  if (directEditTargetCount !== 1) {
    findings.push(createFinding({
      code: 'clean-base-direct-edit-target-required',
      packageName,
      taskId,
      detail: 'clean-base edit requests must mark exactly one required direct image edit target',
    }));
  }

  if (jsonlRequest?.body?.image !== baseImagePath || jsonlRequest?.body?.mask !== maskOutputPath) {
    findings.push(createFinding({
      code: 'clean-base-jsonl-image-mask-fields-required',
      packageName,
      taskId,
      detail: 'JSONL body image and mask must point to the task baseImagePath and maskOutputPath',
    }));
  }

  return findings;
}

function validateOutputHardSpec({ packageName, task, taskId }) {
  const outputHardSpec = isPlainObject(task?.outputHardSpec) ? task.outputHardSpec : {};

  if (
    outputHardSpec.width !== 1024
    || outputHardSpec.height !== 1024
    || outputHardSpec.pngMode !== 'RGBA'
    || outputHardSpec.background !== 'transparent'
    || outputHardSpec.noCrop !== true
    || outputHardSpec.noResize !== true
    || outputHardSpec.noCoordinateShift !== true
  ) {
    return [createFinding({
      code: 'clean-base-output-hard-spec-required',
      packageName,
      taskId,
      detail: 'clean-base edit output must be 1024x1024 transparent PNG RGBA without crop, resize, or coordinate shift',
    })];
  }

  return [];
}

function validatePromptContract({ packageName, task, taskId }) {
  const findings = [];
  const promptText = `${task?.positivePrompt ?? ''}\n${task?.negativePrompt ?? ''}`;
  const requiredPromptTerms = [
    /remove only the red side bow/iu,
    /masked edit only/iu,
    /outside the mask must remain pixel-identical/iu,
    /reconstruct matching pink hair only/iu,
    /preserve face, eyes, glasses, mouth/iu,
    /preserve body, pose, clothing, hands, legs/iu,
    /1024x1024 transparent PNG RGBA/iu,
  ];

  for (const requiredPromptTerm of requiredPromptTerms) {
    if (!requiredPromptTerm.test(promptText)) {
      findings.push(createFinding({
        code: 'clean-base-prompt-contract-required',
        packageName,
        taskId,
        detail: `prompt must include ${requiredPromptTerm}`,
      }));
    }
  }

  if (DANGEROUS_PROMPT_PATTERNS.some((pattern) => pattern.test(promptText))) {
    findings.push(createFinding({
      code: 'clean-base-dangerous-character-removal-prompt',
      packageName,
      taskId,
      detail: 'prompt must not contain character-removal or clothing-extraction wording',
    }));
  }

  return findings;
}

async function collectPackageDirectories(requestPackageDirectory) {
  const requestPackageDirectoryStats = await stat(requestPackageDirectory);

  if (requestPackageDirectoryStats.isFile()) {
    return [path.dirname(requestPackageDirectory)];
  }

  if (await pathExists(path.join(requestPackageDirectory, 'request-package.json'))) {
    return [requestPackageDirectory];
  }

  const directoryEntries = await readdir(requestPackageDirectory, { withFileTypes: true });
  const packageDirectories = [];

  for (const directoryEntry of directoryEntries) {
    const entryPath = path.join(requestPackageDirectory, directoryEntry.name);
    if (directoryEntry.isDirectory() && await pathExists(path.join(entryPath, 'request-package.json'))) {
      packageDirectories.push(entryPath);
    }
  }

  packageDirectories.sort(compareAsciiStrings);

  return packageDirectories;
}

async function pathExists(filePath) {
  try {
    await stat(filePath);
    return true;
  } catch {
    return false;
  }
}

async function loadJsonFile(filePath) {
  return JSON.parse(await readFile(filePath, 'utf8'));
}

async function loadJsonlRequests(filePath) {
  const jsonlText = await readFile(filePath, 'utf8');

  return jsonlText
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

function createFinding({ code, detail, packageName, taskId = null }) {
  return {
    code,
    packageName,
    taskId,
    detail,
  };
}

function normalizePackagePathForPolicy(inputPath) {
  if (typeof inputPath !== 'string' || inputPath.length === 0 || path.isAbsolute(inputPath)) {
    return null;
  }

  return path.posix.normalize(inputPath.replace(/\\/gu, '/'));
}

function isPathUnderPolicyRoot(normalizedPath, policyRoot) {
  if (typeof normalizedPath !== 'string' || normalizedPath.length === 0 || normalizedPath.startsWith('../')) {
    return false;
  }

  const normalizedPolicyRoot = path.posix.normalize(policyRoot.replace(/\\/gu, '/')).replace(/\/$/u, '');

  return normalizedPath === normalizedPolicyRoot || normalizedPath.startsWith(`${normalizedPolicyRoot}/`);
}

function resolveProjectInputPath({ fieldName, inputPath, projectRoot }) {
  if (typeof inputPath !== 'string' || inputPath.length === 0) {
    throw new Error(`${fieldName} must be a non-empty path`);
  }

  const resolvedPath = path.isAbsolute(inputPath)
    ? path.resolve(inputPath)
    : path.resolve(projectRoot, inputPath);

  if (!isPathInsideDirectory(resolvedPath, projectRoot)) {
    throw new Error(`${fieldName} resolves outside project root`);
  }

  return resolvedPath;
}

function normalizeProjectRelativePath(filePath, projectRoot) {
  return path.relative(projectRoot, filePath).replace(/\\/gu, '/');
}

function isPathInsideDirectory(filePath, directoryPath) {
  const relativePath = path.relative(directoryPath, filePath);

  return relativePath === '' || (!relativePath.startsWith('..') && !path.isAbsolute(relativePath));
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function compareAsciiStrings(leftValue, rightValue) {
  return leftValue < rightValue ? -1 : leftValue > rightValue ? 1 : 0;
}

function parseCliOptions(args) {
  const options = {};

  for (let index = 0; index < args.length; index += 1) {
    const argumentName = args[index];
    const argumentValue = args[index + 1];

    if (typeof argumentValue !== 'string' || argumentValue.length === 0 || argumentValue.startsWith('--')) {
      throw new Error(`${argumentName} requires a value`);
    }

    if (argumentName === '--project-root') {
      options.projectRoot = argumentValue;
    } else if (argumentName === '--request-package-dir') {
      options.requestPackageDirectory = argumentValue;
    } else if (argumentName === '--out') {
      options.outputPath = argumentValue;
    } else {
      throw new Error(`unknown argument: ${argumentName}`);
    }

    index += 1;
  }

  return options;
}

async function runCli() {
  const options = parseCliOptions(process.argv.slice(2));
  const projectRoot = path.resolve(options.projectRoot ?? PROJECT_ROOT);
  const outputPath = resolveProjectInputPath({
    fieldName: 'out',
    inputPath: options.outputPath ?? DEFAULT_OUTPUT_PATH,
    projectRoot,
  });
  const report = await validateCompanionCleanBaseEditRequestPackages({
    projectRoot,
    requestPackageDirectory: options.requestPackageDirectory ?? DEFAULT_REQUEST_PACKAGE_DIRECTORY,
  });

  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');

  console.log(JSON.stringify({
    status: report.status,
    totalPackageCount: report.totalPackageCount,
    totalTaskCount: report.totalTaskCount,
    findingCount: report.findingCount,
    productionCopyAllowed: report.productionCopyAllowed,
    manifestApprovalAllowed: report.manifestApprovalAllowed,
    outputPath: normalizeProjectRelativePath(outputPath, projectRoot),
  }, null, 2));
  process.exitCode = report.status === 'pass' ? SUCCESS_EXIT_CODE : FAILURE_EXIT_CODE;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runCli().catch((error) => {
    assert(error instanceof Error);
    console.error(error.stack ?? error.message);
    process.exitCode = FAILURE_EXIT_CODE;
  });
}
