import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import {
  loadJsonFile,
  readPngRgbaPixels,
  verifyWardrobeFitBatch,
} from './verify-companion-wardrobe-fit.mjs';

const execFileAsync = promisify(execFile);
const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..', '..');
const DEFAULT_MANIFEST_RELATIVE_PATH = path.join(
  'apps',
  'web',
  'public',
  'live2d',
  'study-companion',
  'wardrobe-manifest.json',
);
const DEFAULT_EXTRACTOR_PATH = path.join(SCRIPT_DIRECTORY, 'extract-companion-source-pixel-layer.py');
const DEFAULT_PYTHON_COMMAND = 'python';
const REQUIRED_POSES = ['idle', 'correct', 'cheer', 'thinking'];
const BATCH_FILE_NAME = 'source-pixel-extraction-batch.json';
const FIT_RESULT_FILE_NAME = 'fit-result.json';
const REVIEW_FILE_NAME = 'source-pixel-extraction-review.json';
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;
const RGBA_CHANNEL_COUNT = 4;
const RGB_RANGE_VALUE_COUNT = 6;
const BOUNDING_BOX_VALUE_COUNT = 4;
const MINIMUM_COLOR_CHANNEL_VALUE = 0;
const MAXIMUM_COLOR_CHANNEL_VALUE = 255;
const DEFAULT_SEMANTIC_COLOR_REGION_PIXEL_LIMIT = 8;
const SOURCE_PIXEL_DELETION_ERROR_SAMPLE_LIMIT = 8;
const DEFAULT_MINIMUM_CONNECTED_COMPONENT_ALPHA_PIXELS = 0;
const SKIN_RED_MINIMUM = 205;
const SKIN_GREEN_MINIMUM = 135;
const SKIN_GREEN_MAXIMUM = 245;
const SKIN_BLUE_MINIMUM = 105;
const SKIN_BLUE_MAXIMUM = 235;
const SKIN_RED_BLUE_MINIMUM_DIFFERENCE = 18;
const APPROVED_FOR_PRODUCTION_COPY_STATUS = 'approved-for-production-copy';
const SOURCE_VISIBLE_FRAGMENT_PASS_STATUS = 'source-visible-fragment-pass';
const REJECTED_REGENERATE_STATUS = 'rejected-regenerate';
const MISSING_REQUIRED_ANCHOR_COVERAGE_CODE = 'missing-required-anchor-coverage';
const SOURCE_PIXEL_PRESERVATION_FAILED_CODE = 'source-pixel-preservation-failed';
const NON_SOURCE_PIXELS_GENERATED_CODE = 'non-source-pixels-generated';
const TRANSPARENT_OPENING_FILLED_CODE = 'transparent-opening-filled';
const SUCCESSFUL_BATCH_STATUSES = new Set(['pass', SOURCE_VISIBLE_FRAGMENT_PASS_STATUS, REJECTED_REGENERATE_STATUS]);
const TOP_REVIEW_SEMANTIC_CHECKS = [
  'sourceVisibleFragmentsOnly',
  'noNonSourcePixelAddition',
  'frontFacingTop',
  'noBackNecklineVisible',
  'noBackCollarVisible',
  'noRearSleeveOpeningVisible',
  'noBackSleeveCuffVisible',
  'noGarmentBacksideCompletion',
  'transparentOpeningCutouts',
  'noInpaintedOpeningFabric',
  'noSkinRemnants',
  'noBottomSlotContamination',
];
const DEFAULT_REVIEW_SEMANTIC_CHECKS = [
  'noSkinRemnants',
  'noNonTargetSlotContamination',
];
const SLOT_REVIEW_SEMANTIC_CHECKS = {
  top: TOP_REVIEW_SEMANTIC_CHECKS,
};

export async function runCompanionSourcePixelExtractionBatch({
  projectRoot = PROJECT_ROOT,
  recipePath,
  pythonCommand = DEFAULT_PYTHON_COMMAND,
  extractorPath = DEFAULT_EXTRACTOR_PATH,
  generatedAt = new Date().toISOString(),
} = {}) {
  const resolvedProjectRoot = path.resolve(projectRoot);
  const resolvedRecipePath = resolveProjectPath({
    projectRoot: resolvedProjectRoot,
    inputPath: recipePath,
    fieldName: 'recipe',
  });
  const resolvedExtractorPath = resolveProjectPath({
    projectRoot: PROJECT_ROOT,
    inputPath: extractorPath,
    fieldName: 'extractor',
  });
  const recipe = await loadJsonFile(resolvedRecipePath);
  validateRecipe(recipe);

  const outputDirectory = resolveProjectPath({
    projectRoot: resolvedProjectRoot,
    inputPath: recipe.outputDirectory,
    fieldName: 'outputDirectory',
  });
  const layersDirectory = path.join(outputDirectory, 'layers');
  const reportsDirectory = path.join(outputDirectory, 'reports');
  const outputLayers = {};
  const extractionReports = {};

  await mkdir(layersDirectory, { recursive: true });
  await mkdir(reportsDirectory, { recursive: true });

  for (const pose of recipe.poses ?? REQUIRED_POSES) {
    const outputLayerPath = path.join(layersDirectory, `q-companion-${pose}.png`);
    const reportPath = path.join(reportsDirectory, `q-companion-${pose}.json`);
    const sourcePath = resolveProjectPath({
      projectRoot: resolvedProjectRoot,
      inputPath: expandPosePattern(recipe.sourcePattern, pose),
      fieldName: `source:${pose}`,
    });

    await runExtractor({
      extractorPath: resolvedExtractorPath,
      outputLayerPath,
      pose,
      projectRoot: resolvedProjectRoot,
      pythonCommand,
      recipe,
      reportPath,
      sourcePath,
    });

    outputLayers[pose] = normalizeProjectRelativePath(resolvedProjectRoot, outputLayerPath);
    extractionReports[pose] = normalizeProjectRelativePath(resolvedProjectRoot, reportPath);
  }

  const manifestPath = resolveProjectPath({
    projectRoot: resolvedProjectRoot,
    inputPath: recipe.manifestPath ?? DEFAULT_MANIFEST_RELATIVE_PATH,
    fieldName: 'manifest',
  });
  const manifest = await loadJsonFile(manifestPath);
  const fitResult = await verifyWardrobeFitBatch({
    manifest,
    slot: recipe.slot,
    imagePaths: outputLayers,
    projectRoot: resolvedProjectRoot,
  });
  const sourceVisibleFragmentGate = createSourceVisibleFragmentGateResult({
    fitResult,
    recipe,
    slot: recipe.slot,
  });
  const sourcePixelAnchorCoverageGate = createSourcePixelAnchorCoverageGateResult({
    extractionReports,
    fitResult,
    outputLayers,
    recipe,
  });
  const requiredReviewSemanticChecks = resolveRequiredReviewSemanticChecks(recipe);
  const semanticGate = await createSemanticGateResult({
    outputLayers,
    projectRoot: resolvedProjectRoot,
    recipe,
    slot: recipe.slot,
  });
  const sourcePixelDeletionGate = await createSourcePixelDeletionGateResult({
    outputLayers,
    projectRoot: resolvedProjectRoot,
    recipe,
  });
  const reviewGate = await createReviewGateResult({
    fitResult,
    outputDirectory,
    outputLayers,
    projectRoot: resolvedProjectRoot,
    recipe,
    requiredReviewSemanticChecks,
    semanticGate,
    sourcePixelAnchorCoverageGate,
    sourcePixelDeletionGate,
    sourceVisibleFragmentGate,
  });
  const fitResultPath = path.join(outputDirectory, FIT_RESULT_FILE_NAME);
  const productionCopyReady = (
    fitResult.status === 'pass' &&
    sourcePixelAnchorCoverageGate.status === 'pass' &&
    semanticGate.status === 'pass' &&
    sourcePixelDeletionGate.status === 'pass' &&
    reviewGate.status === 'pass' &&
    reviewGate.decision?.status === APPROVED_FOR_PRODUCTION_COPY_STATUS
  );
  const sourceVisibleFragmentReady = (
    sourceVisibleFragmentGate.status === 'pass' &&
    semanticGate.status === 'pass' &&
    sourcePixelDeletionGate.status === 'pass' &&
    reviewGate.status === 'pass' &&
    reviewGate.decision?.status === SOURCE_VISIBLE_FRAGMENT_PASS_STATUS
  );
  const rejectedRegenerateReady = reviewGate.status === REJECTED_REGENERATE_STATUS;
  const status = productionCopyReady
    ? 'pass'
    : (sourceVisibleFragmentReady ? SOURCE_VISIBLE_FRAGMENT_PASS_STATUS : (rejectedRegenerateReady ? REJECTED_REGENERATE_STATUS : 'fail'));
  const summary = {
    schemaVersion: 1,
    generatedAt,
    batchId: recipe.batchId,
    slot: recipe.slot,
    itemId: recipe.itemId,
    partRole: recipe.partRole ?? null,
    status,
    poseCount: Object.keys(outputLayers).length,
    sourcePattern: recipe.sourcePattern,
    outputDirectory: normalizeProjectRelativePath(resolvedProjectRoot, outputDirectory),
    outputLayers,
    extractionReports,
    fitResultPath: normalizeProjectRelativePath(resolvedProjectRoot, fitResultPath),
    fitResult,
    sourceVisibleFragmentGate,
    sourcePixelAnchorCoverageGate,
    semanticGate,
    sourcePixelDeletionGate,
    reviewGate,
    requiredReviewSemanticChecks,
    sourcePixelPreserving: true,
    productionCopyAllowed: productionCopyReady && reviewGate.productionCopyAllowed === true,
  };

  await writeFile(fitResultPath, `${JSON.stringify(fitResult, null, 2)}\n`, 'utf8');
  await writeFile(path.join(outputDirectory, BATCH_FILE_NAME), `${JSON.stringify(summary, null, 2)}\n`, 'utf8');

  return summary;
}

