import { type CSSProperties, useEffect, useMemo, useRef, useState } from 'react';
import { EyeInvisibleOutlined, HeartOutlined, ProfileOutlined, SkinOutlined } from '@ant-design/icons';
import { Button as AntdButton, Select, Switch } from 'antd';
import type { Widget } from 'l2d-widget';
import { CompanionLayeredAvatar as CompanionManifestLayeredAvatar } from './live2d-companion/CompanionLayeredAvatar';
import {
  CompanionWardrobePanel,
  type CompanionWardrobePanelOption as ManifestWardrobePanelOption,
  type CompanionWardrobePanelPreset as ManifestWardrobePanelPreset,
  type CompanionWardrobePanelSlot as ManifestWardrobePanelSlot,
} from './live2d-companion/CompanionWardrobePanel';
import {
  applyWardrobeSelectionChange,
  type WardrobeSelectionCompatibilityConflict,
  type WardrobeSelectionCompatibilityRule,
} from './live2d-companion/wardrobe/compatibility';
import { loadWardrobeManifest } from './live2d-companion/wardrobe/manifestLoader';
import { createWardrobePanelOptions } from './live2d-companion/wardrobe/panelOptions';
import { createWardrobePreloadQueue } from './live2d-companion/wardrobe/preload';
import { createWardrobeRenderPlan } from './live2d-companion/wardrobe/renderPlan';
import {
  createNextWardrobeSelectionFromPanelSlots,
  normalizeWardrobeSelectionFromPanelSlots,
} from './live2d-companion/wardrobe/selection';
import type { WardrobeManifest } from './live2d-companion/wardrobe/types';
import {
  COMPANION_ACTIONS,
  COMPANION_RANDOM_MESSAGE_INTERVAL_MS,
  COMPANION_TRANSIENT_MESSAGE_DURATION_MS,
  createCompanionBondSummary,
  createInitialCompanionBondState,
  createInitialCompanionActionState,
  createCompanionMessage,
  createCompanionStoryArchive,
  createCompanionStudyRecap,
  formatCompanionActionCooldownMessage,
  selectCompanionDialogLine,
  triggerCompanionAction,
  updateCompanionBondForAction,
  updateCompanionBondForStudyProgress,
  type CompanionActionId,
  type CompanionBondState,
  type CompanionDialogContext,
  type CompanionDialogSource,
  type CompanionFeedback,
} from './live2dStudyCompanionDialog';

type CompanionPose = 'idle' | 'cheer' | 'correct' | 'thinking';
type CompanionMotionStateId = 'idle' | 'feed' | 'pet' | 'sleep' | 'coax' | 'encourage' | 'celebrate' | 'comfort';
type CompanionActionVisualStateId = CompanionActionId | 'idle';
type CompanionSettingId = 'dialog' | 'randomPrompt' | 'motion';
type CompanionSettings = Record<CompanionSettingId, boolean>;
type CompanionOutfitType = 'static' | 'live2d' | 'layered';
type CompanionPanelId = 'task' | 'bond' | 'wardrobe';
type CompanionWardrobeSlotId =
  | 'headwear'
  | 'hairAccessory'
  | 'hairColor'
  | 'hair'
  | 'glasses'
  | 'expression'
  | 'necklace'
  | 'earrings'
  | 'top'
  | 'bottom'
  | 'jewelry'
  | 'legwear'
  | 'shoes'
  | 'accessory';
type CompanionWardrobeLayerSlotId = Exclude<
  CompanionWardrobeSlotId,
  'hairColor' | 'hair' | 'glasses' | 'expression' | 'earrings'
>;
type CompanionWardrobeSelection = Record<CompanionWardrobeSlotId, string>;
type CompanionWardrobePreset = {
  id: string;
  label: string;
  description: string;
  styleLabel: string;
  legwearHint: string;
  unlockLevel: number;
  unlockHint: string;
  selection: CompanionWardrobeSelection;
};
type CompanionOutfit = {
  id: string;
  label: string;
  legwearLabel: string;
  styleLabel: string;
  legwearHint: string;
  pathPrefix: string;
  singleImagePath?: string;
  wardrobePresetId?: string;
  availablePoses: readonly CompanionPose[];
  type: CompanionOutfitType;
};
type CompanionWardrobeOption = {
  id: string;
  label: string;
  className: string;
};
type CompanionWardrobeTopOption = CompanionWardrobeOption & {
  defaultBottomId: string;
  defaultLegwearId: string;
  defaultShoesId: string;
};
type CompanionWardrobeSlot = {
  id: CompanionWardrobeSlotId;
  label: string;
  options: readonly CompanionWardrobeOption[];
};
type CompanionSettingOption = {
  id: CompanionSettingId;
  label: string;
  description: string;
};
type CompanionCubismEvaluationItem = {
  id: string;
  label: string;
  status: string;
};
type CompanionWardrobeRewardSummary = {
  nextHint: string;
  unlockedRewardCount: number;
  totalRewardCount: number;
};
type Live2DWidgetWithCanvas = Widget & {
  l2d: {
    getCanvas?: () => HTMLCanvasElement | null;
  };
};

export type Live2DStudyCompanionProps = {
  enabled: boolean;
  isActive: boolean;
  answeredCount: number;
  correctStreak: number;
  lastFeedback: CompanionFeedback;
};

