import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..', '..');
const DEFAULT_WORKLIST_PATH = 'docs/superpowers/audits/companion-clean-base-native-imagegen-worklist.json';
const DEFAULT_OUTPUT_PATH =
  'docs/superpowers/audits/companion-clean-base-native-imagegen-execution-current.json';
const DEFAULT_OPENAI_BASE_URL = 'https://api.openai.com';
const DEFAULT_IMAGE_MODEL = 'gpt-image-1.5';
const IMAGE_EDIT_ENDPOINT = '/v1/images/edits';
const CLEAN_BASE_EXECUTOR_MODE = 'native-image-edit-clean-base-red-side-bow-removal';
const CLEAN_BASE_CANDIDATE_OUTPUT_ROOT = 'docs/superpowers/audits/clean-base-edit-candidates';
const CLEAN_BASE_MASK_ROOT = 'docs/superpowers/audits/clean-base-edit-request-packages';
const CLEAN_BASE_INPUT_ROOT = 'apps/web/public/live2d/study-companion/base';
const VALIDATION_SCRIPT_PATH = '.\\scripts\\companion-wardrobe\\validate-companion-clean-base-edit-candidates.mjs';
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;

const execFileAsync = promisify(execFile);

export async function createNativeCleanBaseImageEditRequest({
  task,
  projectRoot = PROJECT_ROOT,
  model = DEFAULT_IMAGE_MODEL,
} = {}) {
  validateNativeTask(task);
  const resolvedProjectRoot = path.resolve(projectRoot);
  const resolvedInputImagePath = resolveProjectInputPath({
    inputPath: task.inputImagePath,
    projectRoot: resolvedProjectRoot,
    fieldName: 'inputImagePath',
  });
  const resolvedMaskImagePath = resolveProjectInputPath({
    inputPath: task.maskImagePath,
    projectRoot: resolvedProjectRoot,
    fieldName: 'maskImagePath',
  });
  const requestBody = new FormData();

  requestBody.set('model', model);
  requestBody.set('image', new Blob([await readFile(resolvedInputImagePath)], { type: 'image/png' }), 'base.png');
  requestBody.set('mask', new Blob([await readFile(resolvedMaskImagePath)], { type: 'image/png' }), 'mask.png');
  requestBody.set('prompt', createPromptWithAvoidList(task));
  requestBody.set('background', 'transparent');
  requestBody.set('output_format', 'png');
  requestBody.set('size', '1024x1024');
  requestBody.set('quality', 'high');
  requestBody.set('input_fidelity', 'high');
  requestBody.set('n', '1');

  return {
    endpoint: IMAGE_EDIT_ENDPOINT,
    body: requestBody,
  };
}

