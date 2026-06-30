import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

const componentDirectory = dirname(fileURLToPath(import.meta.url));
const companionPath = resolve(componentDirectory, 'Live2DStudyCompanion.tsx');
const companionDialogPath = resolve(componentDirectory, 'live2dStudyCompanionDialog.ts');
const companionPlanningDocumentPath = resolve(
  componentDirectory,
  '../../../../docs/superpowers/plans/2026-06-27-question-explanation-image-evidence.md',
);
const companionAssetAuditPath = resolve(
  componentDirectory,
  '../../../../docs/superpowers/audits/2026-06-30-companion-asset-audit.json',
);
const publicOutfitRoot = resolve(componentDirectory, '../../public/live2d/study-companion/outfits');

const NEW_COMPANION_OUTFIT_IDS = [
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
const GENERATED_OUTFIT_IMAGE_FILENAME = 'q-companion-idle.png';
const REQUIRED_COMPANION_POSE_IMAGE_FILENAMES = [
  'q-companion-idle.png',
  'q-companion-correct.png',
  'q-companion-cheer.png',
  'q-companion-thinking.png',
];
const COMPANION_OUTFIT_GENERATION_BATCHES = [
  ['street-sailor-pink', 'yellow-vest-uniform', 'plaid-jacket-uniform', 'retro-garden-dress'],
  ['rabbit-sleepwear', 'retro-gym-sport', 'cat-chef'],
  ['summer-swim', 'hoodie-backpack', 'white-lolita'],
];
const MINIMUM_COMPANION_IMAGE_BYTES = 100_000;
const MAXIMUM_COMPANION_IMAGE_BYTES = 1_200_000;
const COMPANION_ASSET_CANVAS_SIZE = 1024;
const PNG_COLOR_TYPE_TRUECOLOR_ALPHA = 6;
const PNG_COLOR_TYPE_GRAYSCALE_ALPHA = 4;
const PNG_SIGNATURE_HEX = '89504e470d0a1a0a';
const PNG_IHDR_CHUNK_TYPE = 'IHDR';
const PNG_IDAT_CHUNK_TYPE = 'IDAT';
const PNG_IEND_CHUNK_TYPE = 'IEND';
const PNG_CHUNK_LENGTH_BYTES = 4;
const PNG_CHUNK_TYPE_BYTES = 4;
const PNG_CHUNK_CRC_BYTES = 4;
const PNG_CHUNK_HEADER_BYTES = PNG_CHUNK_LENGTH_BYTES + PNG_CHUNK_TYPE_BYTES;
const PNG_SCANLINE_FILTER_BYTE_COUNT = 1;
const PNG_RGBA_BYTES_PER_PIXEL = 4;
const PNG_GRAYSCALE_ALPHA_BYTES_PER_PIXEL = 2;
const PNG_FILTER_NONE = 0;
const PNG_FILTER_SUB = 1;
const PNG_FILTER_UP = 2;
const PNG_FILTER_AVERAGE = 3;
const PNG_FILTER_PAETH = 4;
const COMPANION_TRANSPARENT_CORNER_SAMPLE_SIZE = 48;
const MINIMUM_TRANSPARENT_CORNER_ALPHA_PIXELS = COMPANION_TRANSPARENT_CORNER_SAMPLE_SIZE
  * COMPANION_TRANSPARENT_CORNER_SAMPLE_SIZE
  * 4;
const MINIMUM_VISIBLE_ASSET_ALPHA_PIXELS = 90_000;
const COMPANION_OUTFIT_LEGWEAR_EXPECTATIONS: Record<string, string> = {
  'street-sailor-pink': '白色堆堆袜',
  'yellow-vest-uniform': '黑色及膝袜',
  'plaid-jacket-uniform': '黑色长袜',
  'retro-garden-dress': '白色短袜',
  'rabbit-sleepwear': '粉白拖鞋',
  'retro-gym-sport': '白色运动长袜',
  'cat-chef': '黄白不对称长袜',
  'summer-swim': '泳池光腿',
  'hoodie-backpack': '红袜短靴',
  'white-lolita': '白色连裤袜',
};
const COMPANION_OUTFITS_WITH_BLACK_LEGWEAR = new Set(['yellow-vest-uniform', 'plaid-jacket-uniform']);
const BLACK_LEGWEAR_PATTERN = /黑丝|黑色(?:及膝袜|长袜)|black-(?:knee|long)-socks/u;
const LEGACY_SEASONAL_STATIC_OUTFIT_PATHS = [
  '/live2d/study-companion/outfits/spring/q-companion',
  '/live2d/study-companion/outfits/summer/q-companion',
  '/live2d/study-companion/outfits/autumn/q-companion',
  '/live2d/study-companion/outfits/winter/q-companion',
  '/live2d/study-companion/outfits/casual/q-companion',
];
const SEMANTIC_LAYERED_OUTFIT_EXPECTATIONS: Record<string, { presetId: string; legwear: string }> = {
  spring: { presetId: 'spring-daily', legwear: 'white-short-socks' },
  summer: { presetId: 'summer-daily', legwear: 'white-short-socks' },
  autumn: { presetId: 'autumn-daily', legwear: 'red-socks' },
  winter: { presetId: 'winter-daily', legwear: 'cream-warm-socks' },
  casual: { presetId: 'casual-daily', legwear: 'white-loose-socks' },
};
const COMPANION_PLAN_REQUIRED_PHRASES = [
  'Companion Positive Feedback And Asset Pipeline Plan',
  '台词与陪伴核心',
  '互动动作',
  '换装系统',
  '简单骨骼动画',
  '恋爱陪伴剧情',
  '成人角色魅力与泳装',
  '资产生成流水线',
  'Web 分层立绘',
  'Cubism/Live2D',
  '子代理',
  '透明背景',
  '压缩体积',
  '人工审核',
  '成年原创角色、轻恋爱、轻暧昧、非露骨',
  '透明边缘抽样门禁',
  '姿态缺失回退',
  '姿态覆盖标记',
  '服装语义搭配',
];
type CompanionAssetAuditManifest = {
  version: number;
  status: 'pass' | 'fail';
  safetyTone: string;
  scope: {
    outfitIds: string[];
    poseImageFilenames: string[];
  };
  summary: {
    outfitCount: number;
    assetCount: number;
    passedAssetCount: number;
    failedAssetCount: number;
  };
  manualReview: {
    completed: boolean;
    reviewer: string;
    reviewMethod: string;
  };
  outfits: Array<{
    outfitId: string;
    legwearLabel: string;
    status: 'pass' | 'fail';
    visualReview: {
      styleConsistent: boolean;
      adultOriginalBoundary: 'pass' | 'fail';
      nonExplicitTone: 'pass' | 'fail';
      legwearSemantics: 'pass' | 'fail';
    };
    assets: Array<{
      poseImageFilename: string;
      path: string;
      status: 'pass' | 'fail';
      byteSize: number;
      width: number;
      height: number;
      colorType: number;
      transparentCornerAlphaPixels: number;
      visibleAlphaPixels: number;
    }>;
  }>;
};

describe('Live2DStudyCompanion source contracts', () => {
  it('uses the self-hosted GPL Live2D model with a generated static fallback', () => {
    const source = readFileSync(companionPath, 'utf8');

    expect(source).toContain("const LIVE2D_MODEL_PATH = '/live2d/shizuku/assets/shizuku.model.json';");
    expect(source).toContain('const COMPANION_OUTFITS');
    expect(source).toContain('COMPANION_RANDOM_MESSAGE_INTERVAL_MS');
    expect(source).toContain('COMPANION_TRANSIENT_MESSAGE_DURATION_MS');
    expect(source).toContain("q-companion-idle.png");
    expect(source).toContain("q-companion-correct.png");
    expect(source).toContain("await import('l2d-widget')");
    expect(source).toContain("xqq-study.live2d-companion-visible");
    expect(source).toContain("xqq-study.live2d-companion-outfit");
    expect(source).toContain("xqq-study.live2d-companion-wardrobe");
    expect(source).toContain("xqq-study.live2d-companion-bond");
    expect(source).toContain("xqq-study.live2d-companion-settings");
    expect(source).toContain('widget.destroy()');
  });

  it('connects practice events, random prompts, and click dialog', () => {
    const source = readFileSync(companionPath, 'utf8');
    const dialogSource = readFileSync(companionDialogPath, 'utf8');

    expect(source).toContain('createCompanionMessage');
    expect(source).toContain('createInitialCompanionBondState');
    expect(source).not.toContain('createCompanionConversationReplies');
    expect(source).toContain('selectCompanionDialogLine');
    expect(source).toContain('updateCompanionBondForAction');
    expect(source).toContain('updateCompanionBondForStudyProgress');
    expect(source).toContain("showCompanionDialog('studyPrompt')");
    expect(source).toContain("showCompanionDialog('tap')");
    expect(source).toContain('aria-label="和看板娘说话"');
    expect(source).toContain('live2dStudyCompanionStage');
    expect(source).toContain('live2dStudyCompanionHitZones');
    expect(source).toContain('aria-label="摸头互动热区"');
    expect(source).toContain('aria-label="投喂互动热区"');
    expect(source).toContain('aria-label="睡觉互动热区"');
    expect(source).toContain('aria-label="鼓励互动热区"');
    expect(source).toContain('aria-label="剧情互动热区"');
    expect(source).toContain('aria-label="撒娇互动热区"');
    expect(source).toContain("onClick={() => handleCompanionAction('pet')}");
    expect(source).toContain("onClick={() => handleCompanionAction('feed')}");
    expect(source).toContain("onClick={() => handleCompanionAction('sleep')}");
    expect(source).toContain("onClick={() => handleCompanionAction('encourage')}");
    expect(source).toContain("onClick={() => showCompanionDialog('story')}");
    expect(source).toContain("onClick={() => handleCompanionAction('coax')}");
    expect(source).not.toContain('companionConversationReplies.map((reply)');
    expect(source).not.toContain('aria-label="看板娘对话选项"');
    expect(source).not.toContain('handleCompanionConversationReply');
    expect(source).toContain('answeredCount');
    expect(source).toContain('correctStreak');
    expect(source).toContain('elapsedStudyMinutes');
    expect(source).toContain('affectionLevel');
    expect(source).toContain('lastFeedback');
    expect(source).toContain('COMPANION_ACTIONS');
    expect(source).toContain('triggerCompanionAction');
    expect(source).not.toContain('live2dStudyCompanionActions');
    expect(source).toContain('companionActionVisualState');
    expect(source).toContain('COMPANION_ACTION_VISUAL_LABELS');
    expect(source).toContain('companionActionVisualLabel');
    expect(source).toContain('live2dStudyCompanionActionBadge');
    expect(source).toMatch(/companionActionVisualState !== 'idle'[\s\S]*live2dStudyCompanionActionBadge/u);
    expect(source).toContain('data-companion-action={companionActionVisualState}');
    expect(source).toContain('type CompanionMotionStateId');
    expect(source).toContain('resolveCompanionMotionState');
    expect(source).toContain('COMPANION_FEEDBACK_MOTION_DURATION_MS');
    expect(source).toContain("data-companion-motion={companionMotionState}");
    expect(source).toContain('autoInsertSpace={false}');
    expect(source).toContain('formatCompanionActionCooldownMessage');
    expect(source).toContain('actionResult.story && outfitUnlockMessage');
    expect(source).toContain('actionResult.story?.message ?? outfitUnlockMessage');
    expect(source).toContain('createCompanionOutfitOption');
    expect(source).toContain('CompanionLayeredAvatar');
    expect(source).toContain('handleWardrobeSlotChange');
    expect(source).toContain('legwearLabel');
    expect(source).toContain('createCompanionOutfitPoseImagePath(outfit, pose)');
    expect(source).toContain('createCompanionImageFallbackPaths(selectedOutfit, companionPose)');
    expect(source).toContain('resolveNextCompanionImageFallback(event.currentTarget.src, companionImageFallbackPaths)');
    expect(source).toMatch(/if \(pose === 'idle' && outfit\.singleImagePath\)[\s\S]*return outfit\.singleImagePath/u);
    expect(dialogSource).toContain("id: 'feed'");
    expect(dialogSource).toContain("id: 'pet'");
    expect(dialogSource).toContain("id: 'sleep'");
    expect(dialogSource).toContain("id: 'coax'");
    expect(dialogSource).toContain("id: 'encourage'");
  });

  it('maps feedback and interactions into companion motion states', () => {
    const source = readFileSync(companionPath, 'utf8');

    expect(source).toContain("type CompanionMotionStateId = 'idle' | 'feed' | 'pet' | 'sleep' | 'coax' | 'encourage' | 'celebrate' | 'comfort'");
    expect(source).toMatch(/lastFeedback === 'correct'[\s\S]*return 'celebrate'/u);
    expect(source).toMatch(/lastFeedback === 'wrong'[\s\S]*return 'comfort'/u);
    expect(source).toMatch(/activeActionId[\s\S]*return activeActionId/u);
    expect(source).toMatch(/window\.setTimeout\(\(\) => \{[\s\S]*setFeedbackMotionState\('idle'\)/u);
  });

  it('persists companion settings and gates dialog, reminders, and motion', () => {
    const source = readFileSync(companionPath, 'utf8');

    expect(source).toContain("type CompanionSettingId = 'dialog' | 'randomPrompt' | 'motion'");
    expect(source).toContain('type CompanionSettings = Record<CompanionSettingId, boolean>');
    expect(source).toContain('const DEFAULT_COMPANION_SETTINGS: CompanionSettings');
    expect(source).toContain('const COMPANION_SETTING_OPTIONS');
    expect(source).toContain('readCompanionSettings()');
    expect(source).toContain('writeTextStorage(COMPANION_SETTINGS_STORAGE_KEY, JSON.stringify(companionSettings))');
    expect(source).toContain('handleCompanionSettingChange');
    expect(source).toContain('aria-label="看板娘设置"');
    expect(source).toContain('className="live2dStudyCompanionSettings"');
    expect(source).toMatch(/expandedPanelId === 'task'[\s\S]*aria-label="看板娘设置"/u);
    expect(source).toContain("aria-label={`切换看板娘${setting.label}`}");
    expect(source).toContain('data-companion-motion-enabled={companionSettings.motion}');
    expect(source).toMatch(/if \(!companionSettings\.dialog\)[\s\S]*return;/u);
    expect(source).toMatch(/!companionSettings\.randomPrompt/u);
    expect(source).toMatch(/companionSettings\.motion[\s\S]*resolveCompanionMotionState/u);
  });

  it('persists affection progress and unlocks story dialog from study and interactions', () => {
    const source = readFileSync(companionPath, 'utf8');

    expect(source).toContain('companionBondState');
    expect(source).toContain('readBondStorage()');
    expect(source).toContain('writeTextStorage(COMPANION_BOND_STORAGE_KEY, JSON.stringify(companionBondState))');
    expect(source).toContain('setElapsedStudyMinutes');
    expect(source).toMatch(/window\.setInterval\(\(\) => \{[\s\S]*setElapsedStudyMinutes/u);
    expect(source).toMatch(/updateCompanionBondForStudyProgress\(currentState,[\s\S]*elapsedStudyMinutes/u);
    expect(source).toMatch(/updateCompanionBondForAction\(companionBondState, actionId\)/u);
    expect(source).toContain('createCompanionBondSummary(companionBondState)');
    expect(source).toContain('createCompanionStudyRecap(dialogContext)');
    expect(source).toContain('createCompanionStoryArchive(companionBondState)');
    expect(source).toContain('companionStudyRecap.elapsedLabel');
    expect(source).toContain('companionStudyRecap.nextHint');
    expect(source).toContain('companionStoryArchive.map((story)');
    expect(source).toContain('aria-label="看板娘剧情回忆"');
    expect(source).toContain('live2dStudyCompanionStoryArchive');
    expect(source).toContain('data-story-unlocked={story.unlocked}');
    expect(source).toContain('aria-label="看板娘学习回顾"');
    expect(source).toContain('live2dStudyCompanionStudyRecap');
    expect(source).toMatch(/expandedPanelId === 'task'[\s\S]*aria-label="看板娘学习回顾"/u);
    expect(source).toContain('companionBondSummary');
    expect(source).toContain('createCompanionWardrobeRewardSummary(companionBondState.affectionLevel)');
    expect(source).toContain('companionWardrobeRewardSummary.nextHint');
    expect(source).toContain('aria-label="看板娘羁绊进度"');
    expect(source).toContain('live2dStudyCompanionBondPanel');
    expect(source).toMatch(/expandedPanelId === 'bond'[\s\S]*aria-label="看板娘羁绊进度"/u);
    expect(source).toContain('live2dStudyCompanionBondRewardHint');
    expect(source).toContain('live2dStudyCompanionBondTrack');
    expect(source).toMatch(/剧情\s*\{companionBondSummary\.unlockedStoryCount\}\/\{companionBondSummary\.totalStoryCount\}/u);
    expect(source).toContain('companionBondSummary.nextHint');
    expect(source).toMatch(/affectionLevel: companionBondState\.affectionLevel/u);
    expect(source).toMatch(/elapsedStudyMinutes,/u);
  });

  it('keeps companion task, bond, and wardrobe panels collapsed behind icon buttons', () => {
    const source = readFileSync(companionPath, 'utf8');

    expect(source).toContain("type CompanionPanelId = 'task' | 'bond' | 'wardrobe';");
    expect(source).toContain('const [expandedPanelId, setExpandedPanelId] = useState<CompanionPanelId | null>(null);');
    expect(source).toContain('function handleCompanionPanelToggle(panelId: CompanionPanelId): void');
    expect(source).toContain('className="live2dStudyCompanionPanelDock"');
    expect(source).toContain('aria-label="看板娘快捷面板"');
    expect(source).toContain('aria-label="展开看板娘目标"');
    expect(source).toContain('aria-label="展开看板娘羁绊"');
    expect(source).toContain('aria-label="展开看板娘衣柜"');
    expect(source).toContain("expandedPanelId === 'task'");
    expect(source).toContain("expandedPanelId === 'bond'");
    expect(source).toContain("expandedPanelId === 'wardrobe'");
  });

  it('registers the generated outfit pack in the companion selector', () => {
    const source = readFileSync(companionPath, 'utf8');

    for (const outfitId of NEW_COMPANION_OUTFIT_IDS) {
      expect(source).toContain(`id: '${outfitId}'`);
      expect(source).toContain(`/live2d/study-companion/outfits/${outfitId}/q-companion`);
      expect(source).toContain(
        `singleImagePath: '/live2d/study-companion/outfits/${outfitId}/${GENERATED_OUTFIT_IMAGE_FILENAME}'`,
      );
    }
  });

  it('labels companion outfit pose coverage in selector metadata', () => {
    const source = readFileSync(companionPath, 'utf8');

    expect(source).toContain("const COMPANION_ALL_POSES: readonly CompanionPose[] = ['idle', 'correct', 'cheer', 'thinking'];");
    expect(source).toContain("const COMPANION_IDLE_ONLY_POSES: readonly CompanionPose[] = ['idle'];");
    expect(source).toContain('availablePoses: readonly CompanionPose[];');
    expect(source).toContain('createCompanionOutfitPoseCoverageLabel(outfit)');
    expect(source).toContain('姿态 ${outfit.availablePoses.length}/${COMPANION_ALL_POSES.length}');
    expect(source).toContain('缺图自动回退');
    expect(source).toMatch(
      /title: `\$\{outfit\.label\}：\$\{outfit\.legwearLabel\}，\$\{createCompanionOutfitPoseCoverageLabel\(outfit\)\}`/u,
    );
    expect(source).toMatch(/id: FALLBACK_COMPANION_OUTFIT_ID,[\s\S]*?availablePoses: COMPANION_ALL_POSES/u);
    for (const outfitId of NEW_COMPANION_OUTFIT_IDS) {
      expect(source).toMatch(new RegExp(`id: '${outfitId}',[\\s\\S]*?availablePoses: COMPANION_ALL_POSES`, 'u'));
    }
  });

  it('tracks pose generation batches for idle-only outfit resources', () => {
    const source = readFileSync(companionPath, 'utf8');
    const plan = readFileSync(companionPlanningDocumentPath, 'utf8');

    expect(source).toContain('type CompanionPoseGenerationBatch = {');
    expect(source).toContain('const COMPANION_POSE_GENERATION_MISSING_POSES');
    expect(source).toContain('const COMPANION_POSE_GENERATION_BATCHES');
    expect(source).toContain('resolveCompanionPoseGenerationBatch(selectedOutfit.id)');
    expect(source).toContain('createCompanionPoseGenerationStatus(selectedOutfit)');
    expect(source).toContain('live2dStudyCompanionPoseQueue');
    expect(source).toContain('aria-label="看板娘姿态资源队列"');
    for (const requiredBatchLabel of ['A 组', 'B 组', 'C 组']) {
      expect(source).toContain(requiredBatchLabel);
      expect(plan).toContain(requiredBatchLabel);
    }
    for (const requiredPose of ['correct', 'cheer', 'thinking']) {
      expect(source).toContain(requiredPose);
    }
    expect(plan).toContain('姿态生成队列');
    expect(plan).toContain('待补 correct / cheer / thinking');
  });

  it('keeps generated outfit legwear matched to each clothing style', () => {
    const source = readFileSync(companionPath, 'utf8');

    expect(source).toContain("const DEFAULT_COMPANION_OUTFIT_ID = 'street-sailor-pink';");
    expect(source).not.toContain('黑丝');
    expect(source).toMatch(/type CompanionOutfit = \{[\s\S]*?styleLabel: string;[\s\S]*?legwearHint: string;/u);
    expect(source).not.toContain('live2dStudyCompanionOutfitFitNote');
    expect(source).not.toContain('aria-label="当前静态服装搭配说明"');
    expect(source).not.toContain('腿部搭配：{selectedOutfit.legwearLabel}');
    for (const [outfitId, expectedLegwearLabel] of Object.entries(COMPANION_OUTFIT_LEGWEAR_EXPECTATIONS)) {
      expect(source).toMatch(new RegExp(`id: '${outfitId}',[\\s\\S]*?legwearLabel: '${expectedLegwearLabel}'`, 'u'));

      const outfitDefinition = source.match(new RegExp(`id: '${outfitId}',[\\s\\S]*?(?=\\n  \\{\\n    id:|\\n  \\{\\n    id: COMPANION_LAYERED_OUTFIT_ID)`, 'u'));
      expect(outfitDefinition?.[0]).toBeTruthy();
      if (!COMPANION_OUTFITS_WITH_BLACK_LEGWEAR.has(outfitId)) {
        expect(outfitDefinition?.[0]).not.toMatch(BLACK_LEGWEAR_PATTERN);
      }
    }
    expect(source).toMatch(/id: 'street-sailor-pink',[\s\S]*?legwearLabel: '白色堆堆袜'/u);
    expect(source).toMatch(/id: 'street-sailor-pink',[\s\S]*?styleLabel: '清爽粉白'[\s\S]*?legwearHint: '粉色短裙配白色堆堆袜/u);
    expect(source).toMatch(/id: 'summer-swim',[\s\S]*?legwearLabel: '泳池光腿'/u);
    expect(source).toMatch(/id: 'summer-swim',[\s\S]*?styleLabel: '夏日泳池'[\s\S]*?legwearHint: '泳装保持光腿和赤足/u);
    expect(source).toMatch(/id: 'rabbit-sleepwear',[\s\S]*?legwearLabel: '粉白拖鞋'/u);
    expect(source).toMatch(/id: 'rabbit-sleepwear',[\s\S]*?styleLabel: '柔软睡衣'[\s\S]*?legwearHint: '睡衣用光腿和拖鞋/u);
  });

  it('defines a layered wardrobe with compatible clothing presets', () => {
    const source = readFileSync(companionPath, 'utf8');

    expect(source).toContain("const COMPANION_LAYERED_OUTFIT_ID = 'layered-wardrobe';");
    expect(source).toMatch(/id: COMPANION_LAYERED_OUTFIT_ID,[\s\S]*?type: 'layered'/u);
    expect(source).toContain('type CompanionWardrobePreset = {');
    expect(source).toContain('styleLabel: string;');
    expect(source).toContain('legwearHint: string;');
    expect(source).toContain('unlockLevel: number;');
    expect(source).toContain('unlockHint: string;');
    expect(source).toContain('const COMPANION_WARDROBE_PRESETS');
    expect(source).toContain('COMPANION_WARDROBE_SLOTS');
    expect(source).toContain("{ id: 'hair', label: '发型'");
    expect(source).toContain("{ id: 'top', label: '上衣'");
    expect(source).toContain("{ id: 'bottom', label: '下装'");
    expect(source).toContain("{ id: 'legwear', label: '腿部'");
    expect(source).toContain("{ id: 'shoes', label: '鞋'");
    expect(source).toContain("{ id: 'accessory', label: '配饰'");
    expect(source).toMatch(/id: 'pink-sailor',[\s\S]*?defaultLegwearId: 'white-loose-socks'/u);
    expect(source).toMatch(/id: 'yellow-vest',[\s\S]*?defaultLegwearId: 'black-knee-socks'/u);
    expect(source).toMatch(/id: 'rabbit-sleepwear',[\s\S]*?defaultLegwearId: 'bare-legs'/u);
    expect(source).toMatch(/id: 'summer-swim',[\s\S]*?defaultLegwearId: 'pool-bare-legs'/u);
    expect(source).toMatch(/if \(slotId !== 'top'\)[\s\S]*topOption.defaultLegwearId/u);
    expect(source).toMatch(/id: 'retro-garden',[\s\S]*?defaultLegwearId: 'white-short-socks'/u);
    expect(source).toMatch(/id: 'retro-gym-sport',[\s\S]*?defaultLegwearId: 'white-sport-socks'/u);
    expect(source).toMatch(/id: 'cat-chef',[\s\S]*?defaultLegwearId: 'yellow-mismatched-socks'/u);
    expect(source).toMatch(/id: 'hoodie-backpack',[\s\S]*?defaultLegwearId: 'red-socks'/u);
    expect(source).toMatch(/id: 'spring-cardigan',[\s\S]*?defaultLegwearId: 'white-short-socks'/u);
    expect(source).toMatch(/id: 'summer-blouse',[\s\S]*?defaultLegwearId: 'white-short-socks'/u);
    expect(source).toMatch(/id: 'autumn-cardigan',[\s\S]*?defaultLegwearId: 'red-socks'/u);
    expect(source).toMatch(/id: 'winter-coat',[\s\S]*?defaultLegwearId: 'cream-warm-socks'/u);
    expect(source).toMatch(/id: 'date-cardigan',[\s\S]*?defaultBottomId: 'frilled-skirt'[\s\S]*?defaultLegwearId: 'white-pantyhose'[\s\S]*?defaultShoesId: 'black-mary-janes'[\s\S]*?defaultAccessoryId: 'hair-flower'/u);
    for (const outfitId of NEW_COMPANION_OUTFIT_IDS) {
      expect(source).toMatch(new RegExp(`id: '${outfitId}',[\\s\\S]*?selection:`, 'u'));
    }
    expect(source).toMatch(/id: 'date-outing',[\s\S]*?label: '晚自习约会'[\s\S]*?top: 'date-cardigan'[\s\S]*?legwear: 'white-pantyhose'/u);
    expect(source).toContain('const WARDROBE_UNLOCK_LEVEL_OPEN = 0;');
    expect(source).toContain('const WARDROBE_UNLOCK_LEVEL_COZY = 1;');
    expect(source).toContain('const WARDROBE_UNLOCK_LEVEL_THEMED = 2;');
    expect(source).toContain('const WARDROBE_UNLOCK_LEVEL_ROMANTIC = 3;');
    expect(source).toContain('const WARDROBE_UNLOCK_LEVEL_DATE = 4;');
    expect(source).toMatch(/id: 'street-sailor-pink',[\s\S]*?unlockLevel: WARDROBE_UNLOCK_LEVEL_OPEN/u);
    expect(source).toMatch(/id: 'rabbit-sleepwear',[\s\S]*?unlockLevel: WARDROBE_UNLOCK_LEVEL_COZY/u);
    expect(source).toMatch(/id: 'cat-chef',[\s\S]*?unlockLevel: WARDROBE_UNLOCK_LEVEL_THEMED/u);
    expect(source).toMatch(/id: 'summer-swim',[\s\S]*?unlockLevel: WARDROBE_UNLOCK_LEVEL_ROMANTIC/u);
    expect(source).toMatch(/id: 'date-outing',[\s\S]*?unlockLevel: WARDROBE_UNLOCK_LEVEL_DATE/u);
    expect(source).toMatch(/id: 'spring-daily',[\s\S]*?label: '春季常服'[\s\S]*?legwear: 'white-short-socks'/u);
    expect(source).toMatch(/id: 'summer-daily',[\s\S]*?label: '夏季常服'[\s\S]*?legwear: 'white-short-socks'/u);
    expect(source).toMatch(/id: 'autumn-daily',[\s\S]*?label: '秋季常服'[\s\S]*?legwear: 'red-socks'/u);
    expect(source).toMatch(/id: 'winter-daily',[\s\S]*?label: '冬季常服'[\s\S]*?legwear: 'cream-warm-socks'/u);
    expect(source).toMatch(/id: 'casual-daily',[\s\S]*?label: '日常服'[\s\S]*?legwear: 'white-loose-socks'/u);
    expect(source).toMatch(
      /id: 'street-sailor-pink',[\s\S]*?styleLabel: '清爽粉白',[\s\S]*?legwearHint: '粉色短裙更适合白色堆堆袜，不压颜色。'/u,
    );
    expect(source).toMatch(
      /id: 'date-outing',[\s\S]*?styleLabel: '晚间约会',[\s\S]*?legwearHint: '酒红开衫用白色连裤袜提亮，避免深色袜装抢走温柔感。'/u,
    );
    expect(source).toMatch(/id: 'street-sailor-pink',[\s\S]*?legwear: 'white-loose-socks'/u);
    expect(source).toMatch(/id: 'summer-swim',[\s\S]*?legwear: 'pool-bare-legs'/u);
    expect(source).toMatch(/createCustomWardrobePreset\(selection[\s\S]*resolveCompanionWardrobeTopOption\(selection\.top\)/u);
    expect(source).toMatch(/currentLegwearOption\.id === recommendedLegwearOption\.id/u);
    expect(source).toMatch(/更推荐\$\{recommendedLegwearOption\.label\}/u);
    expect(source).toContain('handleWardrobePresetChange');
    expect(source).toContain('aria-label="一键套装"');
    expect(source).not.toContain('aria-label="当前套装搭配说明"');
    expect(source).not.toContain('live2dStudyCompanionWardrobeFitNote');
    expect(source).not.toContain('live2dStudyCompanionWardrobeFitLabel');
    expect(source).toContain('isCompanionWardrobePresetUnlocked(preset, companionBondState.affectionLevel)');
    expect(source).toContain('createCompanionWardrobePresetUnlockMessage(wardrobePreset)');
    expect(source).toContain('createCompanionWardrobeLevelUpMessage(currentState.affectionLevel, progressResult.state.affectionLevel)');
    expect(source).toContain('createCompanionWardrobeLevelUpMessage(companionBondState.affectionLevel, actionResult.state.affectionLevel)');
    expect(source).toContain('selectCompanionWardrobePresetsUnlockedBetween');
    expect(source).toContain('套装解锁：');
    expect(source).toContain('下一套装奖励：');
    expect(source).toContain('套装奖励已全部解锁。');
    expect(source).toContain('disabled={!isPresetUnlocked}');
    expect(source).toContain('live2dStudyCompanionWardrobeUnlockBadge');
    expect(source).toContain('Lv.{preset.unlockLevel}');
    expect(source).toContain('aria-label={isPresetUnlocked');
  });

  it('shows a concrete Cubism production evaluation before full model work', () => {
    const source = readFileSync(companionPath, 'utf8');
    const plan = readFileSync(companionPlanningDocumentPath, 'utf8');

    expect(source).toContain('type CompanionCubismEvaluationItem = {');
    expect(source).toContain('const COMPANION_CUBISM_EVALUATION_ITEMS');
    expect(source).not.toContain('live2dStudyCompanionCubismPanel');
    expect(source).not.toContain('aria-label="Live2D 制作评估"');
    for (const requiredEvaluationLabel of ['分层切片', '物理摆动', '表情动作', '口型同步', '阶段门槛']) {
      expect(source).toContain(requiredEvaluationLabel);
      expect(plan).toContain(requiredEvaluationLabel);
    }
    expect(plan).toContain('Cubism/Live2D 制作评估');
    expect(plan).toContain('Web 分层稳定后再进入模型制作');
  });

  it('routes seasonal and daily outfit entries to semantic layered wardrobe presets', () => {
    const source = readFileSync(companionPath, 'utf8');

    for (const legacyPath of LEGACY_SEASONAL_STATIC_OUTFIT_PATHS) {
      expect(source).not.toContain(legacyPath);
    }
    for (const [outfitId, expectation] of Object.entries(SEMANTIC_LAYERED_OUTFIT_EXPECTATIONS)) {
      expect(source).toMatch(new RegExp(
        `id: '${outfitId}',[\\s\\S]*?wardrobePresetId: '${expectation.presetId}',[\\s\\S]*?type: 'layered'`,
        'u',
      ));
      expect(source).toMatch(new RegExp(`id: '${expectation.presetId}',[\\s\\S]*?legwear: '${expectation.legwear}'`, 'u'));

      const presetDefinition = source.match(new RegExp(
        `id: '${expectation.presetId}',[\\s\\S]*?(?=\\n  \\{\\n    id:|\\n\\];)`,
        'u',
      ));
      expect(presetDefinition?.[0]).toBeTruthy();
      expect(presetDefinition?.[0]).not.toMatch(BLACK_LEGWEAR_PATTERN);
    }
    expect(source).toContain('wardrobePresetId?: string;');
    expect(source).toContain('handleCompanionOutfitChange');
    expect(source).toContain('resolveCompanionOutfitWardrobePreset(selectedOutfit)');
    expect(source).toContain('setSelectedWardrobe({ ...outfitWardrobePreset.selection })');
  });

  it('keeps each generated outfit image available for static rendering', () => {
    for (const outfitId of NEW_COMPANION_OUTFIT_IDS) {
      const assetPath = resolve(publicOutfitRoot, outfitId, GENERATED_OUTFIT_IMAGE_FILENAME);
      const pngMetadata = readPngMetadata(assetPath);

      expect(existsSync(assetPath), `${outfitId}/${GENERATED_OUTFIT_IMAGE_FILENAME}`).toBe(true);
      expect(statSync(assetPath).size, `${outfitId}/${GENERATED_OUTFIT_IMAGE_FILENAME}`).toBeGreaterThan(
        MINIMUM_COMPANION_IMAGE_BYTES,
      );
      expect(statSync(assetPath).size, `${outfitId}/${GENERATED_OUTFIT_IMAGE_FILENAME}`).toBeLessThanOrEqual(
        MAXIMUM_COMPANION_IMAGE_BYTES,
      );
      expect(pngMetadata.width, `${outfitId}: width`).toBe(COMPANION_ASSET_CANVAS_SIZE);
      expect(pngMetadata.height, `${outfitId}: height`).toBe(COMPANION_ASSET_CANVAS_SIZE);
      expect(
        [PNG_COLOR_TYPE_TRUECOLOR_ALPHA, PNG_COLOR_TYPE_GRAYSCALE_ALPHA],
        `${outfitId}: transparent PNG color type`,
      ).toContain(pngMetadata.colorType);
      expect(pngMetadata.transparentCornerAlphaPixels, `${outfitId}: transparent canvas corners`).toBeGreaterThanOrEqual(
        MINIMUM_TRANSPARENT_CORNER_ALPHA_PIXELS,
      );
      expect(pngMetadata.visibleAlphaPixels, `${outfitId}: visible subject area`).toBeGreaterThanOrEqual(
        MINIMUM_VISIBLE_ASSET_ALPHA_PIXELS,
      );
    }
  });

  it('connects every audited outfit pack to full static pose rendering', () => {
    const source = readFileSync(companionPath, 'utf8');
    const plan = readFileSync(companionPlanningDocumentPath, 'utf8');

    expect(plan).toContain('A 组姿态资源接入');
    expect(plan).toContain('B 组姿态资源接入');
    expect(plan).toContain('C 组姿态资源接入');
    expect(plan).toContain('全量姿态资源接入');
    for (const outfitId of NEW_COMPANION_OUTFIT_IDS) {
      expect(source).toMatch(new RegExp(`id: '${outfitId}',[\\s\\S]*?availablePoses: COMPANION_ALL_POSES`, 'u'));
      for (const poseImageFilename of REQUIRED_COMPANION_POSE_IMAGE_FILENAMES) {
        const assetPath = resolve(publicOutfitRoot, outfitId, poseImageFilename);
        const pngMetadata = readPngMetadata(assetPath);

        expect(existsSync(assetPath), `${outfitId}/${poseImageFilename}`).toBe(true);
        expect(statSync(assetPath).size, `${outfitId}/${poseImageFilename}`).toBeGreaterThan(
          MINIMUM_COMPANION_IMAGE_BYTES,
        );
        expect(statSync(assetPath).size, `${outfitId}/${poseImageFilename}`).toBeLessThanOrEqual(
          MAXIMUM_COMPANION_IMAGE_BYTES,
        );
        expect(pngMetadata.width, `${outfitId}/${poseImageFilename}: width`).toBe(COMPANION_ASSET_CANVAS_SIZE);
        expect(pngMetadata.height, `${outfitId}/${poseImageFilename}: height`).toBe(COMPANION_ASSET_CANVAS_SIZE);
        expect(
          [PNG_COLOR_TYPE_TRUECOLOR_ALPHA, PNG_COLOR_TYPE_GRAYSCALE_ALPHA],
          `${outfitId}/${poseImageFilename}: transparent PNG color type`,
        ).toContain(pngMetadata.colorType);
        expect(
          pngMetadata.transparentCornerAlphaPixels,
          `${outfitId}/${poseImageFilename}: transparent canvas corners`,
        ).toBeGreaterThanOrEqual(MINIMUM_TRANSPARENT_CORNER_ALPHA_PIXELS);
        expect(pngMetadata.visibleAlphaPixels, `${outfitId}/${poseImageFilename}: visible subject area`).toBeGreaterThanOrEqual(
          MINIMUM_VISIBLE_ASSET_ALPHA_PIXELS,
        );
      }
    }
  });

  it('keeps a full mainline review manifest for generated companion assets', () => {
    const audit = JSON.parse(readFileSync(companionAssetAuditPath, 'utf8')) as CompanionAssetAuditManifest;
    const plan = readFileSync(companionPlanningDocumentPath, 'utf8');

    expect(audit.version).toBe(1);
    expect(audit.status).toBe('pass');
    expect(audit.safetyTone).toBe('成年原创角色、轻恋爱、轻暧昧、非露骨');
    expect(audit.scope.outfitIds.sort()).toEqual([...NEW_COMPANION_OUTFIT_IDS].sort());
    expect(audit.scope.poseImageFilenames).toEqual(REQUIRED_COMPANION_POSE_IMAGE_FILENAMES);
    expect(audit.summary.outfitCount).toBe(NEW_COMPANION_OUTFIT_IDS.length);
    expect(audit.summary.assetCount).toBe(NEW_COMPANION_OUTFIT_IDS.length * REQUIRED_COMPANION_POSE_IMAGE_FILENAMES.length);
    expect(audit.summary.passedAssetCount).toBe(audit.summary.assetCount);
    expect(audit.summary.failedAssetCount).toBe(0);
    expect(audit.manualReview).toEqual({
      completed: true,
      reviewer: 'codex-mainline',
      reviewMethod: 'full-grid visual pass plus PNG metadata audit',
    });
    expect(audit.outfits).toHaveLength(NEW_COMPANION_OUTFIT_IDS.length);
    expect(plan).toContain('全量人工审核清单');
    const auditedBlackLegwearOutfitIds = audit.outfits
      .filter((outfit) => BLACK_LEGWEAR_PATTERN.test(outfit.legwearLabel))
      .map((outfit) => outfit.outfitId)
      .sort();
    expect(auditedBlackLegwearOutfitIds).toEqual([...COMPANION_OUTFITS_WITH_BLACK_LEGWEAR].sort());
    expect(new Set(audit.outfits.map((outfit) => outfit.legwearLabel)).size).toBeGreaterThanOrEqual(7);

    for (const outfitId of NEW_COMPANION_OUTFIT_IDS) {
      const outfitAudit = audit.outfits.find((outfit) => outfit.outfitId === outfitId);
      expect(outfitAudit, outfitId).toBeTruthy();
      expect(outfitAudit?.status).toBe('pass');
      expect(outfitAudit?.legwearLabel).toBe(COMPANION_OUTFIT_LEGWEAR_EXPECTATIONS[outfitId]);
      expect(outfitAudit?.visualReview).toEqual({
        styleConsistent: true,
        adultOriginalBoundary: 'pass',
        nonExplicitTone: 'pass',
        legwearSemantics: 'pass',
      });
      expect(outfitAudit?.assets).toHaveLength(REQUIRED_COMPANION_POSE_IMAGE_FILENAMES.length);

      for (const poseImageFilename of REQUIRED_COMPANION_POSE_IMAGE_FILENAMES) {
        const assetAudit = outfitAudit?.assets.find((asset) => asset.poseImageFilename === poseImageFilename);
        const assetPath = resolve(publicOutfitRoot, outfitId, poseImageFilename);
        const pngMetadata = readPngMetadata(assetPath);

        expect(assetAudit, `${outfitId}/${poseImageFilename}`).toBeTruthy();
        expect(assetAudit?.status, `${outfitId}/${poseImageFilename}`).toBe('pass');
        expect(assetAudit?.path, `${outfitId}/${poseImageFilename}`).toBe(
          `apps/web/public/live2d/study-companion/outfits/${outfitId}/${poseImageFilename}`,
        );
        expect(assetAudit?.byteSize, `${outfitId}/${poseImageFilename}: byteSize`).toBe(statSync(assetPath).size);
        expect(assetAudit?.width, `${outfitId}/${poseImageFilename}: width`).toBe(pngMetadata.width);
        expect(assetAudit?.height, `${outfitId}/${poseImageFilename}: height`).toBe(pngMetadata.height);
        expect(assetAudit?.colorType, `${outfitId}/${poseImageFilename}: colorType`).toBe(pngMetadata.colorType);
        expect(
          assetAudit?.transparentCornerAlphaPixels,
          `${outfitId}/${poseImageFilename}: transparentCornerAlphaPixels`,
        ).toBe(pngMetadata.transparentCornerAlphaPixels);
        expect(assetAudit?.visibleAlphaPixels, `${outfitId}/${poseImageFilename}: visibleAlphaPixels`).toBe(
          pngMetadata.visibleAlphaPixels,
        );
      }
    }
    expect(JSON.stringify(audit)).not.toMatch(/未成年|色情|黑丝默认|统一黑袜/u);
  });

  it('documents the companion product plan and asset generation gates', () => {
    const plan = readFileSync(companionPlanningDocumentPath, 'utf8');
    const batchedOutfitIds = COMPANION_OUTFIT_GENERATION_BATCHES.flat();

    for (const requiredPhrase of COMPANION_PLAN_REQUIRED_PHRASES) {
      expect(plan).toContain(requiredPhrase);
    }
    expect(new Set(batchedOutfitIds).size).toBe(NEW_COMPANION_OUTFIT_IDS.length);
    expect([...batchedOutfitIds].sort()).toEqual([...NEW_COMPANION_OUTFIT_IDS].sort());
    for (const requiredBatchLabel of ['A 组：', 'B 组：', 'C 组：']) {
      expect(plan).toContain(requiredBatchLabel);
    }
    for (const requiredPoseImageFilename of REQUIRED_COMPANION_POSE_IMAGE_FILENAMES) {
      expect(plan).toContain(requiredPoseImageFilename);
    }
    for (const outfitId of NEW_COMPANION_OUTFIT_IDS) {
      expect(plan).toContain(outfitId);
    }
  });
});

function readPngMetadata(assetPath: string): {
  width: number;
  height: number;
  colorType: number;
  transparentCornerAlphaPixels: number;
  visibleAlphaPixels: number;
} {
  const pngFile = readFileSync(assetPath);

  expect(pngFile.subarray(0, 8).toString('hex'), `${assetPath}: PNG signature`).toBe(PNG_SIGNATURE_HEX);
  const width = pngFile.readUInt32BE(16);
  const height = pngFile.readUInt32BE(20);
  const colorType = pngFile[25] ?? 0;
  const alphaAudit = readPngAlphaAudit(pngFile, width, height, colorType);

  return {
    width,
    height,
    colorType,
    transparentCornerAlphaPixels: alphaAudit.transparentCornerAlphaPixels,
    visibleAlphaPixels: alphaAudit.visibleAlphaPixels,
  };
}

function readPngAlphaAudit(
  pngFile: Buffer,
  width: number,
  height: number,
  colorType: number,
): { transparentCornerAlphaPixels: number; visibleAlphaPixels: number } {
  const bytesPerPixel = colorType === PNG_COLOR_TYPE_TRUECOLOR_ALPHA
    ? PNG_RGBA_BYTES_PER_PIXEL
    : PNG_GRAYSCALE_ALPHA_BYTES_PER_PIXEL;
  const rawImageData = readPngRawImageData(pngFile, width, height, bytesPerPixel);
  const rawScanlineByteLength = width * bytesPerPixel;
  let transparentCornerAlphaPixels = 0;
  let visibleAlphaPixels = 0;

  for (let y = 0; y < height; y += 1) {
    const scanlineOffset = y * rawScanlineByteLength;
    for (let x = 0; x < width; x += 1) {
      const pixelOffset = scanlineOffset + x * bytesPerPixel;
      const alpha = rawImageData[pixelOffset + bytesPerPixel - 1] ?? 0;
      if (alpha > 0) {
        visibleAlphaPixels += 1;
      }
      if (
        alpha === 0
        && (
          (x < COMPANION_TRANSPARENT_CORNER_SAMPLE_SIZE && y < COMPANION_TRANSPARENT_CORNER_SAMPLE_SIZE)
          || (x >= width - COMPANION_TRANSPARENT_CORNER_SAMPLE_SIZE && y < COMPANION_TRANSPARENT_CORNER_SAMPLE_SIZE)
          || (x < COMPANION_TRANSPARENT_CORNER_SAMPLE_SIZE && y >= height - COMPANION_TRANSPARENT_CORNER_SAMPLE_SIZE)
          || (x >= width - COMPANION_TRANSPARENT_CORNER_SAMPLE_SIZE && y >= height - COMPANION_TRANSPARENT_CORNER_SAMPLE_SIZE)
        )
      ) {
        transparentCornerAlphaPixels += 1;
      }
    }
  }

  return { transparentCornerAlphaPixels, visibleAlphaPixels };
}

function readPngRawImageData(pngFile: Buffer, width: number, height: number, bytesPerPixel: number): Buffer {
  const inflatedImageData = inflateSync(Buffer.concat(readPngIdatChunks(pngFile)));
  const rawScanlineByteLength = width * bytesPerPixel;
  const filteredScanlineByteLength = PNG_SCANLINE_FILTER_BYTE_COUNT + rawScanlineByteLength;
  const rawImageData = Buffer.alloc(rawScanlineByteLength * height);

  for (let y = 0; y < height; y += 1) {
    const filteredScanlineOffset = y * filteredScanlineByteLength;
    const rawScanlineOffset = y * rawScanlineByteLength;
    const previousRawScanlineOffset = y > 0 ? rawScanlineOffset - rawScanlineByteLength : -1;
    const filterType = inflatedImageData[filteredScanlineOffset] ?? PNG_FILTER_NONE;
    for (let byteIndex = 0; byteIndex < rawScanlineByteLength; byteIndex += 1) {
      const filteredValue = inflatedImageData[filteredScanlineOffset + PNG_SCANLINE_FILTER_BYTE_COUNT + byteIndex] ?? 0;
      const leftValue = byteIndex >= bytesPerPixel
        ? rawImageData[rawScanlineOffset + byteIndex - bytesPerPixel] ?? 0
        : 0;
      const upperValue = previousRawScanlineOffset >= 0
        ? rawImageData[previousRawScanlineOffset + byteIndex] ?? 0
        : 0;
      const upperLeftValue = previousRawScanlineOffset >= 0 && byteIndex >= bytesPerPixel
        ? rawImageData[previousRawScanlineOffset + byteIndex - bytesPerPixel] ?? 0
        : 0;
      rawImageData[rawScanlineOffset + byteIndex] = restorePngFilteredByte(
        filterType,
        filteredValue,
        leftValue,
        upperValue,
        upperLeftValue,
      );
    }
  }

  return rawImageData;
}

function restorePngFilteredByte(
  filterType: number,
  filteredValue: number,
  leftValue: number,
  upperValue: number,
  upperLeftValue: number,
): number {
  if (filterType === PNG_FILTER_NONE) {
    return filteredValue;
  }
  if (filterType === PNG_FILTER_SUB) {
    return (filteredValue + leftValue) & 0xff;
  }
  if (filterType === PNG_FILTER_UP) {
    return (filteredValue + upperValue) & 0xff;
  }
  if (filterType === PNG_FILTER_AVERAGE) {
    return (filteredValue + Math.floor((leftValue + upperValue) / 2)) & 0xff;
  }
  if (filterType === PNG_FILTER_PAETH) {
    return (filteredValue + predictPngPaethValue(leftValue, upperValue, upperLeftValue)) & 0xff;
  }
  throw new Error(`Unsupported PNG filter type: ${filterType}`);
}

function predictPngPaethValue(leftValue: number, upperValue: number, upperLeftValue: number): number {
  const estimatedValue = leftValue + upperValue - upperLeftValue;
  const leftDistance = Math.abs(estimatedValue - leftValue);
  const upperDistance = Math.abs(estimatedValue - upperValue);
  const upperLeftDistance = Math.abs(estimatedValue - upperLeftValue);

  if (leftDistance <= upperDistance && leftDistance <= upperLeftDistance) {
    return leftValue;
  }
  if (upperDistance <= upperLeftDistance) {
    return upperValue;
  }
  return upperLeftValue;
}

function readPngIdatChunks(pngFile: Buffer): Buffer[] {
  const chunks: Buffer[] = [];
  let chunkOffset = 8;

  while (chunkOffset < pngFile.length) {
    const chunkLength = pngFile.readUInt32BE(chunkOffset);
    const chunkTypeOffset = chunkOffset + PNG_CHUNK_LENGTH_BYTES;
    const chunkType = pngFile.subarray(chunkTypeOffset, chunkTypeOffset + PNG_CHUNK_TYPE_BYTES).toString('ascii');
    const chunkDataOffset = chunkOffset + PNG_CHUNK_HEADER_BYTES;
    if (chunkType === PNG_IDAT_CHUNK_TYPE) {
      chunks.push(pngFile.subarray(chunkDataOffset, chunkDataOffset + chunkLength));
    }
    if (chunkType === PNG_IEND_CHUNK_TYPE) {
      break;
    }
    chunkOffset = chunkDataOffset + chunkLength + PNG_CHUNK_CRC_BYTES;
  }

  return chunks;
}
