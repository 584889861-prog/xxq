import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';

import { createCompanionWardrobeAssetAudit } from './audit-companion-wardrobe-assets.mjs';

const EXPECTED_ASSET_ROOTS = [
  'apps/web/public/live2d/study-companion/layers-imagegen',
  'apps/web/public/live2d/study-companion/outfits',
];

test('audits existing companion wardrobe png assets without approving them for production', async () => {
  const audit = await createCompanionWardrobeAssetAudit();

  assert.equal(audit.version, 1);
  assert.equal(audit.productionApproval, 'none');
  assert.equal(new Date(audit.generatedAt).toISOString(), audit.generatedAt);
  assert.deepEqual(audit.scope.assetRoots, EXPECTED_ASSET_ROOTS);
  assert.ok(audit.summary.pngCount > 0);
  assert.ok(audit.summary.totalBytes > 0);
  assert.notEqual(audit.assets.length, 0);
  assert.equal(audit.summary.pngCount, audit.assets.length);
  assert.equal(
    audit.summary.totalBytes,
    audit.assets.reduce((totalBytes, asset) => totalBytes + asset.byteSize, 0),
  );

  const sortedAssetPaths = audit.assets.map((asset) => asset.path).toSorted();
  assert.deepEqual(
    audit.assets.map((asset) => asset.path),
    sortedAssetPaths,
  );

  for (const asset of audit.assets) {
    assert.equal(asset.path.includes('\\'), false);
    assert.equal(path.isAbsolute(asset.path), false);
    assert.equal(/^[A-Za-z]:/u.test(asset.path), false);
    assert.equal(asset.path.toLowerCase().endsWith('.png'), true);
    assert.equal(
      EXPECTED_ASSET_ROOTS.some((expectedAssetRoot) => asset.path.startsWith(`${expectedAssetRoot}/`)),
      true,
    );
  }
});