export async function runCompanionCleanBaseNativeImagegenWorklist({
  worklistPath = DEFAULT_WORKLIST_PATH,
  outputPath = DEFAULT_OUTPUT_PATH,
  projectRoot = PROJECT_ROOT,
  taskId = null,
  dryRun = false,
  model = DEFAULT_IMAGE_MODEL,
  baseUrl = null,
  env = process.env,
  fetchImpl = globalThis.fetch,
  runValidationCommand = defaultRunValidationCommand,
  generatedAt = new Date().toISOString(),
} = {}) {
  const resolvedProjectRoot = path.resolve(projectRoot);
  const resolvedWorklistPath = resolveProjectInputPath({
    inputPath: worklistPath,
    projectRoot: resolvedProjectRoot,
    fieldName: 'worklistPath',
  });
  const resolvedOutputPath = resolveProjectOutputPath({
    outputPath,
    projectRoot: resolvedProjectRoot,
    fieldName: 'outputPath',
  });
  const worklist = JSON.parse(await readFile(resolvedWorklistPath, 'utf8'));
  const tasks = selectTasks({ worklist, taskId });
  for (const task of tasks) {
    validateNativeTask(task);
  }
  const apiKey = resolveOpenAiApiKey(env);
  const resolvedBaseUrl = resolveOpenAiBaseUrl({ baseUrl, env });

  if (!dryRun && apiKey.length === 0) {
    throw new Error('OPENAI_API_KEY or AI_OPENAI_API_KEY is required for native clean-base image generation');
  }
  validateBaseUrl(resolvedBaseUrl);

  const taskResults = [];
  for (const task of tasks) {
    if (dryRun) {
      taskResults.push(createPlannedTaskResult({ apiKeyPresent: apiKey.length > 0, model, task }));
      continue;
    }

    taskResults.push(await executeNativeTask({
      apiKey,
      baseUrl: resolvedBaseUrl,
      fetchImpl,
      generatedAt,
      model,
      projectRoot: resolvedProjectRoot,
      runValidationCommand,
      task,
    }));
  }

  const report = {
    generatedAt,
    status: createExecutionStatus({ dryRun, taskResults }),
    dryRun,
    worklistPath: normalizeProjectRelativePath(resolvedWorklistPath, resolvedProjectRoot),
    model,
    endpoint: IMAGE_EDIT_ENDPOINT,
    taskCount: taskResults.length,
    productionCopyAllowed: false,
    manifestApprovalAllowed: false,
    taskResults,
  };

  await mkdir(path.dirname(resolvedOutputPath), { recursive: true });
  await writeFile(resolvedOutputPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');

  return {
    ...report,
    outputPath,
  };
}

async function executeNativeTask({
  apiKey,
  baseUrl,
  fetchImpl,
  generatedAt,
  model,
  projectRoot,
  runValidationCommand,
  task,
}) {
  assert.equal(typeof fetchImpl, 'function');
  const request = await createNativeCleanBaseImageEditRequest({ task, projectRoot, model });
  const response = await fetchImpl(createRequestUrl({ baseUrl, endpoint: request.endpoint }), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
    body: request.body,
  });

  if (!response.ok) {
    return {
      taskId: task.taskId,
      pose: task.pose,
      status: 'imagegen-failed',
      httpStatus: response.status,
      detail: await readSafeResponseText(response),
      productionCopyAllowed: false,
      manifestApprovalAllowed: false,
    };
  }

  const responseBody = await response.json();
  const imageBase64 = responseBody?.data?.[0]?.b64_json;
  if (typeof imageBase64 !== 'string' || imageBase64.length === 0) {
    return {
      taskId: task.taskId,
      pose: task.pose,
      status: 'imagegen-response-invalid',
      detail: 'image edit response did not include data[0].b64_json',
      productionCopyAllowed: false,
      manifestApprovalAllowed: false,
    };
  }

  const resolvedCandidateOutputPath = resolveProjectOutputPath({
    outputPath: task.candidateOutputPath,
    projectRoot,
    fieldName: 'candidateOutputPath',
  });
  await mkdir(path.dirname(resolvedCandidateOutputPath), { recursive: true });
  await writeFile(resolvedCandidateOutputPath, Buffer.from(imageBase64, 'base64'));

  const validationResult = await runTaskValidationCommand({
    projectRoot,
    runValidationCommand,
    task,
  });

  return {
    taskId: task.taskId,
    pose: task.pose,
    status: validationResult.exitCode === 0 ? 'validated' : 'validation-failed',
    generatedAt,
    candidateOutputPath: normalizeProjectRelativePath(resolvedCandidateOutputPath, projectRoot),
    validation: validationResult,
    productionCopyAllowed: false,
    manifestApprovalAllowed: false,
  };
}

async function runTaskValidationCommand({ projectRoot, runValidationCommand, task }) {
  const validation = task.postGenerationValidation;
  if (!isPlainObject(validation) || !Array.isArray(validation.argv) || validation.argv.length < 2) {
    return {
      command: null,
      argv: [],
      stdout: '',
      stderr: 'postGenerationValidation.argv is missing',
      exitCode: 1,
    };
  }

  const [nodeExecutable, scriptPath, ...scriptArguments] = validation.argv;
  if (nodeExecutable !== 'node') {
    return {
      command: null,
      argv: [],
      stdout: '',
      stderr: 'postGenerationValidation must start with node',
      exitCode: 1,
    };
  }

  const command = process.execPath;
  const argv = [scriptPath, ...scriptArguments];
  return runValidationCommand({
    argv,
    command,
    cwd: projectRoot,
    env: createValidationEnvironment(),
  });
}

