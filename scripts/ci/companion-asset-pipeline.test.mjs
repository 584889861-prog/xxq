import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..', '..');
const ASSET_PLAN_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'plans',
  '2026-06-30-companion-asset-pipeline.md',
);
const ASSET_MANIFEST_PATH = path.join(
  PROJECT_ROOT,
  'docs',
  'companion-assets',
  'study-companion-outfit-manifest.json',
);
const EXPECTED_OUTFIT_IDS = [
  'street-sailor-pink',
  'yellow-vest-uniform',
  'plaid-jacket-uniform',
  'retro-garden-dress',
  'rabbit-sleepwear',
  'retro-gym-sport',
  'cat-chef',
  'summer-swim',
  'hoodie-backpack',
  'white-lolita',
];
const REQUIRED_PLAN_PHRASES = [
  '资产生成流水线',
  '子代理',
  '透明背景',
  '压缩体积',
  'Web 分层立绘',
  'Cubism/Live2D',
  '人工审核',
  '成年原创角色、轻恋爱、轻暧昧、非露骨',
];
const REQUIRED_REVIEW_CHECKS = [
  'style-consistency',
  'transparent-background',
  'compressed-size',
  'legwear-matches-outfit',
  'safe-adult-original-character',
];
const REQUIRED_POSES = ['idle', 'correct', 'cheer', 'thinking'];
const LEGWEAR_COMPATIBILITY_BY_OUTFIT = {
  'street-sailor-pink': {
    selection: 'white-loose-socks',
    colors: ['white'],
    blackLegwearAllowed: false,
  },
  'yellow-vest-uniform': {
    selection: 'black-knee-socks',
    colors: ['black'],
    blackLegwearAllowed: true,
  },
  'plaid-jacket-uniform': {
    selection: 'black-long-socks',
    colors: ['black'],
    blackLegwearAllowed: true,
  },
  'retro-garden-dress': {
    selection: 'white-short-socks',
    colors: ['white'],
    blackLegwearAllowed: false,
  },
  'rabbit-sleepwear': {
    selection: 'bare-legs',
    colors: ['skin-tone'],
    blackLegwearAllowed: false,
  },
  'retro-gym-sport': {
    selection: 'white-sport-socks',
    colors: ['white'],
    blackLegwearAllowed: false,
  },
  'cat-chef': {
    selection: 'yellow-mismatched-socks',
    colors: ['yellow', 'white'],
    blackLegwearAllowed: false,
  },
  'summer-swim': {
    selection: 'pool-bare-legs',
    colors: ['skin-tone'],
    blackLegwearAllowed: false,
  },
  'hoodie-backpack': {
    selection: 'red-socks',
    colors: ['red'],
    blackLegwearAllowed: false,
  },
  'white-lolita': {
    selection: 'white-pantyhose',
    colors: ['white'],
    blackLegwearAllowed: false,
  },
};

test('companion asset pipeline plan documents generation, review, and integration gates', async () => {
  const plan = await readFile(ASSET_PLAN_PATH, 'utf8');

  assert.match(plan, /^# Companion Asset Pipeline Implementation Plan/mu);
  assert.doesNotMatch(plan, /\b(?:TBD|TODO|待补|待定)\b/u);

  for (const requiredPhrase of REQUIRED_PLAN_PHRASES) {
    assert.match(plan, new RegExp(escapeRegExp(requiredPhrase), 'u'), requiredPhrase);
  }

  for (const outfitId of EXPECTED_OUTFIT_IDS) {
    assert.match(plan, new RegExp(`\\b${escapeRegExp(outfitId)}\\b`, 'u'), outfitId);
  }
});

test('companion asset manifest covers all first-pass outfits with auditable prompts', async () => {
  const manifest = JSON.parse(await readFile(ASSET_MANIFEST_PATH, 'utf8'));

  assert.equal(manifest.schemaVersion, 1);
  assert.equal(manifest.character.ageBoundary, 'adult-original');
  assert.equal(manifest.safety.tone, '成年原创角色、轻恋爱、轻暧昧、非露骨');
  assert.equal(manifest.assetSpec.transparentBackground, true);
  assert.equal(manifest.assetSpec.canvas.width, 1024);
  assert.equal(manifest.assetSpec.canvas.height, 1024);
  assert.equal(manifest.assetSpec.maxPngBytes, 1_200_000);
  assert.deepEqual([...manifest.assetSpec.requiredPoses].sort(), [...REQUIRED_POSES].sort());

  const outfitIds = manifest.outfits.map((outfit) => outfit.id);
  assert.deepEqual(outfitIds.sort(), [...EXPECTED_OUTFIT_IDS].sort());

  for (const outfit of manifest.outfits) {
    assert.equal(typeof outfit.label, 'string', `${outfit.id}: label`);
    assert.ok(outfit.label.length >= 2, `${outfit.id}: label`);
    assert.equal(typeof outfit.sourcePrompt, 'string', `${outfit.id}: sourcePrompt`);
    assert.ok(outfit.sourcePrompt.length >= 40, `${outfit.id}: sourcePrompt`);
    assert.equal(typeof outfit.legwearStrategy, 'string', `${outfit.id}: legwearStrategy`);
    assert.doesNotMatch(outfit.legwearStrategy, /统一.*黑/u, `${outfit.id}: no uniform black legwear`);
    assert.ok(outfit.webLayerSelection, `${outfit.id}: webLayerSelection`);
    assert.ok(outfit.assetFiles.includes('q-companion-idle.png'), `${outfit.id}: idle asset`);

    for (const requiredCheck of REQUIRED_REVIEW_CHECKS) {
      assert.ok(outfit.reviewChecklist.includes(requiredCheck), `${outfit.id}: ${requiredCheck}`);
    }
  }
});

test('companion asset manifest matches legwear to each outfit instead of defaulting to black stockings', async () => {
  const manifest = JSON.parse(await readFile(ASSET_MANIFEST_PATH, 'utf8'));

  for (const outfit of manifest.outfits) {
    const expectedLegwearCompatibility = LEGWEAR_COMPATIBILITY_BY_OUTFIT[outfit.id];
    assert.ok(expectedLegwearCompatibility, `${outfit.id}: expected legwear compatibility`);
    assert.deepEqual(
      outfit.legwearCompatibility,
      expectedLegwearCompatibility,
      `${outfit.id}: explicit legwear compatibility`,
    );
    assert.equal(
      outfit.webLayerSelection.legwear,
      expectedLegwearCompatibility.selection,
      `${outfit.id}: web layer legwear matches compatibility selection`,
    );

    if (!expectedLegwearCompatibility.blackLegwearAllowed) {
      assert.doesNotMatch(
        outfit.legwearStrategy,
        /黑丝|黑色(?:长袜|及膝袜|连裤袜|袜装)/u,
        `${outfit.id}: black legwear is not allowed for this outfit`,
      );
    }
  }
});

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}
