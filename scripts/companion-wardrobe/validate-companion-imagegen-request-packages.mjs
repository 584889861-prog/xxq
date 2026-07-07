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
  'imagegen-request-packages',
);
const DEFAULT_OUTPUT_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'companion-imagegen-request-package-gate-current.json',
);
const REQUIRED_ENDPOINT = '/v1/images/edits';
const FORBIDDEN_GENERATION_ENDPOINT = '/v1/images/generations';
const REQUIRED_EDIT_TARGET_ROLE = 'full-outfit-visible-garment-extraction-target';
const REQUIRED_GENERATION_ROLE = 'required-visible-garment-extraction';
const REQUIRED_GENERATOR_MODE = 'native-image-edit-source-pixel-extraction';
const REQUIRED_OPERATION_TYPE = 'source-image-edit';
const REQUIRED_IMAGE_SIZE = '1024x1024';
const REQUIRED_TRUE_POLICY_FLAGS = [
  ['sourcePixelPolicy', 'deletePersonKeepTargetWardrobeOnly'],
  ['sourcePixelPolicy', 'preservedRgbMustMatchSource'],
  ['sourcePixelPolicy', 'sourcePixelMatchRequired'],
  ['sourcePixelPolicy', 'sourceVisibleFragmentMaskRequired'],
  ['sourcePixelPolicy', 'segmentationOnlyNotGeneration'],
  ['sourcePixelPolicy', 'sourceClothingPixelsOnly'],
  ['sourcePixelPolicy', 'sameCoordinateCopyOnly'],
  ['sourcePixelPolicy', 'sameCoordinateAlphaSegmentationRequired'],
];
const REQUIRED_FALSE_POLICY_FLAGS = [
  ['sourcePixelPolicy', 'standaloneGarmentOutputAllowed'],
  ['sourcePixelPolicy', 'emptyWearableObjectOutputAllowed'],
  ['sourcePixelPolicy', 'occludedStructureAdditionAllowed'],
  ['sourcePixelPolicy', 'pixelAdditionAllowed'],
  ['sourcePixelPolicy', 'productReadyGarmentCompletionAllowed'],
  ['sourcePixelPolicy', 'sourceFreeOpeningFillAllowed'],
  ['sourcePixelPolicy', 'occludedPixelInpaintingAllowed'],
  ['sourcePixelPolicy', 'generatedClothingPixelsAllowed'],
];
const REQUIRED_TRUE_EDIT_CONTRACT_FLAGS = [
  ['sourceImageEditContract', 'sourceImageEditRequired'],
  ['sourceImageEditContract', 'disallowTextToImage'],
  ['sourceImageEditContract', 'disallowSourceFreeGeneration'],
  ['sourceImageEditContract', 'directImageToImageEditRequired'],
  ['sourceImageEditContract', 'sourceImageAsEditTargetNotReference'],
  ['sourceImageEditContract', 'sourcePixelMatchRequired'],
  ['sourceImageEditContract', 'deleteToTransparentMaskOnly'],
  ['sourceImageEditContract', 'deletePersonKeepTargetWardrobeOnly'],
  ['sourceImageEditContract', 'preserveSameCoordinatePixels'],
  ['sourceImageEditContract', 'sparseSourceCoordinateCutoutRequired'],
  ['sourceImageEditContract', 'sourceVisibleFragmentMaskRequired'],
  ['sourceImageEditContract', 'segmentationOnlyNotGeneration'],
  ['sourceImageEditContract', 'sourceClothingPixelsOnly'],
  ['sourceImageEditContract', 'sameCoordinateCopyOnly'],
  ['sourceImageEditContract', 'sameCoordinateAlphaSegmentationRequired'],
  ['sourceImageEditContract', 'failWhenTrueSourceImageEditUnsupported'],
];
const REQUIRED_FALSE_EDIT_CONTRACT_FLAGS = [
  ['sourceImageEditContract', 'sourceImageReferenceUsageAllowed'],
  ['sourceImageEditContract', 'referenceOnlyPromptingAllowed'],
  ['sourceImageEditContract', 'bodyReferenceImagesAllowed'],
  ['sourceImageEditContract', 'geometryReferenceImagesAllowed'],
  ['sourceImageEditContract', 'auxiliaryReferenceImagesAllowed'],
  ['sourceImageEditContract', 'wearableCompletionAllowed'],
  ['sourceImageEditContract', 'emptyWearableObjectOutputAllowed'],
  ['sourceImageEditContract', 'occludedRegionCompletionAllowed'],
  ['sourceImageEditContract', 'occludedStructureAdditionAllowed'],
  ['sourceImageEditContract', 'completeWearableOutputAllowed'],
  ['sourceImageEditContract', 'pixelAdditionAllowed'],
  ['sourceImageEditContract', 'productReadyGarmentCompletionAllowed'],
  ['sourceImageEditContract', 'sourceFreeOpeningFillAllowed'],
  ['sourceImageEditContract', 'occludedPixelInpaintingAllowed'],
  ['sourceImageEditContract', 'generatedClothingPixelsAllowed'],
];
const DEPRECATED_SOURCE_EDIT_POLICY_KEY_PATHS = [
  ['sourcePixelPolicy', 'backsideStructureAllowed'],
  ['sourcePixelPolicy', 'openingBacksideInferenceAllowed'],
  ['sourcePixelPolicy', 'hiddenPixelInpaintingAllowed'],
  ['sourceImageEditContract', 'backsideCompletionAllowed'],
  ['sourceImageEditContract', 'hiddenBacksideStructureAllowed'],
  ['sourceImageEditContract', 'openingBacksideInferenceAllowed'],
  ['sourceImageEditContract', 'hiddenPixelInpaintingAllowed'],
];
const REQUIRED_PROMPT_SEMANTIC_GROUPS = [
  {
    label: 'person subject removal',
    patterns: [
      /remove the character\/person subject/iu,
      /remove the person subject/iu,
      /delete the character subject/iu,
      /去除人物主体/u,
    ],
  },
  {
    label: 'same-coordinate source-pixel preservation',
    patterns: [
      /same coordinate/iu,
      /same canvas coordinate/iu,
      /exact same \(x,y\) coordinates/iu,
      /original canvas coordinate/iu,
    ],
  },
  {
    label: 'visible source clothing only',
    patterns: [
      /keep only clothing pixels already visible in Image 1/iu,
      /source-visible .*pixels/iu,
      /只保留当前源图里已经可见的目标衣物像素/u,
    ],
  },
  {
    label: 'same-coordinate copy or rejection',
    patterns: [
      /Output may contain only pixels copied from Image 1 at identical coordinates/iu,
      /any other pixel is invalid/iu,
      /If required pixels are not already visible at the same source coordinates in Image 1, return source-image-mismatch/iu,
      /Any pixel that cannot be copied exactly from Image 1 is invalid/iu,
    ],
  },
  {
    label: 'body removal holes stay transparent',
    patterns: [
      /unavailable, occluded, or removed-subject area.*transparent alpha/iu,
      /removed body\/person\/non-target area.*transparent alpha/iu,
      /body-removal areas must stay transparent/iu,
      /removal gaps left by .*must stay transparent/iu,
      /removed-subject .*holes must remain transparent/iu,
    ],
  },
];
const FORBIDDEN_PROMPT_VISUAL_CONCEPT_PATTERNS = [
  ['infer missing cloth', /infer missing cloth/iu],
  ['hidden garment reconstruction', /hidden garment reconstruction/iu],
  ['garment completion after body removal', /garment completion after body removal/iu],
  ['guessed pixels behind body', /guessed pixels behind body/iu],
  ['hidden fabric', /hidden fabric/iu],
  ['expose hidden cloth', /expos(?:e|ing) hidden cloth/iu],
  ['rear collar', /rear collar/iu],
  ['rear sleeve', /rear sleeve/iu],
  ['hidden back', /hidden back/iu],
  ['sleeve interior', /sleeve interiors?/iu],
  ['sleeve tube', /sleeve tube/iu],
  ['inside collar', /inside collar/iu],
  ['reverse-side', /reverse-side/iu],
  ['hollow clothing', /hollow clothing/iu],
  ['standalone garment concept', /standalone (?:clothing|garment|product)/iu],
  ['catalog item', /catalog item/iu],
  ['empty wearable', /empty wearable/iu],
  ['symmetrical product', /symmetrical product/iu],
  ['garment backside', /garment backside/iu],
  ['backside', /backside/iu],
  ['collar backs', /collar backs/iu],
  ['back neckline', /back neckline/iu],
  ['back sleeve', /back sleeve/iu],
  ['posterior', /posterior/iu],
  ['garment generation trigger', /garment generation/iu],
  ['garment completion trigger', /garment completion/iu],
  ['completion trigger', /\bcompletion\b/iu],
  ['fill trigger', /\bfill(?:ed|s|ing)?\b/iu],
  ['close holes trigger', /close holes/iu],
  ['smooth trigger', /\bsmooth(?:ed|s|ing)?\b/iu],
  ['polish trigger', /\bpolish(?:ed|es|ing)?\b/iu],
  ['redraw trigger', /\bredraw(?:n|s|ing)?\b/iu],
  ['repaint trigger', /\brepaint(?:ed|s|ing)?\b/iu],
  ['inpaint trigger', /\binpaint(?:ed|s|ing)?\b/iu],
  ['synthesize trigger', /\bsynthesize/iu],
  ['generated pixels trigger', /generated pixels/iu],
  ['new garment trigger', /new garment/iu],
  ['source-free region trigger', /source-free (?:gap|region|completion|redraw)/iu],
  ['non-source addition trigger', /non-source pixel addition/iu],
  ['guessed trigger', /guessed/iu],
];
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;