const LIVE2D_MODEL_PATH = '/live2d/shizuku/assets/shizuku.model.json';
const COMPANION_VISIBLE_STORAGE_KEY = 'xqq-study.live2d-companion-visible';
const COMPANION_OUTFIT_STORAGE_KEY = 'xqq-study.live2d-companion-outfit';
const COMPANION_WARDROBE_STORAGE_KEY = 'xqq-study.live2d-companion-wardrobe';
const COMPANION_BOND_STORAGE_KEY = 'xqq-study.live2d-companion-bond';
const COMPANION_SETTINGS_STORAGE_KEY = 'xqq-study.live2d-companion-settings';
const LIVE2D_COMPANION_OUTFIT_ID = 'live2d-shizuku';
const COMPANION_LAYERED_OUTFIT_ID = 'layered-wardrobe';
const DEFAULT_COMPANION_OUTFIT_ID = 'street-sailor-pink';
const CUSTOM_COMPANION_WARDROBE_PRESET_ID = 'custom';
const POINTER_EVENTS_NONE = 'none';
const COMPANION_BASE_LAYER_PATH_PREFIX = '/live2d/study-companion/base/q-companion-base';
const COMPANION_WARDROBE_MANIFEST_URL = '/live2d/study-companion/wardrobe-manifest.json';
const COMPANION_REQUIRED_MANIFEST_RENDER_SLOTS: readonly CompanionWardrobeLayerSlotId[] = ['top', 'bottom', 'legwear', 'shoes'];
const COMPANION_WARDROBE_PRODUCTION_SOURCE_MODE = 'production-png';
const COMPANION_WARDROBE_APPROVED_STATUS = 'approved';
const COMPANION_WARDROBE_PRODUCTION_LAYER_PATH_PREFIX = '/live2d/study-companion/layers-production/';
const COMPANION_WARDROBE_PRODUCTION_PENDING_DESCRIPTION = '套装分层素材还没有通过生产验收。';
const COMPANION_STUDY_ELAPSED_UPDATE_MS = 30_000;
const COMPANION_MILLISECONDS_PER_MINUTE = 60_000;
const COMPANION_FEEDBACK_MOTION_DURATION_MS = 3_200;
const WARDROBE_PRESET_MESSAGE_PREFIX = '换好了，今天穿';
const WARDROBE_PRESET_MESSAGE_SUFFIX = '陪你刷题。';
const WARDROBE_UNLOCK_LEVEL_OPEN = 0;
const WARDROBE_UNLOCK_LEVEL_COZY = 1;
const WARDROBE_UNLOCK_LEVEL_THEMED = 2;
const WARDROBE_UNLOCK_LEVEL_ROMANTIC = 3;
const DEFAULT_COMPANION_SETTINGS: CompanionSettings = {
  dialog: true,
  randomPrompt: true,
  motion: true,
};
const COMPANION_SETTING_IDS: readonly CompanionSettingId[] = ['dialog', 'randomPrompt', 'motion'];
const COMPANION_SETTING_OPTIONS: readonly CompanionSettingOption[] = [
  { id: 'dialog', label: '台词', description: '点击、答题和互动时显示台词' },
  { id: 'randomPrompt', label: '陪伴提醒', description: '学习中定时发一句鼓励' },
  { id: 'motion', label: '动效', description: '播放呼吸、摆手和答题反馈动画' },
];
const COMPANION_ACTION_VISUAL_LABELS: Record<CompanionActionId, string> = {
  feed: '点心',
  pet: '摸头',
  sleep: '休息',
  coax: '撒娇',
  encourage: '加油',
};
const COMPANION_CUBISM_EVALUATION_ITEMS: readonly CompanionCubismEvaluationItem[] = [
  { id: 'layer-slicing', label: '分层切片', status: '头发、表情、衣物、腿部和配饰需要独立源图' },
  { id: 'physics', label: '物理摆动', status: '头发、袖口、裙摆和挂件需要 Cubism 参数' },
  { id: 'expressions', label: '表情动作', status: '答对、思考、撒娇、睡觉要拆表情和动作组' },
  { id: 'lip-sync', label: '口型同步', status: '先保留文字台词，接语音后再启用口型' },
  { id: 'stage-gate', label: '阶段门槛', status: '四姿态资源、透明边缘和换装语义稳定后再制模' },
];
const DEFAULT_COMPANION_WARDROBE_SELECTION: CompanionWardrobeSelection = {
  headwear: 'none',
  hairAccessory: 'red-side-bow',
  hairColor: 'pink',
  hair: 'pink-bob',
  glasses: 'round-red',
  expression: 'soft-smile',
  necklace: 'black-choker',
  earrings: 'none',
  top: 'pink-sailor',
  bottom: 'plaid-skirt',
  jewelry: 'none',
  legwear: 'white-loose-socks',
  shoes: 'pink-sneakers',
  accessory: 'none',
};
const COMPANION_POSE_IMAGE_FILENAMES: Record<CompanionPose, string> = {
  idle: 'q-companion-idle.png',
  cheer: 'q-companion-cheer.png',
  correct: 'q-companion-correct.png',
  thinking: 'q-companion-thinking.png',
};
const COMPANION_ALL_POSES: readonly CompanionPose[] = ['idle', 'correct', 'cheer', 'thinking'];
const COMPANION_IDLE_ONLY_POSES: readonly CompanionPose[] = ['idle'];
const DEFAULT_COMPANION_OUTFIT: CompanionOutfit = {
  id: 'street-sailor-pink',
  label: '粉白水手',
  legwearLabel: '白色堆堆袜',
  styleLabel: '清爽粉白',
  legwearHint: '粉色短裙配白色堆堆袜，颜色更干净，不让深色袜装抢视觉。',
  pathPrefix: '/live2d/study-companion/outfits/street-sailor-pink/q-companion',
  singleImagePath: '/live2d/study-companion/outfits/street-sailor-pink/q-companion-idle.png',
  availablePoses: COMPANION_ALL_POSES,
  type: 'static',
};
const COMPANION_OUTFITS: CompanionOutfit[] = [
  DEFAULT_COMPANION_OUTFIT,
  {
    id: 'school-q',
    label: '校园 Q 版',
    legwearLabel: '白色运动袜',
    styleLabel: '经典校园',
    legwearHint: '这张作为备用校园图使用白色运动袜和室内鞋，比例更清爽。',
    pathPrefix: '/live2d/study-companion/outfits/school-q/q-companion',
    singleImagePath: '/live2d/study-companion/outfits/school-q/q-companion-idle.png',
    availablePoses: COMPANION_ALL_POSES,
    type: 'static',
  },
  {
    id: 'retro-garden-dress',
    label: '复古游园',
    legwearLabel: '白色短袜',
    styleLabel: '复古园游',
    legwearHint: '深蓝裙装用白短袜提亮，保留园游会的清爽感。',
    pathPrefix: '/live2d/study-companion/outfits/retro-garden-dress/q-companion',
    singleImagePath: '/live2d/study-companion/outfits/retro-garden-dress/q-companion-idle.png',
    availablePoses: COMPANION_ALL_POSES,
    type: 'static',
  },
  {
    id: 'rabbit-sleepwear',
    label: '兔耳睡衣',
    legwearLabel: '粉白拖鞋',
    styleLabel: '柔软睡衣',
    legwearHint: '睡衣用光腿和拖鞋，袜装越少越像柔软居家状态。',
    pathPrefix: '/live2d/study-companion/outfits/rabbit-sleepwear/q-companion',
    singleImagePath: '/live2d/study-companion/outfits/rabbit-sleepwear/q-companion-idle.png',
    availablePoses: COMPANION_ALL_POSES,
    type: 'static',
  },
  {
    id: 'retro-gym-sport',
    label: '复古运动',
    legwearLabel: '白色运动长袜',
    styleLabel: '课后运动',
    legwearHint: '运动服配白运动袜和室内鞋，比深色袜装更像课后陪练。',
    pathPrefix: '/live2d/study-companion/outfits/retro-gym-sport/q-companion',
    singleImagePath: '/live2d/study-companion/outfits/retro-gym-sport/q-companion-idle.png',
    availablePoses: COMPANION_ALL_POSES,
    type: 'static',
  },
  {
    id: 'cat-chef',
    label: '猫厨甜点',
    legwearLabel: '黄白不对称长袜',
    styleLabel: '活泼 COS',
    legwearHint: '厨娘装用黄白错落袜呼应围裙，保持轻快 COS 感。',
    pathPrefix: '/live2d/study-companion/outfits/cat-chef/q-companion',
    singleImagePath: '/live2d/study-companion/outfits/cat-chef/q-companion-idle.png',
    availablePoses: COMPANION_ALL_POSES,
    type: 'static',
  },
  {
    id: 'hoodie-backpack',
    label: '连帽外出',
    legwearLabel: '红袜短靴',
    styleLabel: '日常出门',
    legwearHint: '卫衣书包配红袜短靴，像出门学习的日常搭配。',
    pathPrefix: '/live2d/study-companion/outfits/hoodie-backpack/q-companion',
    singleImagePath: '/live2d/study-companion/outfits/hoodie-backpack/q-companion-idle.png',
    availablePoses: COMPANION_ALL_POSES,
    type: 'static',
  },
  {
    id: 'white-lolita',
    label: '白色洛丽塔',
    legwearLabel: '白色连裤袜',
    styleLabel: '白色洛丽塔',
    legwearHint: '白裙用白色连裤袜延续干净感，黑圆头鞋只做收边。',
    pathPrefix: '/live2d/study-companion/outfits/white-lolita/q-companion',
    singleImagePath: '/live2d/study-companion/outfits/white-lolita/q-companion-idle.png',
    availablePoses: COMPANION_ALL_POSES,
    type: 'static',
  },
  {
    id: COMPANION_LAYERED_OUTFIT_ID,
    label: '分层搭配',
    legwearLabel: '按衣物自动推荐',
    styleLabel: '自由搭配',
    legwearHint: '可以单独调整上衣、下装、裤袜、鞋靴和配色；一键套装负责快速带出推荐组合。',
    pathPrefix: '',
    availablePoses: COMPANION_ALL_POSES,
    type: 'layered',
  },
  {
    id: LIVE2D_COMPANION_OUTFIT_ID,
    label: 'Live2D 模型',
    legwearLabel: '模型原生',
    styleLabel: '原生模型',
    legwearHint: 'GPL Live2D 模型保持原生材质；原创分层套装负责后续换装搭配。',
    pathPrefix: '',
    availablePoses: COMPANION_ALL_POSES,
    type: 'live2d',
  },
];
const COMPANION_WARDROBE_HEADWEAR_OPTIONS: readonly CompanionWardrobeOption[] = [
  { id: 'none', label: '无头饰', className: 'headwearNone' },
  { id: 'yellow-cloche', label: '黄色圆帽', className: 'headwearYellowCloche' },
  { id: 'rabbit-hood', label: '兔耳兜帽', className: 'headwearRabbitHood' },
  { id: 'chef-hat', label: '厨娘帽', className: 'headwearChefHat' },
  { id: 'frilled-headband', label: '荷叶边发箍', className: 'headwearFrilledHeadband' },
];
const COMPANION_WARDROBE_HAIR_ACCESSORY_OPTIONS: readonly CompanionWardrobeOption[] = [
  { id: 'red-side-bow', label: '红色侧蝴蝶结', className: 'hairAccessoryRedSideBow' },
  { id: 'scrunchie', label: '粉色发圈', className: 'hairAccessoryScrunchie' },
  { id: 'hair-flower', label: '小花发饰', className: 'hairAccessoryFlower' },
  { id: 'none', label: '无发饰', className: 'hairAccessoryNone' },
];
const COMPANION_WARDROBE_HAIR_COLOR_OPTIONS: readonly CompanionWardrobeOption[] = [
  { id: 'pink', label: '粉色', className: 'hairColorPink' },
  { id: 'soft-rose', label: '浅玫粉', className: 'hairColorSoftRose' },
];
const COMPANION_WARDROBE_HAIR_OPTIONS: readonly CompanionWardrobeOption[] = [
  { id: 'pink-bob', label: '粉短发', className: 'hairPinkBob' },
  { id: 'side-bow', label: '微侧分', className: 'hairSideBow' },
  { id: 'rabbit-hood', label: '兜帽压发', className: 'hairRabbitHood' },
  { id: 'chef-cat', label: '猫厨造型', className: 'hairChefCat' },
];
const COMPANION_WARDROBE_GLASSES_OPTIONS: readonly CompanionWardrobeOption[] = [
  { id: 'round-red', label: '红色圆眼镜', className: 'glassesRoundRed' },
  { id: 'none', label: '无眼镜', className: 'glassesNone' },
];
const COMPANION_WARDROBE_EXPRESSION_OPTIONS: readonly CompanionWardrobeOption[] = [
  { id: 'soft-smile', label: '微笑', className: 'expressionSoftSmile' },
  { id: 'cheer-smile', label: '开心', className: 'expressionCheerSmile' },
  { id: 'thinking', label: '思考', className: 'expressionThinking' },
];
const COMPANION_WARDROBE_NECKLACE_OPTIONS: readonly CompanionWardrobeOption[] = [
  { id: 'black-choker', label: '黑色颈圈', className: 'necklaceBlackChoker' },
  { id: 'soft-choker', label: '软绒颈饰', className: 'necklaceSoftChoker' },
  { id: 'frilled-choker', label: '荷叶颈饰', className: 'necklaceFrilledChoker' },
  { id: 'none', label: '无项链', className: 'necklaceNone' },
];
const COMPANION_WARDROBE_EARRINGS_OPTIONS: readonly CompanionWardrobeOption[] = [
  { id: 'none', label: '无耳饰', className: 'earringsNone' },
  { id: 'pearl-drops', label: '珍珠耳坠', className: 'earringsPearlDrops' },
];
const DEFAULT_COMPANION_WARDROBE_TOP_OPTION: CompanionWardrobeTopOption = {
  id: 'pink-sailor',
  label: '粉白水手',
  className: 'topPinkSailor',
  defaultBottomId: 'plaid-skirt',
  defaultLegwearId: 'white-loose-socks',
  defaultShoesId: 'pink-sneakers',
};
const COMPANION_WARDROBE_TOP_OPTIONS: readonly CompanionWardrobeTopOption[] = [
  DEFAULT_COMPANION_WARDROBE_TOP_OPTION,
  {
    id: 'school-q',
    label: '校园 Q 版',
    className: 'topSchoolQ',
    defaultBottomId: 'sport-buruma',
    defaultLegwearId: 'white-sport-socks',
    defaultShoesId: 'uwabaki',
  },
  {
    id: 'retro-garden',
    label: '复古园游会',
    className: 'topRetroGarden',
    defaultBottomId: 'navy-dress',
    defaultLegwearId: 'white-short-socks',
    defaultShoesId: 'loafers',
  },
  {
    id: 'rabbit-sleepwear',
    label: '兔耳睡衣',
    className: 'topRabbitSleepwear',
    defaultBottomId: 'rabbit-shorts',
    defaultLegwearId: 'bare-legs',
    defaultShoesId: 'pink-slippers',
  },
  {
    id: 'retro-gym-sport',
    label: '复古运动服',
    className: 'topRetroGymSport',
    defaultBottomId: 'retro-gym-shorts',
    defaultLegwearId: 'navy-stripe-sport-socks',
    defaultShoesId: 'red-gym-shoes',
  },
  {
    id: 'cat-chef',
    label: '猫耳厨娘',
    className: 'topCatChef',
    defaultBottomId: 'chef-apron-skirt',
    defaultLegwearId: 'yellow-mismatched-socks',
    defaultShoesId: 'yellow-flats',
  },
  {
    id: 'hoodie-backpack',
    label: '卫衣书包',
    className: 'topHoodieBackpack',
    defaultBottomId: 'hoodie-plaid-skirt',
    defaultLegwearId: 'red-socks',
    defaultShoesId: 'brown-boots',
  },
  {
    id: 'white-lolita',
    label: '白色洛丽塔',
    className: 'topWhiteLolita',
    defaultBottomId: 'frilled-skirt',
    defaultLegwearId: 'white-pantyhose',
    defaultShoesId: 'black-mary-janes',
  },
];
const COMPANION_WARDROBE_BOTTOM_OPTIONS: readonly CompanionWardrobeOption[] = [
  { id: 'navy-pleated-skirt', label: '藏蓝百褶裙', className: 'bottomNavyPleated' },
  { id: 'pink-skirt', label: '粉色短裙', className: 'bottomPinkSkirt' },
  { id: 'plaid-skirt', label: '格纹短裙', className: 'bottomPlaidSkirt' },
  { id: 'hoodie-plaid-skirt', label: '红格纹短裙', className: 'bottomHoodiePlaidSkirt' },
  { id: 'navy-dress', label: '深蓝连衣裙', className: 'bottomNavyDress' },
  { id: 'rabbit-shorts', label: '粉色睡裤', className: 'bottomRabbitShorts' },
  { id: 'sport-buruma', label: '复古运动短裤', className: 'bottomSportBuruma' },
  { id: 'retro-gym-shorts', label: '深蓝运动短裤', className: 'bottomRetroGymShorts' },
  { id: 'chef-apron-skirt', label: '厨娘围裙裙', className: 'bottomChefApronSkirt' },
  { id: 'frilled-skirt', label: '荷叶边裙', className: 'bottomFrilledSkirt' },
];
const COMPANION_WARDROBE_JEWELRY_OPTIONS: readonly CompanionWardrobeOption[] = [
  { id: 'none', label: '无首饰', className: 'jewelryNone' },
  { id: 'tiny-bracelet', label: '细手链', className: 'jewelryTinyBracelet' },
];
const COMPANION_WARDROBE_LEGWEAR_OPTIONS: readonly CompanionWardrobeOption[] = [
  { id: 'white-loose-socks', label: '白色堆堆袜', className: 'legwearWhiteLoose' },
  { id: 'dark-tights-white-socks', label: '深色裤袜叠白袜', className: 'legwearDarkTightsWhiteSocks' },
  { id: 'white-short-socks', label: '白色短袜', className: 'legwearWhiteShort' },
  { id: 'no-legwear', label: '不穿裤袜', className: 'legwearNone' },
  { id: 'bare-legs', label: '居家光腿', className: 'legwearBare' },
  { id: 'white-sport-socks', label: '白色运动袜', className: 'legwearWhiteSport' },
  { id: 'navy-stripe-sport-socks', label: '蓝边运动长袜', className: 'legwearNavyStripeSport' },
  { id: 'yellow-mismatched-socks', label: '黄白错落袜', className: 'legwearYellowMismatched' },
  { id: 'red-socks', label: '红色短袜', className: 'legwearRedSocks' },
  { id: 'white-pantyhose', label: '白色连裤袜', className: 'legwearWhitePantyhose' },
];
const COMPANION_WARDROBE_SHOE_OPTIONS: readonly CompanionWardrobeOption[] = [
  { id: 'no-shoes', label: '不穿鞋靴', className: 'shoesNone' },
  { id: 'pink-sneakers', label: '粉色球鞋', className: 'shoesPinkSneakers' },
  { id: 'loafers', label: '棕色乐福鞋', className: 'shoesLoafers' },
  { id: 'pink-slippers', label: '粉白拖鞋', className: 'shoesPinkSlippers' },
  { id: 'uwabaki', label: '白色室内鞋', className: 'shoesUwabaki' },
  { id: 'red-gym-shoes', label: '红白运动鞋', className: 'shoesRedGym' },
  { id: 'brown-boots', label: '棕色短靴', className: 'shoesBrownBoots' },
  { id: 'yellow-flats', label: '黄色圆头鞋', className: 'shoesYellowFlats' },
  { id: 'black-mary-janes', label: '黑色圆头鞋', className: 'shoesBlackMaryJanes' },
];
const COMPANION_WARDROBE_ACCESSORY_OPTIONS: readonly CompanionWardrobeOption[] = [
  { id: 'none', label: '无配饰', className: 'accessoryNone' },
  { id: 'school-bag', label: '书包', className: 'accessorySchoolBag' },
  { id: 'hoodie-school-bag', label: '红色书包', className: 'accessoryHoodieSchoolBag' },
  { id: 'oven-mitt', label: '隔热手套', className: 'accessoryOvenMitt' },
];
const COMPANION_WARDROBE_SLOTS: readonly CompanionWardrobeSlot[] = [
  { id: 'headwear', label: '头饰', options: COMPANION_WARDROBE_HEADWEAR_OPTIONS },
  { id: 'hairAccessory', label: '发饰', options: COMPANION_WARDROBE_HAIR_ACCESSORY_OPTIONS },
  { id: 'hairColor', label: '发色', options: COMPANION_WARDROBE_HAIR_COLOR_OPTIONS },
  { id: 'hair', label: '发型', options: COMPANION_WARDROBE_HAIR_OPTIONS },
  { id: 'glasses', label: '眼镜', options: COMPANION_WARDROBE_GLASSES_OPTIONS },
  { id: 'expression', label: '表情', options: COMPANION_WARDROBE_EXPRESSION_OPTIONS },
  { id: 'necklace', label: '项链', options: COMPANION_WARDROBE_NECKLACE_OPTIONS },
  { id: 'earrings', label: '耳饰', options: COMPANION_WARDROBE_EARRINGS_OPTIONS },
  { id: 'top', label: '上衣', options: COMPANION_WARDROBE_TOP_OPTIONS },
  { id: 'bottom', label: '下装', options: COMPANION_WARDROBE_BOTTOM_OPTIONS },
  { id: 'jewelry', label: '首饰', options: COMPANION_WARDROBE_JEWELRY_OPTIONS },
  { id: 'legwear', label: '腿部', options: COMPANION_WARDROBE_LEGWEAR_OPTIONS },
  { id: 'shoes', label: '鞋', options: COMPANION_WARDROBE_SHOE_OPTIONS },
  { id: 'accessory', label: '配饰', options: COMPANION_WARDROBE_ACCESSORY_OPTIONS },
];
const COMPANION_LAYERED_WARDROBE_SLOT_IDS: readonly CompanionWardrobeLayerSlotId[] = [
  'accessory',
  'legwear',
  'shoes',
  'top',
  'bottom',
  'jewelry',
  'necklace',
  'headwear',
  'hairAccessory',
];
const COMPANION_LAYERED_WARDROBE_SLOTS = COMPANION_WARDROBE_SLOTS.filter((slot): slot is CompanionWardrobeSlot & {
  id: CompanionWardrobeLayerSlotId;
} => isCompanionWardrobeLayerSlot(slot.id));
const COMPANION_WARDROBE_PRESETS: readonly CompanionWardrobePreset[] = [
  {
    id: 'school-q',
    label: '校园 Q 版',
    description: '白色运动袜配室内鞋的校园运动套装，比例轻快。',
    styleLabel: '经典校园',
    legwearHint: '校园 Q 版用白色运动袜和室内鞋，和红白运动服更统一。',
    unlockLevel: WARDROBE_UNLOCK_LEVEL_OPEN,
    unlockHint: '默认校园套装，随时可以换上。',
    selection: {
      headwear: 'none',
      hairAccessory: 'red-side-bow',
      hairColor: 'pink',
      hair: 'side-bow',
      glasses: 'round-red',
      expression: 'soft-smile',
      necklace: 'black-choker',
      earrings: 'none',
      top: 'school-q',
      bottom: 'sport-buruma',
      jewelry: 'none',
      legwear: 'white-sport-socks',
      shoes: 'uwabaki',
      accessory: 'school-bag',
    },
  },
  {
    id: 'street-sailor-pink',
    label: '粉白水手',
    description: '格纹短裙配白色堆堆袜，保持轻快明亮。',
    styleLabel: '清爽粉白',
    legwearHint: '格纹短裙更适合白色堆堆袜，和粉色球鞋更统一。',
    unlockLevel: WARDROBE_UNLOCK_LEVEL_OPEN,
    unlockHint: '默认套装，随时可以换上。',
    selection: {
      headwear: 'none',
      hairAccessory: 'red-side-bow',
      hairColor: 'pink',
      hair: 'pink-bob',
      glasses: 'round-red',
      expression: 'soft-smile',
      necklace: 'black-choker',
      earrings: 'none',
      top: 'pink-sailor',
      bottom: 'plaid-skirt',
      jewelry: 'none',
      legwear: 'white-loose-socks',
      shoes: 'pink-sneakers',
      accessory: 'none',
    },
  },
  {
    id: 'retro-garden-dress',
    label: '复古园游会',
    description: '深蓝裙装配白短袜和圆帽，干净不沉闷。',
    styleLabel: '复古园游',
    legwearHint: '深蓝裙装用白短袜提亮，保留园游会的清爽感。',
    unlockLevel: WARDROBE_UNLOCK_LEVEL_OPEN,
    unlockHint: '默认主题套装，随时可以换上。',
    selection: {
      headwear: 'yellow-cloche',
      hairAccessory: 'none',
      hairColor: 'pink',
      hair: 'pink-bob',
      glasses: 'round-red',
      expression: 'soft-smile',
      necklace: 'none',
      earrings: 'none',
      top: 'retro-garden',
      bottom: 'navy-dress',
      jewelry: 'none',
      legwear: 'white-short-socks',
      shoes: 'loafers',
      accessory: 'none',
    },
  },
  {
    id: 'rabbit-sleepwear',
    label: '兔耳睡衣',
    description: '睡衣用光腿和拖鞋，保留柔软居家感。',
    styleLabel: '柔软睡衣',
    legwearHint: '睡衣走居家光腿和拖鞋，深色袜装会破坏软绒感。',
    unlockLevel: WARDROBE_UNLOCK_LEVEL_COZY,
    unlockHint: '羁绊 Lv.1 解锁睡前陪伴套装。',
    selection: {
      headwear: 'rabbit-hood',
      hairAccessory: 'scrunchie',
      hairColor: 'soft-rose',
      hair: 'rabbit-hood',
      glasses: 'round-red',
      expression: 'soft-smile',
      necklace: 'soft-choker',
      earrings: 'none',
      top: 'rabbit-sleepwear',
      bottom: 'rabbit-shorts',
      jewelry: 'none',
      legwear: 'bare-legs',
      shoes: 'pink-slippers',
      accessory: 'none',
    },
  },
  {
    id: 'retro-gym-sport',
    label: '复古运动',
    description: '运动服配蓝边长袜和红白运动鞋，像课后陪练。',
    styleLabel: '课后运动',
    legwearHint: '运动服配蓝边长袜和红白运动鞋，比混用其他鞋袜更像课后陪练。',
    unlockLevel: WARDROBE_UNLOCK_LEVEL_COZY,
    unlockHint: '羁绊 Lv.1 解锁课后陪练套装。',
    selection: {
      headwear: 'none',
      hairAccessory: 'red-side-bow',
      hairColor: 'pink',
      hair: 'pink-bob',
      glasses: 'round-red',
      expression: 'cheer-smile',
      necklace: 'none',
      earrings: 'none',
      top: 'retro-gym-sport',
      bottom: 'retro-gym-shorts',
      jewelry: 'none',
      legwear: 'navy-stripe-sport-socks',
      shoes: 'red-gym-shoes',
      accessory: 'none',
    },
  },
  {
    id: 'cat-chef',
    label: '猫耳厨娘',
    description: '白裙黄围裙配黄白错落袜，偏活泼 COS。',
    styleLabel: '活泼 COS',
    legwearHint: '厨娘装用黄白错落袜呼应围裙，保持轻快 COS 感。',
    unlockLevel: WARDROBE_UNLOCK_LEVEL_THEMED,
    unlockHint: '羁绊 Lv.2 解锁主题 COS 奖励。',
    selection: {
      headwear: 'chef-hat',
      hairAccessory: 'red-side-bow',
      hairColor: 'pink',
      hair: 'chef-cat',
      glasses: 'round-red',
      expression: 'cheer-smile',
      necklace: 'none',
      earrings: 'none',
      top: 'cat-chef',
      bottom: 'chef-apron-skirt',
      jewelry: 'tiny-bracelet',
      legwear: 'yellow-mismatched-socks',
      shoes: 'yellow-flats',
      accessory: 'oven-mitt',
    },
  },
  {
    id: 'hoodie-backpack',
    label: '卫衣书包',
    description: '卫衣书包配红袜短靴，日常感更自然。',
    styleLabel: '日常出门',
    legwearHint: '卫衣书包配红袜短靴，像出门学习的日常搭配。',
    unlockLevel: WARDROBE_UNLOCK_LEVEL_COZY,
    unlockHint: '羁绊 Lv.1 解锁日常外出套装。',
    selection: {
      headwear: 'none',
      hairAccessory: 'red-side-bow',
      hairColor: 'pink',
      hair: 'side-bow',
      glasses: 'round-red',
      expression: 'thinking',
      necklace: 'none',
      earrings: 'none',
      top: 'hoodie-backpack',
      bottom: 'hoodie-plaid-skirt',
      jewelry: 'none',
      legwear: 'red-socks',
      shoes: 'brown-boots',
      accessory: 'hoodie-school-bag',
    },
  },
  {
    id: 'white-lolita',
    label: '白色洛丽塔',
    description: '白裙配白色连裤袜和黑圆头鞋，整体更完整。',
    styleLabel: '白色洛丽塔',
    legwearHint: '白裙用白色连裤袜延续干净感，黑圆头鞋只做收边。',
    unlockLevel: WARDROBE_UNLOCK_LEVEL_ROMANTIC,
    unlockHint: '羁绊 Lv.3 解锁精致主题套装。',
    selection: {
      headwear: 'frilled-headband',
      hairAccessory: 'none',
      hairColor: 'soft-rose',
      hair: 'side-bow',
      glasses: 'round-red',
      expression: 'soft-smile',
      necklace: 'frilled-choker',
      earrings: 'none',
      top: 'white-lolita',
      bottom: 'frilled-skirt',
      jewelry: 'tiny-bracelet',
      legwear: 'white-pantyhose',
      shoes: 'black-mary-janes',
      accessory: 'none',
    },
  },
];
const COMPANION_EMPTY_LAYER_OPTION_IDS = new Set(['none', 'no-legwear', 'bare-legs', 'no-shoes']);
const COMPANION_WARDROBE_OPTION_ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/;
const COMPANION_IMAGE_ALT = '原创 Q 版学习看板娘';

