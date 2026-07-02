import test from 'node:test';
import assert from 'node:assert/strict';

import {
  loadCompanionWardrobeManifest,
  validateCompanionWardrobeManifest,
} from './validate-companion-wardrobe-assets.mjs';

const CANONICAL_CANVAS_SIZE = 1024;

test('companion wardrobe manifest follows the asset contract', async () => {
  const manifest = await loadCompanionWardrobeManifest();
  const validationResult = await validateCompanionWardrobeManifest(manifest);

  assert.deepEqual(validationResult.errors, []);
  assert.equal(validationResult.summary.canvas.width, CANONICAL_CANVAS_SIZE);
  assert.equal(validationResult.summary.canvas.height, CANONICAL_CANVAS_SIZE);
  assert.ok(validationResult.summary.itemCount > 0);
});