export async function validateCompanionImagegenRequestPackages({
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

    for (const task of packageTasks) {
      findings.push(...validateTask({ packageName, sourceName: 'request-package', task }));
    }

    for (const jsonlRequest of jsonlRequests) {
      findings.push(...validateJsonlRequestEnvelope({ packageName, request: jsonlRequest }));
      if (isPlainObject(jsonlRequest?.body)) {
        findings.push(...validateTask({ packageName, sourceName: 'requests-jsonl', task: jsonlRequest.body }));
      }
    }
  }

  return {
    generatedAt: new Date().toISOString(),
    status: findings.length === 0 ? 'pass' : 'fail',
    packageCount: packageDirectories.length,
    taskCount,
    productionCopyAllowed: false,
    manifestApprovalAllowed: false,
    requiredEndpoint: REQUIRED_ENDPOINT,
    forbiddenEndpoint: FORBIDDEN_GENERATION_ENDPOINT,
    findings,
  };
}

function validateTask({ packageName, sourceName, task }) {
  const taskId = typeof task?.taskId === 'string'
    ? task.taskId
    : typeof task?.custom_id === 'string'
      ? task.custom_id
      : null;
  const taskFindings = [];
  const endpointContract = task?.sourceImageEditEndpointContract;

  if (!isPlainObject(endpointContract) || endpointContract.requiredEndpoint !== REQUIRED_ENDPOINT) {
    taskFindings.push(createFinding({
      code: 'source-edit-endpoint-required',
      packageName,
      sourceName,
      taskId,
      detail: `requiredEndpoint must be ${REQUIRED_ENDPOINT}`,
    }));
  }

  taskFindings.push(...validateDirectSourceEditExecution({
    packageName,
    sourceName,
    task,
    taskId,
  }));

  if (!isPlainObject(endpointContract) || endpointContract.forbiddenEndpoint !== FORBIDDEN_GENERATION_ENDPOINT) {
    taskFindings.push(createFinding({
      code: 'generation-endpoint-must-be-forbidden',
      packageName,
      sourceName,
      taskId,
      detail: `forbiddenEndpoint must be ${FORBIDDEN_GENERATION_ENDPOINT}`,
    }));
  }

  if (!isPlainObject(endpointContract) || endpointContract.requiredInputImageCount !== 1) {
    taskFindings.push(createFinding({
      code: 'single-edit-target-image-required',
      packageName,
      sourceName,
      taskId,
      detail: 'source-image edit execution must use exactly one input image',
    }));
  }

  const inputImages = Array.isArray(task?.inputImages) ? task.inputImages : [];
  if (inputImages.length !== 1) {
    taskFindings.push(createFinding({
      code: 'single-edit-target-image-required',
      packageName,
      sourceName,
      taskId,
      detail: `inputImages length is ${inputImages.length}`,
    }));
  }

  const editTargetImage = inputImages[0];
  if (
    !isPlainObject(editTargetImage)
    || editTargetImage.role !== REQUIRED_EDIT_TARGET_ROLE
    || editTargetImage.editTarget !== true
    || editTargetImage.directImageEditTarget !== true
    || editTargetImage.pixelAuthority !== true
  ) {
    taskFindings.push(createFinding({
      code: 'single-edit-target-image-required',
      packageName,
      sourceName,
      taskId,
      detail: 'the only input image must be the full-outfit visible garment edit target',
    }));
  }

  for (const inputImage of inputImages) {
    if (isExecutorGeometryReference(inputImage)) {
      taskFindings.push(createFinding({
        code: 'executor-geometry-reference-forbidden',
        packageName,
        sourceName,
        taskId,
      detail: `executor input image role is ${inputImage.role ?? 'unknown'}`,
      }));
    }
  }

  taskFindings.push(...validateBooleanContract({
    code: 'source-pixel-policy-required',
    contractName: 'sourcePixelPolicy',
    falseFlags: REQUIRED_FALSE_POLICY_FLAGS,
    packageName,
    sourceName,
    task,
    taskId,
    trueFlags: REQUIRED_TRUE_POLICY_FLAGS,
  }));
  taskFindings.push(...validateBooleanContract({
    code: 'source-edit-contract-required',
    contractName: 'sourceImageEditContract',
    falseFlags: REQUIRED_FALSE_EDIT_CONTRACT_FLAGS,
    packageName,
    sourceName,
    task,
    taskId,
    trueFlags: REQUIRED_TRUE_EDIT_CONTRACT_FLAGS,
  }));
  taskFindings.push(...validateDeprecatedSourceEditPolicyKeys({
    packageName,
    sourceName,
    task,
    taskId,
  }));
  taskFindings.push(...validatePromptSemantics({
    packageName,
    sourceName,
    task,
    taskId,
  }));
  taskFindings.push(...validateForbiddenPromptVisualConcepts({
    packageName,
    sourceName,
    task,
    taskId,
  }));

  return taskFindings;
}

