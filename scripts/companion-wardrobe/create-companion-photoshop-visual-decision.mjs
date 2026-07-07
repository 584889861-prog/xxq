import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..', '..');
const PASS_STATUS = 'pass';
const REJECTED_REGENERATE_STATUS = 'rejected-regenerate';
const PHOTOSHOP_DECISION_FILE_NAME = 'photoshop-visual-decision.json';
const MAX_STRICT_VISUAL_SCALE_PERCENT = 124;
const MAX_STRICT_VISUAL_TRANSLATION_PIXELS = 32;
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;

export function createCompanionPhotoshopVisualDecision({
  result,
  photoshopResultPath,
  projectRoot = PROJECT_ROOT,
  generatedAt = new Date().toISOString(),
  reviewer = 'Codex Photoshop Visual Gate',
  manualBlockingFindings = [],
}) {
  const fitGateStatus = typeof result?.status === 'string' ? result.status : 'missing';
  const strictTransformFindings = createStrictTransformFindings(result?.tasks ?? []);
  const fitGateFindings = fitGateStatus === PASS_STATUS
    ? []
    : [{
        pose: 'all',
        severity: 'P0',
        finding: `fit gate failed before visual review: ${fitGateStatus}`,
      }];
  const blockingFindings = [
    ...fitGateFindings,
    ...strictTransformFindings,
    ...manualBlockingFindings.map(normalizeManualFinding),
  ];
  const decision = blockingFindings.length === 0 ? PASS_STATUS : REJECTED_REGENERATE_STATUS;
  const reviewEvidence = createReviewEvidence({
    projectRoot,
    tasks: result?.tasks ?? [],
  });
  const processedLayerDirectory = resolveProcessedLayerDirectory({
    projectRoot,
    tasks: result?.tasks ?? [],
  });

  return {
    generatedAt,
    itemId: String(result?.itemId ?? ''),
    slot: String(result?.slot ?? ''),
    decision,
    fitGateStatus,
    reviewer,
    photoshopResultPath: normalizeProjectRelativePath({
      projectRoot,
      filePath: photoshopResultPath,
    }),
    fitAfterPath: null,
    processedLayerDirectory: decision === PASS_STATUS ? processedLayerDirectory : null,
    reviewEvidence,
    strictVisualTransformTolerance: {
      maxScalePercent: MAX_STRICT_VISUAL_SCALE_PERCENT,
      maxTranslationPixels: MAX_STRICT_VISUAL_TRANSLATION_PIXELS,
      note: 'Photoshop transform output is review evidence only; clamped or oversized transforms require regenerating native pose-fit wardrobe layers.',
    },
    blockingFindings,
  };
}

function createStrictTransformFindings(tasks) {
  return tasks.flatMap((task) => {
    const findings = [];
    const transform = task.transform ?? {};
    const pose = typeof task.pose === 'string' ? task.pose : 'unknown';
    const scaleXPercent = Number(transform.scaleXPercent);
    const scaleYPercent = Number(transform.scaleYPercent);
    const translateX = Number(transform.translateX);
    const translateY = Number(transform.translateY);

    if (transform.clampedScale === true) {
      findings.push({
        pose,
        severity: 'P1',
        finding: 'photoshop transform uses clamped scale; this is coordinate repair evidence, not a production-fit layer.',
      });
    }

    if (
      Number.isFinite(scaleXPercent)
      && Number.isFinite(scaleYPercent)
      && (
        scaleXPercent > MAX_STRICT_VISUAL_SCALE_PERCENT
        || scaleYPercent > MAX_STRICT_VISUAL_SCALE_PERCENT
      )
    ) {
      findings.push({
        pose,
        severity: 'P1',
        finding: `photoshop transform exceeds strict visual tolerance: scale ${scaleXPercent}% x ${scaleYPercent}%.`,
      });
    }

    if (
      Number.isFinite(translateX)
      && Number.isFinite(translateY)
      && (
        Math.abs(translateX) > MAX_STRICT_VISUAL_TRANSLATION_PIXELS
        || Math.abs(translateY) > MAX_STRICT_VISUAL_TRANSLATION_PIXELS
      )
    ) {
      findings.push({
        pose,
        severity: 'P1',
        finding: `photoshop transform exceeds strict visual tolerance: translate ${translateX}px x ${translateY}px.`,
      });
    }

    return findings;
  });
}

