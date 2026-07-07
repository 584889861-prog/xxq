import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..', '..');
const DEFAULT_EVIDENCE_RELATIVE_PATH = path.join(
  'docs',
  'superpowers',
  'audits',
  'companion-dressup-visual-review-evidence.json',
);
const PHOTOSHOP_WORKBENCH_RELATIVE_PATH = path.join(
  'docs',
  'superpowers',
  'audits',
  'photoshop-fit-workbench',
);
const PHOTOSHOP_SOURCE_PIXEL_WORKBENCH_RELATIVE_PATH = path.join(
  'docs',
  'superpowers',
  'audits',
  'photoshop-source-pixel-workbench',
);
const PUBLIC_ROOT_RELATIVE_PATH = path.join('apps', 'web', 'public');
const REQUIRED_POSES = ['idle', 'correct', 'cheer', 'thinking'];
const PASS_STATUS = 'pass';
const FAIL_STATUS = 'fail';
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;

export async function validateCompanionPhotoshopComparisonGate({
  evidencePath,
  projectRoot = PROJECT_ROOT,
} = {}) {
  const resolvedProjectRoot = path.resolve(projectRoot);
  const resolvedEvidencePath = resolveProjectPath({
    projectRoot: resolvedProjectRoot,
    inputPath: evidencePath ?? DEFAULT_EVIDENCE_RELATIVE_PATH,
  });
  const evidence = await readJsonFile(resolvedEvidencePath);

  return validateCompanionPhotoshopComparisonGateEvidence({
    evidence,
    projectRoot: resolvedProjectRoot,
  });
}

export async function validateCompanionPhotoshopComparisonGateEvidence({
  evidence,
  projectRoot = PROJECT_ROOT,
}) {
  const resolvedProjectRoot = path.resolve(projectRoot);
  const photoshopWorkbenchRoot = path.join(resolvedProjectRoot, PHOTOSHOP_WORKBENCH_RELATIVE_PATH);
  const photoshopSourcePixelWorkbenchRoot = path.join(
    resolvedProjectRoot,
    PHOTOSHOP_SOURCE_PIXEL_WORKBENCH_RELATIVE_PATH,
  );
  const publicRoot = path.join(resolvedProjectRoot, PUBLIC_ROOT_RELATIVE_PATH);
  const evidenceItems = Array.isArray(evidence?.items) ? evidence.items : [];
  const violations = [];
  let checkedPassItemCount = 0;

  for (const evidenceItem of evidenceItems) {
    const itemId = normalizeItemId(evidenceItem);
    const photoshopDecisionPathResult = validateOptionalWorkbenchPath({
      itemId,
      pathValue: evidenceItem?.photoshopDecisionPath,
      code: 'photoshop-decision-path-outside-workbench',
      projectRoot: resolvedProjectRoot,
      photoshopWorkbenchRoot,
      publicRoot,
      violations,
    });
    const photoshopSourcePixelValidationPathResult = validateOptionalSourcePixelWorkbenchPath({
      itemId,
      pathValue: evidenceItem?.photoshopSourcePixelValidationPath,
      code: 'photoshop-source-pixel-validation-path-outside-workbench',
      projectRoot: resolvedProjectRoot,
      photoshopSourcePixelWorkbenchRoot,
      violations,
    });

    validateOptionalWorkbenchPath({
      itemId,
      pathValue: evidenceItem?.photoshopFitAfterPath,
      code: 'photoshop-fit-after-path-outside-workbench',
      projectRoot: resolvedProjectRoot,
      photoshopWorkbenchRoot,
      publicRoot,
      violations,
    });

    validateProcessedLayerDirectory({
      itemId,
      pathValue: evidenceItem?.photoshopProcessedLayerDirectory ?? evidenceItem?.processedLayerDirectory,
      projectRoot: resolvedProjectRoot,
      photoshopWorkbenchRoot,
      publicRoot,
      violations,
    });

    if (evidenceItem?.finalDecision !== PASS_STATUS) {
      continue;
    }

    checkedPassItemCount += 1;

    if (!isNonEmptyString(evidenceItem.photoshopDecisionPath)) {
      if (isNonEmptyString(evidenceItem.photoshopSourcePixelValidationPath)) {
        if (!photoshopSourcePixelValidationPathResult.isInsideWorkbench) {
          continue;
        }

        let photoshopSourcePixelValidation;
        try {
          photoshopSourcePixelValidation = await readJsonFile(photoshopSourcePixelValidationPathResult.resolvedPath);
        } catch {
          violations.push({
            itemId,
            code: 'photoshop-source-pixel-validation-read-failed',
            path: normalizeReportedPath(evidenceItem.photoshopSourcePixelValidationPath),
          });
          continue;
        }

        validatePassPhotoshopSourcePixelValidation({
          itemId,
          validationPath: evidenceItem.photoshopSourcePixelValidationPath,
          photoshopSourcePixelValidation,
          violations,
        });
        continue;
      }

      violations.push({
        itemId,
        code: 'photoshop-decision-path-missing',
      });
      continue;
    }

    if (!photoshopDecisionPathResult.isInsideWorkbench) {
      continue;
    }

    let photoshopDecision;
    try {
      photoshopDecision = await readJsonFile(photoshopDecisionPathResult.resolvedPath);
    } catch {
      violations.push({
        itemId,
        code: 'photoshop-decision-read-failed',
        path: normalizeReportedPath(evidenceItem.photoshopDecisionPath),
      });
      continue;
    }

    await validatePassPhotoshopDecision({
      itemId,
      photoshopDecision,
      decisionPath: evidenceItem.photoshopDecisionPath,
      projectRoot: resolvedProjectRoot,
      photoshopWorkbenchRoot,
      publicRoot,
      violations,
    });
  }

  return {
    status: violations.length === 0 ? PASS_STATUS : FAIL_STATUS,
    checkedPassItemCount,
    violationCount: violations.length,
    violations,
  };
}

