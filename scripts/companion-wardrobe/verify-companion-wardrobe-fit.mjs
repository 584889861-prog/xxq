import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';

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
const REQUIRED_POSES = ['idle', 'correct', 'cheer', 'thinking'];
const CANONICAL_CANVAS_SIZE = 1024;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_COLOR_TYPE_TRUECOLOR = 2;
const PNG_COLOR_TYPE_GRAYSCALE_ALPHA = 4;
const PNG_COLOR_TYPE_TRUECOLOR_ALPHA = 6;
const PNG_FILTER_NONE = 0;
const PNG_FILTER_SUB = 1;
const PNG_FILTER_UP = 2;
const PNG_FILTER_AVERAGE = 3;
const PNG_FILTER_PAETH = 4;
const PNG_RGBA_CHANNEL_COUNT = 4;
const PNG_TRUECOLOR_CHANNEL_COUNT = 3;
const PNG_GRAYSCALE_ALPHA_CHANNEL_COUNT = 2;
const TRANSPARENT_CORNER_SAMPLE_SIZE = 16;
const REQUIRED_ANCHOR_RADIUS = 48;
const HEADWEAR_REQUIRED_ANCHOR_RADIUS = 192;
const HAIR_ACCESSORY_REQUIRED_ANCHOR_RADIUS = 112;
const FORBIDDEN_SKIN_RADIUS = 56;
const FORBIDDEN_SKIN_PIXEL_LIMIT = 24;
const BBOX_EDGE_CLEARANCE_PX = 1;
const TOP_SLOT_ID = 'top';
const TOP_SLOT_REQUIRED_ANCHORS = ['neck', 'shoulderLeft', 'shoulderRight', 'waist'];
const TOP_SLOT_FORBIDDEN_SKIN_ANCHORS = ['head', 'handLeft', 'handRight', 'kneeLeft', 'kneeRight'];
const TOP_SLOT_VERTICAL_BOTTOM_MARGIN = 90;
const TOP_SLOT_HORIZONTAL_MARGIN = 96;
const TOP_SLOT_VERTICAL_TOP_MARGIN = 96;
const BOTTOM_SLOT_ID = 'bottom';
const LEGWEAR_SLOT_ID = 'legwear';
const SOCKS_SLOT_ID = 'socks';
const SHOES_SLOT_ID = 'shoes';
const NECKLACE_SLOT_ID = 'necklace';
const JEWELRY_SLOT_ID = 'jewelry';
const HEADWEAR_SLOT_ID = 'headwear';
const HAIR_ACCESSORY_SLOT_ID = 'hairAccessory';
const ACCESSORY_SLOT_ID = 'accessory';
const HAIR_BACK_SLOT_ID = 'hairBack';
const HAIR_SLOT_ID = 'hair';
const HAIR_FRONT_SLOT_ID = 'hairFront';
const LOWER_BODY_FORBIDDEN_SKIN_ANCHORS = ['head', 'handLeft', 'handRight'];
const FEET_FORBIDDEN_SKIN_ANCHORS = ['head', 'handLeft', 'handRight', 'kneeLeft', 'kneeRight'];
const HEAD_SLOT_FORBIDDEN_SKIN_ANCHORS = ['handLeft', 'handRight', 'kneeLeft', 'kneeRight', 'ankleLeft', 'ankleRight'];
const ACCESSORY_FORBIDDEN_SKIN_ANCHORS = ['head', 'kneeLeft', 'kneeRight', 'ankleLeft', 'ankleRight'];
const ACCESSORY_REQUIRED_ANCHORS = ['handLeft', 'handRight', 'shoulderLeft', 'shoulderRight', 'waist', 'hip'];
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;
const SHA256_PREFIX = 'sha256:';

