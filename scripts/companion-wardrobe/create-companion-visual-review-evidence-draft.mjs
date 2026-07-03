import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..', '..');
const DEFAULT_QUEUE_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'companion-dressup-visual-review-queue.json',
);
const DEFAULT_EVIDENCE_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'companion-dressup-visual-review-evidence.json',
);
const DEFAULT_CONTACT_SHEET_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'companion-dressup-visual-contact-sheet.html',
);
const PENDING_STATUS = 'pending';
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;

export async function loadJsonFile(filePath) {
  return JSON.parse(await readFile(filePath, 'utf8'));
}

export function createCompanionVisualReviewEvidenceDraft({ queue, contactSheetPath }) {
  validateQueue(queue);
  const normalizedContactSheetPath = normalizeMaybeProjectRelativePath(contactSheetPath);

  return {
    generatedAt: new Date().toISOString(),
    status: 'draft',
    sourceQueueGeneratedAt: queue.generatedAt ?? null,
    totalEvidenceItemCount: queue.items.length,
    contactSheet: normalizedContactSheetPath,
    requiredViewports: [...(queue.requiredViewports ?? [])],
    items: queue.items.map((queueItem) => createEvidenceDraftItem({ queueItem, contactSheetPath: normalizedContactSheetPath })),
  };
}

