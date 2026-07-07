import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
  validateCompanionImagegenRequestPackages,
} from './validate-companion-imagegen-request-packages.mjs';

test('passes request packages that require single-image source edit execution', async () => {
  const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'imagegen-request-packages-'));
  await writePackageFixture({
    rootDirectory: temporaryDirectory,
    packageName: '2026-07-05-top-school-q-direct-source-extraction-v001',
    taskOverrides: {},
  });

  const report = await validateCompanionImagegenRequestPackages({
    requestPackageDirectory: temporaryDirectory,
    projectRoot: temporaryDirectory,
  });

  assert.equal(report.status, 'pass');
  assert.equal(report.packageCount, 1);
  assert.equal(report.taskCount, 1);
  assert.deepEqual(report.findings, []);
});

test('fails request JSONL lines that are not image edit endpoint envelopes', async () => {
  const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'imagegen-request-packages-'));
  await writePackageFixture({
    rootDirectory: temporaryDirectory,
    packageName: '2026-07-05-top-school-q-direct-source-extraction-v001',
    jsonlMode: 'raw-task',
    taskOverrides: {},
  });

  const report = await validateCompanionImagegenRequestPackages({
    requestPackageDirectory: temporaryDirectory,
    projectRoot: temporaryDirectory,
  });

  assert.equal(report.status, 'fail');
  assert.match(formatFindings(report), /source-edit-jsonl-envelope-required/u);
});

test('fails request JSONL lines that point at regular image generation', async () => {
  const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'imagegen-request-packages-'));
  await writePackageFixture({
    rootDirectory: temporaryDirectory,
    packageName: '2026-07-05-top-school-q-direct-source-extraction-v001',
    jsonlOverrides: {
      url: '/v1/images/generations',
    },
    taskOverrides: {},
  });

  const report = await validateCompanionImagegenRequestPackages({
    requestPackageDirectory: temporaryDirectory,
    projectRoot: temporaryDirectory,
  });

  assert.equal(report.status, 'fail');
  assert.match(formatFindings(report), /source-edit-jsonl-envelope-required/u);
});

test('fails request JSONL bodies without direct source edit execution fields', async () => {
  const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'imagegen-request-packages-'));
  await writePackageFixture({
    rootDirectory: temporaryDirectory,
    packageName: '2026-07-05-top-school-q-direct-source-extraction-v001',
    jsonlBodyOverrides: {
      generationRole: 'optional-style-reference-generation',
      generatorModeRequirement: 'regular-transparent-image-generation',
      operationType: 'image-generation',
      imageSize: '1536x1536',
      size: '1536x1536',
      transparentOutputRequired: false,
      transparentBackground: false,
    },
    taskOverrides: {},
  });

  const report = await validateCompanionImagegenRequestPackages({
    requestPackageDirectory: temporaryDirectory,
    projectRoot: temporaryDirectory,
  });

  assert.equal(report.status, 'fail');
  assert.match(formatFindings(report), /source-edit-execution-contract-required/u);
});

test('fails request packages that can fall back to regular image generation', async () => {
  const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'imagegen-request-packages-'));
  await writePackageFixture({
    rootDirectory: temporaryDirectory,
    packageName: '2026-07-05-top-school-q-direct-source-extraction-v001',
    taskOverrides: {
      sourceImageEditEndpointContract: {
        requiredEndpoint: '/v1/images/generations',
        forbiddenEndpoint: '/v1/images/edits',
      },
    },
  });

  const report = await validateCompanionImagegenRequestPackages({
    requestPackageDirectory: temporaryDirectory,
    projectRoot: temporaryDirectory,
  });

  assert.equal(report.status, 'fail');
  assert.match(formatFindings(report), /source-edit-endpoint-required/u);
  assert.match(formatFindings(report), /generation-endpoint-must-be-forbidden/u);
});