async function createReviewGateResult({
  fitResult,
  outputDirectory,
  outputLayers,
  projectRoot,
  recipe,
  requiredReviewSemanticChecks,
  semanticGate,
  sourcePixelAnchorCoverageGate,
  sourcePixelDeletionGate,
  sourceVisibleFragmentGate,
}) {
  const reviewPath = resolveReviewPath({
    outputDirectory,
    projectRoot,
    recipe,
  });
  const reviewPathRelative = normalizeProjectRelativePath(projectRoot, reviewPath);
  const reviewDocument = await loadJsonFileIfExists(reviewPath, null);

  if (!reviewDocument) {
    return {
      status: 'fail',
      reviewPath: reviewPathRelative,
      productionCopyAllowed: false,
      errors: [
        {
          code: 'source-pixel-review-missing',
          message: `${reviewPathRelative} is required before a source-pixel extraction batch can pass`,
        },
      ],
    };
  }

  const errors = await validateReviewDocument({
    fitResult,
    outputDirectory,
    outputLayers,
    projectRoot,
    recipe,
    reviewDocument,
    requiredReviewSemanticChecks,
    semanticGate,
    sourcePixelAnchorCoverageGate,
    sourcePixelDeletionGate,
    sourceVisibleFragmentGate,
  });

  const reviewGateStatus = errors.length > 0
    ? 'fail'
    : (reviewDocument.status === REJECTED_REGENERATE_STATUS ? REJECTED_REGENERATE_STATUS : 'pass');

  return {
    status: reviewGateStatus,
    reviewPath: reviewPathRelative,
    productionCopyAllowed: reviewDocument.productionCopyAllowed === true,
    decision: {
      status: reviewDocument.status ?? null,
      sourceVisibleFragmentAllowed: reviewDocument.sourceVisibleFragmentAllowed === true,
      checkedPoseCount: Array.isArray(reviewDocument.checkedPoses) ? reviewDocument.checkedPoses.length : 0,
      reviewedContactSheetPath: reviewDocument.reviewedContactSheetPath ?? null,
      sourcePixelAnchorCoverageGateStatus: reviewDocument.sourcePixelAnchorCoverageGateStatus ?? null,
      sourcePixelDeletionGateStatus: reviewDocument.sourcePixelDeletionGateStatus ?? null,
    },
    errors,
  };
}

async function loadJsonFileIfExists(filePath, fallbackValue) {
  try {
    return JSON.parse(await readFile(filePath, 'utf8'));
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return fallbackValue;
    }

    throw error;
  }
}

function resolveReviewPath({
  outputDirectory,
  projectRoot,
  recipe,
}) {
  if (recipe.reviewPath) {
    return resolveProjectPath({
      projectRoot,
      inputPath: recipe.reviewPath,
      fieldName: 'reviewPath',
    });
  }

  return path.join(outputDirectory, REVIEW_FILE_NAME);
}

async function validateReviewDocument({
  fitResult,
  outputDirectory,
  outputLayers,
  projectRoot,
  recipe,
  reviewDocument,
  requiredReviewSemanticChecks,
  semanticGate,
  sourcePixelAnchorCoverageGate,
  sourcePixelDeletionGate,
  sourceVisibleFragmentGate,
}) {
  const errors = [];

  if (!isPlainObject(reviewDocument)) {
    return [
      {
        code: 'source-pixel-review-invalid',
        message: 'source-pixel review must be a JSON object',
      },
    ];
  }

  if (reviewDocument.batchId !== recipe.batchId) {
    errors.push({
      code: 'source-pixel-review-batch-mismatch',
      message: `review batchId must be ${recipe.batchId}`,
    });
  }

  if (reviewDocument.status === SOURCE_VISIBLE_FRAGMENT_PASS_STATUS) {
    return validateSourceVisibleFragmentReviewDocument({
      outputDirectory,
      outputLayers,
      projectRoot,
      reviewDocument,
      requiredReviewSemanticChecks,
      semanticGate,
      sourcePixelDeletionGate,
      sourceVisibleFragmentGate,
    });
  }

  if (reviewDocument.status === REJECTED_REGENERATE_STATUS) {
    return validateRejectedRegenerateReviewDocument({
      fitResult,
      outputDirectory,
      outputLayers,
      projectRoot,
      requiredReviewSemanticChecks,
      reviewDocument,
      semanticGate,
    });
  }

  if (reviewDocument.status !== APPROVED_FOR_PRODUCTION_COPY_STATUS) {
    errors.push({
      code: 'source-pixel-review-not-approved',
      message: `review status must be ${APPROVED_FOR_PRODUCTION_COPY_STATUS}`,
    });
  }

  if (reviewDocument.productionCopyAllowed !== true) {
    errors.push({
      code: 'source-pixel-review-production-copy-not-allowed',
      message: 'review productionCopyAllowed must be true',
    });
  }

  if (reviewDocument.fitGateStatus !== fitResult.status || reviewDocument.fitGateStatus !== 'pass') {
    errors.push({
      code: 'source-pixel-review-fit-gate-mismatch',
      message: `review fitGateStatus must be pass and match current fit status ${fitResult.status}`,
    });
  }

  if (reviewDocument.semanticGateStatus !== semanticGate.status || reviewDocument.semanticGateStatus !== 'pass') {
    errors.push({
      code: 'source-pixel-review-semantic-gate-mismatch',
      message: `review semanticGateStatus must be pass and match current semantic status ${semanticGate.status}`,
    });
  }

  if (reviewDocument.sourcePixelDeletionGateStatus !== sourcePixelDeletionGate.status || reviewDocument.sourcePixelDeletionGateStatus !== 'pass') {
    errors.push({
      code: 'source-pixel-review-deletion-gate-mismatch',
      message: `review sourcePixelDeletionGateStatus must be pass and match current source-pixel deletion status ${sourcePixelDeletionGate.status}`,
    });
  }

  if (
    reviewDocument.sourcePixelAnchorCoverageGateStatus !== sourcePixelAnchorCoverageGate.status ||
    reviewDocument.sourcePixelAnchorCoverageGateStatus !== 'pass'
  ) {
    errors.push({
      code: 'source-pixel-review-anchor-coverage-gate-mismatch',
      message: `review sourcePixelAnchorCoverageGateStatus must be pass and match current source-pixel anchor coverage status ${sourcePixelAnchorCoverageGate.status}`,
    });
  }

  const checkedPoses = Array.isArray(reviewDocument.checkedPoses) ? reviewDocument.checkedPoses : [];
  const missingCheckedPoses = Object.keys(outputLayers).filter((pose) => !checkedPoses.includes(pose));
  if (missingCheckedPoses.length > 0) {
    errors.push({
      code: 'source-pixel-review-poses-incomplete',
      message: `review checkedPoses missing: ${missingCheckedPoses.join(',')}`,
    });
  }

  errors.push(...await validateReviewContactSheet({
    outputDirectory,
    projectRoot,
    reviewedContactSheetPath: reviewDocument.reviewedContactSheetPath,
  }));
  errors.push(...validateReviewSemanticChecks({
    requiredReviewSemanticChecks,
    semanticChecks: reviewDocument.semanticChecks,
  }));

  if (!Array.isArray(reviewDocument.blockingFindings)) {
    errors.push({
      code: 'source-pixel-review-blocking-findings-invalid',
      message: 'review blockingFindings must be an array',
    });
  } else if (reviewDocument.blockingFindings.length > 0) {
    errors.push({
      code: 'source-pixel-review-blocking-findings-present',
      message: `review has ${reviewDocument.blockingFindings.length} blocking findings`,
    });
  }

  return errors;
}

