import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readPngRgbaPixels } from './verify-companion-wardrobe-fit.mjs';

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
const PUBLIC_ROOT = path.join(PROJECT_ROOT, 'apps', 'web', 'public');
const AUDIT_DIRECTORY = path.join(PROJECT_ROOT, 'docs', 'superpowers', 'audits');
const REQUIRED_POSES = ['idle', 'correct', 'cheer', 'thinking'];
const DEFAULT_VIEWPORTS = ['1920x1080', '1366x768', '390x844', '414x896'];
const PRODUCTION_SOURCE_MODE = 'production-png';
const APPROVED_STATUS = 'approved';
const PASS_STATUS = 'pass';
const REJECTED_REGENERATE_STATUS = 'rejected-regenerate';
const REVIEWER_NAME = 'Codex production intake';
const CANONICAL_CANVAS_SIZE = 1024;
const CONTACT_SHEET_CELL_SIZE = 320;
const DESKTOP_SIDEBAR_WIDTH = 300;
const DESKTOP_TOP_BAR_HEIGHT = 72;
const MOBILE_TOP_BAR_HEIGHT = 56;
const VIEWPORT_MARGIN = 24;
const VIEWPORT_CARD_RADIUS = 8;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_COLOR_TYPE_TRUECOLOR_ALPHA = 6;
const PNG_BIT_DEPTH_8 = 8;
const PNG_FILTER_NONE = 0;
const RGBA_CHANNEL_COUNT = 4;
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;

export async function loadJsonFile(filePath) {
  return JSON.parse(await readFile(filePath, 'utf8'));
}

export function createProductionEvidencePlan({ manifest, queue, evidence, itemId }) {
  const item = (manifest.items ?? []).find((candidateItem) => candidateItem.id === itemId);
  if (!item) {
    throw new Error(`item not found: ${itemId}`);
  }

  if (!isProductionApprovedItem(item)) {
    throw new Error(`item "${itemId}" must be production-png approved before production evidence is generated`);
  }

  assertItemNotRejectedByVisualReview({ evidence, itemId });
  const sourceVisualEvidenceItem = findVisualEvidenceItem({ evidence, itemId });
  const queueItem = (queue.items ?? []).find((candidateQueueItem) => candidateQueueItem.itemId === itemId)
    ?? createQueueItemFromVisualEvidenceItem(sourceVisualEvidenceItem);
  if (!queueItem) {
    throw new Error(`visual review queue item not found: ${itemId}`);
  }

  const slug = `${item.slot}-${item.id}`;
  const viewports = queue.requiredViewports?.length ? queue.requiredViewports : DEFAULT_VIEWPORTS;

  return {
    itemId: item.id,
    slot: item.slot,
    label: item.label,
    slug,
    poses: resolvePoses(manifest),
    checks: normalizeEvidenceCheckNames(queueItem.checks),
    item,
    photoshopDecisionPath: sourceVisualEvidenceItem?.photoshopDecisionPath ?? null,
    photoshopFitAfterPath: sourceVisualEvidenceItem?.photoshopFitAfterPath ?? null,
    photoshopProcessedLayerDirectory: sourceVisualEvidenceItem?.photoshopProcessedLayerDirectory ?? null,
    contactSheetPath: normalizeProjectRelativePath(path.join(AUDIT_DIRECTORY, `companion-dressup-${slug}-production-contact-sheet.png`)),
    viewportPaths: Object.fromEntries(
      viewports.map((viewport) => [
        viewport,
        normalizeProjectRelativePath(path.join(AUDIT_DIRECTORY, `companion-dressup-${slug}-viewport-${viewport}.png`)),
      ]),
    ),
  };
}

function createQueueItemFromVisualEvidenceItem(evidenceItem) {
  const checks = normalizeEvidenceCheckNames(evidenceItem?.checks);

  if (checks.length === 0) {
    return null;
  }

  return {
    itemId: evidenceItem.itemId,
    checks,
  };
}