test('fails request packages that expose extra executor input images', async () => {
  const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'imagegen-request-packages-'));
  await writePackageFixture({
    rootDirectory: temporaryDirectory,
    packageName: '2026-07-05-top-school-q-direct-source-extraction-v001',
    taskOverrides: {
      inputImages: [
        createSourceImageFixture(),
        {
          path: 'apps/web/public/live2d/study-companion/base/q-companion-base-idle.png',
          role: 'safe-neutral-opaque-geometry-authority',
          required: true,
          geometryAuthority: true,
        },
      ],
    },
  });

  const report = await validateCompanionImagegenRequestPackages({
    requestPackageDirectory: temporaryDirectory,
    projectRoot: temporaryDirectory,
  });

  assert.equal(report.status, 'fail');
  assert.match(formatFindings(report), /single-edit-target-image-required/u);
  assert.match(formatFindings(report), /executor-geometry-reference-forbidden/u);
});

test('fails request packages that allow source-pixel generation or occluded-region completion', async () => {
  const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'imagegen-request-packages-'));
  await writePackageFixture({
    rootDirectory: temporaryDirectory,
    packageName: '2026-07-05-top-school-q-direct-source-extraction-v001',
    taskOverrides: {
      sourcePixelPolicy: {
        sourcePixelMatchRequired: false,
        generatedClothingPixelsAllowed: true,
        occludedStructureAdditionAllowed: true,
      },
      sourceImageEditContract: {
        sourcePixelMatchRequired: false,
        preserveSameCoordinatePixels: false,
        generatedClothingPixelsAllowed: true,
        occludedRegionCompletionAllowed: true,
        failWhenTrueSourceImageEditUnsupported: false,
      },
    },
  });

  const report = await validateCompanionImagegenRequestPackages({
    requestPackageDirectory: temporaryDirectory,
    projectRoot: temporaryDirectory,
  });

  assert.equal(report.status, 'fail');
  assert.match(formatFindings(report), /source-pixel-policy-required/u);
  assert.match(formatFindings(report), /source-edit-contract-required/u);
});

test('fails request packages that keep deprecated hidden-structure policy keys', async () => {
  const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'imagegen-request-packages-'));
  await writePackageFixture({
    rootDirectory: temporaryDirectory,
    packageName: '2026-07-05-top-school-q-direct-source-extraction-v001',
    taskOverrides: {
      sourcePixelPolicy: {
        hiddenPixelInpaintingAllowed: false,
      },
      sourceImageEditContract: {
        hiddenBacksideStructureAllowed: false,
      },
    },
  });

  const report = await validateCompanionImagegenRequestPackages({
    requestPackageDirectory: temporaryDirectory,
    projectRoot: temporaryDirectory,
  });

  assert.equal(report.status, 'fail');
  assert.match(formatFindings(report), /deprecated-source-edit-policy-key/u);
});

test('fails request packages whose prompts omit person-removal and no-redraw semantics', async () => {
  const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'imagegen-request-packages-'));
  await writePackageFixture({
    rootDirectory: temporaryDirectory,
    packageName: '2026-07-05-top-school-q-direct-source-extraction-v001',
    taskOverrides: {
      positivePrompt: 'Extract a clean top layer.',
      negativePrompt: 'body, background',
    },
  });

  const report = await validateCompanionImagegenRequestPackages({
    requestPackageDirectory: temporaryDirectory,
    projectRoot: temporaryDirectory,
  });

  assert.equal(report.status, 'fail');
  assert.match(formatFindings(report), /source-edit-prompt-semantics-required/u);
});

test('fails request packages whose prompts name forbidden generated-clothing visual concepts', async () => {
  const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'imagegen-request-packages-'));
  await writePackageFixture({
    rootDirectory: temporaryDirectory,
    packageName: '2026-07-05-top-school-q-direct-source-extraction-v001',
    taskOverrides: {
      positivePrompt: [
        'Exact task: remove the character/person subject from Image 1; keep only clothing pixels already visible in Image 1 exactly as they are; change nothing else.',
        'Every non-transparent output pixel must be sampled from the same coordinate of the source image.',
        'Do not regenerate, redesign, redraw, inpaint, complete, expand, smooth, recolor, reinterpret, or invent any clothing structure.',
        'Every unavailable, occluded, or removed-subject area must stay transparent alpha.',
        'Visible front pixels do not authorize rear collar rims or rear sleeve cuffs.',
        'If the executor cannot perform true source-image editing with delete-to-transparent masking, return source-edit-not-supported and produce no image.',
      ].join('\n'),
      negativePrompt: 'body, face, skin, rear sleeve cuff, hollow clothing object',
    },
  });

  const report = await validateCompanionImagegenRequestPackages({
    requestPackageDirectory: temporaryDirectory,
    projectRoot: temporaryDirectory,
  });

  assert.equal(report.status, 'fail');
  assert.match(formatFindings(report), /source-edit-prompt-forbidden-visual-concepts/u);
});

