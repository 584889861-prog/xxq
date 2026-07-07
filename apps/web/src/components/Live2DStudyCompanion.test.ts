import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

const componentDirectory = dirname(fileURLToPath(import.meta.url));
const companionPath = resolve(componentDirectory, 'Live2DStudyCompanion.tsx');
const companionDialogPath = resolve(componentDirectory, 'live2dStudyCompanionDialog.ts');
const stylesPath = resolve(componentDirectory, '../styles.css');
const companionPlanningDocumentPath = resolve(
  componentDirectory,
  '../../../../docs/superpowers/plans/2026-06-27-question-explanation-image-evidence.md',
);
const companionAssetAuditPath = resolve(
  componentDirectory,
  '../../../../docs/superpowers/audits/2026-06-30-companion-asset-audit.json',
);
const publicOutfitRoot = resolve(componentDirectory, '../../public/live2d/study-companion/outfits');
const publicBaseLayerRoot = resolve(componentDirectory, '../../public/live2d/study-companion/base');
const companionLayeredAvatarPath = resolve(componentDirectory, 'live2d-companion/CompanionLayeredAvatar.tsx');

const TARGET_COMPANION_OUTFIT_IDS = [
  'school-q',
  'street-sailor-pink',
  'retro-garden-dress',
  'rabbit-sleepwear',
  'retro-gym-sport',
  'cat-chef',
  'hoodie-backpack',
  'white-lolita',
];
const REMOVED_COMPANION_OUTFIT_IDS = [
  'spring',
  'summer',
  'autumn',
  'winter',
  'casual',
  'pajamas',
  'yellow-vest-uniform',
  'plaid-jacket-uniform',
  'summer-swim',
  'date-outing',
];
const GENERATED_OUTFIT_IMAGE_FILENAME = 'q-companion-idle.png';
const REQUIRED_COMPANION_POSE_IMAGE_FILENAMES = [
  'q-companion-idle.png',
  'q-companion-correct.png',
  'q-companion-cheer.png',
  'q-companion-thinking.png',
];
const REQUIRED_COMPANION_BASE_IMAGE_FILENAMES = [
  'q-companion-base-idle.png',
  'q-companion-base-correct.png',
  'q-companion-base-cheer.png',
  'q-companion-base-thinking.png',
];
const COMPANION_OUTFIT_GENERATION_BATCHES = [
  ['school-q', 'street-sailor-pink', 'retro-garden-dress'],
  ['rabbit-sleepwear', 'retro-gym-sport', 'cat-chef'],
  ['hoodie-backpack', 'white-lolita'],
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
  'school-q': '白色运动袜',
  'street-sailor-pink': '白色堆堆袜',
  'retro-garden-dress': '白色短袜',
  'rabbit-sleepwear': '粉白拖鞋',
  'retro-gym-sport': '白色运动长袜',
  'cat-chef': '黄白不对称长袜',
  'hoodie-backpack': '红袜短靴',
  'white-lolita': '白色连裤袜',
};
const COMPANION_OUTFITS_WITH_BLACK_LEGWEAR = new Set<string>();
const BLACK_LEGWEAR_PATTERN = /黑丝|黑色(?:及膝袜|长袜)|深色裤袜|black-(?:knee|long)-socks/u;
const REMOVED_COMPANION_STATIC_OUTFIT_PATHS = [
  '/live2d/study-companion/outfits/spring/q-companion',
  '/live2d/study-companion/outfits/summer/q-companion',
  '/live2d/study-companion/outfits/autumn/q-companion',
  '/live2d/study-companion/outfits/winter/q-companion',
  '/live2d/study-companion/outfits/casual/q-companion',
  '/live2d/study-companion/outfits/pajamas/q-companion',
  '/live2d/study-companion/outfits/yellow-vest-uniform/q-companion',
  '/live2d/study-companion/outfits/plaid-jacket-uniform/q-companion',
  '/live2d/study-companion/outfits/summer-swim/q-companion',
];
const COMPANION_PLAN_REQUIRED_PHRASES = [
  'Companion Positive Feedback And Asset Pipeline Plan',
  '台词与陪伴核心',
  '互动动作',
  '换装系统',
  '简单骨骼动画',
  '恋爱陪伴剧情',
  '四姿态基础底模',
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
    baseImageFilenames: string[];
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
    expect(source).toContain('disableLive2DWidgetPointerEvents(widget);');
    expect(source).toContain('live2DCanvas.style.pointerEvents = POINTER_EVENTS_NONE;');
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
    expect(source).toContain('resolveCompanionOutfitImagePose(outfit, pose)');
    expect(source).toContain("return outfit.availablePoses.includes(pose) ? pose : 'idle';");
    expect(source).toContain('createCompanionOutfitPoseImagePath(outfit, imagePose)');
    expect(source).toContain('createCompanionImageFallbackPaths(selectedOutfit, companionPose)');
    expect(source).toContain('resolveNextCompanionImageFallback(event.currentTarget.src, companionImageFallbackPaths)');
    expect(source).toMatch(/if \(imagePose === 'idle' && outfit\.singleImagePath\)[\s\S]*return outfit\.singleImagePath/u);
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

    for (const outfitId of TARGET_COMPANION_OUTFIT_IDS) {
      expect(source).toContain(`id: '${outfitId}'`);
      expect(source).toContain(`/live2d/study-companion/outfits/${outfitId}/q-companion`);
      expect(source).toContain(
        `singleImagePath: '/live2d/study-companion/outfits/${outfitId}/${GENERATED_OUTFIT_IMAGE_FILENAME}'`,
      );
    }
    for (const outfitId of REMOVED_COMPANION_OUTFIT_IDS) {
      expect(source).not.toContain(`id: '${outfitId}'`);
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
    for (const outfitId of TARGET_COMPANION_OUTFIT_IDS) {
      expect(source).toMatch(new RegExp(`id: '${outfitId}',[\\s\\S]*?availablePoses: COMPANION_ALL_POSES`, 'u'));
    }
  });

  it('uses generated base pose layers for paper-doll wardrobe rendering', () => {
    const source = readFileSync(companionPath, 'utf8');
    const layeredAvatarSource = readFileSync(companionLayeredAvatarPath, 'utf8');

    expect(source).toContain("const COMPANION_BASE_LAYER_PATH_PREFIX = '/live2d/study-companion/base/q-companion-base';");
    expect(source).toContain("const COMPANION_WARDROBE_MANIFEST_URL = '/live2d/study-companion/wardrobe-manifest.json';");
    expect(source).toContain("const COMPANION_REQUIRED_MANIFEST_RENDER_SLOTS: readonly CompanionWardrobeLayerSlotId[] = ['top', 'bottom', 'legwear', 'shoes'];");
    expect(source).toContain("const COMPANION_WARDROBE_PRODUCTION_SOURCE_MODE = 'production-png';");
    expect(source).toContain("const COMPANION_WARDROBE_APPROVED_STATUS = 'approved';");
    expect(source).toContain("const COMPANION_WARDROBE_PRODUCTION_LAYER_PATH_PREFIX = '/live2d/study-companion/layers-production/';");
    expect(source).toContain('createCompanionBaseLayerImagePath(companionPose)');
    expect(source).toContain('loadWardrobeManifest({');
    expect(source).toContain('manifestUrl: COMPANION_WARDROBE_MANIFEST_URL');
    expect(source).toContain('createWardrobeRenderPlan({');
    expect(source).toContain('createWardrobePreloadQueue({');
    expect(source).toContain('createCompanionWardrobeManifestImagePatterns(wardrobeManifest, selectedWardrobe)');
    expect(source).toContain('shouldUseManifestWardrobeRenderPlan');
    expect(source).toContain('hasCompleteCompanionWardrobeRenderPlan(companionManifestRenderPlan)');
    expect(source).toMatch(/COMPANION_REQUIRED_MANIFEST_RENDER_SLOTS\.every\(\(requiredSlotId\) => renderedSlotIds\.has\(requiredSlotId\)\)/u);
    expect(source).toContain('failedCompanionLayeredAvatarPlanKey');
    expect(source).toContain('hasCompanionLayeredAvatarCriticalError');
    expect(source).toContain('createCompanionManifestRenderPlanKey(companionManifestRenderPlan)');
    expect(source).toContain('onCriticalLayerError={handleCompanionLayeredAvatarCriticalError}');
    expect(source).toContain('baseImagePath: companionBaseLayerImagePath');
    expect(layeredAvatarSource).toContain("const COMPANION_BASE_LAYER_CLASS_NAME = 'live2dStudyCompanionLayeredBase';");
    expect(source).toContain('function createCompanionWardrobeManifestImagePatterns');
    expect(source).toContain('selectedItem.sourceMode !== COMPANION_WARDROBE_PRODUCTION_SOURCE_MODE');
    expect(source).toContain('selectedItem.approvalStatus !== COMPANION_WARDROBE_APPROVED_STATUS');
    expect(source).toContain('selectedItem.approvedForMixAndMatch !== true');
    expect(source).toContain('hasOnlyCompanionWardrobeProductionLayerParts(selectedItem)');
    expect(source).not.toContain('live2dStudyCompanionPoseQueue');
    for (const baseImageFilename of REQUIRED_COMPANION_BASE_IMAGE_FILENAMES) {
      const assetPath = resolve(publicBaseLayerRoot, baseImageFilename);
      const pngMetadata = readPngMetadata(assetPath);

      expect(existsSync(assetPath), baseImageFilename).toBe(true);
      expect(statSync(assetPath).size, baseImageFilename).toBeGreaterThan(MINIMUM_COMPANION_IMAGE_BYTES);
      expect(statSync(assetPath).size, baseImageFilename).toBeLessThanOrEqual(MAXIMUM_COMPANION_IMAGE_BYTES);
      expect(pngMetadata.width, `${baseImageFilename}: width`).toBe(COMPANION_ASSET_CANVAS_SIZE);
      expect(pngMetadata.height, `${baseImageFilename}: height`).toBe(COMPANION_ASSET_CANVAS_SIZE);
      expect([PNG_COLOR_TYPE_TRUECOLOR_ALPHA, PNG_COLOR_TYPE_GRAYSCALE_ALPHA], `${baseImageFilename}: alpha`).toContain(
        pngMetadata.colorType,
      );
      expect(pngMetadata.transparentCornerAlphaPixels, `${baseImageFilename}: transparent corners`).toBeGreaterThanOrEqual(
        MINIMUM_TRANSPARENT_CORNER_ALPHA_PIXELS,
      );
      expect(pngMetadata.visibleAlphaPixels, `${baseImageFilename}: visible area`).toBeGreaterThanOrEqual(
        MINIMUM_VISIBLE_ASSET_ALPHA_PIXELS,
      );
    }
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

      const outfitDefinition = source.match(
        new RegExp(
          `id: '${outfitId}',[\\s\\S]*?(?=\\r?\\n\\};|\\r?\\n  \\{\\r?\\n    id:|\\r?\\n  \\{\\r?\\n    id: COMPANION_LAYERED_OUTFIT_ID)`,
          'u',
        ),
      );
      expect(outfitDefinition?.[0]).toBeTruthy();
      if (!COMPANION_OUTFITS_WITH_BLACK_LEGWEAR.has(outfitId)) {
        expect(outfitDefinition?.[0]).not.toMatch(BLACK_LEGWEAR_PATTERN);
      }
    }
    expect(source).toMatch(/id: 'street-sailor-pink',[\s\S]*?legwearLabel: '白色堆堆袜'/u);
    expect(source).toMatch(/id: 'street-sailor-pink',[\s\S]*?styleLabel: '清爽粉白'[\s\S]*?legwearHint: '粉色短裙配白色堆堆袜/u);
    expect(source).toMatch(/id: 'rabbit-sleepwear',[\s\S]*?legwearLabel: '粉白拖鞋'/u);
    expect(source).toMatch(/id: 'rabbit-sleepwear',[\s\S]*?styleLabel: '柔软睡衣'[\s\S]*?legwearHint: '睡衣用光腿和拖鞋/u);
    expect(source).not.toContain("id: 'summer-swim'");
    expect(source).not.toContain("id: 'yellow-vest-uniform'");
    expect(source).not.toContain("id: 'plaid-jacket-uniform'");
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
    expect(source).toContain('const COMPANION_LAYERED_WARDROBE_SLOTS');
    expect(source).toContain('COMPANION_LAYERED_WARDROBE_SLOTS.map((slot) => (');
    expect(source).toContain('const selectedWardrobePresetId = useMemo');
    expect(source).toContain('resolveCompanionWardrobePresetId(selectedWardrobe)');
    expect(source).toContain('CompanionWardrobePanel');
    expect(source).toContain('presets={companionWardrobePanelPresets}');
    expect(source).toContain('slots={companionWardrobePanelSlots}');
    expect(source).toContain('conflicts={companionWardrobeCompatibilityConflicts}');
    expect(source).toContain('onPresetChange={handleWardrobePanelPresetChange}');
    expect(source).toContain('onSlotChange={handleWardrobePanelSlotChange}');
    expect(source).toContain('createWardrobePanelOptions(manifest)');
    expect(source).toContain('createCompanionWardrobeCompatibilityConflicts');
    expect(source).toContain('const hasCompanionWardrobeProductionReady = hasCompanionWardrobeCompleteProductionOptions(wardrobeManifest);');
    expect(source).toContain("const shouldRenderWardrobeControls = selectedOutfit.type !== 'live2d' && hasCompanionWardrobeProductionReady;");
    expect(source).toContain('disabled={!hasCompanionWardrobeProductionReady}');
    expect(source).toContain('shouldRenderWardrobeControls ? (');
    expect(source).not.toContain('options={COMPANION_OUTFITS.map(createCompanionOutfitOption)}');
    expect(source).toContain("{ id: 'top', label: '上衣'");
    expect(source).toContain("{ id: 'bottom', label: '下装'");
    expect(source).toContain("{ id: 'legwear', label: '腿部'");
    expect(source).toContain("{ id: 'shoes', label: '鞋'");
    expect(source).toContain("{ id: 'accessory', label: '配饰'");
    expect(source).toContain("{ id: 'headwear', label: '头饰'");
    expect(source).toContain("{ id: 'hairAccessory', label: '发饰'");
    expect(source).toContain("{ id: 'necklace', label: '项链'");
    expect(source).toContain("{ id: 'earrings', label: '耳饰'");
    expect(source).toContain("{ id: 'jewelry', label: '首饰'");
    expect(source).toContain("{ id: 'no-legwear', label: '不穿裤袜'");
    expect(source).toContain("{ id: 'no-shoes', label: '不穿鞋靴'");
    expect(source).not.toContain('ColorPicker');
    expect(source).not.toContain('aria-label="自定义衣物配色"');
    expect(source).toMatch(/id: 'pink-sailor',[\s\S]*?defaultLegwearId: 'white-loose-socks'/u);
    expect(source).toMatch(/id: 'rabbit-sleepwear',[\s\S]*?defaultLegwearId: 'bare-legs'/u);
    expect(source).toMatch(
      /createNextWardrobeSelectionFromPanelSlots\(\{\s*currentSelection,\s*slotId,\s*optionId,\s*panelSlots: companionWardrobePanelSlots,\s*\}\)/u,
    );
    expect(source).toMatch(/if \(selectableSelection === currentSelection\)[\s\S]*return currentSelection/u);
    expect(source).not.toMatch(/topOption\.defaultBottomId[\s\S]*topOption\.defaultLegwearId[\s\S]*topOption\.defaultShoesId/u);
    expect(source).toMatch(/id: 'retro-garden',[\s\S]*?defaultLegwearId: 'white-short-socks'/u);
    expect(source).toMatch(/id: 'retro-gym-sport',[\s\S]*?defaultLegwearId: 'white-sport-socks'/u);
    expect(source).toMatch(/id: 'cat-chef',[\s\S]*?defaultLegwearId: 'yellow-mismatched-socks'/u);
    expect(source).toMatch(/id: 'hoodie-backpack',[\s\S]*?defaultLegwearId: 'red-socks'/u);
    expect(source).toMatch(/id: 'school-q',[\s\S]*?defaultLegwearId: 'white-sport-socks'/u);
    for (const outfitId of TARGET_COMPANION_OUTFIT_IDS) {
      expect(source).toMatch(new RegExp(`id: '${outfitId}',[\\s\\S]*?selection:`, 'u'));
    }
    for (const outfitId of REMOVED_COMPANION_OUTFIT_IDS) {
      expect(source).not.toContain(`id: '${outfitId}'`);
    }
    expect(source).toContain('const WARDROBE_UNLOCK_LEVEL_OPEN = 0;');
    expect(source).toContain('const WARDROBE_UNLOCK_LEVEL_COZY = 1;');
    expect(source).toContain('const WARDROBE_UNLOCK_LEVEL_THEMED = 2;');
    expect(source).toContain('const WARDROBE_UNLOCK_LEVEL_ROMANTIC = 3;');
    expect(source).toMatch(/id: 'street-sailor-pink',[\s\S]*?unlockLevel: WARDROBE_UNLOCK_LEVEL_OPEN/u);
    expect(source).toMatch(/id: 'rabbit-sleepwear',[\s\S]*?unlockLevel: WARDROBE_UNLOCK_LEVEL_COZY/u);
    expect(source).toMatch(/id: 'cat-chef',[\s\S]*?unlockLevel: WARDROBE_UNLOCK_LEVEL_THEMED/u);
    expect(source).toMatch(/id: 'white-lolita',[\s\S]*?unlockLevel: WARDROBE_UNLOCK_LEVEL_ROMANTIC/u);
    expect(source).toMatch(
      /id: 'street-sailor-pink',[\s\S]*?styleLabel: '清爽粉白',[\s\S]*?legwearHint: '格纹短裙更适合白色堆堆袜，和粉色球鞋更统一。'/u,
    );
    expect(source).toMatch(/id: 'street-sailor-pink',[\s\S]*?legwear: 'white-loose-socks'/u);
    expect(source).toMatch(/id: 'school-q',[\s\S]*?legwear: 'white-sport-socks'/u);
    expect(source).toMatch(/createCustomWardrobePreset\(selection[\s\S]*resolveCompanionWardrobeTopOption\(selection\.top\)/u);
    expect(source).toMatch(/currentLegwearOption\.id === recommendedLegwearOption\.id/u);
    expect(source).toMatch(/更推荐\$\{recommendedLegwearOption\.label\}/u);
    expect(source).toContain('handleWardrobePresetChange');
    expect(source).toMatch(/function handleWardrobeSlotChange[\s\S]*?setSelectedOutfitId\(COMPANION_LAYERED_OUTFIT_ID\)/u);
    expect(source).toMatch(/function handleWardrobePresetChange[\s\S]*?setSelectedOutfitId\(COMPANION_LAYERED_OUTFIT_ID\)/u);
    expect(source).toContain('CompanionWardrobePanel');
    expect(source).toContain('createCompanionWardrobePanelPresets');
    expect(source).toContain('createCompanionWardrobePanelSlots');
    expect(source).toContain('handleWardrobePanelSlotChange');
    expect(source).not.toContain('aria-label="当前套装搭配说明"');
    expect(source).not.toContain('live2dStudyCompanionWardrobeFitNote');
    expect(source).not.toContain('live2dStudyCompanionWardrobeFitLabel');
    expect(source).toContain('createCompanionWardrobePanelPresets(companionBondState.affectionLevel, wardrobeManifest)');
    expect(source).toContain('isCompanionWardrobePresetUnlocked(preset, affectionLevel)');
    expect(source).toContain('isCompanionWardrobePresetProductionReady(preset, manifest)');
    expect(source).toContain('createCompanionWardrobePresetUnlockMessage(wardrobePreset)');
    expect(source).toContain('createCompanionWardrobeLevelUpMessage(currentState.affectionLevel, progressResult.state.affectionLevel)');
    expect(source).toContain('createCompanionWardrobeLevelUpMessage(companionBondState.affectionLevel, actionResult.state.affectionLevel)');
    expect(source).toContain('selectCompanionWardrobePresetsUnlockedBetween');
    expect(source).toContain('套装解锁：');
    expect(source).toContain('下一套装奖励：');
    expect(source).toContain('套装奖励已全部解锁。');
    expect(source).toContain("status: isUnlocked && isProductionReady ? 'approved' : 'blocked'");
    expect(source).toContain('COMPANION_WARDROBE_PRODUCTION_PENDING_DESCRIPTION');
    expect(source).not.toContain('live2dStudyCompanionWardrobeUnlockBadge');
  });

  it('applies wardrobe compatibility rules when changing a panel slot', () => {
    const source = readFileSync(companionPath, 'utf8');

    expect(source).toContain('applyWardrobeSelectionChange');
    expect(source).toMatch(
      /applyWardrobeSelectionChange\(\{\s*currentSelection,\s*changedSlot: slotId,\s*changedItemId: optionId,\s*itemRules: companionWardrobeCompatibilityRules,\s*\}\)/u,
    );
    expect(source).toMatch(
      /createNextWardrobeSelectionFromPanelSlots\(\{\s*currentSelection,\s*slotId,\s*optionId,\s*panelSlots: companionWardrobePanelSlots,\s*\}\)/u,
    );
  });

  it('keeps the wardrobe editor interactive without covering companion controls', () => {
    const source = readFileSync(companionPath, 'utf8');
    const styles = readFileSync(stylesPath, 'utf8');
    const wardrobeEditorRule = readCssRuleBody(styles, '.live2dStudyCompanionWardrobeEditor');
    const mobileWardrobeOpenHostRule = readCssRuleBody(
      styles,
      ".live2dStudyCompanionHost[data-companion-wardrobe-open='true']",
    );
    const mobileWardrobeEditorRule = readCssRuleBody(
      styles,
      ".live2dStudyCompanionHost[data-companion-wardrobe-open='true'] .live2dStudyCompanionWardrobeEditor",
    );

    expect(source).toMatch(
      /<aside[\s\S]*className="live2dStudyCompanionHost"[\s\S]*aria-label="学习看板娘"[\s\S]*data-companion-wardrobe-open=\{expandedPanelId === 'wardrobe'\}/u,
    );
    expect(source).toMatch(
      /expandedPanelId === 'wardrobe' && \(\s*<div className="live2dStudyCompanionWardrobeEditor">\s*\{shouldRenderWardrobeControls \? \(\s*<CompanionWardrobePanel/u,
    );
    expect(source).toContain('aria-label="看板娘衣柜审核状态"');
    expect(source).not.toMatch(
      /expandedPanelId === 'wardrobe' && \(\s*<div className="live2dStudyCompanionPanel live2dStudyCompanionWardrobePanel"/u,
    );
    expect(styles).toContain('--live2d-companion-wardrobe-clearance');
    expect(wardrobeEditorRule).toMatch(/position:\s*fixed;/u);
    expect(wardrobeEditorRule).toMatch(
      /right:\s*calc\([^;]*var\(--live2d-companion-wardrobe-clearance\)[^;]*\);/u,
    );
    expect(wardrobeEditorRule).toMatch(/bottom:\s*var\(--live2d-companion-edge-offset\);/u);
    expect(wardrobeEditorRule).toMatch(/pointer-events:\s*auto;/u);
    expect(wardrobeEditorRule).toMatch(/overflow-y:\s*auto;/u);
    expect(wardrobeEditorRule).toMatch(/overscroll-behavior:\s*contain;/u);
    expect(wardrobeEditorRule).not.toMatch(/right:\s*18px;/u);
    expect(wardrobeEditorRule).not.toMatch(/padding:\s*10px;[\s\S]*padding-right:\s*2px;/u);
    expect(mobileWardrobeOpenHostRule).toMatch(/pointer-events:\s*none;/u);
    expect(mobileWardrobeEditorRule).toMatch(/width:\s*100%;/u);
    expect(mobileWardrobeEditorRule).toMatch(/max-height:\s*calc\([^;]*100dvh[^;]*safe-area-inset-top[^;]*\);/u);
    expect(mobileWardrobeEditorRule).not.toMatch(/top:\s*0;/u);
    expect(styles).not.toMatch(
      /\.live2dStudyCompanionWardrobePanel\s*\{[^}]*position:\s*fixed;/u,
    );
  });

  it('keeps draft imagegen layers out of runtime rendering until production approval exists', () => {
    const source = readFileSync(companionPath, 'utf8');
    const layeredAvatarSource = readFileSync(companionLayeredAvatarPath, 'utf8');

    expect(source).not.toContain('COMPANION_WARDROBE_LEGACY_DRAFT_LAYER_ASSET_ROOT');
    expect(source).not.toContain('layers-imagegen');
    expect(source).not.toContain('createCompanionWardrobeLayerImagePath');
    expect(source).not.toContain('createCompanionWardrobeLayerDescriptors');
    expect(source).not.toContain('data-companion-layer-option');
    expect(source).toContain('type CompanionWardrobeLayerSlotId');
    expect(source).toContain('const COMPANION_LAYERED_WARDROBE_SLOT_IDS');
    expect(source).toContain("const COMPANION_WARDROBE_PRODUCTION_SOURCE_MODE = 'production-png';");
    expect(source).toContain("const COMPANION_WARDROBE_APPROVED_STATUS = 'approved';");
    expect(source).toContain('selectedItem.approvedForMixAndMatch !== true');
    expect(source).toContain('part.imagePattern?.startsWith(COMPANION_WARDROBE_PRODUCTION_LAYER_PATH_PREFIX) === true');
    expect(source).toContain("const isCompanionLayeredWardrobeReady = selectedOutfit.type === 'layered'");
    expect(source).toMatch(
      /const companionImagePath = selectedOutfit\.type === 'static'[\s\S]*isCompanionLayeredWardrobeReady[\s\S]*\? companionBaseLayerImagePath[\s\S]*: companionFallbackImagePath;/u,
    );
    expect(source).toMatch(
      /const companionImageFallbackPaths = selectedOutfit\.type === 'static'[\s\S]*isCompanionLayeredWardrobeReady[\s\S]*\? \[companionBaseLayerImagePath\][\s\S]*createCompanionImageFallbackPaths\(DEFAULT_COMPANION_OUTFIT, companionPose\);/u,
    );
    expect(source).toContain('const shouldRenderLayeredAvatar = isCompanionLayeredWardrobeReady;');
    expect(source).toContain('&& !hasCompanionLayeredAvatarCriticalError');
    expect(source).toContain('function hasCompanionWardrobeCompleteProductionOptions(');
    expect(layeredAvatarSource).toContain('className={isBaseLayer(layer) ? COMPANION_BASE_LAYER_CLASS_NAME : COMPANION_WARDROBE_LAYER_CLASS_NAME}');
    expect(layeredAvatarSource).toContain('data-companion-layer-error');
    expect(source).not.toContain("earrings: ['pearl-drops']");
    expect(source).not.toContain('live2dStudyCompanionLayeredSkeleton');
    expect(source).not.toContain('live2dStudyCompanionLayer live2dStudyCompanionLayerTop');
    expect(source).not.toContain('live2dStudyCompanionLayeredFallback');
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

  it('removes unrequested seasonal, swim, and duplicate school outfit entries', () => {
    const source = readFileSync(companionPath, 'utf8');

    for (const legacyPath of REMOVED_COMPANION_STATIC_OUTFIT_PATHS) {
      expect(source).not.toContain(legacyPath);
    }
    for (const outfitId of REMOVED_COMPANION_OUTFIT_IDS) {
      expect(source).not.toContain(`id: '${outfitId}'`);
      expect(source).not.toContain(`wardrobePresetId: '${outfitId}'`);
    }
    expect(source).not.toContain('spring-daily');
    expect(source).not.toContain('summer-daily');
    expect(source).not.toContain('autumn-daily');
    expect(source).not.toContain('winter-daily');
    expect(source).not.toContain('casual-daily');
    expect(source).not.toContain('pool-bare-legs');
    expect(source).not.toContain('swim-ring');
    expect(source).toContain('wardrobePresetId?: string;');
    expect(source).toContain('handleCompanionOutfitChange');
    expect(source).toContain('resolveCompanionOutfitWardrobePreset(selectedOutfit)');
    expect(source).toContain('normalizeWardrobeSelectionFromPanelSlots({');
    expect(source).toContain('value: outfitWardrobePreset.selection');
    expect(source).toContain('createCompanionWardrobePanelFallbackSelection(');
    expect(source).toContain('return isCompanionVisualOutfit(storedOutfit) ? storedOutfit.id : DEFAULT_COMPANION_OUTFIT_ID;');
    expect(source).not.toContain('function readWardrobeOutfitStorageFallback(): string');
    expect(source).not.toContain('resolveCompanionWardrobePresetOutfitId');
  });

  it('keeps each generated outfit image available for static rendering', () => {
    for (const outfitId of TARGET_COMPANION_OUTFIT_IDS) {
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
    for (const outfitId of TARGET_COMPANION_OUTFIT_IDS) {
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
    expect(audit.scope.outfitIds.sort()).toEqual([...TARGET_COMPANION_OUTFIT_IDS].sort());
    expect(audit.scope.poseImageFilenames).toEqual(REQUIRED_COMPANION_POSE_IMAGE_FILENAMES);
    expect(audit.scope.baseImageFilenames).toEqual(REQUIRED_COMPANION_BASE_IMAGE_FILENAMES);
    expect(audit.summary.outfitCount).toBe(TARGET_COMPANION_OUTFIT_IDS.length);
    expect(audit.summary.assetCount).toBe(
      TARGET_COMPANION_OUTFIT_IDS.length * REQUIRED_COMPANION_POSE_IMAGE_FILENAMES.length
        + REQUIRED_COMPANION_BASE_IMAGE_FILENAMES.length,
    );
    expect(audit.summary.passedAssetCount).toBe(audit.summary.assetCount);
    expect(audit.summary.failedAssetCount).toBe(0);
    expect(audit.manualReview).toEqual({
      completed: true,
      reviewer: 'codex-mainline',
      reviewMethod: 'full-grid visual pass plus PNG metadata audit',
    });
    expect(audit.outfits).toHaveLength(TARGET_COMPANION_OUTFIT_IDS.length);
    expect(plan).toContain('全量人工审核清单');
    const auditedBlackLegwearOutfitIds = audit.outfits
      .filter((outfit) => BLACK_LEGWEAR_PATTERN.test(outfit.legwearLabel))
      .map((outfit) => outfit.outfitId)
      .sort();
    expect(auditedBlackLegwearOutfitIds).toEqual([...COMPANION_OUTFITS_WITH_BLACK_LEGWEAR].sort());
    expect(new Set(audit.outfits.map((outfit) => outfit.legwearLabel)).size).toBeGreaterThanOrEqual(7);

    for (const outfitId of TARGET_COMPANION_OUTFIT_IDS) {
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
    expect(new Set(batchedOutfitIds).size).toBe(TARGET_COMPANION_OUTFIT_IDS.length);
    expect([...batchedOutfitIds].sort()).toEqual([...TARGET_COMPANION_OUTFIT_IDS].sort());
    for (const requiredBatchLabel of ['A 组：', 'B 组：', 'C 组：']) {
      expect(plan).toContain(requiredBatchLabel);
    }
    for (const requiredPoseImageFilename of REQUIRED_COMPANION_POSE_IMAGE_FILENAMES) {
      expect(plan).toContain(requiredPoseImageFilename);
    }
    for (const outfitId of TARGET_COMPANION_OUTFIT_IDS) {
      expect(plan).toContain(outfitId);
    }
    for (const removedOutfitId of REMOVED_COMPANION_OUTFIT_IDS) {
      expect(plan).not.toContain(`\`${removedOutfitId}\``);
    }
  });

  it('blocks companion layer-specific CSS visual patch rules', () => {
    const styles = readFileSync(stylesPath, 'utf8');
    const forbiddenLayerCssDeclarations = findForbiddenCompanionLayerCssDeclarations(styles);

    expect(forbiddenLayerCssDeclarations, forbiddenLayerCssDeclarations.join('\n')).toEqual([]);
  });
});

function readCssRuleBody(styles: string, selector: string): string {
  const escapedSelector = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const ruleMatch = styles.match(new RegExp(`${escapedSelector}\\s*\\{([\\s\\S]*?)\\}`, 'u'));

  expect(ruleMatch, `${selector} should exist`).toBeTruthy();
  return ruleMatch?.[1] ?? '';
}

type CssRule = {
  selector: string;
  declarations: string;
};

const COMPANION_LAYER_CSS_SELECTOR_ATTRIBUTES = [
  'data-companion-layer-item',
  'data-companion-layer-option',
  'data-companion-layer-part',
  'data-companion-layer-slot',
] as const;
const FORBIDDEN_COMPANION_LAYER_CSS_PROPERTIES = new Set([
  'z-index',
  'transform',
  'translate',
  'scale',
  'rotate',
  'top',
  'right',
  'bottom',
  'left',
  'inset',
  'margin',
  'padding',
  'width',
  'height',
  'object-position',
  'filter',
  'opacity',
  'clip-path',
  'mask',
]);
const CSS_COMMENT_PATTERN = /\/\*[\s\S]*?\*\//gu;
const CSS_DECLARATION_PROPERTY_PATTERN = /(?:^|;)\s*([a-z-]+)\s*:/giu;
const CSS_OPENING_BRACE = '{';
const CSS_CLOSING_BRACE = '}';
const CSS_SINGLE_QUOTE = "'";
const CSS_DOUBLE_QUOTE = '"';
const CSS_ESCAPE_CHARACTER = '\\';

function findForbiddenCompanionLayerCssDeclarations(styles: string): string[] {
  return extractCssRules(styles).flatMap((cssRule) => {
    if (!hasCompanionLayerSpecificSelector(cssRule.selector)) {
      return [];
    }

    return extractCssDeclarationProperties(cssRule.declarations)
      .filter((propertyName) => FORBIDDEN_COMPANION_LAYER_CSS_PROPERTIES.has(propertyName))
      .map((forbiddenPropertyName) => `${cssRule.selector} uses forbidden property ${forbiddenPropertyName}`);
  });
}

function extractCssRules(styles: string): CssRule[] {
  const cssRules: CssRule[] = [];
  collectCssRules(styles.replace(CSS_COMMENT_PATTERN, ''), cssRules);
  return cssRules;
}

function collectCssRules(styles: string, cssRules: CssRule[]): void {
  let ruleStartIndex = 0;

  while (ruleStartIndex < styles.length) {
    const openingBraceIndex = styles.indexOf(CSS_OPENING_BRACE, ruleStartIndex);
    if (openingBraceIndex < 0) {
      return;
    }

    const selector = normalizeCssSelector(styles.slice(ruleStartIndex, openingBraceIndex));
    const closingBraceIndex = findMatchingCssClosingBrace(styles, openingBraceIndex);
    if (closingBraceIndex < 0) {
      throw new Error(`Unclosed CSS rule: ${selector}`);
    }

    const declarations = styles.slice(openingBraceIndex + 1, closingBraceIndex);
    if (selector.startsWith('@') && declarations.includes(CSS_OPENING_BRACE)) {
      collectCssRules(declarations, cssRules);
    } else if (selector.length > 0) {
      cssRules.push({ selector, declarations });
    }

    ruleStartIndex = closingBraceIndex + 1;
  }
}

function findMatchingCssClosingBrace(styles: string, openingBraceIndex: number): number {
  let nestedBraceDepth = 1;
  let activeQuote: string | null = null;

  for (let characterIndex = openingBraceIndex + 1; characterIndex < styles.length; characterIndex += 1) {
    const currentCharacter = styles[characterIndex] ?? '';

    if (activeQuote !== null) {
      if (currentCharacter === CSS_ESCAPE_CHARACTER) {
        characterIndex += 1;
        continue;
      }
      if (currentCharacter === activeQuote) {
        activeQuote = null;
      }
      continue;
    }

    if (currentCharacter === CSS_SINGLE_QUOTE || currentCharacter === CSS_DOUBLE_QUOTE) {
      activeQuote = currentCharacter;
      continue;
    }

    if (currentCharacter === CSS_OPENING_BRACE) {
      nestedBraceDepth += 1;
      continue;
    }

    if (currentCharacter === CSS_CLOSING_BRACE) {
      nestedBraceDepth -= 1;
      if (nestedBraceDepth === 0) {
        return characterIndex;
      }
    }
  }

  return -1;
}

function hasCompanionLayerSpecificSelector(selector: string): boolean {
  return COMPANION_LAYER_CSS_SELECTOR_ATTRIBUTES.some((selectorAttribute) => selector.includes(selectorAttribute));
}

function extractCssDeclarationProperties(declarations: string): string[] {
  const declarationProperties: string[] = [];
  CSS_DECLARATION_PROPERTY_PATTERN.lastIndex = 0;

  let declarationPropertyMatch = CSS_DECLARATION_PROPERTY_PATTERN.exec(declarations);
  while (declarationPropertyMatch !== null) {
    const propertyName = declarationPropertyMatch[1]?.toLowerCase();
    if (propertyName) {
      declarationProperties.push(propertyName);
    }
    declarationPropertyMatch = CSS_DECLARATION_PROPERTY_PATTERN.exec(declarations);
  }

  return declarationProperties;
}

function normalizeCssSelector(selector: string): string {
  return selector.replace(/\s+/gu, ' ').trim();
}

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
