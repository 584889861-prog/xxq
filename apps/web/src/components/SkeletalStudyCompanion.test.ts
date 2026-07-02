import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const skeletalCompanionPath = resolve(dirname(fileURLToPath(import.meta.url)), 'SkeletalStudyCompanion.tsx');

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
