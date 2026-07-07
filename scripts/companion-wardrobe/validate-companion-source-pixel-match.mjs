import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { readPngRgbaPixels } from './verify-companion-wardrobe-fit.mjs';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..', '..');
const RGBA_CHANNEL_COUNT = 4;
const ALPHA_CHANNEL_OFFSET = 3;
const DEFAULT_SAMPLE_LIMIT = 20;
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;
const SOURCE_PIXEL_RGBA_MISMATCH = 'source-pixel-rgba-mismatch';
const CANDIDATE_VISIBLE_WHERE_SOURCE_TRANSPARENT = 'candidate-visible-where-source-transparent';
const SOURCE_PIXEL_CANVAS_MISMATCH = 'source-pixel-canvas-mismatch';
const SOURCE_PIXEL_PRESERVATION_FAILED = 'source-pixel-preservation-failed';
const NON_SOURCE_PIXELS_GENERATED = 'non-source-pixels-generated';
const TRANSPARENT_OPENING_FILLED = 'transparent-opening-filled';
const CLI_OPTION_NAMES = new Set(['--source', '--candidate', '--out', '--project-root']);

export async function validateCompanionSourcePixelMatch({
  projectRoot = PROJECT_ROOT,
  sourcePath,
  candidatePath,
  sampleLimit = DEFAULT_SAMPLE_LIMIT,
} = {}) {
  const resolvedProjectRoot = resolveProjectRoot(projectRoot);
  const resolvedSourcePath = resolveProjectPath({
    fieldName: 'source',
    inputPath: sourcePath,
    projectRoot: resolvedProjectRoot,
  });
  const resolvedCandidatePath = resolveProjectPath({
    fieldName: 'candidate',
    inputPath: candidatePath,
    projectRoot: resolvedProjectRoot,
  });
  const [sourcePixels, candidatePixels] = await Promise.all([
    readPngRgbaPixelsSafely({ fieldName: 'source', filePath: resolvedSourcePath }),
    readPngRgbaPixelsSafely({ fieldName: 'candidate', filePath: resolvedCandidatePath }),
  ]);

  return createSourcePixelMatchReport({
    sourcePixels,
    candidatePixels,
    sampleLimit: normalizeSampleLimit(sampleLimit),
  });
}

function createSourcePixelMatchReport({ sourcePixels, candidatePixels, sampleLimit }) {
  const report = createEmptyReport({ sourcePixels, candidatePixels });

  if (sourcePixels.width !== candidatePixels.width || sourcePixels.height !== candidatePixels.height) {
    report.visibleCandidatePixelCount = countVisiblePixels(candidatePixels.rgba);
    report.errors.push(createCanvasMismatchError({ sourcePixels, candidatePixels }));
    pushSample(report.samples, sampleLimit, {
      code: SOURCE_PIXEL_CANVAS_MISMATCH,
      sourceWidth: sourcePixels.width,
      sourceHeight: sourcePixels.height,
      candidateWidth: candidatePixels.width,
      candidateHeight: candidatePixels.height,
    });
    report.status = 'fail';

    return report;
  }

  const pixelCount = candidatePixels.width * candidatePixels.height;

  for (let pixelIndex = 0; pixelIndex < pixelCount; pixelIndex += 1) {
    const pixelOffset = pixelIndex * RGBA_CHANNEL_COUNT;
    const candidateAlpha = candidatePixels.rgba[pixelOffset + ALPHA_CHANNEL_OFFSET] ?? 0;

    if (candidateAlpha <= 0) {
      continue;
    }

    report.visibleCandidatePixelCount += 1;

    const sourceAlpha = sourcePixels.rgba[pixelOffset + ALPHA_CHANNEL_OFFSET] ?? 0;
    if (sourceAlpha <= 0) {
      report.visibleWhereSourceTransparentPixelCount += 1;
      pushPixelSample({
        code: CANDIDATE_VISIBLE_WHERE_SOURCE_TRANSPARENT,
        candidatePixels,
        pixelIndex,
        pixelOffset,
        report,
        sampleLimit,
        sourcePixels,
      });
      continue;
    }

    if (!isSameRgbaAtOffset({ sourceRgba: sourcePixels.rgba, candidateRgba: candidatePixels.rgba, pixelOffset })) {
      report.mismatchedPixelCount += 1;
      pushPixelSample({
        code: SOURCE_PIXEL_RGBA_MISMATCH,
        candidatePixels,
        pixelIndex,
        pixelOffset,
        report,
        sampleLimit,
        sourcePixels,
      });
      continue;
    }

    report.matchingPixelCount += 1;
  }

  if (report.mismatchedPixelCount > 0) {
    report.errors.push({
      code: SOURCE_PIXEL_RGBA_MISMATCH,
      count: report.mismatchedPixelCount,
      message: `${report.mismatchedPixelCount} visible candidate pixels differ from source RGBA values at the same coordinates`,
    });
    pushSemanticErrorCode(report, SOURCE_PIXEL_PRESERVATION_FAILED);
  }

  if (report.visibleWhereSourceTransparentPixelCount > 0) {
    report.errors.push({
      code: CANDIDATE_VISIBLE_WHERE_SOURCE_TRANSPARENT,
      count: report.visibleWhereSourceTransparentPixelCount,
      message: `${report.visibleWhereSourceTransparentPixelCount} visible candidate pixels are visible where source alpha is transparent`,
    });
    pushSemanticErrorCode(report, SOURCE_PIXEL_PRESERVATION_FAILED);
    pushSemanticErrorCode(report, NON_SOURCE_PIXELS_GENERATED);
    pushSemanticErrorCode(report, TRANSPARENT_OPENING_FILLED);
  }

  report.status = report.errors.length > 0 ? 'fail' : 'pass';

  return report;
}

