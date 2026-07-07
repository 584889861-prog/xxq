import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { validateCompanionSourcePixelMatch } from './validate-companion-source-pixel-match.mjs';
import { readPngRgbaPixels } from './verify-companion-wardrobe-fit.mjs';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..', '..');
const RGBA_CHANNEL_COUNT = 4;
const ALPHA_CHANNEL_OFFSET = 3;
const DEFAULT_SAMPLE_LIMIT = 20;
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;
const PHOTOSHOP_RESULT_NOT_PASS = 'photoshop-result-not-pass';
const PHOTOSHOP_OUTPUT_SOURCE_PIXEL_MISMATCH = 'photoshop-output-source-pixel-mismatch';
const PHOTOSHOP_OUTPUT_VISIBLE_RGBA_MISMATCH = 'photoshop-output-visible-rgba-mismatch';
const PHOTOSHOP_OUTPUT_MISSING_VISIBLE_PIXEL = 'photoshop-output-missing-visible-pixel';
const PHOTOSHOP_OUTPUT_EXTRA_VISIBLE_PIXEL = 'photoshop-output-extra-visible-pixel';
const PHOTOSHOP_OUTPUT_CANVAS_MISMATCH = 'photoshop-output-canvas-mismatch';
const CLI_OPTION_NAMES = new Set(['--input', '--result', '--out', '--project-root']);

async function validateCompanionPhotoshopSourcePixelWorkbench({
  inputPath,
  outputPath = null,
  projectRoot = PROJECT_ROOT,
  resultPath,
} = {}) {
  const resolvedProjectRoot = resolveProjectRoot(projectRoot);
  const resolvedInputPath = resolveProjectPath({
    fieldName: 'inputPath',
    inputPath,
    projectRoot: resolvedProjectRoot,
  });
  const resolvedResultPath = resolveProjectPath({
    fieldName: 'resultPath',
    inputPath: resultPath,
    projectRoot: resolvedProjectRoot,
  });
  const resolvedOutputPath = outputPath
    ? resolveProjectPath({
        fieldName: 'outputPath',
        inputPath: outputPath,
        projectRoot: resolvedProjectRoot,
      })
    : null;

  const [inputDocument, photoshopResult] = await Promise.all([
    readJsonFile(resolvedInputPath),
    readJsonFile(resolvedResultPath),
  ]);
  const poseReports = [];
  const errors = [];

  if (photoshopResult.status !== 'pass') {
    errors.push({
      code: PHOTOSHOP_RESULT_NOT_PASS,
      message: 'Photoshop workbench result status is not pass',
      status: photoshopResult.status ?? null,
    });
  }

  for (const task of readTasks(inputDocument)) {
    const poseReport = await validatePoseTask({
      projectRoot: resolvedProjectRoot,
      task,
    });
    poseReports.push(poseReport);
    pushPoseErrors({ errors, poseReport });
  }

  const report = {
    status: errors.length === 0 ? 'pass' : 'fail',
    itemId: inputDocument.itemId ?? null,
    slot: inputDocument.slot ?? null,
    photoshopResultStatus: photoshopResult.status ?? null,
    taskCount: poseReports.length,
    errors,
    poseReports,
  };

  if (resolvedOutputPath) {
    await writeJsonReport({ outputPath: resolvedOutputPath, report });
  }

  return report;
}

async function validatePoseTask({ projectRoot, task }) {
  const sourcePixelReport = await validateCompanionSourcePixelMatch({
    candidatePath: task.layerOutputPath,
    projectRoot,
    sourcePath: task.sourceImagePath,
  });
  const visibleLayerMatchReport = await validateVisibleLayerMatch({
    candidatePath: task.layerOutputPath,
    expectedPath: task.maskImagePath,
    projectRoot,
  });

  return {
    pose: task.pose,
    sourcePixelStatus: sourcePixelReport.status,
    visibleLayerMatchStatus: visibleLayerMatchReport.status,
    visibleCandidatePixelCount: sourcePixelReport.visibleCandidatePixelCount,
    matchingPixelCount: sourcePixelReport.matchingPixelCount,
    sourcePixelMismatchCount: sourcePixelReport.mismatchedPixelCount,
    visibleWhereSourceTransparentPixelCount: sourcePixelReport.visibleWhereSourceTransparentPixelCount,
    visibleRgbaMismatchCount: visibleLayerMatchReport.visibleRgbaMismatchCount,
    missingVisiblePixelCount: visibleLayerMatchReport.missingVisiblePixelCount,
    extraVisiblePixelCount: visibleLayerMatchReport.extraVisiblePixelCount,
    canvasMismatch: visibleLayerMatchReport.canvasMismatch,
    sourcePixelErrors: sourcePixelReport.errors,
    visibleLayerErrors: visibleLayerMatchReport.errors,
    samples: [
      ...sourcePixelReport.samples.slice(0, DEFAULT_SAMPLE_LIMIT),
      ...visibleLayerMatchReport.samples.slice(0, DEFAULT_SAMPLE_LIMIT),
    ].slice(0, DEFAULT_SAMPLE_LIMIT),
  };
}