async function validatePassPhotoshopDecision({
  itemId,
  photoshopDecision,
  decisionPath,
  projectRoot,
  photoshopWorkbenchRoot,
  publicRoot,
  violations,
}) {
  const normalizedDecisionPath = normalizeReportedPath(decisionPath);

  if (photoshopDecision?.decision !== PASS_STATUS) {
    violations.push({
      itemId,
      code: 'photoshop-decision-not-pass',
      path: normalizedDecisionPath,
    });
  }

  if (photoshopDecision?.fitGateStatus !== PASS_STATUS) {
    violations.push({
      itemId,
      code: 'photoshop-fit-gate-not-pass',
      path: normalizedDecisionPath,
    });
  }

  if (!Array.isArray(photoshopDecision?.blockingFindings) || photoshopDecision.blockingFindings.length > 0) {
    violations.push({
      itemId,
      code: 'photoshop-blocking-findings-present',
      path: normalizedDecisionPath,
    });
  }

  await validateReviewEvidence({
    itemId,
    reviewEvidence: photoshopDecision?.reviewEvidence,
    projectRoot,
    photoshopWorkbenchRoot,
    publicRoot,
    violations,
  });

  validateProcessedLayerDirectory({
    itemId,
    pathValue: photoshopDecision?.processedLayerDirectory,
    projectRoot,
    photoshopWorkbenchRoot,
    publicRoot,
    violations,
  });
}

async function validateReviewEvidence({
  itemId,
  reviewEvidence,
  projectRoot,
  photoshopWorkbenchRoot,
  publicRoot,
  violations,
}) {
  for (const pose of REQUIRED_POSES) {
    const reviewEvidencePath = isPlainObject(reviewEvidence) ? reviewEvidence[pose] : null;

    if (!isNonEmptyString(reviewEvidencePath)) {
      violations.push({
        itemId,
        code: 'review-evidence-pose-missing',
      });
      continue;
    }

    const reviewEvidencePathResult = validateOptionalWorkbenchPath({
      itemId,
      pathValue: reviewEvidencePath,
      code: 'review-evidence-path-outside-workbench',
      projectRoot,
      photoshopWorkbenchRoot,
      publicRoot,
      violations,
    });

    if (!reviewEvidencePathResult.isInsideWorkbench) {
      continue;
    }

    if (path.extname(reviewEvidencePathResult.resolvedPath).toLowerCase() !== '.png') {
      violations.push({
        itemId,
        code: 'review-evidence-path-not-png',
        path: normalizeReportedPath(reviewEvidencePath),
      });
    }

    if (!reviewEvidencePathResult.resolvedPath || !await fileExists(reviewEvidencePathResult.resolvedPath)) {
      violations.push({
        itemId,
        code: 'review-evidence-file-missing',
        path: normalizeReportedPath(reviewEvidencePath),
      });
    }
  }
}