async function validateRejectedRegenerateReviewDocument({
  fitResult,
  outputDirectory,
  outputLayers,
  projectRoot,
  requiredReviewSemanticChecks,
  reviewDocument,
  semanticGate,
}) {
  const errors = [];

  if (reviewDocument.productionCopyAllowed !== false) {
    errors.push({
      code: 'source-pixel-rejected-review-production-copy-must-be-false',
      message: 'rejected-regenerate review productionCopyAllowed must be false',
    });
  }

  if (reviewDocument.fitGateStatus !== fitResult.status) {
    errors.push({
      code: 'source-pixel-rejected-review-fit-gate-mismatch',
      message: `rejected-regenerate review fitGateStatus must match current fit status ${fitResult.status}`,
    });
  }

  if (reviewDocument.semanticGateStatus !== semanticGate.status) {
    errors.push({
      code: 'source-pixel-rejected-review-semantic-gate-mismatch',
      message: `rejected-regenerate review semanticGateStatus must match current semantic status ${semanticGate.status}`,
    });
  }

  const checkedPoses = Array.isArray(reviewDocument.checkedPoses) ? reviewDocument.checkedPoses : [];
  const missingCheckedPoses = Object.keys(outputLayers).filter((pose) => !checkedPoses.includes(pose));
  if (missingCheckedPoses.length > 0) {
    errors.push({
      code: 'source-pixel-rejected-review-poses-incomplete',
      message: `rejected-regenerate review checkedPoses missing: ${missingCheckedPoses.join(',')}`,
    });
  }

  errors.push(...await validateReviewContactSheet({
    outputDirectory,
    projectRoot,
    reviewedContactSheetPath: reviewDocument.reviewedContactSheetPath,
  }));
  errors.push(...validateRejectedReviewSemanticChecks({
    requiredReviewSemanticChecks,
    semanticChecks: reviewDocument.semanticChecks,
  }));

  if (!Array.isArray(reviewDocument.blockingFindings)) {
    errors.push({
      code: 'source-pixel-rejected-review-blocking-findings-invalid',
      message: 'rejected-regenerate review blockingFindings must be an array',
    });
  } else if (reviewDocument.blockingFindings.length === 0) {
    errors.push({
      code: 'source-pixel-rejected-review-blocking-findings-missing',
      message: 'rejected-regenerate review must include at least one blocking finding',
    });
  }

  return errors;
}

async function validateSourceVisibleFragmentReviewDocument({
  outputDirectory,
  outputLayers,
  projectRoot,
  reviewDocument,
  requiredReviewSemanticChecks,
  semanticGate,
  sourcePixelDeletionGate,
  sourceVisibleFragmentGate,
}) {
  const errors = [];

  if (reviewDocument.productionCopyAllowed !== false) {
    errors.push({
      code: 'source-visible-fragment-review-production-copy-not-allowed',
      message: 'source-visible-fragment review productionCopyAllowed must be false',
    });
  }

  if (reviewDocument.sourceVisibleFragmentAllowed !== true) {
    errors.push({
      code: 'source-visible-fragment-review-not-allowed',
      message: 'source-visible-fragment review sourceVisibleFragmentAllowed must be true',
    });
  }

  if (
    reviewDocument.sourceVisibleFragmentGateStatus !== sourceVisibleFragmentGate.status ||
    reviewDocument.sourceVisibleFragmentGateStatus !== 'pass'
  ) {
    errors.push({
      code: 'source-visible-fragment-review-gate-mismatch',
      message: `review sourceVisibleFragmentGateStatus must be pass and match current fragment gate ${sourceVisibleFragmentGate.status}`,
    });
  }

  if (reviewDocument.semanticGateStatus !== semanticGate.status || reviewDocument.semanticGateStatus !== 'pass') {
    errors.push({
      code: 'source-visible-fragment-review-semantic-gate-mismatch',
      message: `review semanticGateStatus must be pass and match current semantic status ${semanticGate.status}`,
    });
  }

  if (reviewDocument.sourcePixelDeletionGateStatus !== sourcePixelDeletionGate.status || reviewDocument.sourcePixelDeletionGateStatus !== 'pass') {
    errors.push({
      code: 'source-visible-fragment-review-deletion-gate-mismatch',
      message: `review sourcePixelDeletionGateStatus must be pass and match current source-pixel deletion status ${sourcePixelDeletionGate.status}`,
    });
  }

  const checkedPoses = Array.isArray(reviewDocument.checkedPoses) ? reviewDocument.checkedPoses : [];
  const missingCheckedPoses = Object.keys(outputLayers).filter((pose) => !checkedPoses.includes(pose));
  if (missingCheckedPoses.length > 0) {
    errors.push({
      code: 'source-visible-fragment-review-poses-incomplete',
      message: `review checkedPoses missing: ${missingCheckedPoses.join(',')}`,
    });
  }

  errors.push(...await validateReviewContactSheet({
    outputDirectory,
    projectRoot,
    reviewedContactSheetPath: reviewDocument.reviewedContactSheetPath,
  }));
  errors.push(...validateReviewSemanticChecks({
    requiredReviewSemanticChecks,
    semanticChecks: reviewDocument.semanticChecks,
  }));

  if (!Array.isArray(reviewDocument.blockingFindings)) {
    errors.push({
      code: 'source-visible-fragment-review-blocking-findings-invalid',
      message: 'review blockingFindings must be an array',
    });
  } else if (reviewDocument.blockingFindings.length > 0) {
    errors.push({
      code: 'source-visible-fragment-review-blocking-findings-present',
      message: `review has ${reviewDocument.blockingFindings.length} blocking findings`,
    });
  }

  return errors;
}