function createEmptyReport({ sourcePixels, candidatePixels }) {
  return {
    status: 'pass',
    width: candidatePixels.width,
    height: candidatePixels.height,
    sourceWidth: sourcePixels.width,
    sourceHeight: sourcePixels.height,
    visibleCandidatePixelCount: 0,
    matchingPixelCount: 0,
    mismatchedPixelCount: 0,
    visibleWhereSourceTransparentPixelCount: 0,
    semanticErrorCodes: [],
    errors: [],
    samples: [],
  };
}

function pushSemanticErrorCode(report, semanticErrorCode) {
  if (!report.semanticErrorCodes.includes(semanticErrorCode)) {
    report.semanticErrorCodes.push(semanticErrorCode);
  }
}

function createCanvasMismatchError({ sourcePixels, candidatePixels }) {
  return {
    code: SOURCE_PIXEL_CANVAS_MISMATCH,
    message: `source canvas ${sourcePixels.width}x${sourcePixels.height} does not match candidate canvas ${candidatePixels.width}x${candidatePixels.height}`,
  };
}

function countVisiblePixels(rgba) {
  let visiblePixelCount = 0;

  for (let pixelOffset = 0; pixelOffset < rgba.length; pixelOffset += RGBA_CHANNEL_COUNT) {
    if ((rgba[pixelOffset + ALPHA_CHANNEL_OFFSET] ?? 0) > 0) {
      visiblePixelCount += 1;
    }
  }

  return visiblePixelCount;
}

function pushPixelSample({
  code,
  candidatePixels,
  pixelIndex,
  pixelOffset,
  report,
  sampleLimit,
  sourcePixels,
}) {
  const x = pixelIndex % candidatePixels.width;
  const y = Math.floor(pixelIndex / candidatePixels.width);

  pushSample(report.samples, sampleLimit, {
    code,
    x,
    y,
    sourceRgba: readRgbaAtOffset(sourcePixels.rgba, pixelOffset),
    candidateRgba: readRgbaAtOffset(candidatePixels.rgba, pixelOffset),
  });
}

function pushSample(samples, sampleLimit, sample) {
  if (samples.length >= sampleLimit) {
    return;
  }

  samples.push(sample);
}

