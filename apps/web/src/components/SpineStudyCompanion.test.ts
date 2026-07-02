import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const spineCompanionPath = resolve(dirname(fileURLToPath(import.meta.url)), 'SpineStudyCompanion.tsx');

describe('SpineStudyCompanion source contracts', () => {
  it('loads PixiJS and Spine lazily so practice pages keep their initial bundle lean', () => {
    const source = readFileSync(spineCompanionPath, 'utf8');

    expect(source).toContain("await import('pixi.js')");
    expect(source).toContain("await import('@esotericsoftware/spine-pixi-v8')");
    expect(source).toContain('createSpineApplication');
    expect(source).toContain('loadSpineSkeleton');
    expect(source).toContain('destroySpineApplication');
  });

  it('defines a skeletal wardrobe manifest with fixed slots instead of free-positioned overlays', () => {
    const source = readFileSync(spineCompanionPath, 'utf8');

    expect(source).toContain('SPINE_COMPANION_BASE_SKIN');
    expect(source).toContain('SPINE_COMPANION_WARDROBE_SKINS');
    expect(source).toContain("'headwear/yellow-helmet'");
    expect(source).toContain("'headwear/study-cap'");
    expect(source).toContain("'clothes/sailor-uniform'");
    expect(source).toContain("'accessories/round-glasses'");
    expect(source).toContain("'shoes/brown-loafers'");
    expect(source).toContain('createCombinedWardrobeSkin');
  });

  it('maps practice feedback to Spine animation names while retaining fallback on load failure', () => {
    const source = readFileSync(spineCompanionPath, 'utf8');

    expect(source).toContain('SPINE_COMPANION_ANIMATION_BY_POSE');
    expect(source).toContain("idle: 'idle'");
    expect(source).toContain("correct: 'correct'");
    expect(source).toContain("thinking: 'thinking'");
    expect(source).toContain("cheer: 'cheer'");
    expect(source).toContain('onFallbackRef.current();');
  });
});