export function renderCompanionVisualContactSheetHtml(queue) {
  validateQueue(queue);
  const itemSections = queue.items.map(renderContactSheetItemHtml).join('\n');

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>看板娘换装视觉复核 Contact Sheet</title>
  <style>
    body { margin: 24px; font-family: system-ui, sans-serif; color: #1f2933; background: #f7f7f5; }
    h1, h2 { margin: 0 0 12px; }
    .summary { display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 24px; }
    .badge { border: 1px solid #b8c2cc; border-radius: 999px; padding: 2px 8px; background: #fff; font-size: 12px; }
    .item { break-inside: avoid; border: 1px solid #d2d6dc; border-radius: 8px; background: #fff; padding: 14px; margin: 0 0 16px; }
    .poses { display: grid; grid-template-columns: repeat(4, minmax(128px, 1fr)); gap: 10px; }
    figure { margin: 0; border: 1px solid #e1e5ea; border-radius: 6px; padding: 8px; background: #fbfbfa; }
    img { width: 100%; aspect-ratio: 1 / 1; object-fit: contain; background: repeating-conic-gradient(#e9edf2 0 25%, #fff 0 50%) 50% / 18px 18px; }
    figcaption { margin-top: 6px; font-size: 11px; word-break: break-all; }
    ul { margin: 12px 0 0 18px; padding: 0; font-size: 12px; }
    @media print { body { background: #fff; } .item { page-break-inside: avoid; } }
    @media (max-width: 760px) { body { margin: 12px; } .poses { grid-template-columns: repeat(2, minmax(120px, 1fr)); } }
  </style>
</head>
<body>
  <h1>看板娘换装视觉复核 Contact Sheet</h1>
  <div class="summary">
    <span class="badge">status: ${escapeHtml(queue.status)}</span>
    <span class="badge">items: ${queue.totalReviewItemCount}</span>
    <span class="badge">poses: ${(queue.requiredPoses ?? []).map(escapeHtml).join(', ')}</span>
    <span class="badge">viewports: ${(queue.requiredViewports ?? []).map(escapeHtml).join(', ')}</span>
  </div>
  ${itemSections}
</body>
</html>
`;
}

export async function writeCompanionVisualReviewEvidenceDraft({
  evidenceDraft,
  queue,
  evidencePath,
  contactSheetPath,
}) {
  await mkdir(path.dirname(evidencePath), { recursive: true });
  await writeFile(evidencePath, `${JSON.stringify(evidenceDraft, null, 2)}\n`, 'utf8');

  await mkdir(path.dirname(contactSheetPath), { recursive: true });
  await writeFile(contactSheetPath, renderCompanionVisualContactSheetHtml(queue), 'utf8');

  return {
    evidencePath,
    contactSheetPath,
  };
}

function createEvidenceDraftItem({ queueItem, contactSheetPath }) {
  return {
    itemId: queueItem.itemId,
    finalDecision: PENDING_STATUS,
    reviewer: null,
    reviewedAt: null,
    contactSheet: contactSheetPath,
    browserScreenshots: {},
    checks: Object.fromEntries((queueItem.checks ?? []).map((checkName) => [checkName, PENDING_STATUS])),
    notes: 'Draft evidence entry generated from visual review queue; reviewer, screenshots, check results, and final decision are still required.',
  };
}

function renderContactSheetItemHtml(item) {
  const poses = (item.poses ?? []).map((pose) => {
    const imagePath = item.imagePaths?.[pose] ?? '';

    return `<figure>
      <img alt="${escapeHtml(`${item.itemId} ${pose}`)}" src="${escapeHtml(imagePath)}" />
      <figcaption>${escapeHtml(pose)}<br />${escapeHtml(imagePath)}</figcaption>
    </figure>`;
  }).join('\n');
  const checks = (item.checks ?? []).map((checkName) => `<li>${escapeHtml(checkName)}</li>`).join('\n');

  return `<section class="item" data-review-id="${escapeHtml(item.reviewId)}" data-item-id="${escapeHtml(item.itemId)}" data-slot="${escapeHtml(item.slot)}">
    <h2>${escapeHtml(item.label)} / ${escapeHtml(item.itemId)}</h2>
    <div class="summary">
      <span class="badge">slot: ${escapeHtml(item.slot)}</span>
      <span class="badge">status: ${escapeHtml(item.status)}</span>
      <span class="badge">approvedForProduction: ${String(item.approvedForProduction)}</span>
    </div>
    <div class="poses">${poses}</div>
    <ul>${checks}</ul>
  </section>`;
}

function validateQueue(queue) {
  if (!isPlainObject(queue) || !Array.isArray(queue.items)) {
    throw new Error('queue.items must be an array');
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

    if (argumentName === '--queue') {
      cliOptions.queuePath = argumentValue;
    } else if (argumentName === '--evidence') {
      cliOptions.evidencePath = argumentValue;
    } else if (argumentName === '--contact-sheet') {
      cliOptions.contactSheetPath = argumentValue;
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

function normalizeMaybeProjectRelativePath(filePath) {
  const resolvedPath = path.resolve(filePath);
  if (!isPathInsideDirectory(resolvedPath, PROJECT_ROOT)) {
    return filePath;
  }

  return path.relative(PROJECT_ROOT, resolvedPath).split(path.sep).join('/');
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/gu, '&amp;')
    .replace(/</gu, '&lt;')
    .replace(/>/gu, '&gt;')
    .replace(/"/gu, '&quot;');
}

function isPathInsideDirectory(filePath, directoryPath) {
  return filePath === directoryPath || filePath.startsWith(directoryPath + path.sep);
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

async function runCli() {
  const cliOptions = parseCliOptions(process.argv.slice(2));
  const queuePath = resolveProjectPath(cliOptions.queuePath ?? DEFAULT_QUEUE_PATH);
  const evidencePath = resolveProjectPath(cliOptions.evidencePath ?? DEFAULT_EVIDENCE_PATH);
  const contactSheetPath = resolveProjectPath(cliOptions.contactSheetPath ?? DEFAULT_CONTACT_SHEET_PATH);
  const queue = await loadJsonFile(queuePath);
  const evidenceDraft = createCompanionVisualReviewEvidenceDraft({ queue, contactSheetPath });
  const writeResult = await writeCompanionVisualReviewEvidenceDraft({
    evidenceDraft,
    queue,
    evidencePath,
    contactSheetPath,
  });

  console.log(JSON.stringify({
    totalEvidenceItemCount: evidenceDraft.totalEvidenceItemCount,
    evidencePath: normalizeMaybeProjectRelativePath(writeResult.evidencePath),
    contactSheetPath: normalizeMaybeProjectRelativePath(writeResult.contactSheetPath),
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