async function defaultRunValidationCommand({ command, argv, cwd }) {
  try {
    const { stdout, stderr } = await execFileAsync(command, argv, { cwd, env: createValidationEnvironment() });
    return {
      command,
      argv,
      stdout: sanitizeProcessOutput(stdout),
      stderr: sanitizeProcessOutput(stderr),
      exitCode: 0,
    };
  } catch (error) {
    return {
      command,
      argv,
      stdout: sanitizeProcessOutput(typeof error.stdout === 'string' ? error.stdout : ''),
      stderr: sanitizeProcessOutput(typeof error.stderr === 'string' ? error.stderr : error.message),
      exitCode: Number.isInteger(error.code) ? error.code : 1,
    };
  }
}

function createPromptWithAvoidList(task) {
  const positivePrompt = typeof task.positivePrompt === 'string' ? task.positivePrompt.trim() : '';
  const negativePrompt = typeof task.negativePrompt === 'string' ? task.negativePrompt.trim() : '';

  return negativePrompt.length > 0
    ? `${positivePrompt}\n\nAvoid:\n${negativePrompt}`
    : positivePrompt;
}

function selectTasks({ taskId, worklist }) {
  if (!isPlainObject(worklist) || !Array.isArray(worklist.tasks)) {
    throw new Error('native clean-base worklist must contain a tasks array');
  }

  const tasks = taskId
    ? worklist.tasks.filter((candidateTask) => candidateTask.taskId === taskId)
    : worklist.tasks;

  if (tasks.length === 0) {
    throw new Error(taskId ? `native clean-base worklist task not found: ${taskId}` : 'native clean-base worklist has no tasks');
  }

  return tasks;
}

function validateNativeTask(task) {
  if (!isPlainObject(task)) {
    throw new Error('native clean-base task must be an object');
  }
  if (task.executorMode !== CLEAN_BASE_EXECUTOR_MODE) {
    throw new Error(`task executorMode must be ${CLEAN_BASE_EXECUTOR_MODE}`);
  }
  if (task.requiredEndpoint !== IMAGE_EDIT_ENDPOINT) {
    throw new Error(`task requiredEndpoint must be ${IMAGE_EDIT_ENDPOINT}`);
  }
  if (task.productionWriteAllowed === true || task.productionCopyAllowed === true || task.manifestApprovalAllowed === true) {
    throw new Error('native clean-base task must not authorize production writes, production copy, or manifest approval');
  }
  if (typeof task.inputImagePath !== 'string' || task.inputImagePath.length === 0) {
    throw new Error('native clean-base task requires inputImagePath');
  }
  if (typeof task.maskImagePath !== 'string' || task.maskImagePath.length === 0) {
    throw new Error('native clean-base task requires maskImagePath');
  }
  if (typeof task.candidateOutputPath !== 'string' || task.candidateOutputPath.length === 0) {
    throw new Error('native clean-base task requires candidateOutputPath');
  }
  assertRelativePathUnderRoot({
    fieldName: 'inputImagePath',
    inputPath: task.inputImagePath,
    rootPath: CLEAN_BASE_INPUT_ROOT,
  });
  assertRelativePathUnderRoot({
    fieldName: 'maskImagePath',
    inputPath: task.maskImagePath,
    rootPath: CLEAN_BASE_MASK_ROOT,
  });
  assertRelativePathUnderRoot({
    fieldName: 'candidateOutputPath',
    inputPath: task.candidateOutputPath,
    rootPath: CLEAN_BASE_CANDIDATE_OUTPUT_ROOT,
  });
  validatePostGenerationValidation(task.postGenerationValidation);
}

function createPlannedTaskResult({ apiKeyPresent, model, task }) {
  return {
    taskId: task.taskId,
    pose: task.pose,
    status: 'planned',
    endpoint: IMAGE_EDIT_ENDPOINT,
    model,
    inputImagePath: task.inputImagePath,
    maskImagePath: task.maskImagePath,
    candidateOutputPath: task.candidateOutputPath,
    apiKeyPresent,
    productionCopyAllowed: false,
    manifestApprovalAllowed: false,
  };
}

function createExecutionStatus({ dryRun, taskResults }) {
  if (dryRun) {
    return 'dry-run';
  }
  if (taskResults.every((taskResult) => taskResult.status === 'validated')) {
    return 'completed';
  }
  if (taskResults.some((taskResult) => taskResult.status === 'validation-failed')) {
    return 'completed-with-validation-failures';
  }

  return 'failed';
}

