import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  createPhotoshopSourcePixelBatch,
  createPhotoshopSourcePixelJsx,
  resolvePhotoshopSourcePixelOutputDirectory,
  writePhotoshopSourcePixelWorkbench,
} from './create-companion-photoshop-source-pixel-workbench.mjs';

const PROJECT_ROOT = path.resolve('D:/IDEA/xqq');
const REQUIRED_POSES = ['idle', 'correct', 'cheer', 'thinking'];

test('creates no-transform Photoshop source-pixel tasks from an extraction batch and recipe', () => {
  const batchDirectoryPath = path.join(
    PROJECT_ROOT,
    'docs/superpowers/audits/photoshop-source-pixel-workbench/top-school-q-v005',
  );
  const photoshopBatch = createPhotoshopSourcePixelBatch({
    batchDirectoryPath,
    projectRoot: PROJECT_ROOT,
    sourcePixelBatch: createSourcePixelBatchFixture(),
    sourcePixelRecipe: createSourcePixelRecipeFixture(),
    savePsd: true,
  });

  assert.equal(photoshopBatch.batchId, 'top-school-q-v005');
  assert.equal(photoshopBatch.itemId, 'school-q');
  assert.equal(photoshopBatch.slot, 'top');
  assert.equal(photoshopBatch.tasks.length, REQUIRED_POSES.length);
  assert.equal(photoshopBatch.sourcePixelPolicy.repaintAllowed, false);
  assert.equal(photoshopBatch.sourcePixelPolicy.resizeAllowed, false);
  assert.equal(photoshopBatch.sourcePixelPolicy.coordinateShiftAllowed, false);
  assert.equal(photoshopBatch.sourcePixelPolicy.operation, 'delete-non-mask-pixels-only');

  for (const task of photoshopBatch.tasks) {
    assert.equal(task.operation, 'source-pixel-mask-delete');
    assert.equal(task.transform.mode, 'none');
    assert.equal(task.transform.scaleXPercent, 100);
    assert.equal(task.transform.scaleYPercent, 100);
    assert.equal(task.transform.offsetX, 0);
    assert.equal(task.transform.offsetY, 0);
    assert.match(task.sourceImagePath, /apps[\\/]web[\\/]public[\\/]live2d[\\/]study-companion[\\/]outfits[\\/]school-q[\\/]q-companion-/u);
    assert.match(task.maskImagePath, /docs[\\/]superpowers[\\/]audits[\\/]source-pixel-extractions[\\/]top-school-q-v005[\\/]layers[\\/]q-companion-/u);
    assert.match(task.layerOutputPath, /docs[\\/]superpowers[\\/]audits[\\/]photoshop-source-pixel-workbench[\\/]top-school-q-v005[\\/]processed-layers[\\/]q-companion-/u);
    assert.match(task.reviewOutputPath, /docs[\\/]superpowers[\\/]audits[\\/]photoshop-source-pixel-workbench[\\/]top-school-q-v005[\\/]review[\\/]q-companion-/u);
    assert.match(task.matchReportPath, /docs[\\/]superpowers[\\/]audits[\\/]photoshop-source-pixel-workbench[\\/]top-school-q-v005[\\/]source-pixel-match-reports[\\/]q-companion-/u);
    assert.match(task.psdOutputPath, /docs[\\/]superpowers[\\/]audits[\\/]photoshop-source-pixel-workbench[\\/]top-school-q-v005[\\/]psd[\\/]q-companion-/u);
    assert.doesNotMatch(task.layerOutputPath, /apps[\\/]web[\\/]public/u);
  }
});

test('routes Photoshop source-pixel outputs outside runtime public assets', () => {
  const batchDirectoryPath = path.join(
    PROJECT_ROOT,
    'docs/superpowers/audits/photoshop-source-pixel-workbench/top-school-q-v005',
  );

  assert.equal(
    resolvePhotoshopSourcePixelOutputDirectory({
      batchDirectoryPath,
      projectRoot: PROJECT_ROOT,
    }),
    path.join(batchDirectoryPath, 'processed-layers'),
  );

  assert.throws(
    () =>
      resolvePhotoshopSourcePixelOutputDirectory({
        batchDirectoryPath,
        projectRoot: PROJECT_ROOT,
        requestedOutputRoot: path.join(
          PROJECT_ROOT,
          'apps/web/public/live2d/study-companion/layers-photoshop-source-pixel',
        ),
      }),
    /Photoshop source-pixel output must stay outside runtime public assets/u,
  );
});

test('rejects source-pixel workbench inputs outside the project root', () => {
  assert.throws(
    () =>
      createPhotoshopSourcePixelBatch({
        batchDirectoryPath: path.join(PROJECT_ROOT, 'docs/superpowers/audits/photoshop-source-pixel-workbench/unsafe'),
        projectRoot: PROJECT_ROOT,
        sourcePixelBatch: createSourcePixelBatchFixture({
          outputLayers: {
            ...createOutputLayersFixture(),
            idle: 'D:/outside/q-companion-idle.png',
          },
        }),
        sourcePixelRecipe: createSourcePixelRecipeFixture(),
      }),
    /maskImagePath:idle resolves outside project root/u,
  );
});