async function validateVisibleLayerMatch({
  candidatePath,
  expectedPath,
  projectRoot,
}) {
  const resolvedExpectedPath = resolveProjectPath({
    fieldName: 'expectedPath',
    inputPath: expectedPath,
    projectRoot,
  });
  const resolvedCandidatePath = resolveProjectPath({
    fieldName: 'candidatePath',
    inputPath: candidatePath,
    projectRoot,
  });
  const [expectedPixels, candidatePixels] = await Promise.all([
    readPngRgbaPixels(resolvedExpectedPath),
    readPngRgbaPixels(resolvedCandidatePath),
  ]);
  const report = createVisibleLayerReport({ candidatePixels, expectedPixels });

  return report;
}

function createVisibleLayerReport({ candidatePixels, expectedPixels }) {
  const report = {
    status: 'pass',
    width: candidatePixels.width,
    height: candidatePixels.height,
    expectedWidth: expectedPixels.width,
    expectedHeight: expectedPixels.height,
    canvasMismatch: false,
    visibleRgbaMismatchCount: 0,
    missingVisiblePixelCount: 0,
    extraVisiblePixelCount: 0,
    errors: [],
    samples: [],
  };

  if (candidatePixels.width !== expectedPixels.width || candidatePixels.height !== expectedPixels.height) {
    report.canvasMismatch = true;
    report.errors.push({
      code: PHOTOSHOP_OUTPUT_CANVAS_MISMATCH,
      message: `expected canvas ${expectedPixels.width}x${expectedPixels.height} does not match Photoshop output canvas ${candidatePixels.width}x${candidatePixels.height}`,
    });
    report.status = 'fail';

    return report;
  }

  const pixelCount = candidatePixels.width * candidatePixels.height;
  for (let pixelIndex = 0; pixelIndex < pixelCount; pixelIndex += 1) {
    const pixelOffset = pixelIndex * RGBA_CHANNEL_COUNT;
    const expectedAlpha = expectedPixels.rgba[pixelOffset + ALPHA_CHANNEL_OFFSET] ?? 0;
    const candidateAlpha = candidatePixels.rgba[pixelOffset + ALPHA_CHANNEL_OFFSET] ?? 0;
    const expectedVisible = expectedAlpha > 0;
    const candidateVisible = candidateAlpha > 0;

    if (expectedVisible && !candidateVisible) {
      report.missingVisiblePixelCount += 1;
      pushVisibleLayerSample({ candidatePixels, code: PHOTOSHOP_OUTPUT_MISSING_VISIBLE_PIXEL, expectedPixels, pixelIndex, pixelOffset, report });
      continue;
    }

    if (!expectedVisible && candidateVisible) {
      report.extraVisiblePixelCount += 1;
      pushVisibleLayerSample({ candidatePixels, code: PHOTOSHOP_OUTPUT_EXTRA_VISIBLE_PIXEL, expectedPixels, pixelIndex, pixelOffset, report });
      continue;
    }

    if (expectedVisible && !isSameRgbaAtOffset({ candidateRgba: candidatePixels.rgba, expectedRgba: expectedPixels.rgba, pixelOffset })) {
      report.visibleRgbaMismatchCount += 1;
      pushVisibleLayerSample({ candidatePixels, code: PHOTOSHOP_OUTPUT_VISIBLE_RGBA_MISMATCH, expectedPixels, pixelIndex, pixelOffset, report });
    }
  }

  pushVisibleLayerErrors(report);
  report.status = report.errors.length === 0 ? 'pass' : 'fail';

  return report;
}

function pushVisibleLayerErrors(report) {
  if (report.visibleRgbaMismatchCount > 0) {
    report.errors.push({
      code: PHOTOSHOP_OUTPUT_VISIBLE_RGBA_MISMATCH,
      count: report.visibleRgbaMismatchCount,
      message: `${report.visibleRgbaMismatchCount} visible Photoshop output pixels differ from the expected source-pixel layer`,
    });
  }
  if (report.missingVisiblePixelCount > 0) {
    report.errors.push({
      code: PHOTOSHOP_OUTPUT_MISSING_VISIBLE_PIXEL,
      count: report.missingVisiblePixelCount,
      message: `${report.missingVisiblePixelCount} expected visible pixels are transparent in Photoshop output`,
    });
  }
  if (report.extraVisiblePixelCount > 0) {
    report.errors.push({
      code: PHOTOSHOP_OUTPUT_EXTRA_VISIBLE_PIXEL,
      count: report.extraVisiblePixelCount,
      message: `${report.extraVisiblePixelCount} Photoshop output pixels are visible where the expected source-pixel layer is transparent`,
    });
  }
}

function pushPoseErrors({ errors, poseReport }) {
  if (poseReport.sourcePixelStatus !== 'pass') {
    errors.push({
      code: PHOTOSHOP_OUTPUT_SOURCE_PIXEL_MISMATCH,
      pose: poseReport.pose,
      message: `${poseReport.pose} Photoshop output does not preserve source pixels`,
    });
  }

  for (const visibleLayerError of poseReport.visibleLayerErrors) {
    errors.push({
      code: visibleLayerError.code,
      pose: poseReport.pose,
      message: visibleLayerError.message,
    });
  }
}