function validateDeprecatedSourceEditPolicyKeys({ packageName, sourceName, task, taskId }) {
  return DEPRECATED_SOURCE_EDIT_POLICY_KEY_PATHS
    .filter((fieldPath) => fieldPathExists(task, fieldPath))
    .map((fieldPath) => createFinding({
      code: 'deprecated-source-edit-policy-key',
      packageName,
      sourceName,
      taskId,
      detail: `${fieldPath.join('.')} must be replaced with neutral occlusion/source-free terminology`,
    }));
}

function validateDirectSourceEditExecution({ packageName, sourceName, task, taskId }) {
  const invalidFields = [];

  if (task?.generationRole !== REQUIRED_GENERATION_ROLE) {
    invalidFields.push(`generationRole=${REQUIRED_GENERATION_ROLE}`);
  }

  if (task?.generatorModeRequirement !== REQUIRED_GENERATOR_MODE) {
    invalidFields.push(`generatorModeRequirement=${REQUIRED_GENERATOR_MODE}`);
  }

  if (task?.operationType !== REQUIRED_OPERATION_TYPE) {
    invalidFields.push(`operationType=${REQUIRED_OPERATION_TYPE}`);
  }

  if (task?.imageSize !== REQUIRED_IMAGE_SIZE) {
    invalidFields.push(`imageSize=${REQUIRED_IMAGE_SIZE}`);
  }

  if (task?.transparentOutputRequired !== true) {
    invalidFields.push('transparentOutputRequired=true');
  }

  if (sourceName === 'requests-jsonl') {
    if (task?.size !== REQUIRED_IMAGE_SIZE) {
      invalidFields.push(`size=${REQUIRED_IMAGE_SIZE}`);
    }

    if (task?.transparentBackground !== true) {
      invalidFields.push('transparentBackground=true');
    }
  }

  if (invalidFields.length === 0) {
    return [];
  }

  return [
    createFinding({
      code: 'source-edit-execution-contract-required',
      packageName,
      sourceName,
      taskId,
      detail: `direct source edit execution fields must be locked: ${invalidFields.join(', ')}`,
    }),
  ];
}