function createSourceVisibleFragmentGateResult({
  fitResult,
  recipe,
  slot,
}) {
  const optionalAnchors = resolveSourceVisibleFragmentOptionalAnchors({
    recipe,
    slot,
  });
  const toleratedFitErrors = [];
  const blockingFitErrors = [];

  for (const fitError of fitResult.errors ?? []) {
    if (isOptionalSourceVisibleFragmentFitError({
      fitError,
      optionalAnchors,
    })) {
      toleratedFitErrors.push({
        code: fitError.code,
        anchorName: readFitErrorAnchorName(fitError),
        message: fitError.message,
      });
    } else {
      blockingFitErrors.push(fitError);
    }
  }

  return {
    status: blockingFitErrors.length === 0 ? 'pass' : 'fail',
    fitGateStatus: fitResult.status,
    optionalAnchors,
    toleratedFitErrors,
    blockingFitErrors,
    warnings: toleratedFitErrors.map((fitError) => ({
      code: 'source-visible-fragment-anchor-transparent',
      anchorName: fitError.anchorName,
      message: `${fitError.anchorName} is transparent because source-visible extraction must not invent hidden garment pixels`,
    })),
  };
}

function createSourcePixelAnchorCoverageGateResult({
  extractionReports,
  fitResult,
  outputLayers,
  recipe,
}) {
  const errors = [];

  for (const [pose, poseFitResult] of Object.entries(fitResult.poses ?? {})) {
    for (const fitError of poseFitResult.errors ?? []) {
      if (fitError.code !== MISSING_REQUIRED_ANCHOR_COVERAGE_CODE) {
        continue;
      }

      const anchorName = readFitErrorAnchorName(fitError);
      errors.push({
        code: 'source-pixel-source-anchor-missing',
        pose,
        slot: recipe.slot,
        itemId: recipe.itemId,
        anchorName,
        anchorGroup: Array.isArray(fitError.anchorGroup) ? fitError.anchorGroup : null,
        outputLayerPath: outputLayers[pose] ?? null,
        extractionReportPath: extractionReports[pose] ?? null,
        sourcePath: expandPosePattern(recipe.sourcePattern, pose),
        sourcePattern: recipe.sourcePattern,
        message: `${pose} ${recipe.slot} source-pixel extraction has no source-derived pixels near ${anchorName ?? 'required anchor'}`,
      });
    }
  }

  return {
    status: errors.length === 0 ? 'pass' : 'fail',
    fitGateStatus: fitResult.status,
    missingAnchorCount: errors.length,
    errors,
  };
}

function resolveSourceVisibleFragmentOptionalAnchors({
  recipe,
  slot,
}) {
  const rawOptionalAnchors = recipe.sourceVisibleFragmentOptionalAnchors;

  if (rawOptionalAnchors === undefined) {
    return [];
  }

  if (Array.isArray(rawOptionalAnchors) || typeof rawOptionalAnchors === 'string') {
    return normalizeOptionalStringList(rawOptionalAnchors, 'recipe.sourceVisibleFragmentOptionalAnchors');
  }

  if (isPlainObject(rawOptionalAnchors)) {
    return normalizeOptionalStringList(
      rawOptionalAnchors[slot],
      `recipe.sourceVisibleFragmentOptionalAnchors.${slot}`,
    );
  }

  throw new Error('recipe.sourceVisibleFragmentOptionalAnchors must be a string, string array, or slot map when provided');
}

function isOptionalSourceVisibleFragmentFitError({
  fitError,
  optionalAnchors,
}) {
  if (fitError.code !== MISSING_REQUIRED_ANCHOR_COVERAGE_CODE) {
    return false;
  }

  const anchorName = readFitErrorAnchorName(fitError);
  return typeof anchorName === 'string' && optionalAnchors.includes(anchorName);
}

function readFitErrorAnchorName(fitError) {
  if (typeof fitError.anchorName === 'string' && fitError.anchorName.length > 0) {
    return fitError.anchorName;
  }

  const anchorMatch = /near ([A-Za-z0-9_-]+)$/u.exec(fitError.message ?? '');
  return anchorMatch?.[1] ?? null;
}

async function validateReviewContactSheet({
  outputDirectory,
  projectRoot,
  reviewedContactSheetPath,
}) {
  if (typeof reviewedContactSheetPath !== 'string' || reviewedContactSheetPath.length === 0) {
    return [
      {
        code: 'source-pixel-review-contact-sheet-missing',
        message: 'reviewedContactSheetPath is required',
      },
    ];
  }

  const resolvedContactSheetPath = resolveProjectPath({
    projectRoot,
    inputPath: reviewedContactSheetPath,
    fieldName: 'reviewedContactSheetPath',
  });

  if (!isPathInsideDirectory(resolvedContactSheetPath, outputDirectory)) {
    return [
      {
        code: 'source-pixel-review-contact-sheet-outside-batch',
        message: 'reviewedContactSheetPath must stay inside the source-pixel batch output directory',
      },
    ];
  }

  if (path.extname(resolvedContactSheetPath).toLowerCase() !== '.png') {
    return [
      {
        code: 'source-pixel-review-contact-sheet-not-png',
        message: 'reviewedContactSheetPath must point at a PNG file',
      },
    ];
  }

  if (!(await fileExists(resolvedContactSheetPath))) {
    return [
      {
        code: 'source-pixel-review-contact-sheet-file-missing',
        message: 'reviewedContactSheetPath must point at an existing PNG file',
      },
    ];
  }

  return [];
}

async function fileExists(filePath) {
  try {
    await readFile(filePath);
    return true;
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return false;
    }

    throw error;
  }
}

function resolveRequiredReviewSemanticChecks(recipe) {
  if (recipe.requiredReviewSemanticChecks !== undefined) {
    const requiredReviewSemanticChecks = normalizeOptionalStringList(
      recipe.requiredReviewSemanticChecks,
      'recipe.requiredReviewSemanticChecks',
    );

    if (requiredReviewSemanticChecks.length === 0) {
      throw new Error('recipe.requiredReviewSemanticChecks must contain at least one semantic check when provided');
    }

    return requiredReviewSemanticChecks;
  }

  return SLOT_REVIEW_SEMANTIC_CHECKS[recipe.slot] ?? DEFAULT_REVIEW_SEMANTIC_CHECKS;
}

function validateReviewSemanticChecks({
  requiredReviewSemanticChecks,
  semanticChecks,
}) {
  if (!isPlainObject(semanticChecks)) {
    return [
      {
        code: 'source-pixel-review-semantic-checks-missing',
        message: 'review semanticChecks object is required',
      },
    ];
  }

  return requiredReviewSemanticChecks
    .filter((semanticCheckName) => semanticChecks[semanticCheckName] !== 'pass')
    .map((semanticCheckName) => ({
      code: 'source-pixel-review-semantic-check-not-pass',
      message: `review semanticChecks.${semanticCheckName} must be pass`,
    }));
}

function validateRejectedReviewSemanticChecks({
  requiredReviewSemanticChecks,
  semanticChecks,
}) {
  if (!isPlainObject(semanticChecks)) {
    return [
      {
        code: 'source-pixel-rejected-review-semantic-checks-missing',
        message: 'rejected-regenerate review semanticChecks object is required',
      },
    ];
  }

  return requiredReviewSemanticChecks
    .filter((semanticCheckName) => typeof semanticChecks[semanticCheckName] !== 'string')
    .map((semanticCheckName) => ({
      code: 'source-pixel-rejected-review-semantic-check-missing',
      message: `rejected-regenerate review semanticChecks.${semanticCheckName} must be recorded`,
    }));
}

