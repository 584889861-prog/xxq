import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const companionPath = resolve(dirname(fileURLToPath(import.meta.url)), 'Live2DStudyCompanion.tsx');
const aiRiggedCompanionPath = resolve(dirname(fileURLToPath(import.meta.url)), 'AiRiggedStudyCompanion.tsx');
const webRootPath = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const aiCompanionAssetDirectoryPath = resolve(webRootPath, 'public', 'live2d', 'study-companion', 'ai-beauty');
const aiRiggedAssetDirectoryPath = resolve(webRootPath, 'public', 'live2d', 'study-companion', 'ai-beauty-rig');
const aiCompanionAssetFilenames = [
  'q-companion-idle.png',
  'q-companion-cheer.png',
  'q-companion-correct.png',
  'q-companion-thinking.png',
];
const aiRiggedAssetFilenames = [
  'head.png',
  'torso.png',
  'left-arm.png',
  'right-arm.png',
  'skirt.png',
  'left-leg.png',
  'right-leg.png',
];

describe('Live2DStudyCompanion source contracts', () => {
  it('uses the self-hosted GPL Live2D model with a generated static fallback', () => {
    const source = readFileSync(companionPath, 'utf8');

    expect(source).toContain("const LIVE2D_MODEL_PATH = '/live2d/shizuku/assets/shizuku.model.json';");
    expect(source).toContain('const COMPANION_OUTFITS');
    expect(source).toContain("q-companion-idle.png");
    expect(source).toContain("q-companion-correct.png");
    expect(source).toContain("await import('l2d-widget')");
    expect(source).toContain('disableLive2DWidgetPointerEvents(widget);');
    expect(source).toContain('live2DCanvas.style.pointerEvents = POINTER_EVENTS_NONE;');
    expect(source).toContain("xqq-study.live2d-companion-visible");
    expect(source).toContain("xqq-study.live2d-companion-outfit");
    expect(source).toContain('widget.destroy()');
  });

  it('defaults to a generated AI beauty rig while retaining Live2D-like parameters', () => {
    const source = readFileSync(companionPath, 'utf8');

    expect(source).toContain("import { AiRiggedStudyCompanion } from './AiRiggedStudyCompanion';");
    expect(source).toContain("const AI_COMPANION_OUTFIT_ID = 'ai-beauty-rig-study-companion';");
    expect(source).toContain('const DEFAULT_COMPANION_OUTFIT_ID = AI_COMPANION_OUTFIT_ID;');
    expect(source).toContain("label: 'AI 美少女骨骼'");
    expect(source).toContain("type: 'aiRig'");
    expect(source).toContain('<AiRiggedStudyCompanion');
    for (const assetFilename of aiCompanionAssetFilenames) {
      expect(existsSync(resolve(aiCompanionAssetDirectoryPath, assetFilename))).toBe(true);
    }
    for (const assetFilename of aiRiggedAssetFilenames) {
      expect(existsSync(resolve(aiRiggedAssetDirectoryPath, assetFilename))).toBe(true);
    }
    expect(source).toContain("type: 'layered'");
    expect(source).toContain('function LayeredStudyCompanion');
    expect(source).toContain('const COMPANION_PARAMETER_CSS_VARIABLES');
    expect(source).toContain('eyeOpen');
    expect(source).toContain('mouthForm');
    expect(source).toContain('mouthOpen');
    expect(source).toContain('headAngleX');
    expect(source).toContain('headAngleZ');
    expect(source).toContain('bodyAngleZ');
    expect(source).toContain('browForm');
    expect(source).toContain('live2dStudyCompanionEyelid');
    expect(source).toContain('live2dStudyCompanionMouth');
  });

  it('keeps the generated AI beauty rig split into explicit pseudo-3D bones', () => {
    expect(existsSync(aiRiggedCompanionPath)).toBe(true);

    const source = readFileSync(aiRiggedCompanionPath, 'utf8');

    expect(source).toContain('export function AiRiggedStudyCompanion');
    expect(source).toContain('AI_RIGGED_COMPANION_ASSET_BASE_PATH');
    expect(source).toContain('AI_RIGGED_COMPANION_BONES');
    expect(source).toContain('createAiRiggedCompanionStyle');
    expect(source).toContain('live2dStudyCompanionAiRigBone head');
    expect(source).toContain('live2dStudyCompanionAiRigBone torso');
    expect(source).toContain('live2dStudyCompanionAiRigBone leftArm');
    expect(source).toContain('live2dStudyCompanionAiRigBone rightArm');
    expect(source).toContain('live2dStudyCompanionAiRigBone skirt');
    expect(source).toContain('live2dStudyCompanionAiRigBone leftLeg');
    expect(source).toContain('live2dStudyCompanionAiRigBone rightLeg');
  });

  it('offers an open-source skeletal wardrobe path without Spine or Pixi dependencies', () => {
    const source = readFileSync(companionPath, 'utf8');

    expect(source).toContain("import { SkeletalStudyCompanion } from './SkeletalStudyCompanion';");
    expect(source).toContain("const SKELETAL_COMPANION_OUTFIT_ID = 'open-skeleton-study-companion';");
    expect(source).toContain("label: '开源骨骼换装'");
    expect(source).toContain("type: 'skeleton'");
    expect(source).toContain('selectedOutfit.type === \'skeleton\'');
    expect(source).toContain('<SkeletalStudyCompanion');
    expect(source).not.toContain('SpineStudyCompanion');
    expect(source).not.toContain('spine-pixi');
    expect(source).not.toContain('pixi.js');
  });

  it('maps companion actions to the complete expression set', () => {
    const source = readFileSync(companionPath, 'utf8');

    expect(source).toContain('COMPANION_ACTION_EXPRESSION_MAP');
    expect(source).toContain('resolveCompanionAction');
    expect(source).toContain('resolveCompanionExpression');
    expect(source).toContain('CompanionExpression');
    expect(source).toContain("'normal'");
    expect(source).toContain("'smile'");
    expect(source).toContain("'happy'");
    expect(source).toContain("'shy'");
    expect(source).toContain("'thinking'");
    expect(source).toContain("'wronged'");
    expect(source).toContain("'sleepy'");
    expect(source).toContain("'closed'");
    expect(source).toContain("'naturalBlink'");
    expect(source).toContain("'breathing'");
    expect(source).toContain("'nod'");
    expect(source).toContain("'shakeHead'");
    expect(source).toContain("'patShrink'");
    expect(source).toContain("'correctHappy'");
    expect(source).toContain("'wrongComfort'");
    expect(source).toContain("'sleepClosed'");
  });

  it('builds encouragement messages from practice events', () => {
    const source = readFileSync(companionPath, 'utf8');

    expect(source).toContain('createCompanionMessage');
    expect(source).toContain('answeredCount');
    expect(source).toContain('correctStreak');
    expect(source).toContain('lastFeedback === \'correct\'');
    expect(source).toContain('lastFeedback === \'wrong\'');
    expect(source).toContain('已经完成');
  });
});