export function Live2DStudyCompanion({
  enabled,
  isActive,
  answeredCount,
  correctStreak,
  lastFeedback,
}: Live2DStudyCompanionProps) {
  const [isVisible, setIsVisible] = useState(() => readBooleanStorage(COMPANION_VISIBLE_STORAGE_KEY, true));
  const [selectedOutfitId, setSelectedOutfitId] = useState(() => readOutfitStorage());
  const [selectedWardrobe, setSelectedWardrobe] = useState(() => readWardrobeStorage());
  const [wardrobeManifest, setWardrobeManifest] = useState<WardrobeManifest | null>(null);
  const [companionBondState, setCompanionBondState] = useState(() => readBondStorage());
  const [companionSettings, setCompanionSettings] = useState(() => readCompanionSettings());
  const [expandedPanelId, setExpandedPanelId] = useState<CompanionPanelId | null>(null);
  const [elapsedStudyMinutes, setElapsedStudyMinutes] = useState(0);
  const [isLive2DReady, setIsLive2DReady] = useState(false);
  const [imageFallbackKey, setImageFallbackKey] = useState(0);
  const [failedCompanionLayeredAvatarPlanKey, setFailedCompanionLayeredAvatarPlanKey] = useState<string | null>(null);
  const [transientDialog, setTransientDialog] = useState<{ id: number; text: string } | null>(null);
  const [companionActionState, setCompanionActionState] = useState(() => createInitialCompanionActionState());
  const [feedbackMotionState, setFeedbackMotionState] = useState<CompanionMotionStateId>('idle');
  const dialogSeedRef = useRef(0);
  const dialogContextRef = useRef<CompanionDialogContext>({
    answeredCount,
    correctStreak,
    isActive,
    lastFeedback,
  });
  const selectedOutfit = useMemo<CompanionOutfit>(
    () => resolveCompanionOutfit(selectedOutfitId),
    [selectedOutfitId],
  );
  const companionBondSummary = useMemo(
    () => createCompanionBondSummary(companionBondState),
    [companionBondState],
  );
  const companionStoryArchive = useMemo(
    () => createCompanionStoryArchive(companionBondState),
    [companionBondState],
  );
  const companionWardrobeRewardSummary = useMemo(
    () => createCompanionWardrobeRewardSummary(companionBondState.affectionLevel),
    [companionBondState.affectionLevel],
  );
  const dialogContext = useMemo<CompanionDialogContext>(() => ({
    answeredCount,
    affectionLevel: companionBondState.affectionLevel,
    correctStreak,
    elapsedStudyMinutes,
    isActive,
    lastFeedback,
    lastActionId: companionActionState.activeActionId ?? undefined,
    selectedOutfitId: selectedOutfit.id,
  }), [
    answeredCount,
    companionActionState.activeActionId,
    companionBondState.affectionLevel,
    correctStreak,
    elapsedStudyMinutes,
    isActive,
    lastFeedback,
    selectedOutfit.id,
  ]);
  const companionStudyRecap = useMemo(
    () => createCompanionStudyRecap(dialogContext),
    [dialogContext],
  );
  const selectedWardrobePresetId = useMemo(
    () => resolveCompanionWardrobePresetId(selectedWardrobe),
    [selectedWardrobe],
  );
  const companionWardrobePanelPresets = useMemo(
    () => createCompanionWardrobePanelPresets(companionBondState.affectionLevel, wardrobeManifest),
    [companionBondState.affectionLevel, wardrobeManifest],
  );
  const companionWardrobePanelSlots = useMemo(
    () => createCompanionWardrobePanelSlots(wardrobeManifest),
    [wardrobeManifest],
  );
  useEffect(() => {
    setSelectedWardrobe((currentSelection) => {
      if (isCompanionWardrobePresetSelectionProductionReady(currentSelection, wardrobeManifest)) {
        return currentSelection;
      }

      const normalizedSelection = normalizeWardrobeSelectionFromPanelSlots({
        value: currentSelection,
        panelSlots: companionWardrobePanelSlots,
        fallbackSelection: createCompanionWardrobePanelFallbackSelection(
          currentSelection,
          companionWardrobePanelSlots,
        ),
      });
      return isSameCompanionWardrobeSelection(currentSelection, normalizedSelection)
        ? currentSelection
        : normalizedSelection;
    });
  }, [companionWardrobePanelSlots, wardrobeManifest]);
  const companionWardrobeCompatibilityRules = useMemo(
    () => createCompanionWardrobeCompatibilityRules(wardrobeManifest),
    [wardrobeManifest],
  );
  const companionWardrobeCompatibilityConflicts = useMemo(
    () => createCompanionWardrobeCompatibilityConflicts(
      selectedWardrobe,
      companionWardrobeCompatibilityRules,
    ),
    [companionWardrobeCompatibilityRules, selectedWardrobe],
  );
  const companionPose = resolveCompanionPose(isActive, lastFeedback, correctStreak);
  const companionMotionState = companionSettings.motion
    ? resolveCompanionMotionState(companionActionState.activeActionId, feedbackMotionState)
    : 'idle';
  const companionActionVisualState: CompanionActionVisualStateId = companionSettings.motion
    ? companionActionState.activeActionId ?? 'idle'
    : 'idle';
  const companionActionVisualLabel = companionActionVisualState === 'idle'
    ? ''
    : COMPANION_ACTION_VISUAL_LABELS[companionActionVisualState];
  const companionFallbackImagePath = createCompanionImagePath(DEFAULT_COMPANION_OUTFIT, companionPose);
  const companionBaseLayerImagePath = createCompanionBaseLayerImagePath(companionPose);
  const companionManifestRenderPlan = useMemo(
    () =>
      wardrobeManifest
        ? createWardrobeRenderPlan({
          manifest: wardrobeManifest,
          pose: companionPose,
          selection: { ...selectedWardrobe },
          baseImagePath: companionBaseLayerImagePath,
        })
        : null,
    [companionBaseLayerImagePath, companionPose, selectedWardrobe, wardrobeManifest],
  );
  const shouldUseManifestWardrobeRenderPlan = Boolean(
    hasCompleteCompanionWardrobeRenderPlan(companionManifestRenderPlan),
  );
  const companionManifestRenderPlanKey = useMemo(
    () => createCompanionManifestRenderPlanKey(companionManifestRenderPlan),
    [companionManifestRenderPlan],
  );
  const hasCompanionLayeredAvatarCriticalError = companionManifestRenderPlanKey !== ''
    && failedCompanionLayeredAvatarPlanKey === companionManifestRenderPlanKey;
  const hasCompanionWardrobeProductionReady = hasCompanionWardrobeCompleteProductionOptions(wardrobeManifest);
  const isCompanionLayeredWardrobeReady = selectedOutfit.type === 'layered'
    && hasCompanionWardrobeProductionReady
    && shouldUseManifestWardrobeRenderPlan
    && !hasCompanionLayeredAvatarCriticalError
    && companionManifestRenderPlan !== null;
  const companionManifestPreloadImagePaths = useMemo(
    () =>
      wardrobeManifest && shouldUseManifestWardrobeRenderPlan && companionManifestRenderPlan
        ? Array.from(new Set([
          ...companionManifestRenderPlan.layers.map((layer) => layer.imagePath),
          ...createWardrobePreloadQueue({
            currentPose: companionPose,
            imagePatterns: createCompanionWardrobeManifestImagePatterns(wardrobeManifest, selectedWardrobe),
          }),
        ]))
        : [],
    [
      companionManifestRenderPlan,
      companionPose,
      selectedWardrobe,
      shouldUseManifestWardrobeRenderPlan,
      wardrobeManifest,
    ],
  );
  const companionImagePath = selectedOutfit.type === 'static'
    ? createCompanionImagePath(selectedOutfit, companionPose)
    : isCompanionLayeredWardrobeReady
      ? companionBaseLayerImagePath
      : companionFallbackImagePath;
  const companionImageFallbackPaths = selectedOutfit.type === 'static'
    ? createCompanionImageFallbackPaths(selectedOutfit, companionPose)
    : isCompanionLayeredWardrobeReady
      ? [companionBaseLayerImagePath]
      : createCompanionImageFallbackPaths(DEFAULT_COMPANION_OUTFIT, companionPose);
  const companionMessage = companionSettings.dialog
    ? transientDialog?.text ?? createCompanionMessage(dialogContext)
    : '';
  const shouldLoadLive2D = enabled
    && isVisible
    && selectedOutfit.id === LIVE2D_COMPANION_OUTFIT_ID;
  const shouldRenderLayeredAvatar = isCompanionLayeredWardrobeReady;
  const shouldRenderWardrobeControls = selectedOutfit.type !== 'live2d' && hasCompanionWardrobeProductionReady;

  useEffect(() => {
    dialogContextRef.current = dialogContext;
  }, [dialogContext]);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return undefined;
    }

    let isWardrobeManifestRequestActive = true;
    loadWardrobeManifest({
      manifestUrl: COMPANION_WARDROBE_MANIFEST_URL,
      fetchImpl: window.fetch.bind(window),
    })
      .then((loadedWardrobeManifest) => {
        if (isWardrobeManifestRequestActive) {
          setWardrobeManifest(loadedWardrobeManifest);
        }
      })
      .catch(() => {
        if (isWardrobeManifestRequestActive) {
          setWardrobeManifest(null);
        }
      });

    return () => {
      isWardrobeManifestRequestActive = false;
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || companionManifestPreloadImagePaths.length === 0) {
      return;
    }

    for (const companionManifestPreloadImagePath of companionManifestPreloadImagePaths) {
      const preloadImage = new window.Image();
      preloadImage.src = companionManifestPreloadImagePath;
    }
  }, [companionManifestPreloadImagePaths]);

  useEffect(() => {
    writeBooleanStorage(COMPANION_VISIBLE_STORAGE_KEY, isVisible);
  }, [isVisible]);

  useEffect(() => {
    writeTextStorage(COMPANION_OUTFIT_STORAGE_KEY, selectedOutfit.id);
    setImageFallbackKey((currentKey) => currentKey + 1);
  }, [selectedOutfit.id]);

  useEffect(() => {
    const outfitWardrobePreset = resolveCompanionOutfitWardrobePreset(selectedOutfit);
    if (!outfitWardrobePreset) {
      return;
    }

    setSelectedWardrobe((currentSelection) => (
      isSameCompanionWardrobeSelection(currentSelection, outfitWardrobePreset.selection)
        ? currentSelection
        : { ...outfitWardrobePreset.selection }
    ));
  }, [selectedOutfit]);

  useEffect(() => {
    writeTextStorage(COMPANION_WARDROBE_STORAGE_KEY, JSON.stringify(selectedWardrobe));
  }, [selectedWardrobe]);

  useEffect(() => {
    writeTextStorage(COMPANION_BOND_STORAGE_KEY, JSON.stringify(companionBondState));
  }, [companionBondState]);

  useEffect(() => {
    writeTextStorage(COMPANION_SETTINGS_STORAGE_KEY, JSON.stringify(companionSettings));
  }, [companionSettings]);

  useEffect(() => {
    if (lastFeedback !== 'idle') {
      setTransientDialog(null);
    }
  }, [correctStreak, lastFeedback]);

  useEffect(() => {
    if (!companionSettings.motion) {
      setFeedbackMotionState('idle');
      return undefined;
    }

    const nextFeedbackMotionState = resolveFeedbackMotionState(lastFeedback);
    if (nextFeedbackMotionState === 'idle' || typeof window === 'undefined') {
      setFeedbackMotionState(nextFeedbackMotionState);
      return undefined;
    }

    setFeedbackMotionState('idle');
    const animationFrameId = window.requestAnimationFrame(() => {
      setFeedbackMotionState(nextFeedbackMotionState);
    });
    return () => window.cancelAnimationFrame(animationFrameId);
  }, [answeredCount, companionSettings.motion, lastFeedback]);

  useEffect(() => {
    if (feedbackMotionState === 'idle' || typeof window === 'undefined') {
      return undefined;
    }

    const timeoutId = window.setTimeout(() => {
      setFeedbackMotionState('idle');
    }, COMPANION_FEEDBACK_MOTION_DURATION_MS);

    return () => window.clearTimeout(timeoutId);
  }, [feedbackMotionState]);

  useEffect(() => {
    if (!isActive || typeof window === 'undefined') {
      setElapsedStudyMinutes(companionBondState.elapsedStudyMinutes);
      return undefined;
    }

    const studyStartedAt = Date.now() - companionBondState.elapsedStudyMinutes * COMPANION_MILLISECONDS_PER_MINUTE;
    setElapsedStudyMinutes(companionBondState.elapsedStudyMinutes);
    const intervalId = window.setInterval(() => {
      setElapsedStudyMinutes(Math.max(
        companionBondState.elapsedStudyMinutes,
        Math.floor((Date.now() - studyStartedAt) / COMPANION_MILLISECONDS_PER_MINUTE),
      ));
    }, COMPANION_STUDY_ELAPSED_UPDATE_MS);

    return () => window.clearInterval(intervalId);
  }, [companionBondState.elapsedStudyMinutes, isActive]);

  useEffect(() => {
    if (!enabled) {
      return;
    }

    let storyMessage: string | undefined;
    let outfitUnlockMessage: string | undefined;
    setCompanionBondState((currentState) => {
      const progressResult = updateCompanionBondForStudyProgress(currentState, {
        answeredCount,
        affectionLevel: currentState.affectionLevel,
        correctStreak,
        elapsedStudyMinutes,
        isActive,
        lastFeedback,
        selectedOutfitId: selectedOutfit.id,
      });
      storyMessage = progressResult.story?.message;
      outfitUnlockMessage = createCompanionWardrobeLevelUpMessage(currentState.affectionLevel, progressResult.state.affectionLevel);
      return progressResult.state;
    });
    const progressDialogMessage = storyMessage && outfitUnlockMessage
      ? `${storyMessage} ${outfitUnlockMessage}`
      : storyMessage ?? outfitUnlockMessage;
    if (progressDialogMessage) {
      showCompanionDialogText(progressDialogMessage);
    }
  }, [answeredCount, correctStreak, elapsedStudyMinutes, enabled, isActive, lastFeedback, selectedOutfit.id]);

  useEffect(() => {
    if (!transientDialog || typeof window === 'undefined') {
      return undefined;
    }

    const timeoutId = window.setTimeout(() => {
      setTransientDialog((currentDialog) => (
        currentDialog?.id === transientDialog.id ? null : currentDialog
      ));
    }, COMPANION_TRANSIENT_MESSAGE_DURATION_MS);

    return () => window.clearTimeout(timeoutId);
  }, [transientDialog]);

  useEffect(() => {
    if (
      !enabled
      || !isVisible
      || !isActive
      || !companionSettings.dialog
      || !companionSettings.randomPrompt
      || typeof window === 'undefined'
    ) {
      return undefined;
    }

    const intervalId = window.setInterval(() => {
      showCompanionDialog('studyPrompt');
    }, COMPANION_RANDOM_MESSAGE_INTERVAL_MS);

    return () => window.clearInterval(intervalId);
  }, [companionSettings.dialog, companionSettings.randomPrompt, enabled, isActive, isVisible]);

  useEffect(() => {
    if (!companionActionState.activeActionId || typeof window === 'undefined') {
      return undefined;
    }

    const remainingActiveMs = companionActionState.activeUntil - Date.now();
    if (remainingActiveMs <= 0) {
      setCompanionActionState((currentState) => ({
        ...currentState,
        activeActionId: null,
        activeUntil: 0,
      }));
      return undefined;
    }

    const timeoutId = window.setTimeout(() => {
      setCompanionActionState((currentState) => (
        currentState.activeUntil === companionActionState.activeUntil
          ? { ...currentState, activeActionId: null, activeUntil: 0 }
          : currentState
      ));
    }, remainingActiveMs);

    return () => window.clearTimeout(timeoutId);
  }, [companionActionState.activeActionId, companionActionState.activeUntil]);

  useEffect(() => {
    if (!shouldLoadLive2D || typeof window === 'undefined') {
      setIsLive2DReady(false);
      return undefined;
    }

    let isDisposed = false;
    let widget: Widget | null = null;
    void (async () => {
      try {
        const { createWidget } = await import('l2d-widget');
        if (isDisposed) {
          return;
        }
        widget = createWidget({
          model: {
            path: LIVE2D_MODEL_PATH,
            scale: 0.72,
            volume: 0,
            logLevel: 'error',
            tips: {
              welcomeMessage: ['今天也一起稳稳推进。'],
              messages: ['你已经坐下开始了，这件事本身就很厉害。', '先做一题，状态会慢慢热起来。'],
              duration: 2600,
              interval: 7000,
            },
          },
          position: 'bottom-right',
          size: { width: 180, height: 240 },
          primaryColor: 'rgba(22, 115, 111, 0.92)',
          transitionDuration: 700,
          transitionType: 'fade',
          menus: { items: [] },
        });
        disableLive2DWidgetPointerEvents(widget);
        setIsLive2DReady(true);
      } catch {
        setIsLive2DReady(false);
      }
    })();

    return () => {
      isDisposed = true;
      setIsLive2DReady(false);
      if (widget) {
        void widget.destroy();
      }
    };
  }, [shouldLoadLive2D]);

  function showCompanionDialog(source: CompanionDialogSource): void {
    if (!companionSettings.dialog) {
      return;
    }

    dialogSeedRef.current += 1;
    setTransientDialog({
      id: dialogSeedRef.current,
      text: selectCompanionDialogLine(source, dialogContextRef.current, Date.now() + dialogSeedRef.current),
    });
  }

  function showCompanionDialogText(text: string): void {
    if (!companionSettings.dialog) {
      return;
    }

    dialogSeedRef.current += 1;
    setTransientDialog({
      id: dialogSeedRef.current,
      text,
    });
  }

  function handleCompanionAction(actionId: CompanionActionId): void {
    const interactionResult = triggerCompanionAction(companionActionState, actionId, Date.now());
    setCompanionActionState(interactionResult.state);
    if (!interactionResult.accepted) {
      showCompanionDialogText(formatCompanionActionCooldownMessage(interactionResult.cooldownRemainingMs));
      return;
    }

    const actionResult = updateCompanionBondForAction(companionBondState, actionId);
    setCompanionBondState(actionResult.state);
    const outfitUnlockMessage = createCompanionWardrobeLevelUpMessage(companionBondState.affectionLevel, actionResult.state.affectionLevel);
    if (actionResult.story || outfitUnlockMessage) {
      showCompanionDialogText(
        actionResult.story && outfitUnlockMessage
          ? `${actionResult.story.message} ${outfitUnlockMessage}`
          : actionResult.story?.message ?? outfitUnlockMessage ?? '',
      );
      return;
    }
    showCompanionDialog(interactionResult.definition?.dialogSource ?? 'encourage');
  }

  function handleCompanionOutfitChange(outfitId: string): void {
    const nextOutfit = resolveCompanionOutfit(outfitId);
    const outfitWardrobePreset = resolveCompanionOutfitWardrobePreset(nextOutfit);
    setSelectedOutfitId(nextOutfit.id);
    if (outfitWardrobePreset) {
      setSelectedWardrobe((currentSelection) => normalizeWardrobeSelectionFromPanelSlots({
        value: outfitWardrobePreset.selection,
        panelSlots: companionWardrobePanelSlots,
        fallbackSelection: createCompanionWardrobePanelFallbackSelection(
          currentSelection,
          companionWardrobePanelSlots,
        ),
      }));
    }
  }

  function handleWardrobeSlotChange(slotId: CompanionWardrobeSlotId, optionId: string): void {
    if (!hasCompanionWardrobeProductionReady) {
      showCompanionDialogText(COMPANION_WARDROBE_PRODUCTION_PENDING_DESCRIPTION);
      return;
    }

    setSelectedOutfitId(COMPANION_LAYERED_OUTFIT_ID);
    setSelectedWardrobe((currentSelection) => {
      const selectableSelection = createNextWardrobeSelectionFromPanelSlots({
        currentSelection,
        slotId,
        optionId,
        panelSlots: companionWardrobePanelSlots,
      });
      if (selectableSelection === currentSelection) {
        return currentSelection;
      }

      const compatibilitySelectionResult = applyWardrobeSelectionChange({
        currentSelection,
        changedSlot: slotId,
        changedItemId: optionId,
        itemRules: companionWardrobeCompatibilityRules,
      });
      return createCompanionWardrobeRequiredSelection({
        manifest: wardrobeManifest,
        selection: {
          ...currentSelection,
          ...compatibilitySelectionResult.selection,
        },
      });
    });
  }

  function handleWardrobePanelSlotChange(slotId: string, optionId: string): void {
    if (!isCompanionWardrobeSelectionSlotId(slotId)) {
      return;
    }

    handleWardrobeSlotChange(slotId, optionId);
  }

  function handleWardrobePanelPresetChange(presetId: string): void {
    handleWardrobePresetChange(presetId);
  }

  function handleWardrobePresetChange(presetId: string): void {
    if (presetId === CUSTOM_COMPANION_WARDROBE_PRESET_ID) {
      return;
    }

    const wardrobePreset = COMPANION_WARDROBE_PRESETS.find((preset) => preset.id === presetId);
    if (!wardrobePreset) {
      return;
    }
    if (!isCompanionWardrobePresetUnlocked(wardrobePreset, companionBondState.affectionLevel)) {
      showCompanionDialogText(createCompanionWardrobePresetUnlockMessage(wardrobePreset));
      return;
    }
    if (!isCompanionWardrobePresetProductionReady(wardrobePreset, wardrobeManifest)) {
      showCompanionDialogText(COMPANION_WARDROBE_PRODUCTION_PENDING_DESCRIPTION);
      return;
    }

    setSelectedOutfitId(COMPANION_LAYERED_OUTFIT_ID);
    setSelectedWardrobe({ ...wardrobePreset.selection });
    showCompanionDialogText(`${WARDROBE_PRESET_MESSAGE_PREFIX}${wardrobePreset.label}${WARDROBE_PRESET_MESSAGE_SUFFIX}`);
  }

  function handleCompanionPanelToggle(panelId: CompanionPanelId): void {
    if (panelId === 'wardrobe' && !hasCompanionWardrobeProductionReady) {
      showCompanionDialogText(COMPANION_WARDROBE_PRODUCTION_PENDING_DESCRIPTION);
      setExpandedPanelId('wardrobe');
      return;
    }

    setExpandedPanelId((currentPanelId) => (
      currentPanelId === panelId ? null : panelId
    ));
  }

  function handleCompanionLayeredAvatarCriticalError(): void {
    if (companionManifestRenderPlanKey === '') {
      return;
    }

    setFailedCompanionLayeredAvatarPlanKey(companionManifestRenderPlanKey);
  }

  function handleCompanionSettingChange(settingId: CompanionSettingId, checked: boolean): void {
    setCompanionSettings((currentSettings) => ({
      ...currentSettings,
      [settingId]: checked,
    }));
    if (settingId === 'dialog' && !checked) {
      setTransientDialog(null);
    }
    if (settingId === 'motion' && !checked) {
      setFeedbackMotionState('idle');
    }
  }

  if (!enabled) {
    return null;
  }

  if (!isVisible) {
    return (
      <div className="live2dStudyCompanionHost collapsed">
        <AntdButton
          className="live2dStudyCompanionToggle"
          size="small"
          type="primary"
          icon={<SkinOutlined />}
          onClick={() => setIsVisible(true)}
        >
          看板娘
        </AntdButton>
      </div>
    );
  }

  return (
    <aside
      className="live2dStudyCompanionHost"
      aria-label="学习看板娘"
      data-companion-wardrobe-open={expandedPanelId === 'wardrobe'}
    >
      {companionSettings.dialog && <div className="live2dStudyCompanionTip">{companionMessage}</div>}
      <div className="live2dStudyCompanionCharacterRow">
        <div className="live2dStudyCompanionStage">
          <AntdButton
            className="live2dStudyCompanionCanvas"
            type="text"
            aria-label="和看板娘说话"
            data-companion-action={companionActionVisualState}
            data-companion-motion={companionMotionState}
            data-companion-motion-enabled={companionSettings.motion}
            onClick={() => showCompanionDialog('tap')}
          >
            {companionActionVisualState !== 'idle' && (
              <span className="live2dStudyCompanionActionBadge" aria-hidden="true">
                {companionActionVisualLabel}
              </span>
            )}
            {shouldRenderLayeredAvatar && companionManifestRenderPlan ? (
              <CompanionManifestLayeredAvatar
                renderPlan={companionManifestRenderPlan}
                onCriticalLayerError={handleCompanionLayeredAvatarCriticalError}
              />
            ) : selectedOutfit.id !== LIVE2D_COMPANION_OUTFIT_ID || !isLive2DReady ? (
              <img
                className="live2dStudyCompanionStaticImage"
                key={`${selectedOutfit.id}-${companionPose}-${imageFallbackKey}`}
                src={companionImagePath}
                alt={COMPANION_IMAGE_ALT}
                onError={(event) => {
                  const fallbackImagePath = resolveNextCompanionImageFallback(event.currentTarget.src, companionImageFallbackPaths);
                  if (!fallbackImagePath) {
                    return;
                  }
                  event.currentTarget.src = fallbackImagePath;
                }}
              />
            ) : (
              <div className="live2dStudyCompanionLiveStatus">Live2D</div>
            )}
          </AntdButton>
          <div className="live2dStudyCompanionHitZones" aria-label="看板娘触摸互动">
            <AntdButton
              className="live2dStudyCompanionHitZone head"
              type="text"
              aria-label="摸头互动热区"
              title="摸头"
              onClick={() => handleCompanionAction('pet')}
            />
            <AntdButton
              className="live2dStudyCompanionHitZone hand"
              type="text"
              aria-label="投喂互动热区"
              title="投喂"
              onClick={() => handleCompanionAction('feed')}
            />
            <AntdButton
              className="live2dStudyCompanionHitZone eyes"
              type="text"
              aria-label="睡觉互动热区"
              title="睡觉"
              onClick={() => handleCompanionAction('sleep')}
            />
            <AntdButton
              className="live2dStudyCompanionHitZone body"
              type="text"
              aria-label="鼓励互动热区"
              title="鼓励"
              onClick={() => handleCompanionAction('encourage')}
            />
            <AntdButton
              className="live2dStudyCompanionHitZone story"
              type="text"
              aria-label="剧情互动热区"
              title="剧情"
              onClick={() => showCompanionDialog('story')}
            />
            <AntdButton
              className="live2dStudyCompanionHitZone cheek"
              type="text"
              aria-label="撒娇互动热区"
              title="撒娇"
              onClick={() => handleCompanionAction('coax')}
            />
          </div>
        </div>
        <div className="live2dStudyCompanionPanelDock" aria-label="看板娘快捷面板">
          <AntdButton
            className="live2dStudyCompanionPanelDockButton"
            size="small"
            shape="circle"
            type={expandedPanelId === 'task' ? 'primary' : 'default'}
            icon={<ProfileOutlined />}
            aria-label="展开看板娘目标"
            aria-pressed={expandedPanelId === 'task'}
            title="目标"
            autoInsertSpace={false}
            onClick={() => handleCompanionPanelToggle('task')}
          />
          <AntdButton
            className="live2dStudyCompanionPanelDockButton"
            size="small"
            shape="circle"
            type={expandedPanelId === 'bond' ? 'primary' : 'default'}
            icon={<HeartOutlined />}
            aria-label="展开看板娘羁绊"
            aria-pressed={expandedPanelId === 'bond'}
            title="羁绊"
            autoInsertSpace={false}
            onClick={() => handleCompanionPanelToggle('bond')}
          />
          <AntdButton
            className="live2dStudyCompanionPanelDockButton"
            size="small"
            shape="circle"
            type={expandedPanelId === 'wardrobe' ? 'primary' : 'default'}
            icon={<SkinOutlined />}
            aria-label="展开看板娘衣柜"
            aria-pressed={expandedPanelId === 'wardrobe'}
            title={hasCompanionWardrobeProductionReady ? '衣柜' : COMPANION_WARDROBE_PRODUCTION_PENDING_DESCRIPTION}
            disabled={!hasCompanionWardrobeProductionReady}
            autoInsertSpace={false}
            onClick={() => handleCompanionPanelToggle('wardrobe')}
          />
          <AntdButton
            className="live2dStudyCompanionPanelDockButton live2dStudyCompanionToggle"
            size="small"
            shape="circle"
            icon={<EyeInvisibleOutlined />}
            aria-label="隐藏看板娘"
            title="隐藏"
            autoInsertSpace={false}
            onClick={() => setIsVisible(false)}
          />
        </div>
      </div>
      {expandedPanelId === 'task' && (
        <div className="live2dStudyCompanionPanel live2dStudyCompanionTaskPanel" aria-label="看板娘目标面板">
          <div className="live2dStudyCompanionStudyRecap" aria-label="看板娘学习回顾">
            <span>{companionStudyRecap.elapsedLabel}</span>
            <span>{companionStudyRecap.answeredLabel}</span>
            <span>{companionStudyRecap.streakLabel}</span>
            <strong className="live2dStudyCompanionStudyRecapHint">{companionStudyRecap.nextHint}</strong>
          </div>
          <div className="live2dStudyCompanionSettings" aria-label="看板娘设置">
            {COMPANION_SETTING_OPTIONS.map((setting) => (
              <label className="live2dStudyCompanionSettingItem" key={setting.id} title={setting.description}>
                <span>{setting.label}</span>
                <Switch
                  aria-label={`切换看板娘${setting.label}`}
                  size="small"
                  checked={companionSettings[setting.id]}
                  onChange={(checked) => handleCompanionSettingChange(setting.id, checked)}
                />
              </label>
            ))}
          </div>
        </div>
      )}
      {expandedPanelId === 'bond' && (
        <div
          className="live2dStudyCompanionPanel live2dStudyCompanionBondPanel"
          aria-label="看板娘羁绊进度"
          style={{ '--companion-bond-progress': `${companionBondSummary.levelProgressPercent}%` } as CSSProperties}
        >
          <strong>羁绊 Lv.{companionBondSummary.affectionLevel}</strong>
          <span>剧情 {companionBondSummary.unlockedStoryCount}/{companionBondSummary.totalStoryCount}</span>
          <div className="live2dStudyCompanionBondTrack" aria-hidden="true">
            <span />
          </div>
          <small>{companionBondSummary.nextHint}</small>
          <small className="live2dStudyCompanionBondRewardHint">
            {companionWardrobeRewardSummary.nextHint}
          </small>
          <div className="live2dStudyCompanionStoryArchive" aria-label="看板娘剧情回忆">
            <strong>剧情回忆</strong>
            {companionStoryArchive.map((story) => (
              <span
                key={story.id}
                className="live2dStudyCompanionStoryArchiveItem"
                data-story-unlocked={story.unlocked}
                title={story.unlocked ? story.summary : story.lockedHint}
              >
                <b>{story.title}</b>
                <small>{story.unlocked ? story.summary : story.lockedHint}</small>
              </span>
            ))}
          </div>
        </div>
      )}
      {expandedPanelId === 'wardrobe' && (
        <div className="live2dStudyCompanionWardrobeEditor">
          {shouldRenderWardrobeControls ? (
            <CompanionWardrobePanel
              presets={companionWardrobePanelPresets}
              slots={companionWardrobePanelSlots}
              selection={selectedWardrobe}
              conflicts={companionWardrobeCompatibilityConflicts}
              selectedPresetId={selectedWardrobePresetId}
              onPresetChange={handleWardrobePanelPresetChange}
              onSlotChange={handleWardrobePanelSlotChange}
            />
          ) : (
            <div className="live2dStudyCompanionPanel live2dStudyCompanionWardrobePanel" aria-label="看板娘衣柜审核状态">
              <strong>衣柜审核中</strong>
              <small>{COMPANION_WARDROBE_PRODUCTION_PENDING_DESCRIPTION}</small>
            </div>
          )}
        </div>
      )}
    </aside>
  );
}

