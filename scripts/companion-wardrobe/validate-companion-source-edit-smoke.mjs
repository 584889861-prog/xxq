import assert from 'node:assert/strict';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..', '..');
const DEFAULT_EVIDENCE_DIRECTORY = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'imagegen-source-edit-smoke',
);
const DEFAULT_OUTPUT_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'companion-source-edit-smoke-gate.json',
);
const PNG_HEADER_LENGTH = 33;
const CANONICAL_CANVAS_SIZE = 1024;
const REQUIRED_PNG_MODE = 'RGBA';
const PASS_STATUS = 'pass';
const BLOCKED_STATUS = 'blocked';
const FAIL_STATUS = 'fail';
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const COLOR_TYPE_TO_MODE = new Map([
  [0, 'L'],
  [2, 'RGB'],
  [3, 'P'],
  [4, 'LA'],
  [6, 'RGBA'],
]);
const SEMANTIC_SOURCE_EDIT_BLOCKERS = [
  'checkerboard-preview-background',
  'source-pixel-preservation-failed',
  'standalone-empty-wearable-garment',
  'hidden-backside-structure-generated',
  'hidden-back-collar-visible',
  'hidden-back-sleeve-cuff-visible',
  'non-source-pixels-generated',
  'generated-clothing-pixels',
  'post-removal-cloth-inpainted',
  'source-segmentation-not-used',
  'empty-wearable-shirt-generated',
  'transparent-opening-filled',
  'filled-occlusion-holes',
];

export async function createCompanionSourceEditSmokeGateReport({
  evidenceDocuments,
  projectRoot = PROJECT_ROOT,
} = {}) {
  const evidenceResults = [];

  for (const evidence of evidenceDocuments ?? []) {
    evidenceResults.push(await validateSourceEditSmokeEvidence({ evidence, projectRoot }));
  }

  const failedEvidence = evidenceResults.filter((evidenceResult) => evidenceResult.status === FAIL_STATUS);
  const blockedEvidence = evidenceResults.filter((evidenceResult) => evidenceResult.status === BLOCKED_STATUS);

  return {
    generatedAt: new Date().toISOString(),
    status: failedEvidence.length > 0 ? FAIL_STATUS : PASS_STATUS,
    evidenceCount: evidenceResults.length,
    blockedEvidenceCount: blockedEvidence.length,
    failedEvidenceCount: failedEvidence.length,
    evidence: evidenceResults,
  };
}

export async function validateSourceEditSmokeEvidence({ evidence, projectRoot = PROJECT_ROOT }) {
  validateEvidenceShape(evidence);
  const outputImagePath = resolveProjectPath({
    inputPath: evidence.outputImagePath,
    projectRoot,
    allowAbsoluteInsideProjectRoot: true,
  });
  const pngMetadata = await readPngMetadata(outputImagePath);
  const derivedBlockers = deriveImageMetadataBlockers(pngMetadata);
  const blockers = [...new Set([...(evidence.blockers ?? []), ...derivedBlockers])];
  const productionCopyAllowed = evidence.decision?.productionCopyAllowed === true;
  const manifestApprovalAllowed = evidence.decision?.manifestApprovalAllowed === true;
  const hasBadSourceEditOutput = blockers.length > 0;
  const failures = [];

  if (hasBadSourceEditOutput && evidence.status !== 'rejected-regenerate') {
    failures.push('bad-source-edit-output-not-blocked');
  }

  if (hasBadSourceEditOutput && productionCopyAllowed) {
    failures.push('production-copy-not-blocked');
  }

  if (hasBadSourceEditOutput && manifestApprovalAllowed) {
    failures.push('manifest-approval-not-blocked');
  }

  if (hasBadSourceEditOutput) {
    for (const requiredSemanticBlocker of SEMANTIC_SOURCE_EDIT_BLOCKERS) {
      if (!blockers.includes(requiredSemanticBlocker)) {
        failures.push(`semantic-blocker-missing:${requiredSemanticBlocker}`);
      }
    }
  }

  return {
    status: failures.length > 0 ? FAIL_STATUS : hasBadSourceEditOutput ? BLOCKED_STATUS : PASS_STATUS,
    generatorMode: evidence.generatorMode,
    sourceImagePath: evidence.sourceImagePath,
    outputImagePath: normalizeProjectRelativePath(outputImagePath, projectRoot),
    slot: evidence.slot,
    itemId: evidence.itemId,
    pose: evidence.pose,
    pngMetadata,
    derivedBlockers,
    blockers,
    productionCopyAllowed,
    manifestApprovalAllowed,
    failures,
  };
}