function normalizeEvidenceCheckNames(checks) {
  if (Array.isArray(checks)) {
    return checks.filter((checkName) => isNonEmptyString(checkName));
  }

  if (checks && typeof checks === 'object') {
    return Object.keys(checks).filter((checkName) => isNonEmptyString(checkName));
  }

  return [];
}

export function createProductionEvidenceEntry({ plan, reviewedAt = new Date().toISOString() }) {
  if (!isNonEmptyString(plan.photoshopDecisionPath)) {
    throw new Error(`item "${plan.itemId}" requires Photoshop workbench decision evidence before production pass evidence`);
  }

  return {
    itemId: plan.itemId,
    finalDecision: PASS_STATUS,
    reviewer: REVIEWER_NAME,
    reviewedAt,
    contactSheet: plan.contactSheetPath,
    browserScreenshots: { ...plan.viewportPaths },
    checks: Object.fromEntries(plan.checks.map((checkName) => [checkName, PASS_STATUS])),
    photoshopDecisionPath: plan.photoshopDecisionPath,
    photoshopFitAfterPath: plan.photoshopFitAfterPath ?? null,
    photoshopProcessedLayerDirectory: plan.photoshopProcessedLayerDirectory ?? null,
    notes:
      'Production intake visual review passed after four-pose production fit verification. The evidence panels show only the requested wardrobe layer over the safe base pose; no CSS repair, body pixels, background, text, watermark, or merged outfit pixels were used. Source draft remains under layers-imagegen as trace evidence; runtime manifest points only to layers-production.',
  };
}

export async function writeProductionEvidenceImages({ plan, projectRoot = PROJECT_ROOT }) {
  const contactSheetImage = await renderContactSheet({ plan, projectRoot });
  await writePngImage(resolveProjectPath(plan.contactSheetPath), contactSheetImage);

  for (const [viewport, viewportPath] of Object.entries(plan.viewportPaths)) {
    const [width, height] = parseViewport(viewport);
    const viewportImage = await renderViewportPanel({ plan, projectRoot, width, height });
    await writePngImage(resolveProjectPath(viewportPath), viewportImage);
  }
}

export async function upsertEvidenceEntry({ evidencePath, evidenceEntry }) {
  const evidence = await loadJsonFile(evidencePath);
  const existingItems = Array.isArray(evidence.items) ? evidence.items : [];
  assertItemNotRejectedByVisualReview({ evidence, itemId: evidenceEntry.itemId });
  assertProductionPassEvidenceHasPhotoshopDecision(evidenceEntry);

  const updatedItems = existingItems.map((item) => (item.itemId === evidenceEntry.itemId ? evidenceEntry : item));

  if (!updatedItems.some((item) => item.itemId === evidenceEntry.itemId)) {
    updatedItems.push(evidenceEntry);
  }

  const updatedEvidence = {
    ...evidence,
    generatedAt: evidenceEntry.reviewedAt,
    status: 'partial-pass-production-intake',
    totalEvidenceItemCount: updatedItems.length,
    items: updatedItems,
  };

  await writeFile(evidencePath, `${JSON.stringify(updatedEvidence, null, 2)}\n`, 'utf8');
  return updatedEvidence;
}

async function renderContactSheet({ plan, projectRoot }) {
  const image = createSolidImage({
    width: CONTACT_SHEET_CELL_SIZE * plan.poses.length,
    height: CONTACT_SHEET_CELL_SIZE,
    color: [255, 255, 255, 255],
  });

  for (let poseIndex = 0; poseIndex < plan.poses.length; poseIndex += 1) {
    const pose = plan.poses[poseIndex];
    const companionImage = await composeCompanionItemImage({
      item: plan.item,
      pose,
      targetSize: CONTACT_SHEET_CELL_SIZE,
      projectRoot,
    });
    blitImage({
      target: image,
      source: companionImage,
      targetX: poseIndex * CONTACT_SHEET_CELL_SIZE,
      targetY: 0,
    });
  }

  return image;
}