function resolveCompanionPose(isActive: boolean, lastFeedback: CompanionFeedback, correctStreak: number): CompanionPose {
  if (!isActive) {
    return 'idle';
  }
  if (lastFeedback === 'correct') {
    return 'correct';
  }
  if (lastFeedback === 'wrong') {
    return 'thinking';
  }
  if (correctStreak >= 2) {
    return 'cheer';
  }
  return 'idle';
}

function resolveFeedbackMotionState(lastFeedback: CompanionFeedback): CompanionMotionStateId {
  if (lastFeedback === 'correct') {
    return 'celebrate';
  }
  if (lastFeedback === 'wrong') {
    return 'comfort';
  }
  return 'idle';
}

function resolveCompanionMotionState(
  activeActionId: CompanionActionId | null,
  feedbackMotionState: CompanionMotionStateId,
): CompanionMotionStateId {
  if (activeActionId) {
    return activeActionId;
  }
  return feedbackMotionState;
}

function resolveCompanionOutfit(outfitId: string): CompanionOutfit {
  return COMPANION_OUTFITS.find((outfit) => outfit.id === outfitId)
    ?? COMPANION_OUTFITS.find((outfit) => outfit.id === DEFAULT_COMPANION_OUTFIT_ID)
    ?? DEFAULT_COMPANION_OUTFIT;
}