const SLOT_FIT_PROFILES = {
  [TOP_SLOT_ID]: {
    label: 'top',
    requiredAnchors: TOP_SLOT_REQUIRED_ANCHORS,
    forbiddenSkinAnchors: TOP_SLOT_FORBIDDEN_SKIN_ANCHORS,
    expectedBoundsFactory: createTopSlotExpectedBounds,
  },
  [BOTTOM_SLOT_ID]: {
    label: 'bottom',
    requiredAnchors: ['waist', 'hip'],
    forbiddenSkinAnchors: [...LOWER_BODY_FORBIDDEN_SKIN_ANCHORS, 'footLeft', 'footRight'],
    expectedBoundsFactory: createBottomSlotExpectedBounds,
  },
  [LEGWEAR_SLOT_ID]: {
    label: 'legwear',
    requiredAnchors: ['ankleLeft', 'ankleRight'],
    forbiddenSkinAnchors: LOWER_BODY_FORBIDDEN_SKIN_ANCHORS,
    expectedBoundsFactory: createLegwearSlotExpectedBounds,
  },
  [SOCKS_SLOT_ID]: {
    label: 'socks',
    requiredAnchors: ['ankleLeft', 'ankleRight'],
    forbiddenSkinAnchors: LOWER_BODY_FORBIDDEN_SKIN_ANCHORS,
    expectedBoundsFactory: createLegwearSlotExpectedBounds,
  },
  [SHOES_SLOT_ID]: {
    label: 'shoes',
    requiredAnchors: ['footLeft', 'footRight'],
    forbiddenSkinAnchors: FEET_FORBIDDEN_SKIN_ANCHORS,
    expectedBoundsFactory: createShoesSlotExpectedBounds,
  },
  [NECKLACE_SLOT_ID]: {
    label: 'necklace',
    requiredAnchors: ['neck'],
    forbiddenSkinAnchors: ['head', 'handLeft', 'handRight', 'kneeLeft', 'kneeRight'],
    expectedBoundsFactory: createNecklaceSlotExpectedBounds,
  },
  [JEWELRY_SLOT_ID]: {
    label: 'jewelry',
    requiredAnchorGroups: [['handLeft', 'handRight', 'neck', 'head']],
    forbiddenSkinAnchors: ['kneeLeft', 'kneeRight', 'ankleLeft', 'ankleRight'],
    expectedBoundsFactory: createJewelrySlotExpectedBounds,
  },
  [HEADWEAR_SLOT_ID]: {
    label: 'headwear',
    requiredAnchors: ['head'],
    requiredAnchorRadius: HEADWEAR_REQUIRED_ANCHOR_RADIUS,
    forbiddenSkinAnchors: HEAD_SLOT_FORBIDDEN_SKIN_ANCHORS,
    expectedBoundsFactory: createHeadwearSlotExpectedBounds,
  },
  [HAIR_ACCESSORY_SLOT_ID]: {
    label: 'hairAccessory',
    requiredAnchors: ['head'],
    requiredAnchorRadius: HAIR_ACCESSORY_REQUIRED_ANCHOR_RADIUS,
    forbiddenSkinAnchors: HEAD_SLOT_FORBIDDEN_SKIN_ANCHORS,
    expectedBoundsFactory: createHairAccessorySlotExpectedBounds,
  },
  [ACCESSORY_SLOT_ID]: {
    label: 'accessory',
    requiredAnchorGroups: [ACCESSORY_REQUIRED_ANCHORS],
    forbiddenSkinAnchors: ACCESSORY_FORBIDDEN_SKIN_ANCHORS,
    expectedBoundsFactory: createAccessorySlotExpectedBounds,
  },
  [HAIR_BACK_SLOT_ID]: {
    label: 'hairBack',
    requiredAnchors: ['head'],
    forbiddenSkinAnchors: HEAD_SLOT_FORBIDDEN_SKIN_ANCHORS,
    expectedBoundsFactory: createHeadSlotExpectedBounds,
  },
  [HAIR_SLOT_ID]: {
    label: 'hair',
    requiredAnchors: ['head'],
    forbiddenSkinAnchors: HEAD_SLOT_FORBIDDEN_SKIN_ANCHORS,
    expectedBoundsFactory: createHeadSlotExpectedBounds,
  },
  [HAIR_FRONT_SLOT_ID]: {
    label: 'hairFront',
    requiredAnchors: ['head'],
    forbiddenSkinAnchors: HEAD_SLOT_FORBIDDEN_SKIN_ANCHORS,
    expectedBoundsFactory: createHeadSlotExpectedBounds,
  },
};

export async function loadJsonFile(filePath) {
  return JSON.parse(await readFile(filePath, 'utf8'));
}

export async function verifyWardrobeFitBatch({
  manifest,
  slot,
  imagePaths,
  projectRoot = PROJECT_ROOT,
  templateAnchors = manifest?.templateAnchors,
}) {
  const poseResults = {};

  for (const [pose, imagePath] of Object.entries(imagePaths)) {
    try {
      poseResults[pose] = await verifyWardrobeFitPose({
        manifest,
        pose,
        slot,
        imagePath,
        projectRoot,
        templateAnchors,
      });
    } catch (error) {
      poseResults[pose] = createFailedPoseReadResult({ imagePath, error });
    }
  }

  const errors = Object.values(poseResults).flatMap((poseResult) => poseResult.errors);
  const warnings = Object.values(poseResults).flatMap((poseResult) => poseResult.warnings);

  return {
    status: errors.length > 0 ? 'fail' : 'pass',
    slot,
    checkedPoseCount: Object.keys(poseResults).length,
    errors,
    warnings,
    poses: poseResults,
  };
}

function createFailedPoseReadResult({ imagePath, error }) {
  const message = error instanceof Error ? error.message : String(error);

  return {
    status: 'fail',
    imagePath,
    sha256: null,
    width: null,
    height: null,
    colorType: null,
    hasAlpha: false,
    visibleAlphaPixels: 0,
    partialAlphaPixels: 0,
    visibleBBox: null,
    cornerVisibleAlphaPixels: {
      topLeft: null,
      topRight: null,
      bottomLeft: null,
      bottomRight: null,
    },
    errors: [createCheckError('image-read-failed', `failed to read ${imagePath}: ${message}`)],
    warnings: [],
  };
}