test('fails request packages whose prompts name standalone garment or catalog item concepts', async () => {
  const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'imagegen-request-packages-'));
  await writePackageFixture({
    rootDirectory: temporaryDirectory,
    packageName: '2026-07-05-top-school-q-direct-source-extraction-v001',
    taskOverrides: {
      positivePrompt: [
        'Exact task: remove the character/person subject from Image 1; keep only clothing pixels already visible in Image 1 exactly as they are; change nothing else.',
        'Every non-transparent output pixel must be sampled from the same coordinate of the source image.',
        'Do not regenerate, redesign, redraw, inpaint, complete, expand, smooth, recolor, reinterpret, or invent any clothing structure.',
        'Every unavailable, occluded, or removed-subject area must stay transparent alpha.',
        'A standalone garment or catalog item is not allowed.',
        'If the executor cannot perform true source-image editing with delete-to-transparent masking, return source-edit-not-supported and produce no image.',
      ].join('\n'),
      negativePrompt: 'body, face, skin, non-source pixels, changed source pixels, garment completion',
    },
  });

  const report = await validateCompanionImagegenRequestPackages({
    requestPackageDirectory: temporaryDirectory,
    projectRoot: temporaryDirectory,
  });

  assert.equal(report.status, 'fail');
  assert.match(formatFindings(report), /source-edit-prompt-forbidden-visual-concepts/u);
});