function resolveCompanionOutfitWardrobePreset(outfit: CompanionOutfit): CompanionWardrobePreset | undefined {
  if (!outfit.wardrobePresetId) {
    return undefined;
  }
  return COMPANION_WARDROBE_PRESETS.find((preset) => preset.id === outfit.wardrobePresetId);
}

function isCompanionVisualOutfit(outfit: CompanionOutfit | undefined): outfit is CompanionOutfit {
  return outfit?.type === 'static' || outfit?.type === 'layered' || outfit?.type === 'live2d';
}

function createCompanionImagePath(outfit: CompanionOutfit, pose: CompanionPose): string {
  const imagePose = resolveCompanionOutfitImagePose(outfit, pose);
  if (imagePose === 'idle' && outfit.singleImagePath) {
    return outfit.singleImagePath;
  }

  return createCompanionOutfitPoseImagePath(outfit, imagePose);
}

function createCompanionBaseLayerImagePath(pose: CompanionPose): string {
  return `${COMPANION_BASE_LAYER_PATH_PREFIX}-${pose}.png`;
}

function createCompanionWardrobeManifestImagePatterns(
  manifest: WardrobeManifest,
  selection: CompanionWardrobeSelection,
): string[] {
  return Object.entries(selection).flatMap(([selectedSlot, selectedItemId]) => {
    const selectedItem = manifest.items.find((wardrobeItem) =>
      wardrobeItem.slot === selectedSlot && wardrobeItem.id === selectedItemId,
    );
    if (!isCompanionWardrobeRenderableProductionLayerItem(selectedItem)) {
      return [];
    }

    return selectedItem.parts.flatMap((part) => (part.imagePattern ? [part.imagePattern] : []));
  });
}