export async function verifyWardrobeFitPose({
  manifest,
  pose,
  slot,
  imagePath,
  projectRoot = PROJECT_ROOT,
  templateAnchors = manifest?.templateAnchors,
}) {
  const errors = [];
  const warnings = [];
  const resolvedImagePath = resolveProjectInputPath(projectRoot, imagePath);
  const pngPixels = await readPngRgbaPixels(resolvedImagePath);
  const pngAnalysis = analyzeRgbaPixels(pngPixels);
  const poseAnchors = templateAnchors?.[pose] ?? manifest?.templateAnchors?.[pose] ?? {};

  if (pngPixels.width !== CANONICAL_CANVAS_SIZE || pngPixels.height !== CANONICAL_CANVAS_SIZE) {
    errors.push(
      createCheckError(
        'canvas-size-mismatch',
        `${formatPosePath(pose, imagePath)} must be ${CANONICAL_CANVAS_SIZE}x${CANONICAL_CANVAS_SIZE}, got ${pngPixels.width}x${pngPixels.height}`,
      ),
    );
  }

  if (!pngPixels.hasAlpha) {
    errors.push(createCheckError('missing-alpha-channel', `${formatPosePath(pose, imagePath)} must include alpha`));
  }

  for (const [cornerName, visiblePixelCount] of Object.entries(pngAnalysis.cornerVisibleAlphaPixels)) {
    if (visiblePixelCount > 0) {
      errors.push(
        createCheckError(
          'corner-alpha-visible',
          `${formatPosePath(pose, imagePath)} ${cornerName} corner has ${visiblePixelCount} visible alpha pixels`,
        ),
      );
    }
  }

  if (pngAnalysis.visibleAlphaPixels === 0) {
    errors.push(createCheckError('empty-alpha', `${formatPosePath(pose, imagePath)} has no visible alpha pixels`));
  }

  if (pngAnalysis.visibleBBox && doesBBoxTouchCanvasEdge(pngAnalysis.visibleBBox, pngPixels)) {
    errors.push(
      createCheckError(
        'bbox-touches-canvas-edge',
        `${formatPosePath(pose, imagePath)} visible bbox touches the canvas edge`,
      ),
    );
  }

  verifySlotFitProfile({
    errors,
    imagePath,
    pose,
    poseAnchors,
    pngAnalysis,
    pngPixels,
    slot,
    warnings,
  });

  return {
    status: errors.length > 0 ? 'fail' : 'pass',
    imagePath: normalizeProjectRelativePath(projectRoot, resolvedImagePath),
    sha256: `${SHA256_PREFIX}${createHash('sha256').update(await readFile(resolvedImagePath)).digest('hex')}`,
    width: pngPixels.width,
    height: pngPixels.height,
    colorType: pngPixels.colorType,
    hasAlpha: pngPixels.hasAlpha,
    visibleAlphaPixels: pngAnalysis.visibleAlphaPixels,
    partialAlphaPixels: pngAnalysis.partialAlphaPixels,
    visibleBBox: pngAnalysis.visibleBBox,
    cornerVisibleAlphaPixels: pngAnalysis.cornerVisibleAlphaPixels,
    errors,
    warnings,
  };
}

export async function readPngRgbaPixels(filePath) {
  const pngBuffer = await readFile(filePath);

  if (!pngBuffer.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) {
    throw new Error('input file is not a PNG');
  }

  let cursor = PNG_SIGNATURE.length;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlaceMethod = 0;
  const idatChunks = [];

  while (cursor < pngBuffer.length) {
    const chunkLength = pngBuffer.readUInt32BE(cursor);
    const chunkType = pngBuffer.subarray(cursor + 4, cursor + 8).toString('ascii');
    const chunkDataStart = cursor + 8;
    const chunkDataEnd = chunkDataStart + chunkLength;
    const chunkData = pngBuffer.subarray(chunkDataStart, chunkDataEnd);

    if (chunkType === 'IHDR') {
      width = chunkData.readUInt32BE(0);
      height = chunkData.readUInt32BE(4);
      bitDepth = chunkData[8] ?? 0;
      colorType = chunkData[9] ?? 0;
      interlaceMethod = chunkData[12] ?? 0;
    } else if (chunkType === 'IDAT') {
      idatChunks.push(chunkData);
    } else if (chunkType === 'IEND') {
      break;
    }

    cursor = chunkDataEnd + 4;
  }

  if (bitDepth !== 8) {
    throw new Error('only 8-bit PNG files are supported');
  }

  if (interlaceMethod !== 0) {
    throw new Error('interlaced PNG files are not supported');
  }

  const channelCount = resolvePngChannelCount(colorType);
  const inflatedPixels = inflateSync(Buffer.concat(idatChunks));
  const rgba = decodePngScanlines({
    inflatedPixels,
    width,
    height,
    channelCount,
    colorType,
  });

  return {
    width,
    height,
    colorType,
    hasAlpha: colorType === PNG_COLOR_TYPE_TRUECOLOR_ALPHA || colorType === PNG_COLOR_TYPE_GRAYSCALE_ALPHA,
    rgba,
  };
}

function decodePngScanlines({ inflatedPixels, width, height, channelCount, colorType }) {
  const scanlineLength = width * channelCount;
  const reconstructedPixels = Buffer.alloc(width * height * channelCount);
  let sourceOffset = 0;

  for (let rowIndex = 0; rowIndex < height; rowIndex += 1) {
    const filterType = inflatedPixels[sourceOffset];
    sourceOffset += 1;

    const rowStart = rowIndex * scanlineLength;
    const previousRowStart = rowStart - scanlineLength;

    for (let columnOffset = 0; columnOffset < scanlineLength; columnOffset += 1) {
      const rawByte = inflatedPixels[sourceOffset + columnOffset] ?? 0;
      const leftByte = columnOffset >= channelCount ? reconstructedPixels[rowStart + columnOffset - channelCount] ?? 0 : 0;
      const aboveByte = rowIndex > 0 ? reconstructedPixels[previousRowStart + columnOffset] ?? 0 : 0;
      const upperLeftByte =
        rowIndex > 0 && columnOffset >= channelCount
          ? reconstructedPixels[previousRowStart + columnOffset - channelCount] ?? 0
          : 0;

      reconstructedPixels[rowStart + columnOffset] = unfilterPngByte({
        filterType,
        rawByte,
        leftByte,
        aboveByte,
        upperLeftByte,
      });
    }

    sourceOffset += scanlineLength;
  }

  if (colorType === PNG_COLOR_TYPE_TRUECOLOR_ALPHA) {
    return reconstructedPixels;
  }

  if (colorType === PNG_COLOR_TYPE_TRUECOLOR) {
    return convertTruecolorToRgba({ reconstructedPixels, width, height });
  }

  return convertGrayAlphaToRgba({ reconstructedPixels, width, height });
}

