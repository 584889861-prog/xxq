import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..', '..');
const DEFAULT_WORKLIST_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'companion-source-pose-native-imagegen-worklist.json',
);
const DEFAULT_OUTPUT_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'companion-source-pose-native-worklist-gate-current.json',
);
const AUDIT_SCHEMA_VERSION = 1;
const NATIVE_TRANSPARENT_GENERATOR_MODE = 'native-1024x1024-transparent-png-rgba';
const REQUIRED_EDIT_ENDPOINT = '/v1/images/edits';
const FORBIDDEN_GENERATION_ENDPOINT = '/v1/images/generations';
const SOURCE_POSE_CANDIDATE_OUTPUT_ROOT = 'docs/superpowers/audits/source-pose-regeneration-candidates';
const SOURCE_POSE_REVIEW_OUTPUT_ROOT = 'docs/superpowers/audits/source-pose-imagegen-candidate-reviews';
const SOURCE_POSE_REQUEST_PACKAGE_ROOT = 'docs/superpowers/audits/source-pose-imagegen-request-packages';
const SOURCE_OUTFIT_INPUT_ROOT = 'apps/web/public/live2d/study-companion/outfits';
const SAFE_BASE_INPUT_ROOT = 'apps/web/public/live2d/study-companion/base';
const PRODUCTION_LAYER_ROOT = 'apps/web/public/live2d/study-companion/layers-production';
const RECORD_CANDIDATE_SCRIPT = '.\\scripts\\companion-wardrobe\\record-companion-source-pose-imagegen-candidate.mjs';
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;
const SHELL_META_PATTERN = /(?:&&|\|\||[;&|<>`])/u;
const URL_SCHEME_PATTERN = /^[a-z][a-z0-9+.-]*:\/\//iu;

export async function validateCompanionSourcePoseNativeWorklist({
  worklistPath = DEFAULT_WORKLIST_PATH,
  projectRoot = PROJECT_ROOT,
} = {}) {
  const resolvedProjectRoot = path.resolve(projectRoot);
  const resolvedWorklistPath = resolveProjectInputPath({
    inputPath: worklistPath,
    projectRoot: resolvedProjectRoot,
  });
  const worklist = JSON.parse(await readFile(resolvedWorklistPath, 'utf8'));
  const tasks = Array.isArray(worklist.tasks) ? worklist.tasks : [];
  const findings = [
    ...validateRootContract(worklist),
    ...tasks.flatMap((task) => validateNativeTask(task)),
  ];

  return {
    generatedAt: new Date().toISOString(),
    status: findings.length === 0 ? 'pass' : 'fail',
    nativeTaskCount: tasks.length,
    findingCount: findings.length,
    productionCopyAllowed: false,
    manifestApprovalAllowed: false,
    requiredEndpoint: REQUIRED_EDIT_ENDPOINT,
    forbiddenEndpoint: FORBIDDEN_GENERATION_ENDPOINT,
    findings,
  };
}

export async function writeCompanionSourcePoseNativeWorklistGate({
  worklistPath = DEFAULT_WORKLIST_PATH,
  outputPath = DEFAULT_OUTPUT_PATH,
  projectRoot = PROJECT_ROOT,
} = {}) {
  const resolvedProjectRoot = path.resolve(projectRoot);
  const resolvedOutputPath = resolveProjectOutputPath({
    outputPath,
    projectRoot: resolvedProjectRoot,
  });
  const report = await validateCompanionSourcePoseNativeWorklist({
    worklistPath,
    projectRoot: resolvedProjectRoot,
  });

  await mkdir(path.dirname(resolvedOutputPath), { recursive: true });
  await writeFile(resolvedOutputPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');

  return {
    status: report.status,
    nativeTaskCount: report.nativeTaskCount,
    findingCount: report.findingCount,
    outputPath,
  };
}

function validateRootContract(worklist) {
  const findings = [];

  if (!isPlainObject(worklist)) {
    return [
      createFinding({
        code: 'native-worklist-object-required',
        taskId: null,
        detail: 'native worklist must be a JSON object',
      }),
    ];
  }

  if (worklist.schemaVersion !== AUDIT_SCHEMA_VERSION) {
    findings.push(createFinding({
      code: 'native-worklist-schema-version-required',
      taskId: null,
      detail: `schemaVersion must be ${AUDIT_SCHEMA_VERSION}`,
    }));
  }

  if (worklist.generatorModeRequirement !== NATIVE_TRANSPARENT_GENERATOR_MODE) {
    findings.push(createFinding({
      code: 'native-worklist-generator-mode-required',
      taskId: null,
      detail: `generatorModeRequirement must be ${NATIVE_TRANSPARENT_GENERATOR_MODE}`,
    }));
  }

  findings.push(...validateEndpointPair({
    requiredEndpoint: worklist.requiredEndpoint,
    forbiddenEndpoint: worklist.forbiddenEndpoint,
    taskId: null,
  }));

  if (worklist.productionCopyAllowed === true) {
    findings.push(createFinding({
      code: 'native-worklist-production-copy-forbidden',
      taskId: null,
      detail: 'native worklist must never authorize copying candidates to production',
    }));
  }

  if (worklist.manifestApprovalAllowed === true) {
    findings.push(createFinding({
      code: 'native-worklist-manifest-approval-forbidden',
      taskId: null,
      detail: 'native worklist must never authorize manifest approval',
    }));
  }

  findings.push(...validatePathPolicy(worklist.pathPolicy));
  findings.push(...validateSecretsPolicy(worklist.secretsPolicy));

  return findings;
}

function validatePathPolicy(pathPolicy) {
  const findings = [];

  if (!isPlainObject(pathPolicy)) {
    return [
      createFinding({
        code: 'native-worklist-path-policy-required',
        taskId: null,
        detail: 'pathPolicy must be present',
      }),
    ];
  }

  if (pathPolicy.projectRelativePathsOnly !== true) {
    findings.push(createFinding({
      code: 'native-worklist-project-relative-paths-required',
      taskId: null,
      detail: 'pathPolicy.projectRelativePathsOnly must be true',
    }));
  }

  if (pathPolicy.urlInputsAllowed !== false) {
    findings.push(createFinding({
      code: 'native-worklist-url-inputs-forbidden',
      taskId: null,
      detail: 'pathPolicy.urlInputsAllowed must be false',
    }));
  }

  if (pathPolicy.absoluteExternalPathsAllowed !== false) {
    findings.push(createFinding({
      code: 'native-worklist-absolute-external-paths-forbidden',
      taskId: null,
      detail: 'pathPolicy.absoluteExternalPathsAllowed must be false',
    }));
  }

  if (pathPolicy.outputRoot !== SOURCE_POSE_CANDIDATE_OUTPUT_ROOT) {
    findings.push(createFinding({
      code: 'native-worklist-output-root-required',
      taskId: null,
      detail: `pathPolicy.outputRoot must be ${SOURCE_POSE_CANDIDATE_OUTPUT_ROOT}`,
    }));
  }

  if (pathPolicy.reviewOutputRoot !== SOURCE_POSE_REVIEW_OUTPUT_ROOT) {
    findings.push(createFinding({
      code: 'native-worklist-review-output-root-required',
      taskId: null,
      detail: `pathPolicy.reviewOutputRoot must be ${SOURCE_POSE_REVIEW_OUTPUT_ROOT}`,
    }));
  }

  return findings;
}

function validateSecretsPolicy(secretsPolicy) {
  const findings = [];

  if (!isPlainObject(secretsPolicy)) {
    return [
      createFinding({
        code: 'native-worklist-secrets-policy-required',
        taskId: null,
        detail: 'secretsPolicy must be present',
      }),
    ];
  }

  if (secretsPolicy.containsSecrets !== false) {
    findings.push(createFinding({
      code: 'native-worklist-secrets-forbidden',
      taskId: null,
      detail: 'secretsPolicy.containsSecrets must be false',
    }));
  }

  if (secretsPolicy.apiKeysAllowedInWorklist !== false) {
    findings.push(createFinding({
      code: 'native-worklist-api-keys-forbidden',
      taskId: null,
      detail: 'secretsPolicy.apiKeysAllowedInWorklist must be false',
    }));
  }

  if (secretsPolicy.credentialsSource !== 'execution-environment-only') {
    findings.push(createFinding({
      code: 'native-worklist-credentials-source-required',
      taskId: null,
      detail: 'secretsPolicy.credentialsSource must be execution-environment-only',
    }));
  }

  return findings;
}

function validateNativeTask(task) {
  const taskId = typeof task?.taskId === 'string' ? task.taskId : null;
  const findings = [];

  if (!isPlainObject(task)) {
    return [
      createFinding({
        code: 'native-worklist-task-object-required',
        taskId,
        detail: 'native worklist task must be a JSON object',
      }),
    ];
  }

  if (task.executorMode !== NATIVE_TRANSPARENT_GENERATOR_MODE) {
    findings.push(createFinding({
      code: 'native-worklist-task-executor-mode-required',
      taskId,
      detail: `executorMode must be ${NATIVE_TRANSPARENT_GENERATOR_MODE}`,
    }));
  }

  findings.push(...validateEndpointPair({
    requiredEndpoint: task.requiredEndpoint,
    forbiddenEndpoint: task.forbiddenEndpoint,
    taskId,
  }));
  findings.push(...validateTaskPermissionFlags({ task, taskId }));
  findings.push(...validateTaskPaths({ task, taskId }));
  findings.push(...validateInputImages({ inputImages: task.inputImages, taskId }));
  findings.push(...validateOutputHardSpec({ outputHardSpec: task.outputHardSpec, taskId }));
  findings.push(...validatePostGenerationValidation({ postGenerationValidation: task.postGenerationValidation, task, taskId }));

  return findings;
}

function validateEndpointPair({ requiredEndpoint, forbiddenEndpoint, taskId }) {
  const findings = [];

  if (requiredEndpoint !== REQUIRED_EDIT_ENDPOINT) {
    findings.push(createFinding({
      code: 'native-worklist-edit-endpoint-required',
      taskId,
      detail: `requiredEndpoint must be ${REQUIRED_EDIT_ENDPOINT}`,
    }));
  }

  if (forbiddenEndpoint !== FORBIDDEN_GENERATION_ENDPOINT) {
    findings.push(createFinding({
      code: 'native-worklist-generation-endpoint-forbidden',
      taskId,
      detail: `forbiddenEndpoint must be ${FORBIDDEN_GENERATION_ENDPOINT}`,
    }));
  }

  return findings;
}

function validateTaskPermissionFlags({ task, taskId }) {
  const findings = [];

  if (task.productionWriteAllowed === true) {
    findings.push(createFinding({
      code: 'native-worklist-production-write-forbidden',
      taskId,
      detail: 'native generation candidates must not write production assets directly',
    }));
  }

  if (task.productionCopyAllowed === true) {
    findings.push(createFinding({
      code: 'native-worklist-production-copy-forbidden',
      taskId,
      detail: 'native generation candidates must not copy to production directly',
    }));
  }

  if (task.manifestApprovalAllowed === true) {
    findings.push(createFinding({
      code: 'native-worklist-manifest-approval-forbidden',
      taskId,
      detail: 'native generation candidates must not approve the manifest directly',
    }));
  }

  if (task.retrySameBuiltInGeneratorAllowed === true) {
    findings.push(createFinding({
      code: 'native-worklist-retry-same-generator-forbidden',
      taskId,
      detail: 'native mode requires a true native transparent executor, not another built-in retry',
    }));
  }

  return findings;
}

function validateTaskPaths({ task, taskId }) {
  const findings = [];
  const pathChecks = [
    ['requestPackagePath', SOURCE_POSE_REQUEST_PACKAGE_ROOT],
    ['requestJsonlPath', SOURCE_POSE_REQUEST_PACKAGE_ROOT],
    ['outputPath', SOURCE_POSE_CANDIDATE_OUTPUT_ROOT],
    ['sourcePoseCandidateOutputPath', SOURCE_POSE_CANDIDATE_OUTPUT_ROOT],
    ['reviewOutputDirectory', SOURCE_POSE_REVIEW_OUTPUT_ROOT],
    ['sourceImageOutputPath', SOURCE_POSE_REVIEW_OUTPUT_ROOT],
  ];

  for (const [fieldName, requiredRoot] of pathChecks) {
    const fieldValue = task[fieldName];
    findings.push(...validateProjectRelativeFieldPath({
      fieldName,
      fieldValue,
      requiredRoot,
      taskId,
    }));
  }

  for (const fieldName of ['outputPath', 'sourcePoseCandidateOutputPath']) {
    const fieldValue = task[fieldName];
    if (typeof fieldValue === 'string' && isPathUnderRoot(fieldValue, PRODUCTION_LAYER_ROOT)) {
      findings.push(createFinding({
        code: 'native-worklist-output-path-root',
        taskId,
        detail: `${fieldName} must stay in ${SOURCE_POSE_CANDIDATE_OUTPUT_ROOT}, got ${fieldValue}`,
      }));
    }
  }

  return findings;
}

function validateInputImages({ inputImages, taskId }) {
  const findings = [];

  if (!Array.isArray(inputImages) || inputImages.length !== 2) {
    return [
      createFinding({
        code: 'native-worklist-two-input-images-required',
        taskId,
        detail: `native source-pose image edits require exactly two input images, got ${Array.isArray(inputImages) ? inputImages.length : 'missing'}`,
      }),
    ];
  }

  const [outfitReferenceImage, basePoseImage] = inputImages;
  findings.push(...validateInputImagePath({
    image: outfitReferenceImage,
    requiredRoot: SOURCE_OUTFIT_INPUT_ROOT,
    role: 'style-and-outfit-identity-reference',
    taskId,
  }));
  findings.push(...validateInputImagePath({
    image: basePoseImage,
    requiredRoot: SAFE_BASE_INPUT_ROOT,
    role: 'safe-neutral-opaque-geometry-authority',
    taskId,
  }));

  if (outfitReferenceImage?.geometryAuthority === true) {
    findings.push(createFinding({
      code: 'native-worklist-outfit-reference-not-geometry',
      taskId,
      detail: 'the outfit reference must not be geometry authority',
    }));
  }

  if (basePoseImage?.geometryAuthority !== true || basePoseImage?.safeBodyReference !== true) {
    findings.push(createFinding({
      code: 'native-worklist-safe-base-geometry-required',
      taskId,
      detail: 'the base pose input must be safe opaque geometry authority',
    }));
  }

  return findings;
}

function validateInputImagePath({ image, requiredRoot, role, taskId }) {
  const findings = [];

  if (!isPlainObject(image) || image.role !== role) {
    findings.push(createFinding({
      code: 'native-worklist-input-image-role-required',
      taskId,
      detail: `input image role must be ${role}`,
    }));
  }

  findings.push(...validateProjectRelativeFieldPath({
    fieldName: `inputImages.${role}.path`,
    fieldValue: image?.path,
    requiredRoot,
    taskId,
  }));

  return findings;
}

function validateOutputHardSpec({ outputHardSpec, taskId }) {
  if (
    !isPlainObject(outputHardSpec)
    || outputHardSpec.width !== 1024
    || outputHardSpec.height !== 1024
    || outputHardSpec.pngMode !== 'RGBA'
    || outputHardSpec.background !== 'transparent'
    || outputHardSpec.noCrop !== true
    || outputHardSpec.noResize !== true
    || outputHardSpec.noCoordinateShift !== true
  ) {
    return [
      createFinding({
        code: 'native-worklist-output-hard-spec-required',
        taskId,
        detail: 'native source-pose candidates must be 1024x1024 transparent PNG RGBA with no crop, resize, or coordinate shift',
      }),
    ];
  }

  return [];
}

function validatePostGenerationValidation({ postGenerationValidation, task, taskId }) {
  const findings = [];

  if (typeof task.postGenerationValidationCommand === 'string') {
    findings.push(createFinding({
      code: 'native-worklist-shell-command-forbidden',
      taskId,
      detail: 'postGenerationValidationCommand string commands are forbidden; use command plus argv',
    }));
  }

  if (!isPlainObject(postGenerationValidation)) {
    return [
      ...findings,
      createFinding({
        code: 'native-worklist-post-generation-validation-required',
        taskId,
        detail: 'postGenerationValidation must be present',
      }),
    ];
  }

  if (postGenerationValidation.command !== 'node') {
    findings.push(createFinding({
      code: 'native-worklist-validation-command-required',
      taskId,
      detail: 'postGenerationValidation.command must be node',
    }));
  }

  if (!Array.isArray(postGenerationValidation.argv) || postGenerationValidation.argv.length === 0) {
    findings.push(createFinding({
      code: 'native-worklist-validation-argv-required',
      taskId,
      detail: 'postGenerationValidation.argv must be a non-empty argv array',
    }));
  } else {
    const [nodeExecutable, scriptPath] = postGenerationValidation.argv;
    if (nodeExecutable !== 'node' || scriptPath !== RECORD_CANDIDATE_SCRIPT) {
      findings.push(createFinding({
        code: 'native-worklist-validation-argv-required',
        taskId,
        detail: `postGenerationValidation.argv must invoke ${RECORD_CANDIDATE_SCRIPT}`,
      }));
    }

    const shellLikeArgument = postGenerationValidation.argv.find((argumentValue) => (
      typeof argumentValue === 'string' && SHELL_META_PATTERN.test(argumentValue)
    ));
    if (shellLikeArgument) {
      findings.push(createFinding({
        code: 'native-worklist-shell-command-forbidden',
        taskId,
        detail: `postGenerationValidation.argv contains shell metacharacters: ${shellLikeArgument}`,
      }));
    }
  }

  if (postGenerationValidation.shellInterpolationAllowed !== false) {
    findings.push(createFinding({
      code: 'native-worklist-shell-interpolation-forbidden',
      taskId,
      detail: 'postGenerationValidation.shellInterpolationAllowed must be false',
    }));
  }

  return findings;
}

function validateProjectRelativeFieldPath({
  fieldName,
  fieldValue,
  requiredRoot,
  taskId,
}) {
  const findings = [];

  if (typeof fieldValue !== 'string' || fieldValue.length === 0) {
    return [
      createFinding({
        code: 'native-worklist-path-required',
        taskId,
        detail: `${fieldName} must be a non-empty project-relative path`,
      }),
    ];
  }

  if (URL_SCHEME_PATTERN.test(fieldValue)) {
    return [
      createFinding({
        code: 'native-worklist-url-path-forbidden',
        taskId,
        detail: `${fieldName} must not be a URL: ${fieldValue}`,
      }),
    ];
  }

  const normalizedPath = normalizeWorklistPath(fieldValue);

  if (path.isAbsolute(fieldValue) || normalizedPath.startsWith('../') || normalizedPath.includes('/../')) {
    findings.push(createFinding({
      code: 'native-worklist-project-relative-path-required',
      taskId,
      detail: `${fieldName} must stay project-relative: ${fieldValue}`,
    }));
  }

  if (!isPathUnderRoot(normalizedPath, requiredRoot)) {
    findings.push(createFinding({
      code: fieldName.includes('outputPath') || fieldName === 'reviewOutputDirectory'
        ? 'native-worklist-output-path-root'
        : 'native-worklist-path-root-required',
      taskId,
      detail: `${fieldName} must stay under ${requiredRoot}, got ${fieldValue}`,
    }));
  }

  return findings;
}

function normalizeWorklistPath(filePath) {
  return filePath.replaceAll('\\', '/').replace(/^\.\/+/u, '');
}

function isPathUnderRoot(filePath, rootPath) {
  const normalizedPath = normalizeWorklistPath(filePath);
  const normalizedRootPath = normalizeWorklistPath(rootPath);

  return normalizedPath === normalizedRootPath || normalizedPath.startsWith(`${normalizedRootPath}/`);
}

function createFinding({ code, taskId, detail }) {
  return {
    code,
    taskId,
    detail,
  };
}

function resolveProjectInputPath({ inputPath, projectRoot }) {
  const resolvedPath = path.isAbsolute(inputPath)
    ? path.resolve(inputPath)
    : path.resolve(projectRoot, inputPath);
  assertPathInsideProject({ fieldName: 'inputPath', resolvedPath, projectRoot });

  return resolvedPath;
}

function resolveProjectOutputPath({ outputPath, projectRoot }) {
  const resolvedPath = path.isAbsolute(outputPath)
    ? path.resolve(outputPath)
    : path.resolve(projectRoot, outputPath);
  assertPathInsideProject({ fieldName: 'outputPath', resolvedPath, projectRoot });

  return resolvedPath;
}

function assertPathInsideProject({ fieldName, resolvedPath, projectRoot }) {
  const relativePath = path.relative(projectRoot, resolvedPath);

  if (relativePath.startsWith('..') || path.isAbsolute(relativePath)) {
    throw new Error(`${fieldName} must stay inside the project root`);
  }
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function parseCliOptions(args) {
  const cliOptions = {};

  for (let index = 0; index < args.length; index += 1) {
    const argumentName = args[index];
    const argumentValue = args[index + 1];

    if (typeof argumentValue !== 'string' || argumentValue.length === 0 || argumentValue.startsWith('--')) {
      throw new Error(`${argumentName} requires a value`);
    }

    if (argumentName === '--worklist') {
      cliOptions.worklistPath = argumentValue;
    } else if (argumentName === '--out') {
      cliOptions.outputPath = argumentValue;
    } else if (argumentName === '--project-root') {
      cliOptions.projectRoot = argumentValue;
    } else {
      throw new Error(`unknown argument: ${argumentName}`);
    }

    index += 1;
  }

  return cliOptions;
}

async function runCli() {
  const result = await writeCompanionSourcePoseNativeWorklistGate(parseCliOptions(process.argv.slice(2)));
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = result.status === 'pass' ? SUCCESS_EXIT_CODE : FAILURE_EXIT_CODE;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runCli().catch((error) => {
    assert(error instanceof Error);
    console.error(error.stack ?? error.message);
    process.exitCode = FAILURE_EXIT_CODE;
  });
}