function isCompanionWardrobeRenderableProductionLayerItem(
  selectedItem: WardrobeManifest['items'][number] | undefined,
): selectedItem is WardrobeManifest['items'][number] {
  if (!isCompanionWardrobeApprovedProductionLayerItem(selectedItem)) {
    return false;
  }

  return selectedItem.approvedForMixAndMatch === true || selectedItem.approvedForLockedOutfit === true;
}

function isCompanionWardrobeProductionLayerItem(
  selectedItem: WardrobeManifest['items'][number] | undefined,
): selectedItem is WardrobeManifest['items'][number] {
  if (!isCompanionWardrobeApprovedProductionLayerItem(selectedItem)) {
    return false;
  }

  return selectedItem.approvedForMixAndMatch === true;
}

function isCompanionWardrobeApprovedProductionLayerItem(
  selectedItem: WardrobeManifest['items'][number] | undefined,
): selectedItem is WardrobeManifest['items'][number] {
  if (
    !selectedItem
    || selectedItem.sourceMode !== COMPANION_WARDROBE_PRODUCTION_SOURCE_MODE
    || selectedItem.approvalStatus !== COMPANION_WARDROBE_APPROVED_STATUS
    || !hasOnlyCompanionWardrobeProductionLayerParts(selectedItem)
  ) {
    return false;
  }

  return true;
}