function pushVisibleLayerSample({
  candidatePixels,
  code,
  expectedPixels,
  pixelIndex,
  pixelOffset,
  report,
}) {
  if (report.samples.length >= DEFAULT_SAMPLE_LIMIT) {
    return;
  }

  report.samples.push({
    code,
    x: pixelIndex % candidatePixels.width,
    y: Math.floor(pixelIndex / candidatePixels.width),
    expectedRgba: readRgbaAtOffset(expectedPixels.rgba, pixelOffset),
    candidateRgba: readRgbaAtOffset(candidatePixels.rgba, pixelOffset),
  });
}

function readTasks(inputDocument) {
  if (!Array.isArray(inputDocument.tasks)) {
    throw new Error('inputPath tasks must be an array');
  }

  return inputDocument.tasks.map((task, taskIndex) => ({
    layerOutputPath: readNonEmptyString(task.layerOutputPath, `tasks[${taskIndex}].layerOutputPath`),
    maskImagePath: readNonEmptyString(task.maskImagePath, `tasks[${taskIndex}].maskImagePath`),
    pose: readNonEmptyString(task.pose, `tasks[${taskIndex}].pose`),
    sourceImagePath: readNonEmptyString(task.sourceImagePath, `tasks[${taskIndex}].sourceImagePath`),
  }));
}

async function readJsonFile(filePath) {
  return JSON.parse(await readFile(filePath, 'utf8'));
}

async function writeJsonReport({ outputPath, report }) {
  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
}

function parseCliOptions(args) {
  const options = {};

  for (let index = 0; index < args.length; index += 1) {
    const argumentName = args[index];
    if (!CLI_OPTION_NAMES.has(argumentName)) {
      throw new Error(`unknown argument: ${argumentName}`);
    }

    const argumentValue = args[index + 1];
    if (typeof argumentValue !== 'string' || argumentValue.length === 0 || argumentValue.startsWith('--')) {
      throw new Error(`${argumentName} requires a value`);
    }

    if (argumentName === '--input') {
      options.inputPath = argumentValue;
    } else if (argumentName === '--result') {
      options.resultPath = argumentValue;
    } else if (argumentName === '--out') {
      options.outputPath = argumentValue;
    } else if (argumentName === '--project-root') {
      options.projectRoot = argumentValue;
    }

    index += 1;
  }

  if (!options.inputPath) {
    throw new Error('--input is required');
  }
  if (!options.resultPath) {
    throw new Error('--result is required');
  }

  return options;
}

async function runCli() {
  const options = parseCliOptions(process.argv.slice(2));
  const report = await validateCompanionPhotoshopSourcePixelWorkbench(options);

  console.log(JSON.stringify({
    status: report.status,
    taskCount: report.taskCount,
    errorCodes: report.errors.map((error) => error.code),
  }, null, 2));
  process.exitCode = report.status === 'pass' ? SUCCESS_EXIT_CODE : FAILURE_EXIT_CODE;
}

function resolveProjectRoot(projectRoot) {
  if (typeof projectRoot !== 'string' || projectRoot.length === 0) {
    throw new Error('projectRoot must be a non-empty path');
  }

  return path.resolve(projectRoot);
}

function resolveProjectPath({ fieldName, inputPath, projectRoot }) {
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

function isPathInsideDirectory(filePath, directoryPath) {
  const relativePath = path.relative(directoryPath, filePath);

  return relativePath === '' || (!relativePath.startsWith('..') && !path.isAbsolute(relativePath));
}

function readNonEmptyString(value, fieldName) {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`${fieldName} must be a non-empty string`);
  }

  return value;
}

function isSameRgbaAtOffset({ candidateRgba, expectedRgba, pixelOffset }) {
  return (
    (candidateRgba[pixelOffset] ?? 0) === (expectedRgba[pixelOffset] ?? 0)
    && (candidateRgba[pixelOffset + 1] ?? 0) === (expectedRgba[pixelOffset + 1] ?? 0)
    && (candidateRgba[pixelOffset + 2] ?? 0) === (expectedRgba[pixelOffset + 2] ?? 0)
    && (candidateRgba[pixelOffset + ALPHA_CHANNEL_OFFSET] ?? 0) === (expectedRgba[pixelOffset + ALPHA_CHANNEL_OFFSET] ?? 0)
  );
}

function readRgbaAtOffset(rgba, pixelOffset) {
  return [
    rgba[pixelOffset] ?? 0,
    rgba[pixelOffset + 1] ?? 0,
    rgba[pixelOffset + 2] ?? 0,
    rgba[pixelOffset + ALPHA_CHANNEL_OFFSET] ?? 0,
  ];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runCli().catch((error) => {
    assert(error instanceof Error);
    console.error(error.stack ?? error.message);
    process.exitCode = FAILURE_EXIT_CODE;
  });
}

export {
  validateCompanionPhotoshopSourcePixelWorkbench,
  SUCCESS_EXIT_CODE,
  FAILURE_EXIT_CODE,
};