function convertTruecolorToRgba({ reconstructedPixels, width, height }) {
  const rgba = Buffer.alloc(width * height * PNG_RGBA_CHANNEL_COUNT);

  for (let pixelIndex = 0; pixelIndex < width * height; pixelIndex += 1) {
    const truecolorOffset = pixelIndex * PNG_TRUECOLOR_CHANNEL_COUNT;
    const rgbaOffset = pixelIndex * PNG_RGBA_CHANNEL_COUNT;

    rgba[rgbaOffset] = reconstructedPixels[truecolorOffset] ?? 0;
    rgba[rgbaOffset + 1] = reconstructedPixels[truecolorOffset + 1] ?? 0;
    rgba[rgbaOffset + 2] = reconstructedPixels[truecolorOffset + 2] ?? 0;
    rgba[rgbaOffset + 3] = 255;
  }

  return rgba;
}

function convertGrayAlphaToRgba({ reconstructedPixels, width, height }) {
  const rgba = Buffer.alloc(width * height * PNG_RGBA_CHANNEL_COUNT);

  for (let pixelIndex = 0; pixelIndex < width * height; pixelIndex += 1) {
    const gray = reconstructedPixels[pixelIndex * PNG_GRAYSCALE_ALPHA_CHANNEL_COUNT] ?? 0;
    const alpha = reconstructedPixels[pixelIndex * PNG_GRAYSCALE_ALPHA_CHANNEL_COUNT + 1] ?? 0;
    const rgbaOffset = pixelIndex * PNG_RGBA_CHANNEL_COUNT;

    rgba[rgbaOffset] = gray;
    rgba[rgbaOffset + 1] = gray;
    rgba[rgbaOffset + 2] = gray;
    rgba[rgbaOffset + 3] = alpha;
  }

  return rgba;
}

function unfilterPngByte({ filterType, rawByte, leftByte, aboveByte, upperLeftByte }) {
  if (filterType === PNG_FILTER_NONE) {
    return rawByte;
  }

  if (filterType === PNG_FILTER_SUB) {
    return (rawByte + leftByte) & 0xff;
  }

  if (filterType === PNG_FILTER_UP) {
    return (rawByte + aboveByte) & 0xff;
  }

  if (filterType === PNG_FILTER_AVERAGE) {
    return (rawByte + Math.floor((leftByte + aboveByte) / 2)) & 0xff;
  }

  if (filterType === PNG_FILTER_PAETH) {
    return (rawByte + paethPredictor(leftByte, aboveByte, upperLeftByte)) & 0xff;
  }

  throw new Error(`unsupported PNG filter type: ${filterType}`);
}

function paethPredictor(leftByte, aboveByte, upperLeftByte) {
  const estimate = leftByte + aboveByte - upperLeftByte;
  const leftDistance = Math.abs(estimate - leftByte);
  const aboveDistance = Math.abs(estimate - aboveByte);
  const upperLeftDistance = Math.abs(estimate - upperLeftByte);

  if (leftDistance <= aboveDistance && leftDistance <= upperLeftDistance) {
    return leftByte;
  }

  if (aboveDistance <= upperLeftDistance) {
    return aboveByte;
  }

  return upperLeftByte;
}

function resolvePngChannelCount(colorType) {
  if (colorType === PNG_COLOR_TYPE_TRUECOLOR) {
    return PNG_TRUECOLOR_CHANNEL_COUNT;
  }

  if (colorType === PNG_COLOR_TYPE_TRUECOLOR_ALPHA) {
    return PNG_RGBA_CHANNEL_COUNT;
  }

  if (colorType === PNG_COLOR_TYPE_GRAYSCALE_ALPHA) {
    return PNG_GRAYSCALE_ALPHA_CHANNEL_COUNT;
  }

  throw new Error(`unsupported PNG color type: ${colorType}`);
}

function analyzeRgbaPixels({ width, height, rgba }) {
  let visibleAlphaPixels = 0;
  let partialAlphaPixels = 0;
  let minimumX = Number.POSITIVE_INFINITY;
  let minimumY = Number.POSITIVE_INFINITY;
  let maximumX = Number.NEGATIVE_INFINITY;
  let maximumY = Number.NEGATIVE_INFINITY;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const alpha = readAlphaAt({ rgba, width, x, y });

      if (alpha <= 0) {
        continue;
      }

      visibleAlphaPixels += 1;
      if (alpha < 255) {
        partialAlphaPixels += 1;
      }

      minimumX = Math.min(minimumX, x);
      minimumY = Math.min(minimumY, y);
      maximumX = Math.max(maximumX, x);
      maximumY = Math.max(maximumY, y);
    }
  }

  return {
    visibleAlphaPixels,
    partialAlphaPixels,
    visibleBBox:
      visibleAlphaPixels > 0
        ? { minimumX, minimumY, maximumX, maximumY }
        : null,
    cornerVisibleAlphaPixels: countCornerVisibleAlphaPixels({ width, height, rgba }),
  };
}