function hasOnlyCompanionWardrobeProductionLayerParts(wardrobeItem: WardrobeManifest['items'][number]): boolean {
  return (
    wardrobeItem.parts.length > 0 &&
    wardrobeItem.parts.every((part) =>
      part.imagePattern?.startsWith(COMPANION_WARDROBE_PRODUCTION_LAYER_PATH_PREFIX) === true,
    )
  );
}

function hasCompleteCompanionWardrobeRenderPlan(
  renderPlan: ReturnType<typeof createWardrobeRenderPlan> | null,
): boolean {
  if (!renderPlan) {
    return false;
  }

  const renderedSlotIds = new Set(renderPlan.layers.map((layer) => layer.slot));

  return COMPANION_REQUIRED_MANIFEST_RENDER_SLOTS.every((requiredSlotId) => renderedSlotIds.has(requiredSlotId));
}

function createCompanionManifestRenderPlanKey(
  renderPlan: ReturnType<typeof createWardrobeRenderPlan> | null,
): string {
  if (!renderPlan) {
    return '';
  }

  return renderPlan.layers
    .map((layer) => `${layer.key}:${layer.imagePath}`)
    .join('|');
}

function isCompanionWardrobeLayerSlot(slotId: CompanionWardrobeSlotId): slotId is CompanionWardrobeLayerSlotId {
  return (COMPANION_LAYERED_WARDROBE_SLOT_IDS as readonly CompanionWardrobeSlotId[]).includes(slotId);
}

function isCompanionWardrobeSelectionSlotId(slotId: string): slotId is CompanionWardrobeSlotId {
  return COMPANION_WARDROBE_SLOTS.some((slot) => slot.id === slotId);
}

function createCompanionOutfitPoseImagePath(outfit: CompanionOutfit, pose: CompanionPose): string {
  const directoryPath = outfit.pathPrefix.includes('/')
    ? outfit.pathPrefix.slice(0, outfit.pathPrefix.lastIndexOf('/') + 1)
    : '';
  return `${directoryPath}${COMPANION_POSE_IMAGE_FILENAMES[pose]}`;
}

function resolveCompanionOutfitImagePose(outfit: CompanionOutfit, pose: CompanionPose): CompanionPose {
  return outfit.availablePoses.includes(pose) ? pose : 'idle';
}

function createCompanionImageFallbackPaths(outfit: CompanionOutfit, pose: CompanionPose): string[] {
  const imagePose = resolveCompanionOutfitImagePose(outfit, pose);
  return [
    outfit.singleImagePath ?? createCompanionOutfitPoseImagePath(outfit, 'idle'),
    createCompanionOutfitPoseImagePath(outfit, imagePose),
    createCompanionOutfitPoseImagePath(DEFAULT_COMPANION_OUTFIT, pose),
    createCompanionOutfitPoseImagePath(DEFAULT_COMPANION_OUTFIT, 'idle'),
  ].filter((imagePath, index, imagePaths) => imagePath && imagePaths.indexOf(imagePath) === index);
}

function resolveNextCompanionImageFallback(currentImageSource: string, fallbackImagePaths: string[]): string | undefined {
  return fallbackImagePaths.find((fallbackImagePath) => !currentImageSource.endsWith(fallbackImagePath));
}

function disableLive2DWidgetPointerEvents(widget: Widget): void {
  try {
    const live2DCanvas = (widget as Live2DWidgetWithCanvas).l2d.getCanvas?.();
    if (live2DCanvas) {
      live2DCanvas.style.pointerEvents = POINTER_EVENTS_NONE;
    }
  } catch {
    // The companion is optional UI; unsafe widget internals should not block practice controls.
  }
}

function createCompanionOutfitOption(outfit: CompanionOutfit): { value: string; label: string; title: string } {
  return {
    value: outfit.id,
    label: outfit.label,
    title: `${outfit.label}：${outfit.legwearLabel}，${createCompanionOutfitPoseCoverageLabel(outfit)}`,
  };
}

function createCompanionOutfitPoseCoverageLabel(outfit: CompanionOutfit): string {
  const poseCoverageLabel = `姿态 ${outfit.availablePoses.length}/${COMPANION_ALL_POSES.length}`;
  return outfit.availablePoses.length === COMPANION_ALL_POSES.length
    ? poseCoverageLabel
    : `${poseCoverageLabel}，缺图自动回退`;
}

function createCustomWardrobePreset(selection: CompanionWardrobeSelection): CompanionWardrobePreset {
  const topOption = resolveCompanionWardrobeTopOption(selection.top);
  const currentLegwearOption = resolveCompanionWardrobeOption('legwear', selection.legwear);
  const recommendedLegwearOption = resolveCompanionRecommendedLegwearOption(selection);
  const legwearHint = currentLegwearOption.id === recommendedLegwearOption.id
    ? `${topOption.label}已经搭配${recommendedLegwearOption.label}，整体颜色是顺的。`
    : `${topOption.label}更推荐${recommendedLegwearOption.label}；当前是${currentLegwearOption.label}，保留也可以，但会更偏个性搭配。`;
  return {
    id: CUSTOM_COMPANION_WARDROBE_PRESET_ID,
    label: '自由搭配',
    description: '当前是手动组合的衣物搭配。',
    styleLabel: '自由搭配',
    legwearHint,
    unlockLevel: WARDROBE_UNLOCK_LEVEL_OPEN,
    unlockHint: '自由搭配不受套装解锁限制。',
    selection,
  };
}

function resolveCompanionWardrobePresetId(selection: CompanionWardrobeSelection): string {
  const matchingPreset = COMPANION_WARDROBE_PRESETS.find((preset) =>
    isSameCompanionWardrobeSelection(selection, preset.selection),
  );
  return matchingPreset?.id ?? CUSTOM_COMPANION_WARDROBE_PRESET_ID;
}

function createCompanionWardrobePanelPresets(
  affectionLevel: number,
  manifest: WardrobeManifest | null,
): ManifestWardrobePanelPreset[] {
  const hasProductionReadyWardrobe = hasCompanionWardrobeCompleteProductionOptions(manifest);

  return [
    {
      id: CUSTOM_COMPANION_WARDROBE_PRESET_ID,
      label: '自由搭配',
      description: hasProductionReadyWardrobe
        ? '保留当前手动拆件搭配'
        : COMPANION_WARDROBE_PRODUCTION_PENDING_DESCRIPTION,
      status: hasProductionReadyWardrobe ? 'approved' : 'blocked',
    },
    ...COMPANION_WARDROBE_PRESETS.map((preset) => {
      const isUnlocked = isCompanionWardrobePresetUnlocked(preset, affectionLevel);
      const isProductionReady = isCompanionWardrobePresetProductionReady(preset, manifest);
      return {
        id: preset.id,
        label: preset.label,
        description: !isUnlocked
          ? preset.unlockHint
          : isProductionReady
            ? preset.description
            : COMPANION_WARDROBE_PRODUCTION_PENDING_DESCRIPTION,
        status: isUnlocked && isProductionReady ? 'approved' : 'blocked',
        selection: preset.selection,
      };
    }),
  ];
}

function hasCompanionWardrobeCompleteProductionOptions(manifest: WardrobeManifest | null): boolean {
  if (!manifest) {
    return false;
  }

  return COMPANION_REQUIRED_MANIFEST_RENDER_SLOTS.every((requiredSlotId) =>
    manifest.items.some((wardrobeItem) =>
      wardrobeItem.slot === requiredSlotId && isCompanionWardrobeProductionLayerItem(wardrobeItem),
    ),
  );
}

function isCompanionWardrobePresetProductionReady(
  preset: CompanionWardrobePreset,
  manifest: WardrobeManifest | null,
): boolean {
  if (!manifest) {
    return false;
  }

  return COMPANION_REQUIRED_MANIFEST_RENDER_SLOTS.every((requiredSlotId) => {
    const selectedItemId = preset.selection[requiredSlotId];
    const selectedItem = manifest.items.find((wardrobeItem) =>
      wardrobeItem.slot === requiredSlotId && wardrobeItem.id === selectedItemId,
    );
    return isCompanionWardrobeRenderableProductionLayerItem(selectedItem);
  });
}

function isCompanionWardrobePresetSelectionProductionReady(
  selection: CompanionWardrobeSelection,
  manifest: WardrobeManifest | null,
): boolean {
  const matchingPreset = COMPANION_WARDROBE_PRESETS.find((preset) =>
    isSameCompanionWardrobeSelection(selection, preset.selection),
  );

  return Boolean(matchingPreset && isCompanionWardrobePresetProductionReady(matchingPreset, manifest));
}

function createCompanionWardrobePanelSlots(manifest: WardrobeManifest | null): ManifestWardrobePanelSlot[] {
  if (!manifest) {
    return COMPANION_LAYERED_WARDROBE_SLOTS.map((slot) => ({
      id: slot.id,
      label: slot.label,
      options: slot.options.map((option) => createCompanionLegacyWardrobePanelOption(slot.id, option)),
    }));
  }

  const manifestPanelSlotById = new Map(createWardrobePanelOptions(manifest).map((slotGroup) => [
    slotGroup.slotId,
    slotGroup,
  ]));

  return COMPANION_LAYERED_WARDROBE_SLOTS.map((slot) => {
    const manifestPanelSlot = manifestPanelSlotById.get(slot.id);
    return {
      id: slot.id,
      label: manifestPanelSlot?.displayName ?? slot.label,
      options: mergeCompanionWardrobePanelOptions([
        ...slot.options
          .filter((option) => COMPANION_EMPTY_LAYER_OPTION_IDS.has(option.id))
          .map((option) => createCompanionLegacyWardrobePanelOption(slot.id, option)),
        ...(manifestPanelSlot?.options ?? []).map((option) => ({
          id: option.id,
          slot: option.slot,
          label: option.displayName,
          approvalStatus: option.approvalStatus,
          approvedForMixAndMatch: option.approvedForMixAndMatch,
          blockedReason: option.blockedReason,
          disabledReason: option.disabledReason,
        })),
      ]),
    };
  });
}

function createCompanionLegacyWardrobePanelOption(
  slotId: CompanionWardrobeSlotId,
  option: CompanionWardrobeOption,
): ManifestWardrobePanelOption {
  return {
    id: option.id,
    slot: slotId,
    label: option.label,
    approvalStatus: 'approved',
    approvedForMixAndMatch: true,
  };
}

function mergeCompanionWardrobePanelOptions(
  options: readonly ManifestWardrobePanelOption[],
): ManifestWardrobePanelOption[] {
  const seenOptionIds = new Set<string>();
  return options.filter((option) => {
    if (seenOptionIds.has(option.id)) {
      return false;
    }
    seenOptionIds.add(option.id);
    return true;
  });
}

function createCompanionWardrobePanelFallbackSelection(
  currentSelection: CompanionWardrobeSelection,
  panelSlots: readonly ManifestWardrobePanelSlot[],
): CompanionWardrobeSelection {
  const fallbackSelection = { ...currentSelection };
  for (const panelSlot of panelSlots) {
    if (isCompanionWardrobeSelectionSlotId(panelSlot.id)) {
      fallbackSelection[panelSlot.id] = DEFAULT_COMPANION_WARDROBE_SELECTION[panelSlot.id];
    }
  }
  return fallbackSelection;
}

function createCompanionWardrobeCompatibilityRules(
  manifest: WardrobeManifest | null,
): Record<string, WardrobeSelectionCompatibilityRule> {
  if (!manifest) {
    return {};
  }

  return Object.fromEntries(manifest.items.map((item) => [
    item.id,
    {
      conflicts: item.conflicts,
      replacesSlots: item.replacesSlots,
      requires: item.requires,
    },
  ]));
}

