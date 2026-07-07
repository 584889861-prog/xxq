import assert from 'node:assert/strict';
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
  'companion-source-pose-imagegen-request-package-gate-current.json',
);
const OPERATION_TYPE = 'full-outfit-source-pose-regeneration';
const REQUIRED_SWITCH_ENDPOINT = '/v1/images/edits';
const FORBIDDEN_SWITCH_ENDPOINT = '/v1/images/generations';
const REQUIRED_CANVAS_SIZE = '1024x1024';
const REQUIRED_INPUT_IMAGE_COUNT = 2;
const NATIVE_TRANSPARENT_GENERATOR_MODE_REQUIREMENT = 'native-1024x1024-transparent-png-rgba';
const FORBIDDEN_PROMPT_VISUAL_CONCEPT_PATTERNS = [
  ['standalone garment', /standalone garment/iu],
  ['empty clothing product', /empty clothing product/iu],
  ['only draw instruction', /Only draw/iu],
  ['draw front-facing instruction', /draw front-facing/iu],
  ['target pixel addition instruction', /do not add target pixels/iu],
  ['source-free target pixel addition', /adding source-free target pixels/iu],
  ['source-free target pixels', /source-free target pixels/iu],
  ['source-free region completion', /source-free region completion/iu],
  ['occluded-region fill', /occluded-region fill/iu],
  ['CSS repair', /CSS repair/iu],
  ['Photoshop transform', /Photoshop transform/iu],
  ['runtime repair', /runtime repair/iu],
  ['remove occluder', /remove that occluder/iu],
  ['increase extraction visibility', /increase extraction visibility/iu],
  ['inventing or reshaping pixels', /inventing or reshaping pixels/iu],
  ['synthetic source surface', /synthetic source surface/iu],
  ['expose hidden cloth', /expos(?:e|ing) hidden cloth/iu],
  ['hidden fabric', /hidden fabric/iu],
  ['hidden cloth', /hidden cloth/iu],
  ['rear collar', /rear collar/iu],
  ['rear sleeve', /rear sleeve/iu],
  ['hidden backside', /hidden backside/iu],
  ['back-facing garment structure', /back-facing garment structure/iu],
];
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;

export async function validateCompanionSourcePoseImagegenRequestPackages({
  requestPackageDirectory = DEFAULT_REQUEST_PACKAGE_DIRECTORY,
  projectRoot = PROJECT_ROOT,
} = {}) {
  const resolvedProjectRoot = path.resolve(projectRoot);
  const resolvedRequestPackageDirectory = resolveProjectInputPath({
    inputPath: requestPackageDirectory,
    projectRoot: resolvedProjectRoot,
  });
  const packageEntries = await readdir(resolvedRequestPackageDirectory, { withFileTypes: true });
  const packageDirectories = packageEntries
    .filter((packageEntry) => packageEntry.isDirectory())
    .map((packageEntry) => path.join(resolvedRequestPackageDirectory, packageEntry.name))
    .sort(compareAsciiStrings);
  const findings = [];
  let taskCount = 0;

  for (const packageDirectory of packageDirectories) {
    const packageName = path.basename(packageDirectory);
    const requestPackage = await loadJsonFile(path.join(packageDirectory, 'request-package.json'));
    const packageTasks = Array.isArray(requestPackage.tasks) ? requestPackage.tasks : [];
    const jsonlRequests = await loadJsonlRequests(path.join(packageDirectory, 'requests.jsonl'));
    taskCount += packageTasks.length;

    findings.push(...validatePackage({ packageName, requestPackage }));

    for (const task of packageTasks) {
      findings.push(...validateTask({
        packageName,
        sourceName: 'request-package',
        task,
      }));
    }

    for (const jsonlRequest of jsonlRequests) {
      findings.push(...validateTask({
        packageName,
        requestUrl: jsonlRequest?.url,
        sourceName: 'requests-jsonl',
        task: jsonlRequest?.body,
        taskIdFallback: jsonlRequest?.custom_id,
      }));
    }
  }

  return {
    generatedAt: new Date().toISOString(),
    status: findings.length === 0 ? 'pass' : 'fail',
    packageCount: packageDirectories.length,
    taskCount,
    productionCopyAllowed: false,
    manifestApprovalAllowed: false,
    switchRequiredEndpoint: REQUIRED_SWITCH_ENDPOINT,
    switchForbiddenEndpoint: FORBIDDEN_SWITCH_ENDPOINT,
    findings,
  };
}

