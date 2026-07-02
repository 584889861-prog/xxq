import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const skeletalCompanionPath = resolve(dirname(fileURLToPath(import.meta.url)), 'SkeletalStudyCompanion.tsx');
const webRootPath = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const skeletalAssetDirectoryPath = resolve(webRootPath, 'public', 'live2d', 'skeletal-companion');
const requiredSkeletalAssetFilenames = [
  'base-body.png',
  'base-head.png',
  'hair-back.png',
  'hair-bangs.png',
  'face-features.png',
  'headwear-yellow-helmet.png',
  'accessories-round-glasses.png',
  'clothes-sailor-uniform.png',
  'clothes-navy-skirt.png',
  'shoes-brown-loafers.png',
];

describe('SkeletalStudyCompanion source contracts', () => {
  it('uses only project-owned React and CSS instead of licensed animation runtimes', () => {
    const source = readFileSync(skeletalCompanionPath, 'utf8');

    expect(source).toContain('export function SkeletalStudyCompanion');
    expect(source).not.toContain('@esotericsoftware');
    expect(source).not.toContain('spine-pixi');
    expect(source).not.toContain('pixi.js');
    expect(source).not.toContain('DragonBones');
    expect(source).not.toContain('rive');
  });

  it('defines explicit bones, wardrobe slots, and attachments for deterministic alignment', () => {
    const source = readFileSync(skeletalCompanionPath, 'utf8');

    expect(source).toContain('SKELETAL_COMPANION_BONES');
    expect(source).toContain('SKELETAL_COMPANION_ASSET_BASE_PATH');
    expect(source).toContain("'torso'");
    expect(source).toContain("'head'");
    expect(source).toContain("'leftArm'");
    expect(source).toContain("'rightArm'");
    expect(source).toContain('SKELETAL_COMPANION_WARDROBE_ATTACHMENTS');
    expect(source).toContain("'headwear/yellow-helmet'");
    expect(source).toContain("'accessories/round-glasses'");
    expect(source).toContain("'clothes/sailor-uniform'");
    expect(source).toContain("'shoes/brown-loafers'");
  });

  it('keeps every skeletal slot backed by a project-owned transparent PNG asset', () => {
    const source = readFileSync(skeletalCompanionPath, 'utf8');

    for (const assetFilename of requiredSkeletalAssetFilenames) {
      expect(source).toContain(assetFilename);
      expect(existsSync(resolve(skeletalAssetDirectoryPath, assetFilename))).toBe(true);
    }
  });

  it('maps practice poses to CSS variables for pseudo-3D skeletal motion', () => {
    const source = readFileSync(skeletalCompanionPath, 'utf8');

    expect(source).toContain('SKELETAL_COMPANION_POSE_PARAMETERS');
    expect(source).toContain("idle: {");
    expect(source).toContain("correct: {");
    expect(source).toContain("thinking: {");
    expect(source).toContain("cheer: {");
    expect(source).toContain('createSkeletalCompanionStyle');
    expect(source).toContain('live2dStudyCompanionSkeletonSlot');
  });
});