function verifySlotFitProfile({ errors, imagePath, pose, poseAnchors, pngAnalysis, pngPixels, slot, warnings }) {
  const slotFitProfile = SLOT_FIT_PROFILES[slot];
  if (!slotFitProfile) {
    warnings.push(createCheckWarning('unsupported-slot-profile', `slot "${slot}" has no fit profile yet`));
    return;
  }

  if (pngPixels.width !== CANONICAL_CANVAS_SIZE || pngPixels.height !== CANONICAL_CANVAS_SIZE) {
    return;
  }

  const requiredAnchorResults = (slotFitProfile.requiredAnchors ?? []).map((anchorName) => ({
    anchorName,
    visiblePixelCount: countVisibleAlphaNearAnchor({
      pngPixels,
      anchor: poseAnchors[anchorName],
      radius: slotFitProfile.requiredAnchorRadius ?? REQUIRED_ANCHOR_RADIUS,
    }),
  }));

  for (const requiredAnchorResult of requiredAnchorResults) {
    if (requiredAnchorResult.visiblePixelCount === 0) {
      errors.push(
        createCheckError(
          'missing-required-anchor-coverage',
          `${formatPosePath(pose, imagePath)} ${slotFitProfile.label} layer has no visible alpha near ${requiredAnchorResult.anchorName}`,
          { anchorName: requiredAnchorResult.anchorName },
        ),
      );
    }
  }

  for (const requiredAnchorGroup of slotFitProfile.requiredAnchorGroups ?? []) {
    const visiblePixelCount = requiredAnchorGroup.reduce(
      (totalVisiblePixelCount, anchorName) =>
        totalVisiblePixelCount + countVisibleAlphaNearAnchor({
          pngPixels,
          anchor: poseAnchors[anchorName],
          radius: slotFitProfile.requiredAnchorRadius ?? REQUIRED_ANCHOR_RADIUS,
        }),
      0,
    );

    if (visiblePixelCount === 0) {
      errors.push(
        createCheckError(
          'missing-required-anchor-coverage',
          `${formatPosePath(pose, imagePath)} ${slotFitProfile.label} layer has no visible alpha near any of ${requiredAnchorGroup.join(', ')}`,
          { anchorGroup: requiredAnchorGroup },
        ),
      );
    }
  }

  for (const forbiddenAnchorName of slotFitProfile.forbiddenSkinAnchors ?? []) {
    const forbiddenSkinPixels = countSkinPixelsNearAnchor({
      pngPixels,
      anchor: poseAnchors[forbiddenAnchorName],
      radius: slotFitProfile.forbiddenSkinRadius ?? FORBIDDEN_SKIN_RADIUS,
    });

    if (forbiddenSkinPixels > (slotFitProfile.forbiddenSkinPixelLimit ?? FORBIDDEN_SKIN_PIXEL_LIMIT)) {
      errors.push(
        createCheckError(
          'forbidden-skin-pixels',
          `${formatPosePath(pose, imagePath)} ${slotFitProfile.label} layer has ${forbiddenSkinPixels} skin-colored pixels near ${forbiddenAnchorName}`,
        ),
      );
    }
  }

  if (pngAnalysis.visibleBBox) {
    const expectedBounds = slotFitProfile.expectedBoundsFactory(poseAnchors);

    if (!isBBoxInsideExpectedBounds(pngAnalysis.visibleBBox, expectedBounds)) {
      errors.push(
        createCheckError(
          'bbox-outside-pose-fit',
          `${formatPosePath(pose, imagePath)} visible bbox ${formatBBox(pngAnalysis.visibleBBox)} is outside expected ${slotFitProfile.label} bounds ${formatBBox(expectedBounds)}`,
        ),
      );
    }
  }
}

function createTopSlotExpectedBounds(poseAnchors) {
  const shoulderLeft = poseAnchors.shoulderLeft;
  const shoulderRight = poseAnchors.shoulderRight;
  const handLeft = poseAnchors.handLeft;
  const handRight = poseAnchors.handRight;
  const neck = poseAnchors.neck;
  const hip = poseAnchors.hip;

  const xValues = [shoulderLeft, shoulderRight, handLeft, handRight]
    .filter(isAnchor)
    .map((anchor) => anchor.x);
  const yValues = [shoulderLeft, shoulderRight, handLeft, handRight, neck]
    .filter(isAnchor)
    .map((anchor) => anchor.y);

  return {
    minimumX: Math.max(0, Math.min(...xValues) - TOP_SLOT_HORIZONTAL_MARGIN),
    minimumY: Math.max(0, Math.min(...yValues) - TOP_SLOT_VERTICAL_TOP_MARGIN),
    maximumX: Math.min(CANONICAL_CANVAS_SIZE - 1, Math.max(...xValues) + TOP_SLOT_HORIZONTAL_MARGIN),
    maximumY: Math.min(
      CANONICAL_CANVAS_SIZE - 1,
      (isAnchor(hip) ? hip.y : Math.max(...yValues)) + TOP_SLOT_VERTICAL_BOTTOM_MARGIN,
    ),
  };
}

function createBottomSlotExpectedBounds(poseAnchors) {
  return createExpectedBoundsFromAnchors({
    poseAnchors,
    xAnchorNames: ['waist', 'hip', 'kneeLeft', 'kneeRight', 'ankleLeft', 'ankleRight'],
    minimumYAnchorNames: ['waist'],
    maximumYAnchorNames: ['hip', 'kneeLeft', 'kneeRight', 'ankleLeft', 'ankleRight'],
    horizontalMargin: 112,
    verticalTopMargin: 88,
    verticalBottomMargin: 92,
  });
}