function validatePackage({ packageName, requestPackage }) {
  const findings = [];

  if (requestPackage?.productionCopyAllowed === true) {
    findings.push(createFinding({
      code: 'source-pose-production-copy-forbidden',
      packageName,
      sourceName: 'request-package',
      taskId: null,
      detail: 'source-pose request packages must not allow production copy',
    }));
  }

  if (requestPackage?.manifestApprovalAllowed === true) {
    findings.push(createFinding({
      code: 'source-pose-manifest-approval-forbidden',
      packageName,
      sourceName: 'request-package',
      taskId: null,
      detail: 'source-pose request packages must not allow manifest approval',
    }));
  }

  return findings;
}

function validateTask({
  packageName,
  requestUrl = null,
  sourceName,
  task,
  taskIdFallback = null,
}) {
  const taskId = typeof task?.taskId === 'string'
    ? task.taskId
    : typeof taskIdFallback === 'string'
      ? taskIdFallback
      : null;
  const findings = [];

  if (task?.operationType !== OPERATION_TYPE || task?.generationRole !== OPERATION_TYPE) {
    findings.push(createFinding({
      code: 'source-pose-operation-type-required',
      packageName,
      sourceName,
      taskId,
      detail: `operationType and generationRole must be ${OPERATION_TYPE}`,
    }));
  }

  if (task?.productionCopyAllowed === true) {
    findings.push(createFinding({
      code: 'source-pose-production-copy-forbidden',
      packageName,
      sourceName,
      taskId,
      detail: 'source-pose tasks must not allow production copy',
    }));
  }

  if (task?.manifestApprovalAllowed === true) {
    findings.push(createFinding({
      code: 'source-pose-manifest-approval-forbidden',
      packageName,
      sourceName,
      taskId,
      detail: 'source-pose tasks must not allow manifest approval',
    }));
  }

  if (task?.wardrobeLayerExtractionAllowed === true || task?.wardrobeLayerOutputAllowed === true) {
    findings.push(createFinding({
      code: 'source-pose-wardrobe-layer-output-forbidden',
      packageName,
      sourceName,
      taskId,
      detail: 'source-pose generation may only create draft full-character source candidates',
    }));
  }

  findings.push(...validateInputImages({ packageName, sourceName, task, taskId }));
  findings.push(...validateOutputHardSpec({ packageName, sourceName, task, taskId }));
  findings.push(...validateForbiddenPromptVisualConcepts({ packageName, sourceName, task, taskId }));

  const nativeTransparentModeRequired =
    task?.generatorModeRequirement === NATIVE_TRANSPARENT_GENERATOR_MODE_REQUIREMENT;
  const switchGeneratorExecutorRequired =
    task?.generatorModeUpgrade?.switchGeneratorExecutorRequired === true;

  if (nativeTransparentModeRequired || switchGeneratorExecutorRequired) {
    findings.push(...validateSwitchedExecutor({
      nativeTransparentModeRequired,
      packageName,
      requestUrl,
      sourceName,
      switchGeneratorExecutorRequired,
      task,
      taskId,
    }));
  }

  return findings;
}

function validateForbiddenPromptVisualConcepts({ packageName, sourceName, task, taskId }) {
  const promptText = [
    task?.positivePrompt,
    task?.negativePrompt,
  ]
    .filter((text) => typeof text === 'string')
    .join('\n');
  const forbiddenLabels = FORBIDDEN_PROMPT_VISUAL_CONCEPT_PATTERNS
    .filter(([, pattern]) => pattern.test(promptText))
    .map(([label]) => label);

  if (forbiddenLabels.length === 0) {
    return [];
  }

  return [
    createFinding({
      code: 'source-pose-prompt-forbidden-visual-concepts',
      packageName,
      sourceName,
      taskId,
      detail: `source-pose prompts must avoid visual concepts that image models tend to synthesize: ${forbiddenLabels.join(', ')}`,
    }),
  ];
}