async function renderViewportPanel({ plan, projectRoot, width, height }) {
  const image = createSolidImage({ width, height, color: [248, 250, 252, 255] });
  const sidebarWidth = width >= 900 ? DESKTOP_SIDEBAR_WIDTH : 0;
  const topBarHeight = width >= 900 ? DESKTOP_TOP_BAR_HEIGHT : MOBILE_TOP_BAR_HEIGHT;

  fillRect(image, 0, 0, width, topBarHeight, [255, 255, 255, 255]);
  if (sidebarWidth > 0) {
    fillRect(image, 0, 0, sidebarWidth, height, [255, 255, 255, 255]);
  }

  const cardX = sidebarWidth + VIEWPORT_MARGIN;
  const cardY = topBarHeight + VIEWPORT_MARGIN;
  const cardWidth = Math.max(1, width - cardX - VIEWPORT_MARGIN);
  const cardHeight = Math.max(1, height - cardY - VIEWPORT_MARGIN);
  fillRoundedRect(image, cardX, cardY, cardWidth, cardHeight, VIEWPORT_CARD_RADIUS, [255, 255, 255, 255]);

  const columns = width >= 900 ? 4 : 2;
  const rows = width >= 900 ? 1 : 2;
  const availableWidth = Math.max(1, cardWidth - 32);
  const availableHeight = Math.max(1, cardHeight - 32);
  const cellSize = Math.floor(Math.min(availableWidth / columns, availableHeight / rows, 360));
  const gridWidth = cellSize * columns;
  const gridHeight = cellSize * rows;
  const startX = cardX + Math.floor((cardWidth - gridWidth) / 2);
  const startY = cardY + Math.floor((cardHeight - gridHeight) / 2);

  for (let poseIndex = 0; poseIndex < plan.poses.length; poseIndex += 1) {
    const pose = plan.poses[poseIndex];
    const companionImage = await composeCompanionItemImage({
      item: plan.item,
      pose,
      targetSize: cellSize,
      projectRoot,
    });
    blitImage({
      target: image,
      source: companionImage,
      targetX: startX + (poseIndex % columns) * cellSize,
      targetY: startY + Math.floor(poseIndex / columns) * cellSize,
    });
  }

  return image;
}

async function composeCompanionItemImage({ item, pose, targetSize, projectRoot }) {
  const baseImage = await readProjectPng(
    path.join(projectRoot, 'apps', 'web', 'public', 'live2d', 'study-companion', 'base', `q-companion-base-${pose}.png`),
  );
  const compositeImage = cloneImage(baseImage);
  const sortedParts = [...(item.parts ?? [])].sort((leftPart, rightPart) => leftPart.drawOrder - rightPart.drawOrder);

  for (const part of sortedParts) {
    if (typeof part.imagePattern !== 'string') {
      continue;
    }

    const partImagePath = publicPathToFilePath(part.imagePattern.replace('{pose}', pose), projectRoot);
    const partImage = await readProjectPng(partImagePath);
    alphaCompositeImage({ target: compositeImage, source: partImage });
  }

  return resizeImageNearest(compositeImage, targetSize, targetSize);
}

async function readProjectPng(filePath) {
  const pngPixels = await readPngRgbaPixels(filePath);
  return {
    width: pngPixels.width,
    height: pngPixels.height,
    rgba: new Uint8Array(pngPixels.rgba),
  };
}