function createLegwearSlotExpectedBounds(poseAnchors) {
  return createExpectedBoundsFromAnchors({
    poseAnchors,
    xAnchorNames: ['hip', 'kneeLeft', 'kneeRight', 'ankleLeft', 'ankleRight', 'footLeft', 'footRight'],
    minimumYAnchorNames: ['waist'],
    maximumYAnchorNames: ['footLeft', 'footRight'],
    horizontalMargin: 96,
    verticalTopMargin: 36,
    verticalBottomMargin: 44,
  });
}

function createShoesSlotExpectedBounds(poseAnchors) {
  return createExpectedBoundsFromAnchors({
    poseAnchors,
    xAnchorNames: ['ankleLeft', 'ankleRight', 'footLeft', 'footRight'],
    minimumYAnchorNames: ['ankleLeft', 'ankleRight', 'footLeft', 'footRight'],
    maximumYAnchorNames: ['footLeft', 'footRight'],
    horizontalMargin: 128,
    verticalTopMargin: 96,
    verticalBottomMargin: 48,
  });
}

function createNecklaceSlotExpectedBounds(poseAnchors) {
  return createExpectedBoundsFromAnchors({
    poseAnchors,
    xAnchorNames: ['neck', 'shoulderLeft', 'shoulderRight'],
    minimumYAnchorNames: ['neck'],
    maximumYAnchorNames: ['neck', 'shoulderLeft', 'shoulderRight'],
    horizontalMargin: 96,
    verticalTopMargin: 72,
    verticalBottomMargin: 90,
  });
}

function createJewelrySlotExpectedBounds(poseAnchors) {
  return createExpectedBoundsFromAnchors({
    poseAnchors,
    xAnchorNames: ['head', 'neck', 'handLeft', 'handRight'],
    minimumYAnchorNames: ['head', 'neck', 'handLeft', 'handRight'],
    maximumYAnchorNames: ['head', 'neck', 'handLeft', 'handRight'],
    horizontalMargin: 88,
    verticalTopMargin: 88,
    verticalBottomMargin: 88,
  });
}

function createHeadSlotExpectedBounds(poseAnchors) {
  return createExpectedBoundsFromAnchors({
    poseAnchors,
    xAnchorNames: ['head', 'shoulderLeft', 'shoulderRight'],
    minimumYAnchorNames: ['head'],
    maximumYAnchorNames: ['head', 'neck', 'shoulderLeft', 'shoulderRight'],
    horizontalMargin: 168,
    verticalTopMargin: 176,
    verticalBottomMargin: 112,
  });
}

function createHeadwearSlotExpectedBounds(poseAnchors) {
  return createExpectedBoundsFromAnchors({
    poseAnchors,
    xAnchorNames: ['head', 'shoulderLeft', 'shoulderRight'],
    minimumYAnchorNames: ['head'],
    maximumYAnchorNames: ['head', 'neck', 'shoulderLeft', 'shoulderRight'],
    horizontalMargin: 168,
    verticalTopMargin: 192,
    verticalBottomMargin: 112,
  });
}

function createHairAccessorySlotExpectedBounds(poseAnchors) {
  return createExpectedBoundsFromAnchors({
    poseAnchors,
    xAnchorNames: ['head', 'shoulderLeft', 'shoulderRight'],
    minimumYAnchorNames: ['head'],
    maximumYAnchorNames: ['head', 'neck'],
    horizontalMargin: 152,
    verticalTopMargin: 152,
    verticalBottomMargin: 96,
  });
}

function createAccessorySlotExpectedBounds(poseAnchors) {
  return createExpectedBoundsFromAnchors({
    poseAnchors,
    xAnchorNames: ['head', 'shoulderLeft', 'shoulderRight', 'waist', 'hip', 'handLeft', 'handRight', 'footLeft', 'footRight'],
    minimumYAnchorNames: ['head', 'handLeft', 'handRight', 'shoulderLeft', 'shoulderRight'],
    maximumYAnchorNames: ['footLeft', 'footRight', 'handLeft', 'handRight', 'hip'],
    horizontalMargin: 152,
    verticalTopMargin: 152,
    verticalBottomMargin: 64,
  });
}

function createExpectedBoundsFromAnchors({
  poseAnchors,
  xAnchorNames,
  minimumYAnchorNames,
  maximumYAnchorNames,
  horizontalMargin,
  verticalTopMargin,
  verticalBottomMargin,
}) {
  const xValues = collectAnchorAxisValues({ poseAnchors, anchorNames: xAnchorNames, axis: 'x' });
  const minimumYValues = collectAnchorAxisValues({ poseAnchors, anchorNames: minimumYAnchorNames, axis: 'y' });
  const maximumYValues = collectAnchorAxisValues({ poseAnchors, anchorNames: maximumYAnchorNames, axis: 'y' });

  if (xValues.length === 0 || minimumYValues.length === 0 || maximumYValues.length === 0) {
    return {
      minimumX: 0,
      minimumY: 0,
      maximumX: CANONICAL_CANVAS_SIZE - 1,
      maximumY: CANONICAL_CANVAS_SIZE - 1,
    };
  }

  return {
    minimumX: clampCanvasCoordinate(Math.min(...xValues) - horizontalMargin),
    minimumY: clampCanvasCoordinate(Math.min(...minimumYValues) - verticalTopMargin),
    maximumX: clampCanvasCoordinate(Math.max(...xValues) + horizontalMargin),
    maximumY: clampCanvasCoordinate(Math.max(...maximumYValues) + verticalBottomMargin),
  };
}