function validateInputImages({ packageName, sourceName, task, taskId }) {
  const findings = [];
  const inputImages = Array.isArray(task?.inputImages) ? task.inputImages : [];

  if (inputImages.length !== REQUIRED_INPUT_IMAGE_COUNT) {
    findings.push(createFinding({
      code: 'source-pose-two-input-images-required',
      packageName,
      sourceName,
      taskId,
      detail: `source-pose execution must use exactly two input images, got ${inputImages.length}`,
    }));
    return findings;
  }

  const [outfitReferenceImage, basePoseImage] = inputImages;

  if (
    !isPlainObject(outfitReferenceImage)
    || outfitReferenceImage.role !== 'style-and-outfit-identity-reference'
    || outfitReferenceImage.outfitIdentityAuthority !== true
    || outfitReferenceImage.geometryAuthority === true
  ) {
    findings.push(createFinding({
      code: 'source-pose-outfit-reference-required',
      packageName,
      sourceName,
      taskId,
      detail: 'first source-pose input must be the outfit identity reference, not geometry authority',
    }));
  }

  if (
    !isPlainObject(basePoseImage)
    || basePoseImage.role !== 'safe-neutral-opaque-geometry-authority'
    || basePoseImage.geometryAuthority !== true
    || basePoseImage.nudeOrUndressedBaseGenerationAllowed === true
  ) {
    findings.push(createFinding({
      code: 'source-pose-safe-geometry-reference-required',
      packageName,
      sourceName,
      taskId,
      detail: 'second source-pose input must be a safe opaque geometry authority',
    }));
  }

  return findings;
}

function validateOutputHardSpec({ packageName, sourceName, task, taskId }) {
  const outputHardSpec = isPlainObject(task?.outputHardSpec) ? task.outputHardSpec : {};
  const findings = [];

  if (
    outputHardSpec.width !== 1024 ||
    outputHardSpec.height !== 1024 ||
    outputHardSpec.pngMode !== 'RGBA' ||
    outputHardSpec.background !== 'transparent' ||
    outputHardSpec.noCrop !== true ||
    outputHardSpec.noResize !== true ||
    outputHardSpec.noCoordinateShift !== true
  ) {
    findings.push(createFinding({
      code: 'source-pose-output-hard-spec-required',
      packageName,
      sourceName,
      taskId,
      detail: 'source-pose output must be 1024x1024 transparent PNG RGBA without crop, resize, or coordinate shift',
    }));
  }

  return findings;
}

function validateSwitchedExecutor({
  nativeTransparentModeRequired,
  packageName,
  requestUrl,
  sourceName,
  switchGeneratorExecutorRequired,
  task,
  taskId,
}) {
  const findings = [];
  const endpointContract = task?.sourcePoseImageEditEndpointContract;
  const forbiddenEndpointFindingCode = switchGeneratorExecutorRequired
    ? 'source-pose-generation-endpoint-forbidden-after-switch'
    : 'source-pose-generation-endpoint-forbidden-after-native-mode';

  if (sourceName === 'requests-jsonl' && requestUrl !== REQUIRED_SWITCH_ENDPOINT) {
    findings.push(createFinding({
      code: 'source-pose-edit-endpoint-required',
      packageName,
      sourceName,
      taskId,
      detail: `native transparent source-pose requests must use ${REQUIRED_SWITCH_ENDPOINT}, got ${requestUrl ?? 'unknown'}`,
    }));
  }

  if (sourceName === 'requests-jsonl' && requestUrl === FORBIDDEN_SWITCH_ENDPOINT) {
    findings.push(createFinding({
      code: forbiddenEndpointFindingCode,
      packageName,
      sourceName,
      taskId,
      detail: 'native transparent source-pose requests must not use the regular image generation endpoint',
    }));
  }

  if (!isPlainObject(endpointContract) || endpointContract.requiredEndpoint !== REQUIRED_SWITCH_ENDPOINT) {
    findings.push(createFinding({
      code: 'source-pose-edit-endpoint-required',
      packageName,
      sourceName,
      taskId,
      detail: `sourcePoseImageEditEndpointContract.requiredEndpoint must be ${REQUIRED_SWITCH_ENDPOINT}`,
    }));
  }

  if (!isPlainObject(endpointContract) || endpointContract.forbiddenEndpoint !== FORBIDDEN_SWITCH_ENDPOINT) {
    findings.push(createFinding({
      code: forbiddenEndpointFindingCode,
      packageName,
      sourceName,
      taskId,
      detail: `sourcePoseImageEditEndpointContract.forbiddenEndpoint must be ${FORBIDDEN_SWITCH_ENDPOINT}`,
    }));
  }

  if (
    !isPlainObject(endpointContract) ||
    endpointContract.requiredInputImageCount !== REQUIRED_INPUT_IMAGE_COUNT ||
    endpointContract.outputCanvas !== REQUIRED_CANVAS_SIZE ||
    endpointContract.transparentBackgroundRequired !== true ||
    endpointContract.nativeTransparentRgbaRequired !== true ||
    endpointContract.rejectWhenEndpointUnavailable !== true
  ) {
    findings.push(createFinding({
      code: 'source-pose-native-transparent-contract-required',
      packageName,
      sourceName,
      taskId,
      detail: 'native transparent source-pose requests must require two input images and native transparent RGBA output',
    }));
  }

  if (!nativeTransparentModeRequired) {
    findings.push(createFinding({
      code: 'source-pose-native-transparent-mode-required',
      packageName,
      sourceName,
      taskId,
      detail: `source-pose image edit endpoint requests must declare ${NATIVE_TRANSPARENT_GENERATOR_MODE_REQUIREMENT}`,
    }));
  }

  return findings;
}