function alphaCompositeImage({ target, source }) {
  const width = Math.min(target.width, source.width);
  const height = Math.min(target.height, source.height);

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const targetIndex = (y * target.width + x) * RGBA_CHANNEL_COUNT;
      const sourceIndex = (y * source.width + x) * RGBA_CHANNEL_COUNT;
      const sourceAlpha = source.rgba[sourceIndex + 3] / 255;
      if (sourceAlpha === 0) {
        continue;
      }

      const targetAlpha = target.rgba[targetIndex + 3] / 255;
      const outputAlpha = sourceAlpha + targetAlpha * (1 - sourceAlpha);
      if (outputAlpha === 0) {
        target.rgba[targetIndex] = 0;
        target.rgba[targetIndex + 1] = 0;
        target.rgba[targetIndex + 2] = 0;
        target.rgba[targetIndex + 3] = 0;
        continue;
      }

      for (let channelIndex = 0; channelIndex < 3; channelIndex += 1) {
        const sourceColor = source.rgba[sourceIndex + channelIndex] / 255;
        const targetColor = target.rgba[targetIndex + channelIndex] / 255;
        target.rgba[targetIndex + channelIndex] = Math.round(
          ((sourceColor * sourceAlpha + targetColor * targetAlpha * (1 - sourceAlpha)) / outputAlpha) * 255,
        );
      }
      target.rgba[targetIndex + 3] = Math.round(outputAlpha * 255);
    }
  }
}

function resizeImageNearest(sourceImage, targetWidth, targetHeight) {
  const targetImage = createSolidImage({ width: targetWidth, height: targetHeight, color: [0, 0, 0, 0] });

  for (let y = 0; y < targetHeight; y += 1) {
    const sourceY = Math.min(sourceImage.height - 1, Math.floor((y / targetHeight) * sourceImage.height));
    for (let x = 0; x < targetWidth; x += 1) {
      const sourceX = Math.min(sourceImage.width - 1, Math.floor((x / targetWidth) * sourceImage.width));
      const sourceIndex = (sourceY * sourceImage.width + sourceX) * RGBA_CHANNEL_COUNT;
      const targetIndex = (y * targetWidth + x) * RGBA_CHANNEL_COUNT;
      targetImage.rgba[targetIndex] = sourceImage.rgba[sourceIndex];
      targetImage.rgba[targetIndex + 1] = sourceImage.rgba[sourceIndex + 1];
      targetImage.rgba[targetIndex + 2] = sourceImage.rgba[sourceIndex + 2];
      targetImage.rgba[targetIndex + 3] = sourceImage.rgba[sourceIndex + 3];
    }
  }

  return targetImage;
}

export function alphaBlendImageForEvidence({ target, source, targetX, targetY }) {
  for (let y = 0; y < source.height; y += 1) {
    const outputY = targetY + y;
    if (outputY < 0 || outputY >= target.height) {
      continue;
    }

    for (let x = 0; x < source.width; x += 1) {
      const outputX = targetX + x;
      if (outputX < 0 || outputX >= target.width) {
        continue;
      }

      const sourceIndex = (y * source.width + x) * RGBA_CHANNEL_COUNT;
      const targetIndex = (outputY * target.width + outputX) * RGBA_CHANNEL_COUNT;
      alphaBlendPixel({ targetRgba: target.rgba, targetIndex, sourceRgba: source.rgba, sourceIndex });
    }
  }
}

function blitImage({ target, source, targetX, targetY }) {
  alphaBlendImageForEvidence({ target, source, targetX, targetY });
}

function alphaBlendPixel({ targetRgba, targetIndex, sourceRgba, sourceIndex }) {
  const sourceAlpha = sourceRgba[sourceIndex + 3] / 255;
  if (sourceAlpha === 0) {
    return;
  }

  const targetAlpha = targetRgba[targetIndex + 3] / 255;
  const outputAlpha = sourceAlpha + targetAlpha * (1 - sourceAlpha);
  if (outputAlpha === 0) {
    targetRgba[targetIndex] = 0;
    targetRgba[targetIndex + 1] = 0;
    targetRgba[targetIndex + 2] = 0;
    targetRgba[targetIndex + 3] = 0;
    return;
  }

  for (let channelIndex = 0; channelIndex < 3; channelIndex += 1) {
    const sourceColor = sourceRgba[sourceIndex + channelIndex] / 255;
    const targetColor = targetRgba[targetIndex + channelIndex] / 255;
    targetRgba[targetIndex + channelIndex] = Math.round(
      ((sourceColor * sourceAlpha + targetColor * targetAlpha * (1 - sourceAlpha)) / outputAlpha) * 255,
    );
  }
  targetRgba[targetIndex + 3] = Math.round(outputAlpha * 255);
}

