import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..', '..');
const DEFAULT_MANIFEST_PATH = path.join(
  PROJECT_ROOT,
  'apps',
  'web',
  'public',
  'live2d',
  'study-companion',
  'wardrobe-manifest.json',
);
const DEFAULT_READINESS_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'companion-dressup-production-readiness.json',
);
const DEFAULT_EVIDENCE_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'companion-dressup-visual-review-evidence.json',
);
const DEFAULT_QUEUE_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'companion-dressup-visual-review-queue.json',
);
const DEFAULT_HTML_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'companion-dressup-visual-review-queue.html',
);
const REQUIRED_POSES = ['idle', 'correct', 'cheer', 'thinking'];
const REQUIRED_VIEWPORTS = ['1920x1080', '1366x768', '390x844', '414x896'];
const VISUAL_REVIEW_REQUIRED_STATE = 'visually-reviewed-required';
const REJECTED_REGENERATE_STATUS = 'rejected-regenerate';
const PENDING_STATUS = 'pending';
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;
const REQUIRED_CHECKS = [
  'body-action-fit: four poses match the current body silhouette and action anchors',
  'slot-only-pixels: no body, face, skin, hand, leg, background, text, watermark, or merged outfit pixels',
  'alpha-edge-clean: transparent holes, anti-aliased edges, and corners remain clean',
  'layering-fit: item does not rely on CSS shift, crop, z-index exception, or runtime masking',
  'cross-outfit-readiness: compatible with unrelated top/bottom/legwear/shoes/accessory combinations',
  'viewport-readiness: no overlap with study UI at required desktop and mobile viewports',
  'no-production-approval: pending visual review cannot be copied to production or marked approved',
];

export async function loadJsonFile(filePath) {
  return JSON.parse(await readFile(filePath, 'utf8'));
}

export async function loadJsonFileIfExists(filePath, fallbackValue) {
  try {
    return await loadJsonFile(filePath);
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return fallbackValue;
    }

    throw error;
  }
}

export function createCompanionVisualReviewQueue({ manifest, readinessReport, evidence = { items: [] } }) {
  const manifestItemsById = new Map((manifest.items ?? []).map((item) => [item.id, item]));
  const rejectedEvidenceItemIds = createRejectedEvidenceItemIdSet(evidence);
  const items = [];

  for (const readinessItem of readinessReport.items ?? []) {
    if (readinessItem.nextState !== VISUAL_REVIEW_REQUIRED_STATE) {
      continue;
    }

    if (rejectedEvidenceItemIds.has(readinessItem.itemId)) {
      continue;
    }

    const manifestItem = manifestItemsById.get(readinessItem.itemId);
    if (!manifestItem) {
      continue;
    }

    items.push(createVisualReviewItem({ manifestItem, readinessItem }));
  }

  return {
    generatedAt: new Date().toISOString(),
    status: PENDING_STATUS,
    totalReviewItemCount: items.length,
    reviewItemIds: items.map((item) => item.itemId),
    requiredViewports: [...REQUIRED_VIEWPORTS],
    requiredPoses: [...REQUIRED_POSES],
    items,
  };
}

function createRejectedEvidenceItemIdSet(evidence) {
  return new Set(
    (evidence.items ?? [])
      .filter((evidenceItem) =>
        evidenceItem.finalDecision === REJECTED_REGENERATE_STATUS
        || evidenceItem.decision === REJECTED_REGENERATE_STATUS)
      .map((evidenceItem) => evidenceItem.itemId),
  );
}