export async function readPngMetadata(filePath) {
  const fileBuffer = await readFile(filePath);
  if (fileBuffer.length < PNG_HEADER_LENGTH || !fileBuffer.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) {
    throw new Error('output image must be a PNG file');
  }

  const chunkType = fileBuffer.subarray(12, 16).toString('ascii');
  if (chunkType !== 'IHDR') {
    throw new Error('PNG file is missing IHDR chunk');
  }

  const width = fileBuffer.readUInt32BE(16);
  const height = fileBuffer.readUInt32BE(20);
  const colorType = fileBuffer.readUInt8(25);

  return {
    width,
    height,
    mode: COLOR_TYPE_TO_MODE.get(colorType) ?? `UNKNOWN-${colorType}`,
    colorType,
  };
}

function deriveImageMetadataBlockers(pngMetadata) {
  const blockers = [];

  if (pngMetadata.width !== CANONICAL_CANVAS_SIZE || pngMetadata.height !== CANONICAL_CANVAS_SIZE) {
    blockers.push('canvas-size-mismatch');
  }

  if (pngMetadata.mode !== REQUIRED_PNG_MODE) {
    blockers.push('missing-alpha-channel');
  }

  return blockers;
}

async function discoverEvidenceDocuments(evidenceDirectory) {
  const evidenceDocuments = [];
  const directoryEntries = await readdir(evidenceDirectory, { withFileTypes: true });

  for (const directoryEntry of directoryEntries) {
    if (!directoryEntry.isFile() || !directoryEntry.name.endsWith('.json')) {
      continue;
    }

    evidenceDocuments.push(JSON.parse(await readFile(path.join(evidenceDirectory, directoryEntry.name), 'utf8')));
  }

  return evidenceDocuments;
}

function validateEvidenceShape(evidence) {
  if (!evidence || typeof evidence !== 'object' || Array.isArray(evidence)) {
    throw new Error('source edit smoke evidence must be an object');
  }

  for (const fieldName of ['generatorMode', 'sourceImagePath', 'outputImagePath', 'slot', 'itemId', 'pose', 'status']) {
    if (typeof evidence[fieldName] !== 'string' || evidence[fieldName].trim().length === 0) {
      throw new Error(`source edit smoke evidence ${fieldName} must be a non-empty string`);
    }
  }

  if (!Array.isArray(evidence.blockers)) {
    throw new Error('source edit smoke evidence blockers must be an array');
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

    if (argumentName === '--evidence-dir') {
      cliOptions.evidenceDirectory = argumentValue;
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
  const evidenceDirectory = resolveProjectPath({
    inputPath: cliOptions.evidenceDirectory ?? DEFAULT_EVIDENCE_DIRECTORY,
    projectRoot: PROJECT_ROOT,
    allowAbsoluteInsideProjectRoot: true,
  });
  const outputPath = resolveProjectPath({
    inputPath: cliOptions.outputPath ?? DEFAULT_OUTPUT_PATH,
    projectRoot: PROJECT_ROOT,
    allowAbsoluteInsideProjectRoot: true,
  });
  const evidenceDocuments = await discoverEvidenceDocuments(evidenceDirectory);
  const report = await createCompanionSourceEditSmokeGateReport({
    evidenceDocuments,
    projectRoot: PROJECT_ROOT,
  });

  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  console.log(JSON.stringify({
    status: report.status,
    evidenceCount: report.evidenceCount,
    blockedEvidenceCount: report.blockedEvidenceCount,
    failedEvidenceCount: report.failedEvidenceCount,
    outputPath: normalizeProjectRelativePath(outputPath, PROJECT_ROOT),
  }, null, 2));
  process.exitCode = report.status === FAIL_STATUS ? FAILURE_EXIT_CODE : SUCCESS_EXIT_CODE;
}

function resolveProjectPath({ inputPath, projectRoot, allowAbsoluteInsideProjectRoot }) {
  const resolvedProjectRoot = path.resolve(projectRoot);
  const resolvedPath = path.isAbsolute(inputPath)
    ? path.resolve(inputPath)
    : path.resolve(resolvedProjectRoot, inputPath);

  if (allowAbsoluteInsideProjectRoot && isPathInsideDirectory(resolvedPath, resolvedProjectRoot)) {
    return resolvedPath;
  }

  if (!path.isAbsolute(inputPath) && isPathInsideDirectory(resolvedPath, resolvedProjectRoot)) {
    return resolvedPath;
  }

  throw new Error('path resolves outside project root');
}

function normalizeProjectRelativePath(filePath, projectRoot) {
  return path.relative(projectRoot, filePath).split(path.sep).join('/');
}

function isPathInsideDirectory(filePath, directoryPath) {
  return filePath === directoryPath || filePath.startsWith(directoryPath + path.sep);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runCli().catch((error) => {
    assert(error instanceof Error);
    console.error(error.stack ?? error.message);
    process.exitCode = FAILURE_EXIT_CODE;
  });
}