async function createSemanticGateResult({
  outputLayers,
  projectRoot,
  recipe,
  slot,
}) {
  const errors = [];
  const poseResults = {};
  const allowedSkinLikeRegions = resolveSemanticAllowedSkinLikeRegions({
    recipe,
    slot,
  });
  const forbiddenColorRegions = resolveSemanticForbiddenColorRegions({
    recipe,
    slot,
  });

  for (const [pose, outputLayerPath] of Object.entries(outputLayers)) {
    const resolvedOutputLayerPath = resolveProjectPath({
      projectRoot,
      inputPath: outputLayerPath,
      fieldName: `outputLayer:${pose}`,
    });
    const pngPixels = await readPngRgbaPixels(resolvedOutputLayerPath);
    const skinPixelStats = countSkinColoredPixels({
      allowedSkinLikeRegions,
      pngPixels,
      pose,
    });
    const forbiddenColorRegionResults = countForbiddenColorRegionPixels({
      forbiddenColorRegions,
      pngPixels,
      pose,
    });

    poseResults[pose] = {
      skinPixelCount: skinPixelStats.skinPixelCount,
      allowedSkinLikePixelCount: skinPixelStats.allowedSkinLikePixelCount,
      allowedSkinLikeRegions: skinPixelStats.allowedRegions,
      forbiddenColorRegions: forbiddenColorRegionResults,
    };

    if (slot === 'top' && skinPixelStats.skinPixelCount > 0) {
      errors.push({
        code: 'non-target-skin-pixels-visible',
        pose,
        message: `${pose} top source-pixel extraction contains ${skinPixelStats.skinPixelCount} skin-colored alpha pixels`,
      });
    }

    for (const forbiddenColorRegionResult of forbiddenColorRegionResults) {
      if (forbiddenColorRegionResult.regionMissing) {
        errors.push({
          code: 'semantic-forbidden-region-missing-pose',
          pose,
          message: `${pose} semantic forbidden color region ${forbiddenColorRegionResult.code} has no region for this pose`,
        });
        continue;
      }

      if (forbiddenColorRegionResult.visiblePixelCount > forbiddenColorRegionResult.maxVisiblePixels) {
        errors.push({
          code: forbiddenColorRegionResult.code,
          pose,
          message: `${pose} ${slot} source-pixel extraction contains ${forbiddenColorRegionResult.visiblePixelCount} ${forbiddenColorRegionResult.rgbRangeName} pixels inside ${forbiddenColorRegionResult.code} region`,
        });
      }
    }
  }

  return {
    status: errors.length === 0 ? 'pass' : 'fail',
    errors,
    poses: poseResults,
  };
}

async function createSourcePixelDeletionGateResult({
  outputLayers,
  projectRoot,
  recipe,
}) {
  const errors = [];
  const poseResults = {};
  let visibleOutputPixelCount = 0;
  let matchingPixelCount = 0;
  let mismatchedPixelCount = 0;
  let visibleWhereSourceTransparentPixelCount = 0;
  const semanticErrorCodes = [];

  for (const [pose, outputLayerPath] of Object.entries(outputLayers)) {
    const resolvedOutputLayerPath = resolveProjectPath({
      projectRoot,
      inputPath: outputLayerPath,
      fieldName: `outputLayer:${pose}`,
    });
    const resolvedSourcePath = resolveProjectPath({
      projectRoot,
      inputPath: expandPosePattern(recipe.sourcePattern, pose),
      fieldName: `source:${pose}`,
    });
    const outputPixels = await readPngRgbaPixels(resolvedOutputLayerPath);
    const sourcePixels = await readPngRgbaPixels(resolvedSourcePath);
    const poseResult = compareSourcePixelDeletionForPose({
      outputPixels,
      pose,
      sourcePixels,
    });

    poseResults[pose] = poseResult;
    visibleOutputPixelCount += poseResult.visibleOutputPixelCount;
    matchingPixelCount += poseResult.matchingPixelCount;
    mismatchedPixelCount += poseResult.mismatchedPixelCount;
    visibleWhereSourceTransparentPixelCount += poseResult.visibleWhereSourceTransparentPixelCount;
    for (const semanticErrorCode of poseResult.semanticErrorCodes) {
      pushUniqueString(semanticErrorCodes, semanticErrorCode);
    }
    errors.push(...poseResult.errors);
  }

  return {
    status: errors.length === 0 ? 'pass' : 'fail',
    checkedPoseCount: Object.keys(outputLayers).length,
    visibleOutputPixelCount,
    matchingPixelCount,
    mismatchedPixelCount,
    visibleWhereSourceTransparentPixelCount,
    semanticErrorCodes,
    repaintAllowed: false,
    resizeAllowed: false,
    coordinateShiftAllowed: false,
    poses: poseResults,
    errors,
  };
}

function compareSourcePixelDeletionForPose({
  outputPixels,
  pose,
  sourcePixels,
}) {
  const errors = [];
  const semanticErrorCodes = [];
  const mismatchedPixelSamples = [];
  const visibleWhereSourceTransparentSamples = [];
  let visibleOutputPixelCount = 0;
  let matchingPixelCount = 0;
  let mismatchedPixelCount = 0;
  let visibleWhereSourceTransparentPixelCount = 0;

  if (outputPixels.width !== sourcePixels.width || outputPixels.height !== sourcePixels.height) {
    return {
      status: 'fail',
      width: outputPixels.width,
      height: outputPixels.height,
      sourceWidth: sourcePixels.width,
      sourceHeight: sourcePixels.height,
      visibleOutputPixelCount,
      matchingPixelCount,
      mismatchedPixelCount,
      visibleWhereSourceTransparentPixelCount,
      semanticErrorCodes: [SOURCE_PIXEL_PRESERVATION_FAILED_CODE],
      errors: [
        {
          code: 'source-pixel-canvas-mismatch',
          pose,
          message: `${pose} source-pixel extraction canvas ${outputPixels.width}x${outputPixels.height} must match source ${sourcePixels.width}x${sourcePixels.height}`,
        },
      ],
    };
  }

  for (let rgbaOffset = 0; rgbaOffset < outputPixels.rgba.length; rgbaOffset += RGBA_CHANNEL_COUNT) {
    const outputAlpha = outputPixels.rgba[rgbaOffset + 3] ?? 0;
    if (outputAlpha === 0) {
      continue;
    }

    visibleOutputPixelCount += 1;
    const sourceAlpha = sourcePixels.rgba[rgbaOffset + 3] ?? 0;
    const pixelIndex = rgbaOffset / RGBA_CHANNEL_COUNT;
    const x = pixelIndex % outputPixels.width;
    const y = Math.floor(pixelIndex / outputPixels.width);

    if (sourceAlpha === 0) {
      visibleWhereSourceTransparentPixelCount += 1;
      pushPixelSample(visibleWhereSourceTransparentSamples, {
        x,
        y,
        source: readRgbaAtOffset(sourcePixels.rgba, rgbaOffset),
        output: readRgbaAtOffset(outputPixels.rgba, rgbaOffset),
      });
      continue;
    }

    if (isSameRgbaAtOffset({
      leftRgba: sourcePixels.rgba,
      offset: rgbaOffset,
      rightRgba: outputPixels.rgba,
    })) {
      matchingPixelCount += 1;
      continue;
    }

    mismatchedPixelCount += 1;
    pushPixelSample(mismatchedPixelSamples, {
      x,
      y,
      source: readRgbaAtOffset(sourcePixels.rgba, rgbaOffset),
      output: readRgbaAtOffset(outputPixels.rgba, rgbaOffset),
    });
  }

  if (mismatchedPixelCount > 0) {
    pushUniqueString(semanticErrorCodes, SOURCE_PIXEL_PRESERVATION_FAILED_CODE);
    errors.push({
      code: 'source-pixel-rgba-mismatch',
      pose,
      mismatchedPixelCount,
      samples: mismatchedPixelSamples,
      message: `${pose} output contains ${mismatchedPixelCount} visible pixels whose RGBA does not match the source at the same coordinates`,
    });
  }

  if (visibleWhereSourceTransparentPixelCount > 0) {
    pushUniqueString(semanticErrorCodes, SOURCE_PIXEL_PRESERVATION_FAILED_CODE);
    pushUniqueString(semanticErrorCodes, NON_SOURCE_PIXELS_GENERATED_CODE);
    pushUniqueString(semanticErrorCodes, TRANSPARENT_OPENING_FILLED_CODE);
    errors.push({
      code: 'candidate-visible-where-source-transparent',
      pose,
      visibleWhereSourceTransparentPixelCount,
      samples: visibleWhereSourceTransparentSamples,
      message: `${pose} output contains ${visibleWhereSourceTransparentPixelCount} visible pixels where the source is transparent`,
    });
  }

  return {
    status: errors.length === 0 ? 'pass' : 'fail',
    width: outputPixels.width,
    height: outputPixels.height,
    sourceWidth: sourcePixels.width,
    sourceHeight: sourcePixels.height,
    visibleOutputPixelCount,
    matchingPixelCount,
    mismatchedPixelCount,
    visibleWhereSourceTransparentPixelCount,
    semanticErrorCodes,
    errors,
  };
}