test('creates a Photoshop JSX package without transform, resize, or generative operations', () => {
  const photoshopBatch = createPhotoshopSourcePixelBatch({
    batchDirectoryPath: path.join(
      PROJECT_ROOT,
      'docs/superpowers/audits/photoshop-source-pixel-workbench/top-school-q-v005',
    ),
    projectRoot: PROJECT_ROOT,
    sourcePixelBatch: createSourcePixelBatchFixture(),
    sourcePixelRecipe: createSourcePixelRecipeFixture(),
  });

  const jsx = createPhotoshopSourcePixelJsx({ batch: photoshopBatch });

  assert.match(jsx, /source-pixel deletion workbench/u);
  assert.match(jsx, /source-pixel review workbench/u);
  assert.match(jsx, /use prevalidated source-pixel layer/u);
  assert.match(jsx, /placeFileAsLayer/u);
  assert.match(jsx, /writeTextFile\(photoshopBatch.resultJsonPath/u);
  assert.doesNotMatch(jsx, /applyMaskByAlpha/u);
  assert.doesNotMatch(jsx, /duplicateSourceDocument/u);
  assert.doesNotMatch(jsx, /delete source pixels outside mask/u);
  assert.doesNotMatch(jsx, /selection\.clear\(\)/u);
  assert.doesNotMatch(jsx, /savePng\(outputDocument, task\.layerOutputPath\)/u);
  assert.doesNotMatch(jsx, /ElementPlacement/u);
  assert.doesNotMatch(jsx, /\bresize\b/iu);
  assert.doesNotMatch(jsx, /\btranslate\b/iu);
  assert.doesNotMatch(jsx, /content.?aware/iu);
  assert.doesNotMatch(jsx, /generative/iu);
  assert.doesNotMatch(jsx, /transformLayer/iu);
});

test('creates ExtendScript-compatible trace and result helpers', () => {
  const photoshopBatch = createPhotoshopSourcePixelBatch({
    batchDirectoryPath: path.join(
      PROJECT_ROOT,
      'docs/superpowers/audits/photoshop-source-pixel-workbench/top-school-q-v005',
    ),
    projectRoot: PROJECT_ROOT,
    sourcePixelBatch: createSourcePixelBatchFixture(),
    sourcePixelRecipe: createSourcePixelRecipeFixture(),
  });

  const jsx = createPhotoshopSourcePixelJsx({ batch: photoshopBatch });

  assert.match(jsx, /function createIsoTimestamp/u);
  assert.match(jsx, /getUTCFullYear/u);
  assert.match(jsx, /function stringifyJsonFallback/u);
  assert.match(jsx, /typeof JSON !== "undefined"/u);
  assert.doesNotMatch(jsx, /\.toISOString\(/u);
}
);

test('pre-copies validated source-pixel layers before Photoshop review', async () => {
  const temporaryProjectRoot = await mkdtemp(path.join(tmpdir(), 'companion-photoshop-workbench-'));
  const batchDirectoryPath = path.join(
    temporaryProjectRoot,
    'docs/superpowers/audits/photoshop-source-pixel-workbench/top-school-q-v005',
  );
  const outputLayers = createOutputLayersFixture();

  for (const [pose, outputLayerPath] of Object.entries(outputLayers)) {
    const absoluteOutputLayerPath = path.join(temporaryProjectRoot, outputLayerPath);
    await mkdir(path.dirname(absoluteOutputLayerPath), { recursive: true });
    await writeFile(absoluteOutputLayerPath, `exact-source-pixel-layer-${pose}`);
  }

  const { batch, jsxPath } = await writePhotoshopSourcePixelWorkbench({
    batchDirectoryPath,
    projectRoot: temporaryProjectRoot,
    sourcePixelBatch: createSourcePixelBatchFixture({ outputLayers }),
    sourcePixelRecipe: createSourcePixelRecipeFixture(),
  });

  for (const task of batch.tasks) {
    assert.equal(
      await readFile(task.layerOutputPath, 'utf8'),
      await readFile(task.maskImagePath, 'utf8'),
    );
  }

  const jsx = await readFile(jsxPath, 'utf8');
  assert.doesNotMatch(jsx, /selection\.clear\(\)/u);
});

function createSourcePixelBatchFixture(overrides = {}) {
  return {
    batchId: 'top-school-q-v005',
    itemId: 'school-q',
    slot: 'top',
    outputLayers: createOutputLayersFixture(),
    ...overrides,
  };
}

function createSourcePixelRecipeFixture(overrides = {}) {
  return {
    sourcePattern: 'apps/web/public/live2d/study-companion/outfits/school-q/q-companion-{pose}.png',
    ...overrides,
  };
}

function createOutputLayersFixture() {
  return Object.fromEntries(
    REQUIRED_POSES.map((pose) => [
      pose,
      `docs/superpowers/audits/source-pixel-extractions/top-school-q-v005/layers/q-companion-${pose}.png`,
    ]),
  );
}