function createReviewEvidence({ projectRoot, tasks }) {
  return Object.fromEntries(
    tasks
      .filter((task) => typeof task.pose === 'string' && typeof task.reviewOutputPath === 'string')
      .map((task) => [
        task.pose,
        normalizeProjectRelativePath({
          projectRoot,
          filePath: task.reviewOutputPath,
        }),
      ]),
  );
}

function resolveProcessedLayerDirectory({ projectRoot, tasks }) {
  const layerDirectories = [
    ...new Set(
      tasks
        .map((task) => typeof task.layerOutputPath === 'string' ? path.dirname(task.layerOutputPath) : null)
        .filter(Boolean),
    ),
  ];

  if (layerDirectories.length !== 1) {
    return null;
  }

  return normalizeProjectRelativePath({
    projectRoot,
    filePath: layerDirectories[0],
  });
}

function normalizeManualFinding(finding) {
  return {
    pose: typeof finding.pose === 'string' && finding.pose.length > 0 ? finding.pose : 'all',
    severity: typeof finding.severity === 'string' && finding.severity.length > 0 ? finding.severity : 'P1',
    finding: String(finding.finding ?? 'photoshop-visual-review-rejected'),
  };
}

function normalizeProjectRelativePath({ projectRoot, filePath }) {
  if (!filePath) {
    return null;
  }

  const resolvedProjectRoot = path.resolve(projectRoot);
  const resolvedFilePath = path.isAbsolute(filePath)
    ? path.resolve(filePath)
    : path.resolve(resolvedProjectRoot, filePath);

  if (!isPathInsideDirectory(resolvedFilePath, resolvedProjectRoot)) {
    return String(filePath).split(path.sep).join('/');
  }

  return path.relative(resolvedProjectRoot, resolvedFilePath).split(path.sep).join('/');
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

function isPathInsideDirectory(filePath, directoryPath) {
  return filePath === directoryPath || filePath.startsWith(directoryPath + path.sep);
}

function parseManualFinding(findingText) {
  const [pose = 'all', severity = 'P1', ...findingParts] = String(findingText).split('|');

  return {
    pose,
    severity,
    finding: findingParts.join('|') || 'photoshop-visual-review-rejected',
  };
}

function parseCliOptions(args) {
  const cliOptions = {
    manualBlockingFindings: [],
  };

  for (let index = 0; index < args.length; index += 1) {
    const argumentName = args[index];
    const argumentValue = args[index + 1];

    if (typeof argumentValue !== 'string' || argumentValue.length === 0 || argumentValue.startsWith('--')) {
      throw new Error(`${argumentName} requires a value`);
    }

    if (argumentName === '--result') {
      cliOptions.resultPath = argumentValue;
    } else if (argumentName === '--out') {
      cliOptions.outputPath = argumentValue;
    } else if (argumentName === '--reviewer') {
      cliOptions.reviewer = argumentValue;
    } else if (argumentName === '--finding') {
      cliOptions.manualBlockingFindings.push(parseManualFinding(argumentValue));
    } else {
      throw new Error(`unknown argument: ${argumentName}`);
    }

    index += 1;
  }

  if (!cliOptions.resultPath) {
    throw new Error('--result is required');
  }

  return cliOptions;
}

async function runCli() {
  const cliOptions = parseCliOptions(process.argv.slice(2));
  const resultPath = resolveProjectInputPath(PROJECT_ROOT, cliOptions.resultPath);
  const result = JSON.parse(await readFile(resultPath, 'utf8'));
  const outputPath = resolveProjectInputPath(
    PROJECT_ROOT,
    cliOptions.outputPath ?? path.join(path.dirname(resultPath), PHOTOSHOP_DECISION_FILE_NAME),
  );
  const decision = createCompanionPhotoshopVisualDecision({
    result,
    photoshopResultPath: resultPath,
    reviewer: cliOptions.reviewer,
    manualBlockingFindings: cliOptions.manualBlockingFindings,
  });

  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(decision, null, 2)}\n`, 'utf8');
  console.log(JSON.stringify({
    decision: decision.decision,
    blockingFindingCount: decision.blockingFindings.length,
    outputPath: normalizeProjectRelativePath({ projectRoot: PROJECT_ROOT, filePath: outputPath }),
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