function createCompanionWardrobeRequiredSelection({
  manifest,
  selection,
}: {
  manifest: WardrobeManifest | null;
  selection: CompanionWardrobeSelection;
}): CompanionWardrobeSelection {
  if (!manifest) {
    return selection;
  }

  const itemById = new Map(manifest.items.map((item) => [item.id, item]));
  const nextSelection = { ...selection };
  const visitedItemIds = new Set<string>();
  const pendingItemIds = Object.values(nextSelection).filter((itemId) =>
    !COMPANION_EMPTY_LAYER_OPTION_IDS.has(itemId),
  );

  for (let pendingIndex = 0; pendingIndex < pendingItemIds.length; pendingIndex += 1) {
    const selectedItemId = pendingItemIds[pendingIndex];
    if (!selectedItemId || visitedItemIds.has(selectedItemId)) {
      continue;
    }

    visitedItemIds.add(selectedItemId);
    const selectedItem = itemById.get(selectedItemId);
    if (!selectedItem) {
      continue;
    }

    for (const requiredItemId of selectedItem.requires ?? []) {
      const requiredItem = itemById.get(requiredItemId);
      if (
        !requiredItem
        || !isCompanionWardrobeSelectionSlotId(requiredItem.slot)
        || !isCompanionWardrobeRenderableProductionLayerItem(requiredItem)
      ) {
        continue;
      }

      if (nextSelection[requiredItem.slot] !== requiredItem.id) {
        nextSelection[requiredItem.slot] = requiredItem.id;
      }

      if (!visitedItemIds.has(requiredItem.id)) {
        pendingItemIds.push(requiredItem.id);
      }
    }
  }

  return nextSelection;
}

function createCompanionWardrobeCompatibilityConflicts(
  selection: CompanionWardrobeSelection,
  compatibilityRules: Readonly<Record<string, WardrobeSelectionCompatibilityRule>>,
): WardrobeSelectionCompatibilityConflict[] {
  const selectedItemIds = new Set(
    Object.values(selection).filter((selectedItemId) => !COMPANION_EMPTY_LAYER_OPTION_IDS.has(selectedItemId)),
  );
  const conflicts: WardrobeSelectionCompatibilityConflict[] = [];
  const seenConflictKeys = new Set<string>();

  for (const itemId of selectedItemIds) {
    const itemRules = compatibilityRules[itemId];
    if (!itemRules) {
      continue;
    }

    for (const requiredItemId of itemRules.requires ?? []) {
      if (!selectedItemIds.has(requiredItemId)) {
        pushUniqueCompanionWardrobeConflict({
          conflicts,
          seenConflictKeys,
          conflict: { code: 'missing-required-item', itemId, relatedItemId: requiredItemId },
        });
      }
    }

    for (const conflictingItemId of itemRules.conflicts ?? []) {
      if (selectedItemIds.has(conflictingItemId)) {
        pushUniqueCompanionWardrobeConflict({
          conflicts,
          seenConflictKeys,
          conflict: { code: 'conflicting-item-selected', itemId, relatedItemId: conflictingItemId },
        });
      }
    }
  }

  return conflicts;
}

function pushUniqueCompanionWardrobeConflict({
  conflicts,
  seenConflictKeys,
  conflict,
}: {
  conflicts: WardrobeSelectionCompatibilityConflict[];
  seenConflictKeys: Set<string>;
  conflict: WardrobeSelectionCompatibilityConflict;
}): void {
  const conflictKey = `${conflict.code}:${conflict.itemId}:${conflict.relatedItemId}`;
  if (seenConflictKeys.has(conflictKey)) {
    return;
  }
  seenConflictKeys.add(conflictKey);
  conflicts.push(conflict);
}

function isCompanionWardrobePresetUnlocked(preset: CompanionWardrobePreset, affectionLevel: number): boolean {
  return affectionLevel >= preset.unlockLevel;
}

function createCompanionWardrobePresetUnlockMessage(preset: CompanionWardrobePreset): string {
  return `${preset.label}要到羁绊 Lv.${preset.unlockLevel} 解锁。${preset.unlockHint}`;
}

function createCompanionWardrobeRewardSummary(affectionLevel: number): CompanionWardrobeRewardSummary {
  const rewardPresets = COMPANION_WARDROBE_PRESETS.filter((preset) => preset.unlockLevel > WARDROBE_UNLOCK_LEVEL_OPEN);
  const unlockedRewardCount = rewardPresets.filter((preset) =>
    isCompanionWardrobePresetUnlocked(preset, affectionLevel),
  ).length;
  const nextLockedPreset = rewardPresets.find((preset) => preset.unlockLevel > affectionLevel);
  return {
    nextHint: nextLockedPreset
      ? `下一套装奖励：Lv.${nextLockedPreset.unlockLevel} ${nextLockedPreset.label}`
      : '套装奖励已全部解锁。',
    unlockedRewardCount,
    totalRewardCount: rewardPresets.length,
  };
}

function createCompanionWardrobeLevelUpMessage(
  previousAffectionLevel: number,
  nextAffectionLevel: number,
): string | undefined {
  const unlockedPresets = selectCompanionWardrobePresetsUnlockedBetween(
    previousAffectionLevel,
    nextAffectionLevel,
  );
  if (unlockedPresets.length === 0) {
    return undefined;
  }

  return `套装解锁：${unlockedPresets.map((preset) => preset.label).join('、')}。`;
}

function selectCompanionWardrobePresetsUnlockedBetween(
  previousAffectionLevel: number,
  nextAffectionLevel: number,
): CompanionWardrobePreset[] {
  if (nextAffectionLevel <= previousAffectionLevel) {
    return [];
  }

  return COMPANION_WARDROBE_PRESETS.filter((preset) =>
    preset.unlockLevel > Math.max(previousAffectionLevel, WARDROBE_UNLOCK_LEVEL_OPEN)
    && preset.unlockLevel <= nextAffectionLevel,
  );
}

function isSameCompanionWardrobeSelection(
  leftSelection: CompanionWardrobeSelection,
  rightSelection: CompanionWardrobeSelection,
): boolean {
  return COMPANION_WARDROBE_SLOTS.every((slot) => leftSelection[slot.id] === rightSelection[slot.id]);
}

function resolveCompanionWardrobeTopOption(optionId: string): CompanionWardrobeTopOption {
  return COMPANION_WARDROBE_TOP_OPTIONS.find((option) => option.id === optionId)
    ?? DEFAULT_COMPANION_WARDROBE_TOP_OPTION;
}

function resolveCompanionRecommendedLegwearOption(selection: CompanionWardrobeSelection): CompanionWardrobeOption {
  const topOption = resolveCompanionWardrobeTopOption(selection.top);
  return resolveCompanionWardrobeOption('legwear', topOption.defaultLegwearId);
}

function resolveCompanionWardrobeOption(slotId: CompanionWardrobeSlotId, optionId: string): CompanionWardrobeOption {
  const slot = COMPANION_WARDROBE_SLOTS.find((candidateSlot) => candidateSlot.id === slotId);
  const fallbackOption = slot?.options[0] ?? { id: 'missing', label: '默认', className: 'wardrobeMissing' };
  return slot?.options.find((option) => option.id === optionId) ?? fallbackOption;
}

function normalizeCompanionWardrobeSelection(value: unknown): CompanionWardrobeSelection {
  if (!value || typeof value !== 'object') {
    return DEFAULT_COMPANION_WARDROBE_SELECTION;
  }

  const storedSelection = value as Partial<Record<CompanionWardrobeSlotId, unknown>>;
  return COMPANION_WARDROBE_SLOTS.reduce<CompanionWardrobeSelection>((selection, slot) => {
    const optionId = storedSelection[slot.id];
    if (isCompanionWardrobeStoredOptionId(optionId)) {
      return {
        ...selection,
        [slot.id]: optionId,
      };
    }
    return selection;
  }, DEFAULT_COMPANION_WARDROBE_SELECTION);
}

function isCompanionWardrobeStoredOptionId(value: unknown): value is string {
  return typeof value === 'string' && COMPANION_WARDROBE_OPTION_ID_PATTERN.test(value);
}

function normalizeCompanionSettings(value: unknown): CompanionSettings {
  if (!value || typeof value !== 'object') {
    return DEFAULT_COMPANION_SETTINGS;
  }

  const storedSettings = value as Partial<Record<CompanionSettingId, unknown>>;
  return COMPANION_SETTING_IDS.reduce<CompanionSettings>((settings, settingId) => {
    const storedSettingValue = storedSettings[settingId];
    if (typeof storedSettingValue !== 'boolean') {
      return settings;
    }
    return {
      ...settings,
      [settingId]: storedSettingValue,
    };
  }, DEFAULT_COMPANION_SETTINGS);
}

function readBooleanStorage(key: string, fallbackValue: boolean): boolean {
  if (typeof window === 'undefined') {
    return fallbackValue;
  }
  try {
    const storedValue = window.localStorage.getItem(key);
    return storedValue === null ? fallbackValue : storedValue === 'true';
  } catch {
    return fallbackValue;
  }
}

function readOutfitStorage(): string {
  if (typeof window === 'undefined') {
    return DEFAULT_COMPANION_OUTFIT_ID;
  }
  try {
    const storedValue = window.localStorage.getItem(COMPANION_OUTFIT_STORAGE_KEY);
    const storedOutfit = storedValue
      ? COMPANION_OUTFITS.find((outfit) => outfit.id === storedValue)
      : undefined;
    return isCompanionVisualOutfit(storedOutfit) ? storedOutfit.id : DEFAULT_COMPANION_OUTFIT_ID;
  } catch {
    return DEFAULT_COMPANION_OUTFIT_ID;
  }
}

function readWardrobeStorage(): CompanionWardrobeSelection {
  if (typeof window === 'undefined') {
    return DEFAULT_COMPANION_WARDROBE_SELECTION;
  }
  try {
    const storedValue = window.localStorage.getItem(COMPANION_WARDROBE_STORAGE_KEY);
    return storedValue ? normalizeCompanionWardrobeSelection(JSON.parse(storedValue)) : DEFAULT_COMPANION_WARDROBE_SELECTION;
  } catch {
    return DEFAULT_COMPANION_WARDROBE_SELECTION;
  }
}

function readCompanionSettings(): CompanionSettings {
  if (typeof window === 'undefined') {
    return DEFAULT_COMPANION_SETTINGS;
  }
  try {
    const storedValue = window.localStorage.getItem(COMPANION_SETTINGS_STORAGE_KEY);
    return storedValue ? normalizeCompanionSettings(JSON.parse(storedValue)) : DEFAULT_COMPANION_SETTINGS;
  } catch {
    return DEFAULT_COMPANION_SETTINGS;
  }
}

function readBondStorage(): CompanionBondState {
  const fallbackState = createInitialCompanionBondState();
  if (typeof window === 'undefined') {
    return fallbackState;
  }
  try {
    const storedValue = window.localStorage.getItem(COMPANION_BOND_STORAGE_KEY);
    if (!storedValue) {
      return fallbackState;
    }

    const parsedValue = JSON.parse(storedValue) as Partial<CompanionBondState>;
    return {
      affectionPoints: readNonNegativeInteger(parsedValue.affectionPoints, fallbackState.affectionPoints),
      affectionLevel: readNonNegativeInteger(parsedValue.affectionLevel, fallbackState.affectionLevel),
      elapsedStudyMinutes: readNonNegativeInteger(parsedValue.elapsedStudyMinutes, fallbackState.elapsedStudyMinutes),
      rewardedAnsweredCount: readNonNegativeInteger(
        parsedValue.rewardedAnsweredCount,
        fallbackState.rewardedAnsweredCount,
      ),
      rewardedStudyMinutes: readNonNegativeInteger(
        parsedValue.rewardedStudyMinutes,
        fallbackState.rewardedStudyMinutes,
      ),
      rewardedCorrectStreak: readNonNegativeInteger(
        parsedValue.rewardedCorrectStreak,
        fallbackState.rewardedCorrectStreak,
      ),
      unlockedStoryIds: Array.isArray(parsedValue.unlockedStoryIds)
        ? parsedValue.unlockedStoryIds.filter((storyId): storyId is string => typeof storyId === 'string')
        : fallbackState.unlockedStoryIds,
    };
  } catch {
    return fallbackState;
  }
}

function readNonNegativeInteger(value: unknown, fallbackValue: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.floor(value))
    : fallbackValue;
}

function writeBooleanStorage(key: string, value: boolean): void {
  writeTextStorage(key, String(value));
}

function writeTextStorage(key: string, value: string): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Browser privacy modes may reject writes; the companion should keep working without persistence.
  }
}