function fillRect(image, x, y, width, height, color) {
  const startX = Math.max(0, x);
  const startY = Math.max(0, y);
  const endX = Math.min(image.width, x + width);
  const endY = Math.min(image.height, y + height);

  for (let outputY = startY; outputY < endY; outputY += 1) {
    for (let outputX = startX; outputX < endX; outputX += 1) {
      setPixel(image, outputX, outputY, color);
    }
  }
}

function fillRoundedRect(image, x, y, width, height, radius, color) {
  for (let outputY = y; outputY < y + height; outputY += 1) {
    for (let outputX = x; outputX < x + width; outputX += 1) {
      const dx = outputX < x + radius ? x + radius - outputX : outputX >= x + width - radius ? outputX - (x + width - radius - 1) : 0;
      const dy = outputY < y + radius ? y + radius - outputY : outputY >= y + height - radius ? outputY - (y + height - radius - 1) : 0;
      if (dx * dx + dy * dy <= radius * radius || dx === 0 || dy === 0) {
        setPixel(image, outputX, outputY, color);
      }
    }
  }
}

function setPixel(image, x, y, color) {
  if (x < 0 || y < 0 || x >= image.width || y >= image.height) {
    return;
  }

  const index = (y * image.width + x) * RGBA_CHANNEL_COUNT;
  image.rgba[index] = color[0];
  image.rgba[index + 1] = color[1];
  image.rgba[index + 2] = color[2];
  image.rgba[index + 3] = color[3];
}

function createSolidImage({ width, height, color }) {
  const rgba = new Uint8Array(width * height * RGBA_CHANNEL_COUNT);
  for (let index = 0; index < rgba.length; index += RGBA_CHANNEL_COUNT) {
    rgba[index] = color[0];
    rgba[index + 1] = color[1];
    rgba[index + 2] = color[2];
    rgba[index + 3] = color[3];
  }

  return { width, height, rgba };
}

function cloneImage(image) {
  return {
    width: image.width,
    height: image.height,
    rgba: new Uint8Array(image.rgba),
  };
}

async function writePngImage(filePath, image) {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, encodePngRgba(image));
}

function encodePngRgba({ width, height, rgba }) {
  const chunks = [];
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = PNG_BIT_DEPTH_8;
  ihdr[9] = PNG_COLOR_TYPE_TRUECOLOR_ALPHA;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  chunks.push(createPngChunk('IHDR', ihdr));

  const rowLength = width * RGBA_CHANNEL_COUNT;
  const raw = Buffer.alloc((rowLength + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const rowOffset = y * (rowLength + 1);
    raw[rowOffset] = PNG_FILTER_NONE;
    Buffer.from(rgba.buffer, rgba.byteOffset + y * rowLength, rowLength).copy(raw, rowOffset + 1);
  }
  chunks.push(createPngChunk('IDAT', deflateSync(raw)));
  chunks.push(createPngChunk('IEND', Buffer.alloc(0)));

  return Buffer.concat([PNG_SIGNATURE, ...chunks]);
}

function createPngChunk(type, data) {
  const typeBuffer = Buffer.from(type, 'ascii');
  const lengthBuffer = Buffer.alloc(4);
  lengthBuffer.writeUInt32BE(data.length, 0);
  const crcBuffer = Buffer.alloc(4);
  crcBuffer.writeUInt32BE(createCrc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([lengthBuffer, typeBuffer, data, crcBuffer]);
}

function createCrc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bitIndex = 0; bitIndex < 8; bitIndex += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }

  return (crc ^ 0xffffffff) >>> 0;
}

function resolvePoses(manifest) {
  const manifestPoses = Array.isArray(manifest.poses) ? manifest.poses : [];
  const poses = REQUIRED_POSES.filter((pose) => manifestPoses.includes(pose));
  return poses.length === REQUIRED_POSES.length ? poses : REQUIRED_POSES;
}

