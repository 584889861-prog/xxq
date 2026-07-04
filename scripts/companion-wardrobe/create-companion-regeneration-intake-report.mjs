import assert from 'node:assert/strict';
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { verifyWardrobeFitPose } from './verify-companion-wardrobe-fit.mjs';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..', '..');
const DEFAULT_EXECUTION_PLAN_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'companion-dressup-regeneration-execution-plan.json',
);
const DEFAULT_MANIFEST_PATH = path.join(
  PROJECT_ROOT,
  'apps',
  'web',
  'public',
  'live2d',
  'study-companion',
  'wardrobe-manifest.json',
);
const DEFAULT_OUTPUT_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'companion-dressup-regeneration-intake-report.json',
);
const LOCKED_STATUS = 'locked';
const READY_STATUS = 'ready-for-authorized-generator';
const PENDING_GENERATION_STATE = 'pending-generation';
const REJECTED_REGENERATE_STATE = 'rejected-regenerate';
const VISUAL_REVIEW_REQUIRED_STATE = 'visual-review-required';
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;

export async function loadJsonFile(filePath) {
  return JSON.parse(await readFile(filePath, 'utf8'));
}

export async function createCompanionRegenerationIntakeReport({
  executionPlan,
  manifest,
  projectRoot = PROJECT_ROOT,
}) {
  validateExecutionPlan(executionPlan);

  if (executionPlan.status === LOCKED_STATUS) {
    return createLockedReport(executionPlan);
  }

  if (executionPlan.status !== READY_STATUS) {
    throw new Error(`unsupported execution plan status: ${executionPlan.status}`);
  }

  const tasks = [];

  for (const executableTask of executionPlan.executableTasks) {
    tasks.push(await inspectExecutableTask({ executableTask, manifest, projectRoot }));
  }

  const items = createItemSummaries(tasks);

  return {
    generatedAt: new Date().toISOString(),
    status: resolveReportStatus(tasks),
    sourceExecutionPlanStatus: executionPlan.status,
    authorizedGeneratorMode: executionPlan.authorizedGeneratorMode,
    totalTaskCount: tasks.length,
    pendingGenerationTaskCount: tasks.filter((task) => task.nextState === PENDING_GENERATION_STATE).length,
    rejectedRegenerateTaskCount: tasks.filter((task) => task.nextState === REJECTED_REGENERATE_STATE).length,
    visualReviewRequiredTaskCount: tasks.filter((task) => task.nextState === VISUAL_REVIEW_REQUIRED_STATE).length,
    productionApprovalAllowed: false,
    tasks,
    items,
  };
}

function createLockedReport(executionPlan) {
  return {
    generatedAt: new Date().toISOString(),
    status: LOCKED_STATUS,
    sourceExecutionPlanStatus: executionPlan.status,
    authorizedGeneratorMode: executionPlan.authorizedGeneratorMode,
    generationLock: structuredClone(executionPlan.generationLock),
    totalTaskCount: 0,
    pendingGenerationTaskCount: 0,
    rejectedRegenerateTaskCount: 0,
    visualReviewRequiredTaskCount: 0,
    productionApprovalAllowed: false,
    tasks: [],
    items: (executionPlan.lockedItems ?? []).map((lockedItem) => ({
      itemId: lockedItem.itemId,
      slot: lockedItem.slot,
      nextState: LOCKED_STATUS,
      failedPoses: [...(lockedItem.failedPoses ?? [])],
      blockers: [...(lockedItem.blockedActions ?? [])],
      reason: lockedItem.reason,
      productionApprovalAllowed: false,
    })),
  };
}

async function inspectExecutableTask({ executableTask, manifest, projectRoot }) {
  if (!(await fileExists(resolveProjectInputPath(projectRoot, executableTask.outputPath)))) {
    return createPendingGenerationTask(executableTask);
  }

  const fitResult = await verifyWardrobeFitPose({
    manifest,
    pose: executableTask.pose,
    slot: executableTask.slot,
    imagePath: executableTask.outputPath,
    projectRoot,
  });

  if (fitResult.status !== 'pass') {
    return {
      ...createTaskBase(executableTask),
      status: 'fail',
      nextState: REJECTED_REGENERATE_STATE,
      fitStatus: fitResult.status,
      errorCodes: fitResult.errors.map((error) => error.code),
      warningCodes: fitResult.warnings.map((warning) => warning.code),
      fitResult,
      productionApprovalAllowed: false,
    };
  }

  return {
    ...createTaskBase(executableTask),
    status: 'pass',
    nextState: VISUAL_REVIEW_REQUIRED_STATE,
    fitStatus: fitResult.status,
    errorCodes: [],
    warningCodes: fitResult.warnings.map((warning) => warning.code),
    fitResult,
    productionApprovalAllowed: false,
  };
}

function createPendingGenerationTask(executableTask) {
  return {
    ...createTaskBase(executableTask),
    status: 'pending',
    nextState: PENDING_GENERATION_STATE,
    fitStatus: 'not-run',
    errorCodes: ['output-png-missing'],
    warningCodes: [],
    fitResult: null,
    productionApprovalAllowed: false,
  };
}

function createTaskBase(executableTask) {
  return {
    taskId: executableTask.taskId,
    batchId: executableTask.batchId,
    slot: executableTask.slot,
    itemId: executableTask.itemId,
    partRole: executableTask.partRole,
    pose: executableTask.pose,
    outputPath: executableTask.outputPath,
    sourceOutfit: executableTask.sourceOutfit ?? null,
    sourceImagePath: executableTask.sourceImagePath ?? null,
    inputImages: structuredClone(executableTask.inputImages ?? []),
    promptHash: executableTask.promptHash ?? null,
  };
}