function pushUniqueString(values, value) {
  if (!values.includes(value)) {
    values.push(value);
  }
}

function pushPixelSample(samples, sample) {
  if (samples.length < SOURCE_PIXEL_DELETION_ERROR_SAMPLE_LIMIT) {
    samples.push(sample);
  }
}

function isSameRgbaAtOffset({
  leftRgba,
  offset,
  rightRgba,
}) {
  for (let channelIndex = 0; channelIndex < RGBA_CHANNEL_COUNT; channelIndex += 1) {
    if (leftRgba[offset + channelIndex] !== rightRgba[offset + channelIndex]) {
      return false;
    }
  }

  return true;
}

function readRgbaAtOffset(rgba, offset) {
  return [
    rgba[offset] ?? 0,
    rgba[offset + 1] ?? 0,
    rgba[offset + 2] ?? 0,
    rgba[offset + 3] ?? 0,
  ];
}

function resolveSemanticForbiddenColorRegions({
  recipe,
  slot,
}) {
  const rawForbiddenColorRegions = recipe.semanticForbiddenColorRegions ?? [];

  if (!Array.isArray(rawForbiddenColorRegions)) {
    throw new Error('recipe.semanticForbiddenColorRegions must be an array when provided');
  }

  return rawForbiddenColorRegions
    .map((rawForbiddenColorRegion, regionIndex) =>
      normalizeSemanticForbiddenColorRegion(rawForbiddenColorRegion, regionIndex),
    )
    .filter((forbiddenColorRegion) =>
      forbiddenColorRegion.applicableSlots.length === 0 ||
      forbiddenColorRegion.applicableSlots.includes(slot),
    );
}

function resolveSemanticAllowedSkinLikeRegions({
  recipe,
  slot,
}) {
  const rawAllowedSkinLikeRegions = recipe.semanticAllowedSkinLikeRegions ?? [];

  if (!Array.isArray(rawAllowedSkinLikeRegions)) {
    throw new Error('recipe.semanticAllowedSkinLikeRegions must be an array when provided');
  }

  return rawAllowedSkinLikeRegions
    .map((rawAllowedSkinLikeRegion, regionIndex) =>
      normalizeSemanticAllowedSkinLikeRegion(rawAllowedSkinLikeRegion, regionIndex),
    )
    .filter((allowedSkinLikeRegion) =>
      allowedSkinLikeRegion.applicableSlots.length === 0 ||
      allowedSkinLikeRegion.applicableSlots.includes(slot),
    );
}

function normalizeSemanticAllowedSkinLikeRegion(rawAllowedSkinLikeRegion, regionIndex) {
  const fieldPrefix = `recipe.semanticAllowedSkinLikeRegions[${regionIndex}]`;

  if (!isPlainObject(rawAllowedSkinLikeRegion)) {
    throw new Error(`${fieldPrefix} must be an object`);
  }

  return {
    applicableSlots: normalizeOptionalStringList(
      rawAllowedSkinLikeRegion.applicableSlots ?? rawAllowedSkinLikeRegion.slots,
      `${fieldPrefix}.applicableSlots`,
    ),
    code: readNonEmptyString(rawAllowedSkinLikeRegion.code, `${fieldPrefix}.code`),
    regionsByPose: normalizeSemanticRegionMap(
      rawAllowedSkinLikeRegion.regions ?? rawAllowedSkinLikeRegion.region,
      `${fieldPrefix}.regions`,
    ),
  };
}

function normalizeSemanticForbiddenColorRegion(rawForbiddenColorRegion, regionIndex) {
  const fieldPrefix = `recipe.semanticForbiddenColorRegions[${regionIndex}]`;

  if (!isPlainObject(rawForbiddenColorRegion)) {
    throw new Error(`${fieldPrefix} must be an object`);
  }

  const code = readNonEmptyString(rawForbiddenColorRegion.code, `${fieldPrefix}.code`);
  const applicableSlots = normalizeOptionalStringList(
    rawForbiddenColorRegion.applicableSlots ?? rawForbiddenColorRegion.slots,
    `${fieldPrefix}.applicableSlots`,
  );
  const maxVisiblePixels = readNonNegativeInteger(
    rawForbiddenColorRegion.maxVisiblePixels ?? DEFAULT_SEMANTIC_COLOR_REGION_PIXEL_LIMIT,
    `${fieldPrefix}.maxVisiblePixels`,
  );
  const rgbRange = parseRgbRangeSpec(
    readNonEmptyString(rawForbiddenColorRegion.rgbRange, `${fieldPrefix}.rgbRange`),
    `${fieldPrefix}.rgbRange`,
  );
  const regionsByPose = normalizeSemanticRegionMap(
    rawForbiddenColorRegion.regions ?? rawForbiddenColorRegion.region,
    `${fieldPrefix}.regions`,
  );

  return {
    applicableSlots,
    code,
    maxVisiblePixels,
    regionsByPose,
    rgbRange,
  };
}

function countForbiddenColorRegionPixels({
  forbiddenColorRegions,
  pngPixels,
  pose,
}) {
  return forbiddenColorRegions.map((forbiddenColorRegion) => {
    const boundingBox = forbiddenColorRegion.regionsByPose[pose] ?? forbiddenColorRegion.regionsByPose.default;

    if (!boundingBox) {
      return {
        code: forbiddenColorRegion.code,
        maxVisiblePixels: forbiddenColorRegion.maxVisiblePixels,
        region: null,
        regionMissing: true,
        rgbRangeName: forbiddenColorRegion.rgbRange.name,
        visiblePixelCount: 0,
      };
    }

    let visiblePixelCount = 0;
    const minimumX = Math.max(0, boundingBox.minimumX);
    const minimumY = Math.max(0, boundingBox.minimumY);
    const maximumXExclusive = Math.min(pngPixels.width, boundingBox.maximumXExclusive);
    const maximumYExclusive = Math.min(pngPixels.height, boundingBox.maximumYExclusive);

    for (let y = minimumY; y < maximumYExclusive; y += 1) {
      for (let x = minimumX; x < maximumXExclusive; x += 1) {
        const pixelOffset = (y * pngPixels.width + x) * RGBA_CHANNEL_COUNT;
        const alpha = pngPixels.rgba[pixelOffset + 3] ?? 0;

        if (alpha <= 0) {
          continue;
        }

        if (isPixelInsideRgbRange({
          blue: pngPixels.rgba[pixelOffset + 2] ?? 0,
          green: pngPixels.rgba[pixelOffset + 1] ?? 0,
          red: pngPixels.rgba[pixelOffset] ?? 0,
          rgbRange: forbiddenColorRegion.rgbRange,
        })) {
          visiblePixelCount += 1;
        }
      }
    }

    return {
      code: forbiddenColorRegion.code,
      maxVisiblePixels: forbiddenColorRegion.maxVisiblePixels,
      region: {
        minimumX: boundingBox.minimumX,
        minimumY: boundingBox.minimumY,
        maximumXExclusive: boundingBox.maximumXExclusive,
        maximumYExclusive: boundingBox.maximumYExclusive,
      },
      regionMissing: false,
      rgbRangeName: forbiddenColorRegion.rgbRange.name,
      visiblePixelCount,
    };
  });
}