function collectAnchorAxisValues({ poseAnchors, anchorNames, axis }) {
  return anchorNames
    .map((anchorName) => poseAnchors[anchorName])
    .filter(isAnchor)
    .map((anchor) => anchor[axis]);
}

function clampCanvasCoordinate(value) {
  return Math.max(0, Math.min(CANONICAL_CANVAS_SIZE - 1, Math.round(value)));
}

function countCornerVisibleAlphaPixels({ width, height, rgba }) {
  return {
    topLeft: countVisibleAlphaInRect({ width, rgba, rect: [0, 0, TRANSPARENT_CORNER_SAMPLE_SIZE, TRANSPARENT_CORNER_SAMPLE_SIZE] }),
    topRight: countVisibleAlphaInRect({
      width,
      rgba,
      rect: [width - TRANSPARENT_CORNER_SAMPLE_SIZE, 0, width, TRANSPARENT_CORNER_SAMPLE_SIZE],
    }),
    bottomLeft: countVisibleAlphaInRect({
      width,
      rgba,
      rect: [0, height - TRANSPARENT_CORNER_SAMPLE_SIZE, TRANSPARENT_CORNER_SAMPLE_SIZE, height],
    }),
    bottomRight: countVisibleAlphaInRect({
      width,
      rgba,
      rect: [
        width - TRANSPARENT_CORNER_SAMPLE_SIZE,
        height - TRANSPARENT_CORNER_SAMPLE_SIZE,
        width,
        height,
      ],
    }),
  };
}

function countVisibleAlphaNearAnchor({ pngPixels, anchor, radius }) {
  if (!isAnchor(anchor)) {
    return 0;
  }

  return countVisibleAlphaInCircle({
    pngPixels,
    centerX: anchor.x,
    centerY: anchor.y,
    radius,
  });
}

function countSkinPixelsNearAnchor({ pngPixels, anchor, radius }) {
  if (!isAnchor(anchor)) {
    return 0;
  }

  const minimumX = Math.max(0, Math.floor(anchor.x - radius));
  const maximumX = Math.min(pngPixels.width - 1, Math.ceil(anchor.x + radius));
  const minimumY = Math.max(0, Math.floor(anchor.y - radius));
  const maximumY = Math.min(pngPixels.height - 1, Math.ceil(anchor.y + radius));
  let skinPixelCount = 0;

  for (let y = minimumY; y <= maximumY; y += 1) {
    for (let x = minimumX; x <= maximumX; x += 1) {
      const distance = Math.hypot(x - anchor.x, y - anchor.y);
      if (distance > radius) {
        continue;
      }

      const rgbaOffset = (y * pngPixels.width + x) * PNG_RGBA_CHANNEL_COUNT;
      const alpha = pngPixels.rgba[rgbaOffset + 3] ?? 0;
      if (alpha > 0 && isSkinColoredPixel({
        red: pngPixels.rgba[rgbaOffset] ?? 0,
        green: pngPixels.rgba[rgbaOffset + 1] ?? 0,
        blue: pngPixels.rgba[rgbaOffset + 2] ?? 0,
      })) {
        skinPixelCount += 1;
      }
    }
  }

  return skinPixelCount;
}

function countVisibleAlphaInCircle({ pngPixels, centerX, centerY, radius }) {
  const minimumX = Math.max(0, Math.floor(centerX - radius));
  const maximumX = Math.min(pngPixels.width - 1, Math.ceil(centerX + radius));
  const minimumY = Math.max(0, Math.floor(centerY - radius));
  const maximumY = Math.min(pngPixels.height - 1, Math.ceil(centerY + radius));
  let visiblePixelCount = 0;

  for (let y = minimumY; y <= maximumY; y += 1) {
    for (let x = minimumX; x <= maximumX; x += 1) {
      const distance = Math.hypot(x - centerX, y - centerY);
      if (distance <= radius && readAlphaAt({ rgba: pngPixels.rgba, width: pngPixels.width, x, y }) > 0) {
        visiblePixelCount += 1;
      }
    }
  }

  return visiblePixelCount;
}

function countVisibleAlphaInRect({ width, rgba, rect }) {
  const [minimumX, minimumY, maximumX, maximumY] = rect;
  let visiblePixelCount = 0;

  for (let y = minimumY; y < maximumY; y += 1) {
    for (let x = minimumX; x < maximumX; x += 1) {
      if (readAlphaAt({ rgba, width, x, y }) > 0) {
        visiblePixelCount += 1;
      }
    }
  }

  return visiblePixelCount;
}

function readAlphaAt({ rgba, width, x, y }) {
  return rgba[(y * width + x) * PNG_RGBA_CHANNEL_COUNT + 3] ?? 0;
}

function isSkinColoredPixel({ red, green, blue }) {
  return (
    red >= 205 &&
    green >= 135 &&
    green <= 225 &&
    blue >= 105 &&
    blue <= 205 &&
    red > green &&
    green >= blue &&
    red - blue >= 35
  );
}

function doesBBoxTouchCanvasEdge(visibleBBox, pngPixels) {
  return (
    visibleBBox.minimumX <= BBOX_EDGE_CLEARANCE_PX ||
    visibleBBox.minimumY <= BBOX_EDGE_CLEARANCE_PX ||
    visibleBBox.maximumX >= pngPixels.width - 1 - BBOX_EDGE_CLEARANCE_PX ||
    visibleBBox.maximumY >= pngPixels.height - 1 - BBOX_EDGE_CLEARANCE_PX
  );
}