function createItemSummaries(tasks) {
  const itemsByKey = new Map();

  for (const task of tasks) {
    const itemKey = `${task.slot}:${task.itemId}`;
    const itemSummary = itemsByKey.get(itemKey) ?? {
      itemId: task.itemId,
      slot: task.slot,
      taskIds: [],
      poses: [],
      nextState: VISUAL_REVIEW_REQUIRED_STATE,
      blockers: [],
      productionApprovalAllowed: false,
    };

    itemSummary.taskIds.push(task.taskId);
    itemSummary.poses.push(task.pose);
    itemSummary.blockers.push(...task.errorCodes);
    itemSummary.nextState = resolveItemNextState(itemSummary.nextState, task.nextState);
    itemsByKey.set(itemKey, itemSummary);
  }

  return [...itemsByKey.values()].map((itemSummary) => ({
    ...itemSummary,
    blockers: [...new Set(itemSummary.blockers)].sort(),
  }));
}

function resolveItemNextState(previousState, taskState) {
  if (previousState === REJECTED_REGENERATE_STATE || taskState === REJECTED_REGENERATE_STATE) {
    return REJECTED_REGENERATE_STATE;
  }

  if (previousState === PENDING_GENERATION_STATE || taskState === PENDING_GENERATION_STATE) {
    return PENDING_GENERATION_STATE;
  }

  return VISUAL_REVIEW_REQUIRED_STATE;
}

function resolveReportStatus(tasks) {
  if (tasks.some((task) => task.nextState === REJECTED_REGENERATE_STATE)) {
    return REJECTED_REGENERATE_STATE;
  }

  if (tasks.some((task) => task.nextState === PENDING_GENERATION_STATE)) {
    return PENDING_GENERATION_STATE;
  }

  return VISUAL_REVIEW_REQUIRED_STATE;
}

async function fileExists(filePath) {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

function validateExecutionPlan(executionPlan) {
  if (!isPlainObject(executionPlan)) {
    throw new Error('executionPlan must be an object');
  }

  if (typeof executionPlan.status !== 'string' || executionPlan.status.length === 0) {
    throw new Error('executionPlan.status must be a non-empty string');
  }

  if (!Array.isArray(executionPlan.executableTasks)) {
    throw new Error('executionPlan.executableTasks must be an array');
  }
}

function parseCliOptions(args) {
  const cliOptions = {};

  for (let index = 0; index < args.length; index += 1) {
    const argumentName = args[index];
    const argumentValue = args[index + 1];

    if (typeof argumentValue !== 'string' || argumentValue.length === 0 || argumentValue.startsWith('--')) {
      throw new Error(`${argumentName} requires a value`);
    }

    if (argumentName === '--execution-plan') {
      cliOptions.executionPlanPath = argumentValue;
    } else if (argumentName === '--manifest') {
      cliOptions.manifestPath = argumentValue;
    } else if (argumentName === '--out') {
      cliOptions.outputPath = argumentValue;
    } else {
      throw new Error(`unknown argument: ${argumentName}`);
    }

    index += 1;
  }

  return cliOptions;
}

function resolveProjectInputPath(projectRoot, inputPath) {
  const resolvedPath = path.isAbsolute(inputPath)
    ? path.resolve(inputPath)
    : path.resolve(projectRoot, inputPath);

  if (!isPathInsideDirectory(resolvedPath, projectRoot)) {
    throw new Error('input path resolves outside project root');
  }

  return resolvedPath;
}

function normalizeProjectRelativePath(filePath) {
  return path.relative(PROJECT_ROOT, filePath).split(path.sep).join('/');
}

function isPathInsideDirectory(filePath, directoryPath) {
  return filePath === directoryPath || filePath.startsWith(directoryPath + path.sep);
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

async function runCli() {
  const cliOptions = parseCliOptions(process.argv.slice(2));
  const executionPlanPath = resolveProjectInputPath(PROJECT_ROOT, cliOptions.executionPlanPath ?? DEFAULT_EXECUTION_PLAN_PATH);
  const manifestPath = resolveProjectInputPath(PROJECT_ROOT, cliOptions.manifestPath ?? DEFAULT_MANIFEST_PATH);
  const outputPath = resolveProjectInputPath(PROJECT_ROOT, cliOptions.outputPath ?? DEFAULT_OUTPUT_PATH);
  const executionPlan = await loadJsonFile(executionPlanPath);
  const manifest = await loadJsonFile(manifestPath);
  const report = await createCompanionRegenerationIntakeReport({
    executionPlan,
    manifest,
    projectRoot: PROJECT_ROOT,
  });

  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  console.log(JSON.stringify({
    status: report.status,
    totalTaskCount: report.totalTaskCount,
    pendingGenerationTaskCount: report.pendingGenerationTaskCount,
    rejectedRegenerateTaskCount: report.rejectedRegenerateTaskCount,
    visualReviewRequiredTaskCount: report.visualReviewRequiredTaskCount,
    outputPath: normalizeProjectRelativePath(outputPath),
  }, null, 2));
  process.exitCode = SUCCESS_EXIT_CODE;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runCli().catch((error) => {
    assert(error instanceof Error);
    console.error(error.stack ?? error.message);
    process.exitCode = FAILURE_EXIT_CODE;
  });
}