function countSkinColoredPixels({
  allowedSkinLikeRegions,
  pngPixels,
  pose,
}) {
  let skinPixelCount = 0;
  let allowedSkinLikePixelCount = 0;
  const allowedRegions = resolvePoseAllowedSkinLikeRegions({
    allowedSkinLikeRegions,
    pose,
  });

  for (let y = 0; y < pngPixels.height; y += 1) {
    for (let x = 0; x < pngPixels.width; x += 1) {
      const pixelOffset = (y * pngPixels.width + x) * RGBA_CHANNEL_COUNT;
      const alpha = pngPixels.rgba[pixelOffset + 3] ?? 0;

      if (alpha <= 0) {
        continue;
      }

      if (isSkinColoredPixel({
        red: pngPixels.rgba[pixelOffset] ?? 0,
        green: pngPixels.rgba[pixelOffset + 1] ?? 0,
        blue: pngPixels.rgba[pixelOffset + 2] ?? 0,
      })) {
        if (isPointInsideAnyBoundingBox({ boundingBoxes: allowedRegions, x, y })) {
          allowedSkinLikePixelCount += 1;
          continue;
        }

        skinPixelCount += 1;
      }
    }
  }

  return {
    allowedRegions,
    allowedSkinLikePixelCount,
    skinPixelCount,
  };
}

function resolvePoseAllowedSkinLikeRegions({
  allowedSkinLikeRegions,
  pose,
}) {
  return allowedSkinLikeRegions
    .map((allowedSkinLikeRegion) => allowedSkinLikeRegion.regionsByPose[pose] ?? allowedSkinLikeRegion.regionsByPose.default)
    .filter((boundingBox) => boundingBox !== undefined);
}

function isPointInsideAnyBoundingBox({
  boundingBoxes,
  x,
  y,
}) {
  return boundingBoxes.some((boundingBox) =>
    x >= boundingBox.minimumX &&
    x < boundingBox.maximumXExclusive &&
    y >= boundingBox.minimumY &&
    y < boundingBox.maximumYExclusive,
  );
}

function isSkinColoredPixel({ red, green, blue }) {
  return (
    red >= SKIN_RED_MINIMUM &&
    green >= SKIN_GREEN_MINIMUM &&
    green <= SKIN_GREEN_MAXIMUM &&
    blue >= SKIN_BLUE_MINIMUM &&
    blue <= SKIN_BLUE_MAXIMUM &&
    red >= green &&
    green >= blue &&
    red - blue >= SKIN_RED_BLUE_MINIMUM_DIFFERENCE
  );
}

function isPixelInsideRgbRange({
  blue,
  green,
  red,
  rgbRange,
}) {
  return (
    rgbRange.redMinimum <= red &&
    red <= rgbRange.redMaximum &&
    rgbRange.greenMinimum <= green &&
    green <= rgbRange.greenMaximum &&
    rgbRange.blueMinimum <= blue &&
    blue <= rgbRange.blueMaximum
  );
}

async function runExtractor({
  extractorPath,
  outputLayerPath,
  pose,
  projectRoot,
  pythonCommand,
  recipe,
  reportPath,
  sourcePath,
}) {
  const extractorArguments = [
    extractorPath,
    '--project-root',
    projectRoot,
    '--source',
    sourcePath,
    '--out',
    outputLayerPath,
    '--allowed-bbox',
    resolvePoseValue({
      recipe,
      pose,
      fieldName: 'allowedBBoxes',
      required: true,
    }),
    '--slot',
    recipe.slot,
    '--item',
    recipe.itemId,
    '--pose',
    pose,
    '--report-path',
    reportPath,
  ];
  const guideAlphaMaskPattern = resolvePoseValue({
    recipe,
    pose,
    fieldName: 'guideAlphaMaskPattern',
    required: false,
  });

  if (guideAlphaMaskPattern) {
    const guideAlphaMaskPath = resolveProjectPath({
      projectRoot,
      inputPath: expandPosePattern(guideAlphaMaskPattern, pose),
      fieldName: `guideAlphaMask:${pose}`,
    });
    extractorArguments.push('--guide-alpha-mask', guideAlphaMaskPath);
  }

  if (recipe.guideAlphaThreshold !== undefined) {
    extractorArguments.push(
      '--guide-alpha-threshold',
      String(readNonNegativeInteger(recipe.guideAlphaThreshold, 'recipe.guideAlphaThreshold')),
    );
  }

  if (recipe.profile) {
    extractorArguments.push('--profile', recipe.profile);
  }

  const minimumConnectedComponentAlphaPixels = readNonNegativeInteger(
    recipe.minimumConnectedComponentAlphaPixels ?? DEFAULT_MINIMUM_CONNECTED_COMPONENT_ALPHA_PIXELS,
    'recipe.minimumConnectedComponentAlphaPixels',
  );
  if (minimumConnectedComponentAlphaPixels > DEFAULT_MINIMUM_CONNECTED_COMPONENT_ALPHA_PIXELS) {
    extractorArguments.push(
      '--min-connected-component-alpha-pixels',
      String(minimumConnectedComponentAlphaPixels),
    );
  }

  appendRepeatedArguments({
    args: extractorArguments,
    flag: '--include-bbox',
    values: resolvePoseValues({ recipe, pose, fieldName: 'includeBBoxes' }),
  });
  appendRepeatedArguments({
    args: extractorArguments,
    flag: '--exclude-bbox',
    values: resolvePoseValues({ recipe, pose, fieldName: 'excludeBBoxes' }),
  });
  appendRepeatedArguments({
    args: extractorArguments,
    flag: '--include-polygon',
    values: resolvePoseValues({ recipe, pose, fieldName: 'includePolygons' }),
  });
  appendRepeatedArguments({
    args: extractorArguments,
    flag: '--exclude-polygon',
    values: resolvePoseValues({ recipe, pose, fieldName: 'excludePolygons' }),
  });
  appendRepeatedArguments({
    args: extractorArguments,
    flag: '--keep-connected-bbox',
    values: resolvePoseValues({ recipe, pose, fieldName: 'keepConnectedBBoxes' }),
  });
  appendRepeatedArguments({
    args: extractorArguments,
    flag: '--include-rgb-range',
    values: resolvePoseValues({ recipe, pose, fieldName: 'includeRgbRanges' }),
  });
  appendRepeatedArguments({
    args: extractorArguments,
    flag: '--include-rgb-range-bbox',
    values: resolvePoseValues({ recipe, pose, fieldName: 'includeRgbRangeBBoxes' }),
  });
  appendRepeatedArguments({
    args: extractorArguments,
    flag: '--exclude-rgb-range',
    values: resolvePoseValues({ recipe, pose, fieldName: 'excludeRgbRanges' }),
  });
  appendRepeatedArguments({
    args: extractorArguments,
    flag: '--exclude-rgb-range-bbox',
    values: resolvePoseValues({ recipe, pose, fieldName: 'excludeRgbRangeBBoxes' }),
  });

  await execFileAsync(pythonCommand, extractorArguments, {
    cwd: projectRoot,
    maxBuffer: 1024 * 1024 * 8,
  });
}

function appendRepeatedArguments({ args, flag, values }) {
  for (const value of values) {
    args.push(flag, value);
  }
}

function resolvePoseValue({
  recipe,
  pose,
  fieldName,
  required,
}) {
  const values = resolvePoseValues({
    recipe,
    pose,
    fieldName,
  });

  if (values.length === 0) {
    if (required) {
      throw new Error(`${fieldName}.${pose} is required`);
    }

    return null;
  }

  return values[0];
}