function validatePostGenerationValidation(validation) {
  if (!isPlainObject(validation) || !Array.isArray(validation.argv) || validation.argv.length < 2) {
    throw new Error('postGenerationValidation.argv is missing');
  }

  const [nodeExecutable, scriptPath] = validation.argv;
  if (nodeExecutable !== 'node') {
    throw new Error('postGenerationValidation must start with node');
  }

  if (normalizeCliPath(scriptPath) !== normalizeCliPath(VALIDATION_SCRIPT_PATH)) {
    throw new Error(`postGenerationValidation script must be ${VALIDATION_SCRIPT_PATH}`);
  }
}

function assertRelativePathUnderRoot({ fieldName, inputPath, rootPath }) {
  const normalizedInputPath = normalizePolicyPath(inputPath);
  const normalizedRootPath = normalizePolicyPath(rootPath);

  if (
    !normalizedInputPath
    || !normalizedRootPath
    || normalizedInputPath === normalizedRootPath
    || !normalizedInputPath.startsWith(`${normalizedRootPath}/`)
  ) {
    throw new Error(`${fieldName} must stay under ${rootPath}`);
  }
}

function normalizePolicyPath(inputPath) {
  if (typeof inputPath !== 'string' || inputPath.length === 0 || path.isAbsolute(inputPath)) {
    return null;
  }

  const normalizedPath = path.posix.normalize(inputPath.replace(/\\/gu, '/'));
  return normalizedPath.startsWith('../') ? null : normalizedPath;
}

function normalizeCliPath(inputPath) {
  return String(inputPath ?? '').replace(/\\/gu, '/').replace(/^\.\//u, '');
}

function createValidationEnvironment() {
  return {
    PATH: process.env.PATH ?? '',
    SystemRoot: process.env.SystemRoot ?? '',
    COMSPEC: process.env.COMSPEC ?? '',
    TEMP: process.env.TEMP ?? '',
    TMP: process.env.TMP ?? '',
  };
}

function sanitizeProcessOutput(outputText) {
  return String(outputText ?? '').replace(/sk-[A-Za-z0-9_-]+/gu, '[REDACTED_OPENAI_API_KEY]');
}

function createRequestUrl({ baseUrl, endpoint }) {
  const normalizedBaseUrl = baseUrl.replace(/\/+$/u, '');
  const normalizedEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;

  if (normalizedBaseUrl.endsWith('/v1') && normalizedEndpoint.startsWith('/v1/')) {
    return `${normalizedBaseUrl}${normalizedEndpoint.slice('/v1'.length)}`;
  }

  return `${normalizedBaseUrl}${normalizedEndpoint}`;
}

function validateBaseUrl(baseUrl) {
  let parsedBaseUrl;
  try {
    parsedBaseUrl = new URL(baseUrl);
  } catch {
    throw new Error('baseUrl must use https and must not include credentials');
  }

  if (parsedBaseUrl.protocol !== 'https:' || parsedBaseUrl.username || parsedBaseUrl.password) {
    throw new Error('baseUrl must use https and must not include credentials');
  }
}

function resolveOpenAiApiKey(env) {
  for (const environmentKey of ['AI_OPENAI_API_KEY', 'OPENAI_API_KEY']) {
    const environmentValue = typeof env?.[environmentKey] === 'string' ? env[environmentKey].trim() : '';
    if (environmentValue.length > 0) {
      return environmentValue;
    }
  }

  return '';
}

function resolveOpenAiBaseUrl({ baseUrl, env }) {
  if (typeof baseUrl === 'string' && baseUrl.trim().length > 0) {
    return baseUrl.trim();
  }

  for (const environmentKey of ['AI_OPENAI_BASE_URL', 'OPENAI_BASE_URL']) {
    const environmentValue = typeof env?.[environmentKey] === 'string' ? env[environmentKey].trim() : '';
    if (environmentValue.length > 0) {
      return environmentValue;
    }
  }

  return DEFAULT_OPENAI_BASE_URL;
}

async function createCliEnvironment({ projectRoot }) {
  const projectEnvironment = {};

  for (const environmentFileName of ['.env', '.env.local']) {
    Object.assign(projectEnvironment, await readProjectEnvironmentFile({
      environmentFilePath: path.join(projectRoot, environmentFileName),
    }));
  }

  return {
    ...process.env,
    ...projectEnvironment,
  };
}

async function readProjectEnvironmentFile({ environmentFilePath }) {
  let environmentFileText;
  try {
    environmentFileText = await readFile(environmentFilePath, 'utf8');
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return {};
    }

    throw error;
  }

  return parseEnvironmentFile(environmentFileText);
}

