import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { createCompanionOutfitExtractionSourceMap } from './create-companion-outfit-extraction-source-map.mjs';

const SOURCE_OUTFIT_MAP = new Map([['top:sailor-top', 'full-sailor']]);

test('marks existing full outfit sources as source-image edit targets only', async () => {
  const fixture = await createFixtureProject({ createFullOutfitSource: true });
  const sourceMap = await createCompanionOutfitExtractionSourceMap({
    projectRoot: fixture.projectRoot,
    manifestPath: fixture.manifestPath,
    sourceOutfitMap: SOURCE_OUTFIT_MAP,
  });
  const fullOutfitSource = sourceMap.items[0].poses[0].fullOutfitSource;

  assert.equal(fullOutfitSource.exists, true);
  assert.equal(fullOutfitSource.referenceRole, 'source-image-edit-target-only');
  assert.equal(fullOutfitSource.geometryAuthority, false);
  assert.equal(fullOutfitSource.missingReason, null);
  assert.equal(fullOutfitSource.allowedUses.includes('source-image-edit-target'), true);
  assert.equal(fullOutfitSource.allowedUses.includes('same-coordinate-pixel-copy'), true);
  assert.equal(fullOutfitSource.allowedUses.includes('garment-construction-reference'), false);
  assert.equal(fullOutfitSource.forbiddenUses.includes('pose-geometry'), true);
  assert.equal(fullOutfitSource.forbiddenUses.includes('garment-construction-reference'), true);
  assert.equal(fullOutfitSource.forbiddenUses.includes('reference-only-prompting'), true);
  assert.equal(fullOutfitSource.forbiddenUses.includes('hidden-backside-inference'), true);
});

test('records a missing reason when the full outfit source is unavailable', async () => {
  const fixture = await createFixtureProject({ createFullOutfitSource: false });
  const sourceMap = await createCompanionOutfitExtractionSourceMap({
    projectRoot: fixture.projectRoot,
    manifestPath: fixture.manifestPath,
    sourceOutfitMap: SOURCE_OUTFIT_MAP,
  });
  const fullOutfitSource = sourceMap.items[0].poses[0].fullOutfitSource;

  assert.equal(fullOutfitSource.exists, false);
  assert.equal(fullOutfitSource.referenceRole, 'missing');
  assert.equal(fullOutfitSource.geometryAuthority, false);
  assert.equal(fullOutfitSource.missingReason, 'full-outfit-source-not-found');
});

test('includes the safe base policy and keeps base pose geometry authority explicit', async () => {
  const fixture = await createFixtureProject({ createFullOutfitSource: true });
  const sourceMap = await createCompanionOutfitExtractionSourceMap({
    projectRoot: fixture.projectRoot,
    manifestPath: fixture.manifestPath,
    sourceOutfitMap: SOURCE_OUTFIT_MAP,
  });
  const safeBasePolicy = sourceMap.sourceAuthorityPolicy.basePoseAndAnchors.safeBasePolicy;

  assert.equal(sourceMap.summary.safeBasePolicyPresent, true);
  assert.equal(safeBasePolicy.policyId, 'neutral-opaque-base-reference-v1');
  assert.equal(safeBasePolicy.nudeOrUndressedBaseGenerationAllowed, false);
  assert.equal(safeBasePolicy.allowedBaseReferences.includes('neutral-opaque-base'), true);
  assert.equal(safeBasePolicy.mustNotGenerate.includes('nude-body'), true);
  assert.equal(sourceMap.baseSources.byPose.idle.referenceRole, 'geometry-authority-safe-base');
  assert.equal(sourceMap.baseSources.byPose.idle.geometryAuthority, true);
});

async function createFixtureProject({ createFullOutfitSource }) {
  const projectRoot = await mkdtemp(path.join(tmpdir(), 'companion-source-map-'));
  const manifestPath = resolveFixturePath(projectRoot, 'apps/web/public/live2d/study-companion/wardrobe-manifest.json');
  const manifest = {
    schemaVersion: 1,
    assetRoot: '/live2d/study-companion',
    canvas: {
      width: 1024,
      height: 1024,
    },
    poses: ['idle'],
    templateAnchors: {
      idle: {
        head: {
          x: 512,
          y: 206,
        },
      },
    },
    items: [
      {
        id: 'sailor-top',
        slot: 'top',
        label: 'Sailor top',
        sourceMode: 'imagegen-layer',
        approvedForMixAndMatch: true,
        parts: [
          {
            id: 'top',
            drawOrder: 500,
            anchorSetId: 'top-template',
            maskId: 'body-front',
            imagePattern: '/live2d/study-companion/layers-imagegen/top/sailor-top/q-companion-{pose}.png',
          },
        ],
      },
    ],
  };

  await writeFixtureFile(manifestPath, JSON.stringify(manifest, null, 2));
  await writeFixtureFile(
    resolveFixturePath(projectRoot, 'apps/web/public/live2d/study-companion/base/q-companion-base-idle.png'),
    'base',
  );
  await writeFixtureFile(
    resolveFixturePath(projectRoot, 'apps/web/public/live2d/study-companion/layers-imagegen/top/sailor-top/q-companion-idle.png'),
    'layer',
  );

  if (createFullOutfitSource) {
    await writeFixtureFile(
      resolveFixturePath(projectRoot, 'apps/web/public/live2d/study-companion/outfits/full-sailor/q-companion-idle.png'),
      'full outfit',
    );
  }

  return {
    projectRoot,
    manifestPath,
  };
}

async function writeFixtureFile(filePath, content) {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, `${content}\n`, 'utf8');
}

function resolveFixturePath(projectRoot, relativePath) {
  return path.join(projectRoot, ...relativePath.split('/'));
}