function resolvePoseValues({
  recipe,
  pose,
  fieldName,
}) {
  const value = recipe[fieldName];

  if (Array.isArray(value)) {
    return normalizeStringList(value, fieldName);
  }

  if (typeof value === 'string') {
    return [value];
  }

  if (isPlainObject(value)) {
    const poseValue = value[pose];

    if (Array.isArray(poseValue)) {
      return normalizeStringList(poseValue, `${fieldName}.${pose}`);
    }

    if (typeof poseValue === 'string') {
      return [poseValue];
    }
  }

  return [];
}

function validateRecipe(recipe) {
  if (!isPlainObject(recipe)) {
    throw new Error('recipe must be a JSON object');
  }

  for (const fieldName of ['batchId', 'slot', 'itemId', 'sourcePattern', 'outputDirectory']) {
    if (typeof recipe[fieldName] !== 'string' || recipe[fieldName].length === 0) {
      throw new Error(`recipe.${fieldName} must be a non-empty string`);
    }
  }

  const poses = recipe.poses ?? REQUIRED_POSES;
  if (!Array.isArray(poses) || poses.length === 0) {
    throw new Error('recipe.poses must be a non-empty array');
  }

  for (const pose of poses) {
    if (!REQUIRED_POSES.includes(pose)) {
      throw new Error(`unsupported pose: ${pose}`);
    }
  }

  if (resolvePoseValues({ recipe, pose: poses[0], fieldName: 'allowedBBoxes' }).length === 0) {
    throw new Error('recipe.allowedBBoxes must provide an allowed bbox for each pose');
  }
}

function normalizeStringList(values, fieldName) {
  return values.map((value) => {
    if (typeof value !== 'string' || value.length === 0) {
      throw new Error(`${fieldName} must contain non-empty strings`);
    }

    return value;
  });
}

function normalizeOptionalStringList(value, fieldName) {
  if (value === undefined) {
    return [];
  }

  if (typeof value === 'string') {
    return [value];
  }

  if (Array.isArray(value)) {
    return normalizeStringList(value, fieldName);
  }

  throw new Error(`${fieldName} must be a string or string array when provided`);
}

function normalizeSemanticRegionMap(value, fieldName) {
  if (typeof value === 'string') {
    return {
      default: parseBoundingBoxSpec(value, fieldName),
    };
  }

  if (!isPlainObject(value)) {
    throw new Error(`${fieldName} must be a bbox string or pose-to-bbox object`);
  }

  return Object.fromEntries(
    Object.entries(value).map(([pose, rawBoundingBox]) => [
      pose,
      parseBoundingBoxSpec(rawBoundingBox, `${fieldName}.${pose}`),
    ]),
  );
}

function parseRgbRangeSpec(rawRgbRange, fieldName) {
  const [name, rawValues] = splitNamedSpec(rawRgbRange, fieldName, 'name:rMin,rMax,gMin,gMax,bMin,bMax');
  const values = parseIntegerList({
    expectedLength: RGB_RANGE_VALUE_COUNT,
    fieldName,
    rawValue: rawValues,
  });

  for (const value of values) {
    if (value < MINIMUM_COLOR_CHANNEL_VALUE || value > MAXIMUM_COLOR_CHANNEL_VALUE) {
      throw new Error(`${fieldName} values must be between 0 and 255`);
    }
  }

  const [
    redMinimum,
    redMaximum,
    greenMinimum,
    greenMaximum,
    blueMinimum,
    blueMaximum,
  ] = values;

  if (redMinimum > redMaximum || greenMinimum > greenMaximum || blueMinimum > blueMaximum) {
    throw new Error(`${fieldName} minimum values must not exceed maximum values`);
  }

  return {
    blueMaximum,
    blueMinimum,
    greenMaximum,
    greenMinimum,
    name,
    redMaximum,
    redMinimum,
  };
}

function parseBoundingBoxSpec(rawBoundingBox, fieldName) {
  if (typeof rawBoundingBox !== 'string' || rawBoundingBox.length === 0) {
    throw new Error(`${fieldName} must be a non-empty bbox string`);
  }

  const [
    minimumX,
    minimumY,
    maximumXExclusive,
    maximumYExclusive,
  ] = parseIntegerList({
    expectedLength: BOUNDING_BOX_VALUE_COUNT,
    fieldName,
    rawValue: rawBoundingBox,
  });

  if (
    minimumX < 0 ||
    minimumY < 0 ||
    maximumXExclusive <= minimumX ||
    maximumYExclusive <= minimumY
  ) {
    throw new Error(`${fieldName} must be positive and non-empty`);
  }

  return {
    maximumXExclusive,
    maximumYExclusive,
    minimumX,
    minimumY,
  };
}

function splitNamedSpec(rawSpec, fieldName, expectedFormat) {
  const specNameSeparatorIndex = rawSpec.indexOf(':');

  if (specNameSeparatorIndex <= 0 || specNameSeparatorIndex === rawSpec.length - 1) {
    throw new Error(`${fieldName} must use ${expectedFormat}`);
  }

  return [
    rawSpec.slice(0, specNameSeparatorIndex),
    rawSpec.slice(specNameSeparatorIndex + 1),
  ];
}

function parseIntegerList({
  expectedLength,
  fieldName,
  rawValue,
}) {
  const values = rawValue.split(',').map((value) => Number.parseInt(value, 10));

  if (values.length !== expectedLength || values.some((value) => !Number.isInteger(value))) {
    throw new Error(`${fieldName} must include exactly ${expectedLength} integer values`);
  }

  return values;
}

function readNonEmptyString(value, fieldName) {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`${fieldName} must be a non-empty string`);
  }

  return value;
}

function readNonNegativeInteger(value, fieldName) {
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${fieldName} must be a non-negative integer`);
  }

  return value;
}

function expandPosePattern(pattern, pose) {
  return pattern.replaceAll('{pose}', pose);
}

function resolveProjectPath({
  projectRoot,
  inputPath,
  fieldName,
}) {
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

function normalizeProjectRelativePath(projectRoot, filePath) {
  return path.relative(projectRoot, filePath).split(path.sep).join('/');
}

function isPathInsideDirectory(filePath, directoryPath) {
  const relativePath = path.relative(directoryPath, filePath);

  return relativePath === '' || (!relativePath.startsWith('..') && !path.isAbsolute(relativePath));
}

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseCliOptions(args) {
  const cliOptions = {};

  for (let index = 0; index < args.length; index += 1) {
    const argumentName = args[index];
    const argumentValue = args[index + 1];

    if (typeof argumentValue !== 'string' || argumentValue.length === 0 || argumentValue.startsWith('--')) {
      throw new Error(`${argumentName} requires a value`);
    }

    if (argumentName === '--recipe') {
      cliOptions.recipePath = argumentValue;
    } else if (argumentName === '--project-root') {
      cliOptions.projectRoot = argumentValue;
    } else if (argumentName === '--python') {
      cliOptions.pythonCommand = argumentValue;
    } else {
      throw new Error(`unknown argument: ${argumentName}`);
    }

    index += 1;
  }

  if (!cliOptions.recipePath) {
    throw new Error('--recipe is required');
  }

  return cliOptions;
}

async function runCli() {
  const summary = await runCompanionSourcePixelExtractionBatch(parseCliOptions(process.argv.slice(2)));

  console.log(JSON.stringify({
    batchId: summary.batchId,
    slot: summary.slot,
    itemId: summary.itemId,
    status: summary.status,
    poseCount: summary.poseCount,
    productionCopyAllowed: summary.productionCopyAllowed,
    summaryPath: `${summary.outputDirectory}/${BATCH_FILE_NAME}`,
  }, null, 2));
  process.exitCode = SUCCESSFUL_BATCH_STATUSES.has(summary.status)
    ? SUCCESS_EXIT_CODE
    : FAILURE_EXIT_CODE;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runCli().catch((error) => {
    assert(error instanceof Error);
    console.error(error.stack ?? error.message);
    process.exitCode = FAILURE_EXIT_CODE;
  });
}