function parseEnvironmentFile(environmentFileText) {
  const parsedEnvironment = {};

  for (const rawLine of String(environmentFileText).split(/\r?\n/u)) {
    const trimmedLine = rawLine.trim();
    if (trimmedLine.length === 0 || trimmedLine.startsWith('#')) {
      continue;
    }

    const keyValueMatch = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/u.exec(trimmedLine);
    if (!keyValueMatch) {
      continue;
    }

    const [, environmentKey, rawEnvironmentValue] = keyValueMatch;
    parsedEnvironment[environmentKey] = unquoteEnvironmentValue(rawEnvironmentValue);
  }

  return parsedEnvironment;
}

function unquoteEnvironmentValue(rawEnvironmentValue) {
  const trimmedValue = String(rawEnvironmentValue ?? '').trim();
  const firstCharacter = trimmedValue[0];
  const lastCharacter = trimmedValue[trimmedValue.length - 1];

  if (
    trimmedValue.length >= 2
    && ((firstCharacter === '"' && lastCharacter === '"') || (firstCharacter === '\'' && lastCharacter === '\''))
  ) {
    return trimmedValue.slice(1, -1);
  }

  return trimmedValue;
}

async function readSafeResponseText(response) {
  if (typeof response.text !== 'function') {
    return '';
  }

  const responseText = await response.text();
  const safeResponseText = sanitizeProcessOutput(responseText);
  return safeResponseText.length > 1000 ? `${safeResponseText.slice(0, 1000)}...` : safeResponseText;
}

function resolveProjectInputPath({ fieldName, inputPath, projectRoot }) {
  const resolvedPath = path.isAbsolute(inputPath)
    ? path.resolve(inputPath)
    : path.resolve(projectRoot, inputPath);
  assertPathInsideProject({ fieldName, resolvedPath, projectRoot });

  return resolvedPath;
}

function resolveProjectOutputPath({ fieldName, outputPath, projectRoot }) {
  const resolvedPath = path.isAbsolute(outputPath)
    ? path.resolve(outputPath)
    : path.resolve(projectRoot, outputPath);
  assertPathInsideProject({ fieldName, resolvedPath, projectRoot });

  return resolvedPath;
}

function assertPathInsideProject({ fieldName, resolvedPath, projectRoot }) {
  const relativePath = path.relative(projectRoot, resolvedPath);

  if (relativePath.startsWith('..') || path.isAbsolute(relativePath)) {
    throw new Error(`${fieldName} must stay inside the project root`);
  }
}

function normalizeProjectRelativePath(resolvedPath, projectRoot) {
  return path.relative(projectRoot, resolvedPath).replaceAll(path.sep, '/');
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function parseCliOptions(args) {
  const cliOptions = {};

  for (let index = 0; index < args.length; index += 1) {
    const argumentName = args[index];

    if (argumentName === '--dry-run') {
      cliOptions.dryRun = true;
      continue;
    }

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
    } else if (argumentName === '--task-id') {
      cliOptions.taskId = argumentValue;
    } else if (argumentName === '--model') {
      cliOptions.model = argumentValue;
    } else if (argumentName === '--base-url') {
      cliOptions.baseUrl = argumentValue;
    } else {
      throw new Error(`unknown argument: ${argumentName}`);
    }

    index += 1;
  }

  return cliOptions;
}

async function runCli() {
  const cliOptions = parseCliOptions(process.argv.slice(2));
  const projectRoot = path.resolve(cliOptions.projectRoot ?? PROJECT_ROOT);
  const result = await runCompanionCleanBaseNativeImagegenWorklist({
    ...cliOptions,
    env: await createCliEnvironment({ projectRoot }),
  });
  console.log(JSON.stringify({
    status: result.status,
    taskCount: result.taskCount,
    outputPath: result.outputPath,
  }, null, 2));
  process.exitCode = result.status === 'failed' ? FAILURE_EXIT_CODE : SUCCESS_EXIT_CODE;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runCli().catch((error) => {
    assert(error instanceof Error);
    console.error(error.stack ?? error.message);
    process.exitCode = FAILURE_EXIT_CODE;
  });
}