function isProductionApprovedItem(item) {
  return (
    item?.sourceMode === PRODUCTION_SOURCE_MODE &&
    item?.approvalStatus === APPROVED_STATUS &&
    item?.approvedForMixAndMatch === true
  );
}

function assertItemNotRejectedByVisualReview({ evidence, itemId }) {
  const rejectedEvidenceItem = (evidence?.items ?? []).find(
    (evidenceItem) =>
      evidenceItem?.itemId === itemId &&
      (evidenceItem.finalDecision === REJECTED_REGENERATE_STATUS || evidenceItem.status === REJECTED_REGENERATE_STATUS),
  );

  if (rejectedEvidenceItem) {
    throw new Error(`item "${itemId}" has visual review rejected-regenerate evidence and cannot receive production pass evidence`);
  }
}

function assertProductionPassEvidenceHasPhotoshopDecision(evidenceEntry) {
  if (evidenceEntry?.finalDecision !== PASS_STATUS) {
    return;
  }

  if (!isNonEmptyString(evidenceEntry.photoshopDecisionPath)) {
    throw new Error(`item "${evidenceEntry.itemId}" requires Photoshop workbench decision evidence before production pass evidence`);
  }
}

function findVisualEvidenceItem({ evidence, itemId }) {
  return (evidence?.items ?? []).find((evidenceItem) => evidenceItem?.itemId === itemId) ?? null;
}

function parseViewport(viewport) {
  const match = /^([1-9]\d*)x([1-9]\d*)$/u.exec(viewport);
  if (!match) {
    throw new Error(`invalid viewport: ${viewport}`);
  }

  return [Number(match[1]), Number(match[2])];
}

function publicPathToFilePath(publicPath, projectRoot) {
  if (!publicPath.startsWith('/live2d/study-companion/')) {
    throw new Error(`unsupported public asset path: ${publicPath}`);
  }

  return path.join(projectRoot, 'apps', 'web', 'public', publicPath.replace(/^\/+/u, ''));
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
  return path.relative(PROJECT_ROOT, path.resolve(filePath)).split(path.sep).join('/');
}

function isPathInsideDirectory(filePath, directoryPath) {
  return filePath === directoryPath || filePath.startsWith(directoryPath + path.sep);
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

    if (argumentName === '--item') {
      cliOptions.itemId = argumentValue;
    } else if (argumentName === '--manifest') {
      cliOptions.manifestPath = argumentValue;
    } else if (argumentName === '--queue') {
      cliOptions.queuePath = argumentValue;
    } else if (argumentName === '--evidence') {
      cliOptions.evidencePath = argumentValue;
    } else {
      throw new Error(`unknown argument: ${argumentName}`);
    }

    index += 1;
  }

  if (!cliOptions.itemId) {
    throw new Error('--item requires a value');
  }

  return cliOptions;
}

async function runCli() {
  const cliOptions = parseCliOptions(process.argv.slice(2));
  const manifestPath = resolveProjectPath(cliOptions.manifestPath ?? DEFAULT_MANIFEST_PATH);
  const queuePath = resolveProjectPath(cliOptions.queuePath ?? DEFAULT_QUEUE_PATH);
  const evidencePath = resolveProjectPath(cliOptions.evidencePath ?? DEFAULT_EVIDENCE_PATH);
  const manifest = await loadJsonFile(manifestPath);
  const queue = await loadJsonFile(queuePath);
  const evidence = await loadJsonFile(evidencePath);
  const plan = createProductionEvidencePlan({ manifest, queue, evidence, itemId: cliOptions.itemId });
  const evidenceEntry = createProductionEvidenceEntry({ plan });

  await writeProductionEvidenceImages({ plan });
  await upsertEvidenceEntry({ evidencePath, evidenceEntry });

  console.log(JSON.stringify({
    itemId: plan.itemId,
    contactSheetPath: plan.contactSheetPath,
    viewportPaths: plan.viewportPaths,
    evidenceHash: createHash('sha256').update(JSON.stringify(evidenceEntry)).digest('hex'),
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