function validateJsonlRequestEnvelope({ packageName, request }) {
  const taskId = typeof request?.custom_id === 'string'
    ? request.custom_id
    : typeof request?.taskId === 'string'
      ? request.taskId
      : null;
  const envelopeFindings = [];

  if (!isPlainObject(request) || !isPlainObject(request.body)) {
    return [
      createFinding({
        code: 'source-edit-jsonl-envelope-required',
        packageName,
        sourceName: 'requests-jsonl',
        taskId,
        detail: 'requests.jsonl lines must use a POST envelope with body payload',
      }),
    ];
  }

  if (typeof request.custom_id !== 'string' || request.custom_id.length === 0) {
    envelopeFindings.push(createFinding({
      code: 'source-edit-jsonl-envelope-required',
      packageName,
      sourceName: 'requests-jsonl',
      taskId,
      detail: 'custom_id must be present',
    }));
  }

  if (request.method !== 'POST') {
    envelopeFindings.push(createFinding({
      code: 'source-edit-jsonl-envelope-required',
      packageName,
      sourceName: 'requests-jsonl',
      taskId,
      detail: 'method must be POST',
    }));
  }

  if (request.url !== REQUIRED_ENDPOINT) {
    envelopeFindings.push(createFinding({
      code: 'source-edit-jsonl-envelope-required',
      packageName,
      sourceName: 'requests-jsonl',
      taskId,
      detail: `url must be ${REQUIRED_ENDPOINT}`,
    }));
  }

  return envelopeFindings;
}