export function renderCompanionVisualReviewHtml(queue) {
  const itemSections = queue.items.map(renderReviewItemHtml).join('\n');

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>看板娘换装视觉验收队列</title>
  <style>
    body { margin: 24px; font-family: system-ui, sans-serif; background: #f7f7f5; color: #1f2933; }
    h1, h2 { margin: 0 0 12px; }
    .summary { margin-bottom: 24px; }
    .item { border: 1px solid #d2d6dc; border-radius: 8px; background: #fff; padding: 16px; margin-bottom: 18px; }
    .meta { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; font-size: 13px; }
    .badge { border: 1px solid #b8c2cc; border-radius: 999px; padding: 2px 8px; background: #f2f4f7; }
    .poses { display: grid; grid-template-columns: repeat(4, minmax(130px, 1fr)); gap: 12px; }
    figure { margin: 0; border: 1px solid #e1e5ea; border-radius: 6px; padding: 8px; background: #fbfbfa; }
    img { width: 100%; aspect-ratio: 1 / 1; object-fit: contain; background: repeating-conic-gradient(#e9edf2 0 25%, #fff 0 50%) 50% / 18px 18px; }
    figcaption { margin-top: 6px; font-size: 12px; word-break: break-all; }
    ul { margin: 12px 0 0 18px; padding: 0; }
    @media (max-width: 760px) { body { margin: 12px; } .poses { grid-template-columns: repeat(2, minmax(120px, 1fr)); } }
  </style>
</head>
<body>
  <h1>看板娘换装视觉验收队列</h1>
  <div class="summary">
    <span class="badge">status: ${escapeHtml(queue.status)}</span>
    <span class="badge">items: ${queue.totalReviewItemCount}</span>
    <span class="badge">poses: ${queue.requiredPoses.join(', ')}</span>
    <span class="badge">viewports: ${queue.requiredViewports.join(', ')}</span>
  </div>
  ${itemSections}
</body>
</html>
`;
}

export async function writeCompanionVisualReviewQueue({ queue, queuePath, htmlPath }) {
  await mkdir(path.dirname(queuePath), { recursive: true });
  await writeFile(queuePath, `${JSON.stringify(queue, null, 2)}\n`, 'utf8');

  await mkdir(path.dirname(htmlPath), { recursive: true });
  await writeFile(htmlPath, renderCompanionVisualReviewHtml(queue), 'utf8');

  return {
    queuePath,
    htmlPath,
  };
}

function createVisualReviewItem({ manifestItem, readinessItem }) {
  const imagePaths = resolveItemImagePaths(manifestItem);

  return {
    reviewId: `${manifestItem.slot}-${manifestItem.id}-visual-review`,
    itemId: manifestItem.id,
    slot: manifestItem.slot,
    label: manifestItem.label,
    status: PENDING_STATUS,
    approvedForProduction: false,
    sourceReadinessState: readinessItem.nextState,
    blockers: [...(readinessItem.blockers ?? [])],
    poses: [...REQUIRED_POSES],
    viewports: [...REQUIRED_VIEWPORTS],
    imagePaths,
    checks: [...REQUIRED_CHECKS],
    evidenceRequired: {
      contactSheet: true,
      browserScreenshots: [...REQUIRED_VIEWPORTS],
      reviewer: true,
      reviewedAt: true,
      finalDecision: 'pass-or-rejected-regenerate',
    },
  };
}

function resolveItemImagePaths(manifestItem) {
  const primaryPart = (manifestItem.parts ?? []).find((part) => typeof part.imagePattern === 'string')
    ?? (manifestItem.parts ?? [])[0];
  const imagePattern = primaryPart?.imagePattern;

  if (typeof imagePattern !== 'string') {
    return {};
  }

  return Object.fromEntries(
    REQUIRED_POSES.map((pose) => [pose, imagePattern.replace('{pose}', pose)]),
  );
}

function renderReviewItemHtml(item) {
  const poses = REQUIRED_POSES.map((pose) => {
    const imagePath = item.imagePaths[pose] ?? '';

    return `<figure>
      <img alt="${escapeHtml(`${item.itemId} ${pose}`)}" src="${escapeHtml(imagePath)}" />
      <figcaption>${escapeHtml(pose)}<br />${escapeHtml(imagePath)}</figcaption>
    </figure>`;
  }).join('\n');
  const checks = item.checks.map((check) => `<li>${escapeHtml(check)}</li>`).join('\n');

  return `<section class="item" data-item-id="${escapeHtml(item.itemId)}" data-slot="${escapeHtml(item.slot)}">
    <h2>${escapeHtml(item.label)} / ${escapeHtml(item.itemId)}</h2>
    <div class="meta">
      <span class="badge">slot: ${escapeHtml(item.slot)}</span>
      <span class="badge">status: ${escapeHtml(item.status)}</span>
      <span class="badge">approvedForProduction: ${String(item.approvedForProduction)}</span>
    </div>
    <div class="poses">${poses}</div>
    <ul>${checks}</ul>
  </section>`;
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/gu, '&amp;')
    .replace(/</gu, '&lt;')
    .replace(/>/gu, '&gt;')
    .replace(/"/gu, '&quot;');
}

async function runCli() {
  const cliOptions = parseCliOptions(process.argv.slice(2));
  const manifest = await loadJsonFile(resolveProjectPath(cliOptions.manifestPath ?? DEFAULT_MANIFEST_PATH));
  const readinessReport = await loadJsonFile(resolveProjectPath(cliOptions.readinessPath ?? DEFAULT_READINESS_PATH));
  const evidencePath = resolveProjectPath(cliOptions.evidencePath ?? DEFAULT_EVIDENCE_PATH);
  const evidence = await loadJsonFileIfExists(evidencePath, { items: [] });
  const queue = createCompanionVisualReviewQueue({ manifest, readinessReport, evidence });
  const queuePath = resolveProjectPath(cliOptions.queuePath ?? DEFAULT_QUEUE_PATH);
  const htmlPath = resolveProjectPath(cliOptions.htmlPath ?? DEFAULT_HTML_PATH);

  await writeCompanionVisualReviewQueue({ queue, queuePath, htmlPath });

  console.log(JSON.stringify({
    totalReviewItemCount: queue.totalReviewItemCount,
    queuePath: normalizeProjectRelativePath(queuePath),
    htmlPath: normalizeProjectRelativePath(htmlPath),
  }, null, 2));
  process.exitCode = SUCCESS_EXIT_CODE;
}

function parseCliOptions(args) {
  const cliOptions = {};

  for (let index = 0; index < args.length; index += 1) {
    const argumentName = args[index];
    const argumentValue = args[index + 1];

    if (typeof argumentValue !== 'string' || argumentValue.length === 0 || argumentValue.startsWith('--')) {
      throw new Error(`${argumentName} requires a value`);
    }

    if (argumentName === '--manifest') {
      cliOptions.manifestPath = argumentValue;
    } else if (argumentName === '--readiness') {
      cliOptions.readinessPath = argumentValue;
    } else if (argumentName === '--evidence') {
      cliOptions.evidencePath = argumentValue;
    } else if (argumentName === '--queue') {
      cliOptions.queuePath = argumentValue;
    } else if (argumentName === '--html') {
      cliOptions.htmlPath = argumentValue;
    } else {
      throw new Error(`unknown argument: ${argumentName}`);
    }

    index += 1;
  }

  return cliOptions;
}

function resolveProjectPath(inputPath) {
  const resolvedPath = path.isAbsolute(inputPath)
    ? path.resolve(inputPath)
    : path.resolve(PROJECT_ROOT, inputPath);

  if (!isPathInsideDirectory(resolvedPath, PROJECT_ROOT)) {
    throw new Error('path resolves outside project root');
  }

  return resolvedPath;
}

function normalizeProjectRelativePath(filePath) {
  return path.relative(PROJECT_ROOT, filePath).split(path.sep).join('/');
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