async function writePackageFixture({
  jsonlBodyOverrides = {},
  jsonlMode = 'envelope',
  jsonlOverrides = {},
  rootDirectory,
  packageName,
  taskOverrides,
}) {
  const packageDirectory = path.join(rootDirectory, packageName);
  await mkdir(packageDirectory, { recursive: true });
  const task = {
    taskId: `${packageName}-idle`,
    pose: 'idle',
    generationRole: 'required-visible-garment-extraction',
    generatorModeRequirement: 'native-image-edit-source-pixel-extraction',
    operationType: 'source-image-edit',
    imageSize: '1024x1024',
    transparentOutputRequired: true,
    inputImages: [createSourceImageFixture()],
    sourcePixelPolicy: {
      singleImageEditTargetOnly: true,
      operationScope: 'alpha-mask-subject-removal-only',
      deletePersonKeepTargetWardrobeOnly: true,
      preservedRgbMustMatchSource: true,
      sourcePixelMatchRequired: true,
      standaloneGarmentOutputAllowed: false,
      checkerboardPreviewAllowed: false,
      emptyWearableObjectOutputAllowed: false,
      occludedStructureAdditionAllowed: false,
      sourceVisibleFragmentMaskRequired: true,
      pixelAdditionAllowed: false,
      productReadyGarmentCompletionAllowed: false,
      sourceFreeOpeningFillAllowed: false,
      segmentationOnlyNotGeneration: true,
      sourceClothingPixelsOnly: true,
      occludedPixelInpaintingAllowed: false,
      generatedClothingPixelsAllowed: false,
      sameCoordinateCopyOnly: true,
      sameCoordinateAlphaSegmentationRequired: true,
    },
    sourceImageEditContract: {
      singleImageEditTargetOnly: true,
      sourceImageEditRequired: true,
      disallowTextToImage: true,
      disallowSourceFreeGeneration: true,
      directImageToImageEditRequired: true,
      sourceImageAsEditTargetNotReference: true,
      sourceImageReferenceUsageAllowed: false,
      sourcePixelMatchRequired: true,
      deleteToTransparentMaskOnly: true,
      subjectRemovalOnly: true,
      deletePersonKeepTargetWardrobeOnly: true,
      preserveSameCoordinatePixels: true,
      sparseSourceCoordinateCutoutRequired: true,
      sourceVisibleFragmentMaskRequired: true,
      referenceOnlyPromptingAllowed: false,
      bodyReferenceImagesAllowed: false,
      geometryReferenceImagesAllowed: false,
      auxiliaryReferenceImagesAllowed: false,
      wearableCompletionAllowed: false,
      emptyWearableObjectOutputAllowed: false,
      occludedRegionCompletionAllowed: false,
      occludedStructureAdditionAllowed: false,
      completeWearableOutputAllowed: false,
      pixelAdditionAllowed: false,
      productReadyGarmentCompletionAllowed: false,
      sourceFreeOpeningFillAllowed: false,
      segmentationOnlyNotGeneration: true,
      sourceClothingPixelsOnly: true,
      occludedPixelInpaintingAllowed: false,
      generatedClothingPixelsAllowed: false,
      sameCoordinateCopyOnly: true,
      sameCoordinateAlphaSegmentationRequired: true,
      failWhenTrueSourceImageEditUnsupported: true,
    },
    sourceImageEditEndpointContract: {
      requiredEndpoint: '/v1/images/edits',
      forbiddenEndpoint: '/v1/images/generations',
      requiredInputImageCount: 1,
      editTargetRole: 'full-outfit-visible-garment-extraction-target',
      maskSemantics: 'delete-subject-and-non-target-to-transparent-alpha',
      outputFormat: 'png',
      outputCanvas: '1024x1024',
      transparentBackgroundRequired: true,
      rejectWhenEndpointUnavailable: true,
    },
    positivePrompt: [
      'Exact task: remove the character/person subject from Image 1; keep only clothing pixels already visible in Image 1 exactly as they are; change nothing else.',
      'Every non-transparent output pixel must be sampled from the same coordinate of the source image.',
      'Output may contain only pixels copied from Image 1 at identical coordinates.',
      'This is source-image alpha segmentation only.',
      'Every unavailable, occluded, or removed-subject area must stay transparent alpha.',
      'Visible source pixels authorize no additional pixels; any region that is not already visible at the same coordinates must remain transparent alpha or reject.',
      'If required pixels are not already visible at the same source coordinates in Image 1, return source-image-mismatch and produce no image.',
      'If the executor cannot perform true source-image editing with delete-to-transparent masking, return source-edit-not-supported and produce no image.',
    ].join('\n'),
    negativePrompt: [
      'body',
      'face',
      'skin',
      'non-source pixels',
      'changed source pixels',
      'invalid output',
    ].join(', '),
    ...taskOverrides,
  };
  const requestPackage = {
    batchId: packageName,
    execution: {
      sourceImageEditEndpointContract: task.sourceImageEditEndpointContract,
    },
    tasks: [task],
  };
  const jsonlRequest = jsonlMode === 'raw-task'
    ? task
    : {
        custom_id: task.taskId,
        method: 'POST',
        url: '/v1/images/edits',
        body: {
          ...task,
          prompt: task.positivePrompt,
          size: task.imageSize,
          transparentBackground: task.transparentOutputRequired,
          ...jsonlBodyOverrides,
        },
        ...jsonlOverrides,
      };

  await writeFile(path.join(packageDirectory, 'request-package.json'), `${JSON.stringify(requestPackage, null, 2)}\n`, 'utf8');
  await writeFile(path.join(packageDirectory, 'requests.jsonl'), `${JSON.stringify(jsonlRequest)}\n`, 'utf8');
}

function createSourceImageFixture() {
  return {
    path: 'apps/web/public/live2d/study-companion/outfits/school-q/q-companion-idle.png',
    role: 'full-outfit-visible-garment-extraction-target',
    editTarget: true,
    required: true,
    directImageEditTarget: true,
    pixelAuthority: true,
  };
}

function formatFindings(report) {
  return report.findings.map((finding) => `${finding.code}:${finding.packageName}:${finding.taskId}`).join('\n');
}