function validatePassPhotoshopSourcePixelValidation({
  itemId,
  photoshopSourcePixelValidation,
  validationPath,
  violations,
}) {
  const normalizedValidationPath = normalizeReportedPath(validationPath);

  if (photoshopSourcePixelValidation?.status !== PASS_STATUS) {
    violations.push({
      itemId,
      code: 'photoshop-source-pixel-validation-not-pass',
      path: normalizedValidationPath,
    });
  }

  if (photoshopSourcePixelValidation?.photoshopResultStatus !== PASS_STATUS) {
    violations.push({
      itemId,
      code: 'photoshop-source-pixel-result-not-pass',
      path: normalizedValidationPath,
    });
  }

  if (photoshopSourcePixelValidation?.taskCount !== REQUIRED_POSES.length) {
    violations.push({
      itemId,
      code: 'photoshop-source-pixel-task-count-mismatch',
      path: normalizedValidationPath,
    });
  }

  if (!Array.isArray(photoshopSourcePixelValidation?.errors) || photoshopSourcePixelValidation.errors.length > 0) {
    violations.push({
      itemId,
      code: 'photoshop-source-pixel-errors-present',
      path: normalizedValidationPath,
    });
  }

  validatePhotoshopSourcePixelPoseReports({
    itemId,
    poseReports: photoshopSourcePixelValidation?.poseReports,
    validationPath: normalizedValidationPath,
    violations,
  });
}

function validatePhotoshopSourcePixelPoseReports({
  itemId,
  poseReports,
  validationPath,
  violations,
}) {
  if (!Array.isArray(poseReports)) {
    violations.push({
      itemId,
      code: 'photoshop-source-pixel-pose-reports-missing',
      path: validationPath,
    });
    return;
  }

  for (const pose of REQUIRED_POSES) {
    const poseReport = poseReports.find((candidatePoseReport) => candidatePoseReport?.pose === pose);

    if (!poseReport) {
      violations.push({
        itemId,
        code: 'photoshop-source-pixel-pose-report-missing',
        path: validationPath,
        pose,
      });
      continue;
    }

    if (poseReport.sourcePixelStatus !== PASS_STATUS) {
      violations.push({
        itemId,
        code: 'photoshop-source-pixel-pose-source-pixel-not-pass',
        path: validationPath,
        pose,
      });
    }

    if (poseReport.visibleLayerMatchStatus !== PASS_STATUS) {
      violations.push({
        itemId,
        code: 'photoshop-source-pixel-pose-visible-layer-not-pass',
        path: validationPath,
        pose,
      });
    }

    if (!Array.isArray(poseReport.sourcePixelErrors) || poseReport.sourcePixelErrors.length > 0) {
      violations.push({
        itemId,
        code: 'photoshop-source-pixel-pose-source-errors-present',
        path: validationPath,
        pose,
      });
    }

    if (!Array.isArray(poseReport.visibleLayerErrors) || poseReport.visibleLayerErrors.length > 0) {
      violations.push({
        itemId,
        code: 'photoshop-source-pixel-pose-visible-errors-present',
        path: validationPath,
        pose,
      });
    }
  }
}

function validateProcessedLayerDirectory({
  itemId,
  pathValue,
  projectRoot,
  photoshopWorkbenchRoot,
  publicRoot,
  violations,
}) {
  if (!isNonEmptyString(pathValue)) {
    return;
  }

  validateOptionalWorkbenchPath({
    itemId,
    pathValue,
    code: 'processed-layer-directory-outside-workbench',
    publicRuntimeCode: 'processed-layer-directory-public-runtime',
    projectRoot,
    photoshopWorkbenchRoot,
    publicRoot,
    violations,
  });
}