function createFinding({ code, packageName, sourceName, taskId, detail }) {
  return {
    code,
    packageName,
    sourceName,
    taskId,
    detail,
  };
}

async function loadJsonlRequests(requestJsonlPath) {
  const requestJsonlText = await readFile(requestJsonlPath, 'utf8');
  return requestJsonlText
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

async function loadJsonFile(filePath) {
  return JSON.parse(await readFile(filePath, 'utf8'));
}

function resolveProjectInputPath({ inputPath, projectRoot }) {
  const resolvedPath = path.isAbsolute(inputPath)
    ? path.resolve(inputPath)
    : path.resolve(projectRoot, inputPath);

  if (!isPathInsideDirectory(resolvedPath, projectRoot)) {
    throw new Error('input path resolves outside project root');
  }

  return resolvedPath;
}

function isPathInsideDirectory(filePath, directoryPath) {
  const relativePath = path.relative(directoryPath, filePath);

  return relativePath === '' || (!relativePath.startsWith('..') && !path.isAbsolute(relativePath));
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function compareAsciiStrings(leftValue, rightValue) {
  if (leftValue < rightValue) {
    return -1;
  }

  if (leftValue > rightValue) {
    return 1;
  }

  return 0;
}

function parseCliOptions(args) {
  const cliOptions = {};

  for (let index = 0; index < args.length; index += 1) {
    const argumentName = args[index];
    const argumentValue = args[index + 1];

    if (typeof argumentValue !== 'string' || argumentValue.length === 0 || argumentValue.startsWith('--')) {
      throw new Error(`${argumentName} requires a value`);
    }

    if (argumentName === '--request-package-dir') {
      cliOptions.requestPackageDirectory = argumentValue;
    } else if (argumentName === '--out') {
      cliOptions.outputPath = argumentValue;
    } else {
      throw new Error(`unknown argument: ${argumentName}`);
    }

    index += 1;
  }

  return cliOptions;
}

async function runCli() {
  const cliOptions = parseCliOptions(process.argv.slice(2));
  const outputPath = resolveProjectInputPath({
    inputPath: cliOptions.outputPath ?? DEFAULT_OUTPUT_PATH,
    projectRoot: PROJECT_ROOT,
  });
  const report = await validateCompanionSourcePoseImagegenRequestPackages({
    requestPackageDirectory: cliOptions.requestPackageDirectory ?? DEFAULT_REQUEST_PACKAGE_DIRECTORY,
    projectRoot: PROJECT_ROOT,
  });

  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');

  console.log(JSON.stringify({
    status: report.status,
    packageCount: report.packageCount,
    taskCount: report.taskCount,
    findingCount: report.findings.length,
    outputPath: path.relative(PROJECT_ROOT, outputPath).split(path.sep).join('/'),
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