function isSameRgbaAtOffset({ sourceRgba, candidateRgba, pixelOffset }) {
  return (
    (sourceRgba[pixelOffset] ?? 0) === (candidateRgba[pixelOffset] ?? 0)
    && (sourceRgba[pixelOffset + 1] ?? 0) === (candidateRgba[pixelOffset + 1] ?? 0)
    && (sourceRgba[pixelOffset + 2] ?? 0) === (candidateRgba[pixelOffset + 2] ?? 0)
    && (sourceRgba[pixelOffset + ALPHA_CHANNEL_OFFSET] ?? 0) === (candidateRgba[pixelOffset + ALPHA_CHANNEL_OFFSET] ?? 0)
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

function normalizeSampleLimit(sampleLimit) {
  if (!Number.isInteger(sampleLimit) || sampleLimit < 0) {
    throw new Error('sampleLimit must be a non-negative integer');
  }

  return sampleLimit;
}

async function readPngRgbaPixelsSafely({ fieldName, filePath }) {
  try {
    return await readPngRgbaPixels(filePath);
  } catch (error) {
    throw new Error(`${fieldName} PNG could not be read: ${formatSafePngReadError(error)}`);
  }
}

function formatSafePngReadError(error) {
  const message = error instanceof Error ? error.message : String(error);

  if (
    message === 'input file is not a PNG'
    || message === 'only 8-bit PNG files are supported'
    || message === 'interlaced PNG files are not supported'
    || /^unsupported PNG (?:color type|filter type): \d+$/u.test(message)
  ) {
    return message;
  }

  const errorCode = error && typeof error === 'object' && 'code' in error && typeof error.code === 'string'
    ? error.code
    : 'png-read-failed';

  return errorCode;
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

function normalizeProjectRelativePath(filePath, projectRoot) {
  return path.relative(projectRoot, filePath).replace(/\\/gu, '/');
}

function isPathInsideDirectory(filePath, directoryPath) {
  const relativePath = path.relative(directoryPath, filePath);

  return relativePath === '' || (!relativePath.startsWith('..') && !path.isAbsolute(relativePath));
}

function parseCliOptions(args) {
  const options = {};

  for (let index = 0; index < args.length; index += 1) {
    const argumentName = args[index];

    if (!CLI_OPTION_NAMES.has(argumentName)) {
      throw new Error('unknown argument');
    }

    const argumentValue = args[index + 1];
    if (typeof argumentValue !== 'string' || argumentValue.length === 0 || argumentValue.startsWith('--')) {
      throw new Error(`${argumentName} requires a value`);
    }

    if (argumentName === '--source') {
      options.sourcePath = argumentValue;
    } else if (argumentName === '--candidate') {
      options.candidatePath = argumentValue;
    } else if (argumentName === '--out') {
      options.outputPath = argumentValue;
    } else if (argumentName === '--project-root') {
      options.projectRoot = argumentValue;
    }

    index += 1;
  }

  if (!options.sourcePath) {
    throw new Error('--source is required');
  }
  if (!options.candidatePath) {
    throw new Error('--candidate is required');
  }
  if (!options.outputPath) {
    throw new Error('--out is required');
  }

  return options;
}

async function runCli() {
  const options = parseCliOptions(process.argv.slice(2));
  const projectRoot = resolveProjectRoot(options.projectRoot ?? PROJECT_ROOT);
  const report = await validateCompanionSourcePixelMatch({
    projectRoot,
    sourcePath: options.sourcePath,
    candidatePath: options.candidatePath,
  });
  const outputPath = resolveProjectPath({
    fieldName: 'out',
    inputPath: options.outputPath,
    projectRoot,
  });

  await writeJsonReportSafely({ outputPath, report });

  console.log(JSON.stringify({
    status: report.status,
    outputPath: normalizeProjectRelativePath(outputPath, projectRoot),
    visibleCandidatePixelCount: report.visibleCandidatePixelCount,
    matchingPixelCount: report.matchingPixelCount,
    mismatchedPixelCount: report.mismatchedPixelCount,
    visibleWhereSourceTransparentPixelCount: report.visibleWhereSourceTransparentPixelCount,
    semanticErrorCodes: report.semanticErrorCodes,
    errorCodes: report.errors.map((error) => error.code),
  }, null, 2));
  process.exitCode = report.status === 'pass' ? SUCCESS_EXIT_CODE : FAILURE_EXIT_CODE;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runCli().catch((error) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(message);
    process.exitCode = FAILURE_EXIT_CODE;
  });
}

async function writeJsonReportSafely({ outputPath, report }) {
  try {
    await mkdir(path.dirname(outputPath), { recursive: true });
    await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  } catch (error) {
    throw new Error(`out report could not be written: ${formatSafeFileError(error)}`);
  }
}

function formatSafeFileError(error) {
  return error && typeof error === 'object' && 'code' in error && typeof error.code === 'string'
    ? error.code
    : 'file-write-failed';
}