function isBBoxInsideExpectedBounds(visibleBBox, expectedBounds) {
  return (
    visibleBBox.minimumX >= expectedBounds.minimumX &&
    visibleBBox.minimumY >= expectedBounds.minimumY &&
    visibleBBox.maximumX <= expectedBounds.maximumX &&
    visibleBBox.maximumY <= expectedBounds.maximumY
  );
}

function isAnchor(anchor) {
  return Number.isFinite(anchor?.x) && Number.isFinite(anchor?.y);
}

function createCheckError(code, message, details = {}) {
  return { code, message, ...details };
}

function createCheckWarning(code, message) {
  return { code, message };
}

function formatPosePath(pose, imagePath) {
  return `${pose} ${imagePath}`;
}

function formatBBox(bbox) {
  return `[${bbox.minimumX},${bbox.minimumY},${bbox.maximumX},${bbox.maximumY}]`;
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

function normalizeProjectRelativePath(projectRoot, filePath) {
  return path.relative(projectRoot, filePath).split(path.sep).join('/');
}

function isPathInsideDirectory(filePath, directoryPath) {
  return filePath === directoryPath || filePath.startsWith(directoryPath + path.sep);
}

async function createImagePathsFromQa({ qaPath, projectRoot }) {
  const qaDocument = await loadJsonFile(resolveProjectInputPath(projectRoot, qaPath));
  const imagePaths = {};

  for (const pose of REQUIRED_POSES) {
    const poseEntry = qaDocument.poses?.[pose];
    const alphaPath = poseEntry?.alphaPath ?? poseEntry?.pngPath;
    if (typeof alphaPath === 'string' && alphaPath.length > 0) {
      imagePaths[pose] = alphaPath;
    }
  }

  return {
    qaDocument,
    imagePaths,
  };
}

function createImagePathsFromAssetDirectory(assetDirectory) {
  return Object.fromEntries(
    REQUIRED_POSES.map((pose) => [pose, path.join(assetDirectory, `q-companion-${pose}.png`)]),
  );
}

async function runCli() {
  const cliOptions = parseCliOptions(process.argv.slice(2));
  const manifest = await loadJsonFile(resolveProjectInputPath(PROJECT_ROOT, cliOptions.manifestPath ?? DEFAULT_MANIFEST_PATH));
  const templateAnchors = cliOptions.anchorsPath
    ? await loadTemplateAnchorsOverride({
        anchorsPath: cliOptions.anchorsPath,
        projectRoot: PROJECT_ROOT,
      })
    : manifest.templateAnchors;
  let slot = cliOptions.slot;
  let imagePaths;
  let batchId;

  if (cliOptions.qaPath) {
    const qaInput = await createImagePathsFromQa({ qaPath: cliOptions.qaPath, projectRoot: PROJECT_ROOT });
    slot = qaInput.qaDocument.slot;
    imagePaths = qaInput.imagePaths;
    batchId = qaInput.qaDocument.batchId;
  } else {
    if (!cliOptions.assetDirectory || !slot) {
      throw new Error('--slot and --asset-dir are required when --qa is not provided');
    }
    imagePaths = createImagePathsFromAssetDirectory(cliOptions.assetDirectory);
  }

  const result = await verifyWardrobeFitBatch({
    manifest,
    slot,
    imagePaths,
    projectRoot: PROJECT_ROOT,
    templateAnchors,
  });
  const output = {
    batchId,
    generatedAt: new Date().toISOString(),
    ...result,
  };

  if (cliOptions.outputPath) {
    const resolvedOutputPath = resolveProjectInputPath(PROJECT_ROOT, cliOptions.outputPath);
    await mkdir(path.dirname(resolvedOutputPath), { recursive: true });
    await writeFile(resolvedOutputPath, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
  }

  console.log(JSON.stringify(output, null, 2));
  process.exitCode = output.status === 'pass' ? SUCCESS_EXIT_CODE : FAILURE_EXIT_CODE;
}

function parseCliOptions(args) {
  const options = {};

  for (let index = 0; index < args.length; index += 1) {
    const argumentName = args[index];
    const argumentValue = args[index + 1];

    if (typeof argumentValue !== 'string' || argumentValue.length === 0 || argumentValue.startsWith('--')) {
      throw new Error(`${argumentName} requires a value`);
    }

    if (argumentName === '--manifest') {
      options.manifestPath = argumentValue;
    } else if (argumentName === '--qa') {
      options.qaPath = argumentValue;
    } else if (argumentName === '--slot') {
      options.slot = argumentValue;
    } else if (argumentName === '--asset-dir') {
      options.assetDirectory = argumentValue;
    } else if (argumentName === '--out') {
      options.outputPath = argumentValue;
    } else if (argumentName === '--anchors') {
      options.anchorsPath = argumentValue;
    } else {
      throw new Error(`unknown argument: ${argumentName}`);
    }

    index += 1;
  }

  return options;
}

async function loadTemplateAnchorsOverride({ anchorsPath, projectRoot }) {
  const anchorsDocument = await loadJsonFile(resolveProjectInputPath(projectRoot, anchorsPath));
  if (isPlainObject(anchorsDocument.templateAnchors)) {
    return anchorsDocument.templateAnchors;
  }

  throw new Error('--anchors must point to a JSON file with templateAnchors');
}

function isPlainObject(value) {
  return Object.prototype.toString.call(value) === '[object Object]';
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runCli().catch((error) => {
    assert(error instanceof Error);
    console.error(error.stack ?? error.message);
    process.exitCode = FAILURE_EXIT_CODE;
  });
}