function validateBooleanContract({
  code,
  contractName,
  falseFlags,
  packageName,
  sourceName,
  task,
  taskId,
  trueFlags,
}) {
  const contract = task?.[contractName];
  const invalidFlags = [];

  if (!isPlainObject(contract)) {
    return [
      createFinding({
        code,
        packageName,
        sourceName,
        taskId,
        detail: `${contractName} must be present`,
      }),
    ];
  }

  for (const [, flagName] of trueFlags) {
    if (contract[flagName] !== true) {
      invalidFlags.push(`${flagName}=true`);
    }
  }

  for (const [, flagName] of falseFlags) {
    if (contract[flagName] !== false) {
      invalidFlags.push(`${flagName}=false`);
    }
  }

  if (invalidFlags.length === 0) {
    return [];
  }

  return [
    createFinding({
      code,
      packageName,
      sourceName,
      taskId,
      detail: `${contractName} missing required source-pixel edit flags: ${invalidFlags.join(', ')}`,
    }),
  ];
}

function fieldPathExists(document, fieldPath) {
  let currentValue = document;

  for (const fieldName of fieldPath) {
    if (!isPlainObject(currentValue) || !Object.prototype.hasOwnProperty.call(currentValue, fieldName)) {
      return false;
    }

    currentValue = currentValue[fieldName];
  }

  return true;
}

function validatePromptSemantics({ packageName, sourceName, task, taskId }) {
  const promptText = [
    task?.positivePrompt,
    task?.negativePrompt,
  ]
    .filter((text) => typeof text === 'string')
    .join('\n');
  const missingGroups = REQUIRED_PROMPT_SEMANTIC_GROUPS
    .filter((group) => !group.patterns.some((pattern) => pattern.test(promptText)))
    .map((group) => group.label);

  if (missingGroups.length === 0) {
    return [];
  }

  return [
    createFinding({
      code: 'source-edit-prompt-semantics-required',
      packageName,
      sourceName,
      taskId,
      detail: `prompt must explicitly require source-pixel person removal semantics: ${missingGroups.join(', ')}`,
    }),
  ];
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
      code: 'source-edit-prompt-forbidden-visual-concepts',
      packageName,
      sourceName,
      taskId,
      detail: `prompt must avoid naming visual concepts that the editor tends to synthesize: ${forbiddenLabels.join(', ')}`,
    }),
  ];
}

function isExecutorGeometryReference(inputImage) {
  if (!isPlainObject(inputImage)) {
    return false;
  }

  const role = String(inputImage.role ?? '').toLowerCase();
  return (
    inputImage.geometryAuthority === true
    || role.includes('geometry')
    || role.includes('base')
    || role.includes('pose-reference')
  );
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
  const report = await validateCompanionImagegenRequestPackages({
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