function validateOptionalSourcePixelWorkbenchPath({
  itemId,
  pathValue,
  code,
  projectRoot,
  photoshopSourcePixelWorkbenchRoot,
  violations,
}) {
  if (!isNonEmptyString(pathValue)) {
    return {
      isPresent: false,
      isInsideWorkbench: false,
      resolvedPath: null,
    };
  }

  const resolvedPath = resolveCandidatePath({ projectRoot, inputPath: pathValue });
  const normalizedPath = normalizeReportedPath(pathValue);

  if (!isPathInsideDirectory(resolvedPath, photoshopSourcePixelWorkbenchRoot)) {
    violations.push({
      itemId,
      code,
      path: normalizedPath,
    });

    return {
      isPresent: true,
      isInsideWorkbench: false,
      resolvedPath,
    };
  }

  return {
    isPresent: true,
    isInsideWorkbench: true,
    resolvedPath,
  };
}

function validateOptionalWorkbenchPath({
  itemId,
  pathValue,
  code,
  publicRuntimeCode = null,
  projectRoot,
  photoshopWorkbenchRoot,
  publicRoot,
  violations,
}) {
  if (!isNonEmptyString(pathValue)) {
    return {
      isPresent: false,
      isInsideWorkbench: false,
      resolvedPath: null,
    };
  }

  const resolvedPath = resolveCandidatePath({ projectRoot, inputPath: pathValue });
  const normalizedPath = normalizeReportedPath(pathValue);

  if (publicRuntimeCode && isPathInsideDirectory(resolvedPath, publicRoot)) {
    violations.push({
      itemId,
      code: publicRuntimeCode,
      path: normalizedPath,
    });

    return {
      isPresent: true,
      isInsideWorkbench: false,
      resolvedPath,
    };
  }

  if (!isPathInsideDirectory(resolvedPath, photoshopWorkbenchRoot)) {
    violations.push({
      itemId,
      code,
      path: normalizedPath,
    });

    return {
      isPresent: true,
      isInsideWorkbench: false,
      resolvedPath,
    };
  }

  return {
    isPresent: true,
    isInsideWorkbench: true,
    resolvedPath,
  };
}

async function readJsonFile(filePath) {
  return JSON.parse(await readFile(filePath, 'utf8'));
}

function fileExists(filePath) {
  return access(filePath)
    .then(() => true)
    .catch(() => false);
}

function resolveProjectPath({ projectRoot, inputPath }) {
  const resolvedPath = resolveCandidatePath({ projectRoot, inputPath });

  if (!isPathInsideDirectory(resolvedPath, projectRoot)) {
    throw new Error('path resolves outside project root');
  }

  return resolvedPath;
}

function resolveCandidatePath({ projectRoot, inputPath }) {
  return path.isAbsolute(inputPath)
    ? path.resolve(inputPath)
    : path.resolve(projectRoot, inputPath);
}

function normalizeItemId(evidenceItem) {
  const itemId = evidenceItem?.itemId;
  return typeof itemId === 'string' && itemId.length > 0 ? itemId : 'unknown';
}

function normalizeReportedPath(inputPath) {
  return String(inputPath).replaceAll('\\', '/');
}

function isPathInsideDirectory(filePath, directoryPath) {
  return filePath === directoryPath || filePath.startsWith(directoryPath + path.sep);
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function parseCliOptions(args) {
  const cliOptions = {};

  for (let index = 0; index < args.length; index += 1) {
    const argumentName = args[index];
    const argumentValue = args[index + 1];

    if (typeof argumentValue !== 'string' || argumentValue.length === 0 || argumentValue.startsWith('--')) {
      throw new Error(`${argumentName} requires a value`);
    }

    if (argumentName === '--evidence') {
      cliOptions.evidencePath = argumentValue;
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
  const cliOptions = parseCliOptions(process.argv.slice(2));
  const report = await validateCompanionPhotoshopComparisonGate({
    evidencePath: cliOptions.evidencePath,
    projectRoot: cliOptions.projectRoot ?? PROJECT_ROOT,
  });

  console.log(JSON.stringify(report, null, 2));
  process.exitCode = report.status === PASS_STATUS ? SUCCESS_EXIT_CODE : FAILURE_EXIT_CODE;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runCli().catch((error) => {
    assert(error instanceof Error);
    console.error(error.stack ?? error.message);
    process.exitCode = FAILURE_EXIT_CODE;
  });
}
