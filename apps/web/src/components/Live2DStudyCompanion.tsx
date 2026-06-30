import { type CSSProperties, useEffect, useMemo, useRef, useState } from 'react';
import { EyeInvisibleOutlined, HeartOutlined, ProfileOutlined, SkinOutlined } from '@ant-design/icons';
import { Button as AntdButton, Select, Switch } from 'antd';
import type { Widget } from 'l2d-widget';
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
type CompanionWardrobeSlotId = 'hair' | 'top' | 'bottom' | 'legwear' | 'shoes' | 'accessory';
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
  defaultAccessoryId: string;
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
type CompanionPoseGenerationBatch = {
  id: string;
  label: string;
  outfitIds: readonly string[];
  focus: string;
};
type CompanionWardrobeRewardSummary = {
  nextHint: string;
  unlockedRewardCount: number;
  totalRewardCount: number;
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
const FALLBACK_COMPANION_OUTFIT_ID = 'school-q';
const DEFAULT_COMPANION_OUTFIT_ID = 'street-sailor-pink';
const COMPANION_STUDY_ELAPSED_UPDATE_MS = 30_000;
const COMPANION_MILLISECONDS_PER_MINUTE = 60_000;
const COMPANION_FEEDBACK_MOTION_DURATION_MS = 3_200;
const WARDROBE_PRESET_MESSAGE_PREFIX = '换好了，今天穿';
const WARDROBE_PRESET_MESSAGE_SUFFIX = '陪你刷题。';
const WARDROBE_UNLOCK_LEVEL_OPEN = 0;
const WARDROBE_UNLOCK_LEVEL_COZY = 1;
const WARDROBE_UNLOCK_LEVEL_THEMED = 2;
const WARDROBE_UNLOCK_LEVEL_ROMANTIC = 3;
const WARDROBE_UNLOCK_LEVEL_DATE = 4;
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
  hair: 'pink-bob',
  top: 'pink-sailor',
  bottom: 'pink-skirt',
  legwear: 'white-loose-socks',
  shoes: 'pink-sneakers',
  accessory: 'red-ribbon',
};
const COMPANION_POSE_IMAGE_FILENAMES: Record<CompanionPose, string> = {
  idle: 'q-companion-idle.png',
  cheer: 'q-companion-cheer.png',
  correct: 'q-companion-correct.png',
  thinking: 'q-companion-thinking.png',
};
const COMPANION_ALL_POSES: readonly CompanionPose[] = ['idle', 'correct', 'cheer', 'thinking'];
const COMPANION_IDLE_ONLY_POSES: readonly CompanionPose[] = ['idle'];
const COMPANION_POSE_GENERATION_MISSING_POSES: readonly CompanionPose[] = ['correct', 'cheer', 'thinking'];
const COMPANION_POSE_GENERATION_BATCHES: readonly CompanionPoseGenerationBatch[] = [
  {
    id: 'batch-a',
    label: 'A 组',
    outfitIds: ['street-sailor-pink', 'yellow-vest-uniform', 'plaid-jacket-uniform', 'retro-garden-dress'],
    focus: '校服与复古套装，粉白优先白袜，学院风再使用深色袜装。',
  },
  {
    id: 'batch-b',
    label: 'B 组',
    outfitIds: ['rabbit-sleepwear', 'retro-gym-sport', 'cat-chef'],
    focus: '睡衣、运动和 COS 按场景生成腿部搭配，不套统一袜装模板。',
  },
  {
    id: 'batch-c',
    label: 'C 组',
    outfitIds: ['summer-swim', 'hoodie-backpack', 'white-lolita'],
    focus: '泳装、日常外出和白裙先守住服装语义，泳池保持光腿。',
  },
];
const DEFAULT_COMPANION_OUTFIT: CompanionOutfit = {
  id: FALLBACK_COMPANION_OUTFIT_ID,
  label: '校园 Q 版',
  legwearLabel: '深色裤袜叠白袜',
  styleLabel: '经典校园',
  legwearHint: '这张作为备用校园图保留深色裤袜；默认会优先使用更清爽的粉白水手套装。',
  pathPrefix: '/live2d/study-companion/q-companion',
  availablePoses: COMPANION_ALL_POSES,
  type: 'static',
};
const COMPANION_OUTFITS: CompanionOutfit[] = [
  DEFAULT_COMPANION_OUTFIT,
  {
    id: 'spring',
    label: '春季常服',
    legwearLabel: '白色短袜',
    styleLabel: '春日清新',
    legwearHint: '春日浅色开衫用白色短袜提亮，不叠深色袜装。',
    pathPrefix: '',
    wardrobePresetId: 'spring-daily',
    availablePoses: COMPANION_ALL_POSES,
    type: 'layered',
  },
  {
    id: 'summer',
    label: '夏季常服',
    legwearLabel: '白色短袜',
    styleLabel: '夏日常服',
    legwearHint: '夏季短袖适合白色短袜，清爽感比深色袜装更自然。',
    pathPrefix: '',
    wardrobePresetId: 'summer-daily',
    availablePoses: COMPANION_ALL_POSES,
    type: 'layered',
  },
  {
    id: 'autumn',
    label: '秋季常服',
    legwearLabel: '红袜短靴',
    styleLabel: '秋日暖色',
    legwearHint: '秋季开衫用红袜短靴呼应暖色外套，不让深色袜装压住粉发和浅色上衣。',
    pathPrefix: '',
    wardrobePresetId: 'autumn-daily',
    availablePoses: COMPANION_ALL_POSES,
    type: 'layered',
  },
  {
    id: 'winter',
    label: '冬季常服',
    legwearLabel: '米白厚袜',
    styleLabel: '冬日保暖',
    legwearHint: '冬装用米白厚袜和短靴保暖，避免整条腿变成沉重色块。',
    pathPrefix: '',
    wardrobePresetId: 'winter-daily',
    availablePoses: COMPANION_ALL_POSES,
    type: 'layered',
  },
  {
    id: 'casual',
    label: '日常服',
    legwearLabel: '白色堆堆袜',
    styleLabel: '轻松日常',
    legwearHint: '日常粉白系就用白色堆堆袜，颜色干净也更可爱。',
    pathPrefix: '',
    wardrobePresetId: 'casual-daily',
    availablePoses: COMPANION_ALL_POSES,
    type: 'layered',
  },
  {
    id: 'pajamas',
    label: '睡衣',
    legwearLabel: '居家光腿',
    styleLabel: '柔软睡衣',
    legwearHint: '睡衣用光腿和拖鞋保留软绒居家感，不加正式袜装。',
    pathPrefix: '/live2d/study-companion/outfits/pajamas/q-companion',
    availablePoses: COMPANION_ALL_POSES,
    type: 'static',
  },
  {
    id: 'street-sailor-pink',
    label: '粉白水手',
    legwearLabel: '白色堆堆袜',
    styleLabel: '清爽粉白',
    legwearHint: '粉色短裙配白色堆堆袜，颜色更干净，不让深色袜装抢视觉。',
    pathPrefix: '/live2d/study-companion/outfits/street-sailor-pink/q-companion',
    singleImagePath: '/live2d/study-companion/outfits/street-sailor-pink/q-companion-idle.png',
    availablePoses: COMPANION_ALL_POSES,
    type: 'static',
  },
  {
    id: 'yellow-vest-uniform',
    label: '黄背心制服',
    legwearLabel: '黑色及膝袜',
    styleLabel: '学院制服',
    legwearHint: '黄背心和灰裙颜色稳，黑色及膝袜只用于这种制服线条。',
    pathPrefix: '/live2d/study-companion/outfits/yellow-vest-uniform/q-companion',
    singleImagePath: '/live2d/study-companion/outfits/yellow-vest-uniform/q-companion-idle.png',
    availablePoses: COMPANION_ALL_POSES,
    type: 'static',
  },
  {
    id: 'plaid-jacket-uniform',
    label: '格纹制服',
    legwearLabel: '黑色长袜',
    styleLabel: '深格制服',
    legwearHint: '格纹外套偏深，黑色长袜能保持统一的学院感。',
    pathPrefix: '/live2d/study-companion/outfits/plaid-jacket-uniform/q-companion',
    singleImagePath: '/live2d/study-companion/outfits/plaid-jacket-uniform/q-companion-idle.png',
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
    id: 'summer-swim',
    label: '夏日泳池',
    legwearLabel: '泳池光腿',
    styleLabel: '夏日泳池',
    legwearHint: '泳装保持光腿和赤足，泳池场景不额外叠袜装。',
    pathPrefix: '/live2d/study-companion/outfits/summer-swim/q-companion',
    singleImagePath: '/live2d/study-companion/outfits/summer-swim/q-companion-idle.png',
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
    legwearHint: '切换上衣时会自动带出推荐腿部、鞋和配饰，手动调整也会提示是否顺色。',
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
const COMPANION_WARDROBE_HAIR_OPTIONS: readonly CompanionWardrobeOption[] = [
  { id: 'pink-bob', label: '粉短发', className: 'hairPinkBob' },
  { id: 'side-bow', label: '侧边蝴蝶结', className: 'hairSideBow' },
  { id: 'rabbit-hood', label: '兔耳兜帽', className: 'hairRabbitHood' },
  { id: 'chef-cat', label: '猫厨帽', className: 'hairChefCat' },
];
const DEFAULT_COMPANION_WARDROBE_TOP_OPTION: CompanionWardrobeTopOption = {
  id: 'pink-sailor',
  label: '粉白水手',
  className: 'topPinkSailor',
  defaultBottomId: 'pink-skirt',
  defaultLegwearId: 'white-loose-socks',
  defaultShoesId: 'pink-sneakers',
  defaultAccessoryId: 'red-ribbon',
};
const COMPANION_WARDROBE_TOP_OPTIONS: readonly CompanionWardrobeTopOption[] = [
  DEFAULT_COMPANION_WARDROBE_TOP_OPTION,
  {
    id: 'spring-cardigan',
    label: '春日开衫',
    className: 'topSpringCardigan',
    defaultBottomId: 'floral-skirt',
    defaultLegwearId: 'white-short-socks',
    defaultShoesId: 'loafers',
    defaultAccessoryId: 'hair-flower',
  },
  {
    id: 'summer-blouse',
    label: '夏季短袖',
    className: 'topSummerBlouse',
    defaultBottomId: 'navy-pleated-skirt',
    defaultLegwearId: 'white-short-socks',
    defaultShoesId: 'loafers',
    defaultAccessoryId: 'red-ribbon',
  },
  {
    id: 'yellow-vest',
    label: '黄背心制服',
    className: 'topYellowVest',
    defaultBottomId: 'grey-pleated-skirt',
    defaultLegwearId: 'black-knee-socks',
    defaultShoesId: 'loafers',
    defaultAccessoryId: 'red-tie',
  },
  {
    id: 'plaid-jacket',
    label: '格纹外套',
    className: 'topPlaidJacket',
    defaultBottomId: 'plaid-skirt',
    defaultLegwearId: 'black-long-socks',
    defaultShoesId: 'loafers',
    defaultAccessoryId: 'school-bag',
  },
  {
    id: 'retro-garden',
    label: '复古园游会',
    className: 'topRetroGarden',
    defaultBottomId: 'navy-dress',
    defaultLegwearId: 'white-short-socks',
    defaultShoesId: 'loafers',
    defaultAccessoryId: 'yellow-cloche',
  },
  {
    id: 'rabbit-sleepwear',
    label: '兔耳睡衣',
    className: 'topRabbitSleepwear',
    defaultBottomId: 'rabbit-shorts',
    defaultLegwearId: 'bare-legs',
    defaultShoesId: 'pink-slippers',
    defaultAccessoryId: 'soft-choker',
  },
  {
    id: 'retro-gym-sport',
    label: '复古运动服',
    className: 'topRetroGymSport',
    defaultBottomId: 'sport-buruma',
    defaultLegwearId: 'white-sport-socks',
    defaultShoesId: 'uwabaki',
    defaultAccessoryId: 'none',
  },
  {
    id: 'cat-chef',
    label: '猫耳厨娘',
    className: 'topCatChef',
    defaultBottomId: 'chef-apron-skirt',
    defaultLegwearId: 'yellow-mismatched-socks',
    defaultShoesId: 'yellow-flats',
    defaultAccessoryId: 'oven-mitt',
  },
  {
    id: 'summer-swim',
    label: '夏日泳装',
    className: 'topSummerSwim',
    defaultBottomId: 'swim-shorts',
    defaultLegwearId: 'pool-bare-legs',
    defaultShoesId: 'barefoot',
    defaultAccessoryId: 'swim-ring',
  },
  {
    id: 'hoodie-backpack',
    label: '卫衣书包',
    className: 'topHoodieBackpack',
    defaultBottomId: 'plaid-skirt',
    defaultLegwearId: 'red-socks',
    defaultShoesId: 'brown-boots',
    defaultAccessoryId: 'school-bag',
  },
  {
    id: 'autumn-cardigan',
    label: '秋日开衫',
    className: 'topAutumnCardigan',
    defaultBottomId: 'plaid-skirt',
    defaultLegwearId: 'red-socks',
    defaultShoesId: 'brown-boots',
    defaultAccessoryId: 'school-bag',
  },
  {
    id: 'winter-coat',
    label: '冬日外套',
    className: 'topWinterCoat',
    defaultBottomId: 'plaid-skirt',
    defaultLegwearId: 'cream-warm-socks',
    defaultShoesId: 'brown-boots',
    defaultAccessoryId: 'soft-choker',
  },
  {
    id: 'white-lolita',
    label: '白色洛丽塔',
    className: 'topWhiteLolita',
    defaultBottomId: 'frilled-skirt',
    defaultLegwearId: 'white-pantyhose',
    defaultShoesId: 'black-mary-janes',
    defaultAccessoryId: 'frilled-headband',
  },
  {
    id: 'date-cardigan',
    label: '晚自习开衫',
    className: 'topDateCardigan',
    defaultBottomId: 'frilled-skirt',
    defaultLegwearId: 'white-pantyhose',
    defaultShoesId: 'black-mary-janes',
    defaultAccessoryId: 'hair-flower',
  },
];
const COMPANION_WARDROBE_BOTTOM_OPTIONS: readonly CompanionWardrobeOption[] = [
  { id: 'pink-skirt', label: '粉色短裙', className: 'bottomPinkSkirt' },
  { id: 'floral-skirt', label: '浅花短裙', className: 'bottomFloralSkirt' },
  { id: 'grey-pleated-skirt', label: '灰百褶裙', className: 'bottomGreyPleated' },
  { id: 'navy-pleated-skirt', label: '藏蓝百褶裙', className: 'bottomNavyPleated' },
  { id: 'plaid-skirt', label: '格纹短裙', className: 'bottomPlaidSkirt' },
  { id: 'navy-dress', label: '深蓝连衣裙', className: 'bottomNavyDress' },
  { id: 'rabbit-shorts', label: '粉色睡裤', className: 'bottomRabbitShorts' },
  { id: 'sport-buruma', label: '复古运动短裤', className: 'bottomSportBuruma' },
  { id: 'chef-apron-skirt', label: '厨娘围裙裙', className: 'bottomChefApronSkirt' },
  { id: 'swim-shorts', label: '泳装短裤', className: 'bottomSwimShorts' },
  { id: 'frilled-skirt', label: '荷叶边裙', className: 'bottomFrilledSkirt' },
];
const COMPANION_WARDROBE_LEGWEAR_OPTIONS: readonly CompanionWardrobeOption[] = [
  { id: 'white-loose-socks', label: '白色堆堆袜', className: 'legwearWhiteLoose' },
  { id: 'black-knee-socks', label: '黑色及膝袜', className: 'legwearBlackKnee' },
  { id: 'black-long-socks', label: '黑色长袜', className: 'legwearBlackLong' },
  { id: 'white-short-socks', label: '白色短袜', className: 'legwearWhiteShort' },
  { id: 'bare-legs', label: '居家光腿', className: 'legwearBare' },
  { id: 'pool-bare-legs', label: '泳池光腿', className: 'legwearPoolBare' },
  { id: 'white-sport-socks', label: '白色运动袜', className: 'legwearWhiteSport' },
  { id: 'yellow-mismatched-socks', label: '黄白错落袜', className: 'legwearYellowMismatched' },
  { id: 'red-socks', label: '红色短袜', className: 'legwearRedSocks' },
  { id: 'cream-warm-socks', label: '米白厚袜', className: 'legwearCreamWarm' },
  { id: 'white-pantyhose', label: '白色连裤袜', className: 'legwearWhitePantyhose' },
];
const COMPANION_WARDROBE_SHOE_OPTIONS: readonly CompanionWardrobeOption[] = [
  { id: 'pink-sneakers', label: '粉色球鞋', className: 'shoesPinkSneakers' },
  { id: 'loafers', label: '棕色乐福鞋', className: 'shoesLoafers' },
  { id: 'pink-slippers', label: '粉白拖鞋', className: 'shoesPinkSlippers' },
  { id: 'uwabaki', label: '白色室内鞋', className: 'shoesUwabaki' },
  { id: 'barefoot', label: '泳池赤足', className: 'shoesBarefoot' },
  { id: 'brown-boots', label: '棕色短靴', className: 'shoesBrownBoots' },
  { id: 'yellow-flats', label: '黄色圆头鞋', className: 'shoesYellowFlats' },
  { id: 'black-mary-janes', label: '黑色圆头鞋', className: 'shoesBlackMaryJanes' },
];
const COMPANION_WARDROBE_ACCESSORY_OPTIONS: readonly CompanionWardrobeOption[] = [
  { id: 'red-ribbon', label: '红色发饰', className: 'accessoryRedRibbon' },
  { id: 'red-tie', label: '红色领结', className: 'accessoryRedTie' },
  { id: 'school-bag', label: '书包', className: 'accessorySchoolBag' },
  { id: 'yellow-cloche', label: '黄色圆帽', className: 'accessoryYellowCloche' },
  { id: 'soft-choker', label: '软绒颈饰', className: 'accessorySoftChoker' },
  { id: 'oven-mitt', label: '隔热手套', className: 'accessoryOvenMitt' },
  { id: 'visor-cap', label: '遮阳帽', className: 'accessoryVisorCap' },
  { id: 'swim-ring', label: '泳圈', className: 'accessorySwimRing' },
  { id: 'frilled-headband', label: '荷叶边发箍', className: 'accessoryFrilledHeadband' },
  { id: 'hair-flower', label: '小花发饰', className: 'accessoryHairFlower' },
  { id: 'none', label: '无配饰', className: 'accessoryNone' },
];
const COMPANION_WARDROBE_SLOTS: readonly CompanionWardrobeSlot[] = [
  { id: 'hair', label: '发型', options: COMPANION_WARDROBE_HAIR_OPTIONS },
  { id: 'top', label: '上衣', options: COMPANION_WARDROBE_TOP_OPTIONS },
  { id: 'bottom', label: '下装', options: COMPANION_WARDROBE_BOTTOM_OPTIONS },
  { id: 'legwear', label: '腿部', options: COMPANION_WARDROBE_LEGWEAR_OPTIONS },
  { id: 'shoes', label: '鞋', options: COMPANION_WARDROBE_SHOE_OPTIONS },
  { id: 'accessory', label: '配饰', options: COMPANION_WARDROBE_ACCESSORY_OPTIONS },
];
const COMPANION_WARDROBE_PRESETS: readonly CompanionWardrobePreset[] = [
  {
    id: 'street-sailor-pink',
    label: '粉白水手',
    description: '粉色短裙配白色堆堆袜，保持轻快明亮。',
    styleLabel: '清爽粉白',
    legwearHint: '粉色短裙更适合白色堆堆袜，不压颜色。',
    unlockLevel: WARDROBE_UNLOCK_LEVEL_OPEN,
    unlockHint: '默认套装，随时可以换上。',
    selection: {
      hair: 'pink-bob',
      top: 'pink-sailor',
      bottom: 'pink-skirt',
      legwear: 'white-loose-socks',
      shoes: 'pink-sneakers',
      accessory: 'red-ribbon',
    },
  },
  {
    id: 'spring-daily',
    label: '春季常服',
    description: '浅色开衫配花裙和白短袜，春天感更清爽。',
    styleLabel: '春日清新',
    legwearHint: '春日浅色开衫用白色短袜提亮，不叠深色袜装。',
    unlockLevel: WARDROBE_UNLOCK_LEVEL_OPEN,
    unlockHint: '春季常服，随时可以换上。',
    selection: {
      hair: 'pink-bob',
      top: 'spring-cardigan',
      bottom: 'floral-skirt',
      legwear: 'white-short-socks',
      shoes: 'loafers',
      accessory: 'hair-flower',
    },
  },
  {
    id: 'summer-daily',
    label: '夏季常服',
    description: '白短袖配藏蓝百褶裙和白短袜，轻便不闷。',
    styleLabel: '夏日常服',
    legwearHint: '夏季短袖适合白色短袜，清爽感比深色袜装更自然。',
    unlockLevel: WARDROBE_UNLOCK_LEVEL_OPEN,
    unlockHint: '夏季常服，随时可以换上。',
    selection: {
      hair: 'pink-bob',
      top: 'summer-blouse',
      bottom: 'navy-pleated-skirt',
      legwear: 'white-short-socks',
      shoes: 'loafers',
      accessory: 'red-ribbon',
    },
  },
  {
    id: 'autumn-daily',
    label: '秋季常服',
    description: '暖色开衫配格纹裙、红袜和短靴，保留季节感。',
    styleLabel: '秋日暖色',
    legwearHint: '秋季开衫用红袜短靴呼应暖色外套，不让黑袜压住粉发和浅色上衣。',
    unlockLevel: WARDROBE_UNLOCK_LEVEL_OPEN,
    unlockHint: '秋季常服，随时可以换上。',
    selection: {
      hair: 'side-bow',
      top: 'autumn-cardigan',
      bottom: 'plaid-skirt',
      legwear: 'red-socks',
      shoes: 'brown-boots',
      accessory: 'school-bag',
    },
  },
  {
    id: 'winter-daily',
    label: '冬季常服',
    description: '冬日外套配格纹裙、米白厚袜和短靴，暖但不沉。',
    styleLabel: '冬日保暖',
    legwearHint: '冬装用米白厚袜和短靴保暖，避免整条腿变成沉重黑块。',
    unlockLevel: WARDROBE_UNLOCK_LEVEL_OPEN,
    unlockHint: '冬季常服，随时可以换上。',
    selection: {
      hair: 'side-bow',
      top: 'winter-coat',
      bottom: 'plaid-skirt',
      legwear: 'cream-warm-socks',
      shoes: 'brown-boots',
      accessory: 'soft-choker',
    },
  },
  {
    id: 'casual-daily',
    label: '日常服',
    description: '日常短裙配白色堆堆袜和粉色球鞋，轻松明亮。',
    styleLabel: '轻松日常',
    legwearHint: '日常粉白系就用白色堆堆袜，颜色干净也更可爱。',
    unlockLevel: WARDROBE_UNLOCK_LEVEL_OPEN,
    unlockHint: '日常服，随时可以换上。',
    selection: {
      hair: 'pink-bob',
      top: 'pink-sailor',
      bottom: 'floral-skirt',
      legwear: 'white-loose-socks',
      shoes: 'pink-sneakers',
      accessory: 'red-ribbon',
    },
  },
  {
    id: 'yellow-vest-uniform',
    label: '黄背心制服',
    description: '制服线条配黑色及膝袜，学院感更稳。',
    styleLabel: '学院制服',
    legwearHint: '黄背心和灰裙颜色稳，黑色及膝袜能压住制服线条。',
    unlockLevel: WARDROBE_UNLOCK_LEVEL_OPEN,
    unlockHint: '默认制服套装，随时可以换上。',
    selection: {
      hair: 'side-bow',
      top: 'yellow-vest',
      bottom: 'grey-pleated-skirt',
      legwear: 'black-knee-socks',
      shoes: 'loafers',
      accessory: 'red-tie',
    },
  },
  {
    id: 'plaid-jacket-uniform',
    label: '格纹外套',
    description: '深格纹外套配黑色长袜，颜色压得住。',
    styleLabel: '深格制服',
    legwearHint: '格纹外套偏深，黑色长袜能保持统一的学院感。',
    unlockLevel: WARDROBE_UNLOCK_LEVEL_OPEN,
    unlockHint: '默认学院套装，随时可以换上。',
    selection: {
      hair: 'side-bow',
      top: 'plaid-jacket',
      bottom: 'plaid-skirt',
      legwear: 'black-long-socks',
      shoes: 'loafers',
      accessory: 'school-bag',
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
      hair: 'pink-bob',
      top: 'retro-garden',
      bottom: 'navy-dress',
      legwear: 'white-short-socks',
      shoes: 'loafers',
      accessory: 'yellow-cloche',
    },
  },
  {
    id: 'rabbit-sleepwear',
    label: '兔耳睡衣',
    description: '睡衣用光腿和拖鞋，保留柔软居家感。',
    styleLabel: '柔软睡衣',
    legwearHint: '睡衣走居家光腿和拖鞋，黑袜会破坏软绒感。',
    unlockLevel: WARDROBE_UNLOCK_LEVEL_COZY,
    unlockHint: '羁绊 Lv.1 解锁睡前陪伴套装。',
    selection: {
      hair: 'rabbit-hood',
      top: 'rabbit-sleepwear',
      bottom: 'rabbit-shorts',
      legwear: 'bare-legs',
      shoes: 'pink-slippers',
      accessory: 'soft-choker',
    },
  },
  {
    id: 'retro-gym-sport',
    label: '复古运动',
    description: '运动服配白运动袜和室内鞋，像课后陪练。',
    styleLabel: '课后运动',
    legwearHint: '运动服配白运动袜和室内鞋，比深色袜装更像课后陪练。',
    unlockLevel: WARDROBE_UNLOCK_LEVEL_COZY,
    unlockHint: '羁绊 Lv.1 解锁课后陪练套装。',
    selection: {
      hair: 'pink-bob',
      top: 'retro-gym-sport',
      bottom: 'sport-buruma',
      legwear: 'white-sport-socks',
      shoes: 'uwabaki',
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
      hair: 'chef-cat',
      top: 'cat-chef',
      bottom: 'chef-apron-skirt',
      legwear: 'yellow-mismatched-socks',
      shoes: 'yellow-flats',
      accessory: 'oven-mitt',
    },
  },
  {
    id: 'summer-swim',
    label: '夏日泳装',
    description: '泳装保持泳池光腿和赤足，不加多余袜装。',
    styleLabel: '夏日泳池',
    legwearHint: '泳装就保持泳池光腿和赤足，不额外叠袜装。',
    unlockLevel: WARDROBE_UNLOCK_LEVEL_ROMANTIC,
    unlockHint: '羁绊 Lv.3 解锁夏日泳池套装。',
    selection: {
      hair: 'pink-bob',
      top: 'summer-swim',
      bottom: 'swim-shorts',
      legwear: 'pool-bare-legs',
      shoes: 'barefoot',
      accessory: 'swim-ring',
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
      hair: 'side-bow',
      top: 'hoodie-backpack',
      bottom: 'plaid-skirt',
      legwear: 'red-socks',
      shoes: 'brown-boots',
      accessory: 'school-bag',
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
      hair: 'side-bow',
      top: 'white-lolita',
      bottom: 'frilled-skirt',
      legwear: 'white-pantyhose',
      shoes: 'black-mary-janes',
      accessory: 'frilled-headband',
    },
  },
  {
    id: 'date-outing',
    label: '晚自习约会',
    description: '酒红开衫配荷叶边裙和小花发饰，像晚自习后去散步。',
    styleLabel: '晚间约会',
    legwearHint: '酒红开衫用白色连裤袜提亮，避免深色袜装抢走温柔感。',
    unlockLevel: WARDROBE_UNLOCK_LEVEL_DATE,
    unlockHint: '羁绊 Lv.4 解锁晚自习约会套装。',
    selection: {
      hair: 'side-bow',
      top: 'date-cardigan',
      bottom: 'frilled-skirt',
      legwear: 'white-pantyhose',
      shoes: 'black-mary-janes',
      accessory: 'hair-flower',
    },
  },
];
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
  const [companionBondState, setCompanionBondState] = useState(() => readBondStorage());
  const [companionSettings, setCompanionSettings] = useState(() => readCompanionSettings());
  const [expandedPanelId, setExpandedPanelId] = useState<CompanionPanelId | null>(null);
  const [elapsedStudyMinutes, setElapsedStudyMinutes] = useState(0);
  const [isLive2DReady, setIsLive2DReady] = useState(false);
  const [imageFallbackKey, setImageFallbackKey] = useState(0);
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
  const selectedPoseGenerationBatch = useMemo(
    () => resolveCompanionPoseGenerationBatch(selectedOutfit.id),
    [selectedOutfit.id],
  );
  const selectedPoseGenerationStatus = useMemo(
    () => createCompanionPoseGenerationStatus(selectedOutfit),
    [selectedOutfit],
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
  const companionImagePath = selectedOutfit.type === 'static'
    ? createCompanionImagePath(selectedOutfit, companionPose)
    : companionFallbackImagePath;
  const companionImageFallbackPaths = selectedOutfit.type === 'static'
    ? createCompanionImageFallbackPaths(selectedOutfit, companionPose)
    : createCompanionImageFallbackPaths(DEFAULT_COMPANION_OUTFIT, companionPose);
  const companionMessage = companionSettings.dialog
    ? transientDialog?.text ?? createCompanionMessage(dialogContext)
    : '';
  const shouldLoadLive2D = enabled
    && isVisible
    && selectedOutfit.id === LIVE2D_COMPANION_OUTFIT_ID;
  const shouldRenderLayeredAvatar = selectedOutfit.type === 'layered';

  useEffect(() => {
    dialogContextRef.current = dialogContext;
  }, [dialogContext]);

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
      setSelectedWardrobe({ ...outfitWardrobePreset.selection });
    }
  }

  function handleWardrobeSlotChange(slotId: CompanionWardrobeSlotId, optionId: string): void {
    setSelectedWardrobe((currentSelection) => createNextWardrobeSelection(currentSelection, slotId, optionId));
  }

  function handleWardrobePresetChange(presetId: string): void {
    const wardrobePreset = COMPANION_WARDROBE_PRESETS.find((preset) => preset.id === presetId);
    if (!wardrobePreset) {
      return;
    }
    if (!isCompanionWardrobePresetUnlocked(wardrobePreset, companionBondState.affectionLevel)) {
      showCompanionDialogText(createCompanionWardrobePresetUnlockMessage(wardrobePreset));
      return;
    }

    setSelectedWardrobe({ ...wardrobePreset.selection });
    showCompanionDialogText(`${WARDROBE_PRESET_MESSAGE_PREFIX}${wardrobePreset.label}${WARDROBE_PRESET_MESSAGE_SUFFIX}`);
  }

  function handleCompanionPanelToggle(panelId: CompanionPanelId): void {
    setExpandedPanelId((currentPanelId) => (
      currentPanelId === panelId ? null : panelId
    ));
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
    <aside className="live2dStudyCompanionHost" aria-label="学习看板娘">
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
            {shouldRenderLayeredAvatar ? (
              <CompanionLayeredAvatar
                fallbackImagePath={companionFallbackImagePath}
                pose={companionPose}
                selection={selectedWardrobe}
              />
            ) : selectedOutfit.id !== LIVE2D_COMPANION_OUTFIT_ID || !isLive2DReady ? (
              <img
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
            title="衣柜"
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
        <div className="live2dStudyCompanionPanel live2dStudyCompanionWardrobePanel" aria-label="看板娘衣柜面板">
          <div className="live2dStudyCompanionWardrobeControls">
            <Select
              aria-label="切换看板娘服装"
              size="small"
              value={selectedOutfit.id}
              options={COMPANION_OUTFITS.map(createCompanionOutfitOption)}
              onChange={handleCompanionOutfitChange}
            />
          </div>
          {selectedOutfit.type === 'static' && selectedOutfit.availablePoses.length < COMPANION_ALL_POSES.length && (
            <div className="live2dStudyCompanionPoseQueue" aria-label="看板娘姿态资源队列">
              <strong>姿态资源队列</strong>
              <span>{selectedPoseGenerationStatus}</span>
              {selectedPoseGenerationBatch && (
                <small>
                  {selectedPoseGenerationBatch.label}：{selectedPoseGenerationBatch.focus}
                </small>
              )}
              <div className="live2dStudyCompanionPoseQueueList" aria-hidden="true">
                {COMPANION_POSE_GENERATION_MISSING_POSES.map((pose) => (
                  <b className="live2dStudyCompanionPoseQueueLabel" key={pose}>{pose}</b>
                ))}
              </div>
            </div>
          )}
          {shouldRenderLayeredAvatar && (
            <div className="live2dStudyCompanionWardrobe" aria-label="分层换装">
              <div className="live2dStudyCompanionWardrobePresets" aria-label="一键套装">
                {COMPANION_WARDROBE_PRESETS.map((preset) => {
                  const isPresetUnlocked = isCompanionWardrobePresetUnlocked(preset, companionBondState.affectionLevel);
                  return (
                    <AntdButton
                      key={preset.id}
                      size="small"
                      title={isPresetUnlocked ? preset.description : preset.unlockHint}
                      aria-label={isPresetUnlocked
                        ? `套用看板娘${preset.label}套装`
                        : `${preset.label}套装需要羁绊Lv.${preset.unlockLevel}解锁`}
                      disabled={!isPresetUnlocked}
                      onClick={() => handleWardrobePresetChange(preset.id)}
                    >
                      <span>{preset.label}</span>
                      {preset.unlockLevel > WARDROBE_UNLOCK_LEVEL_OPEN && (
                        <span className="live2dStudyCompanionWardrobeUnlockBadge">Lv.{preset.unlockLevel}</span>
                      )}
                    </AntdButton>
                  );
                })}
              </div>
              {COMPANION_WARDROBE_SLOTS.map((slot) => (
                <label className="live2dStudyCompanionWardrobeField" key={slot.id}>
                  <span>{slot.label}</span>
                  <Select
                    aria-label={`切换看板娘${slot.label}`}
                    size="small"
                    value={selectedWardrobe[slot.id]}
                    options={slot.options.map(createCompanionWardrobeOption)}
                    onChange={(optionId) => handleWardrobeSlotChange(slot.id, optionId)}
                  />
                </label>
              ))}
            </div>
          )}
        </div>
      )}
    </aside>
  );
}

function CompanionLayeredAvatar({
  fallbackImagePath,
  pose,
  selection,
}: {
  fallbackImagePath: string;
  pose: CompanionPose;
  selection: CompanionWardrobeSelection;
}) {
  const hairOption = resolveCompanionWardrobeOption('hair', selection.hair);
  const topOption = resolveCompanionWardrobeOption('top', selection.top);
  const bottomOption = resolveCompanionWardrobeOption('bottom', selection.bottom);
  const legwearOption = resolveCompanionWardrobeOption('legwear', selection.legwear);
  const shoesOption = resolveCompanionWardrobeOption('shoes', selection.shoes);
  const accessoryOption = resolveCompanionWardrobeOption('accessory', selection.accessory);

  return (
    <div
      aria-hidden="true"
      className="live2dStudyCompanionLayeredAvatar"
      data-companion-pose={pose}
      data-fallback-image-path={fallbackImagePath}
    >
      <img className="live2dStudyCompanionLayeredFallback" src={fallbackImagePath} alt="" />
      <div className="live2dStudyCompanionLayeredSkeleton">
        <span className={`live2dStudyCompanionLayer live2dStudyCompanionLayerAccessoryBack ${accessoryOption.className}`} />
        <span className={`live2dStudyCompanionLayer live2dStudyCompanionLayerHair ${hairOption.className}`} />
        <span className="live2dStudyCompanionLayer live2dStudyCompanionLayerHead" />
        <span className="live2dStudyCompanionLayer live2dStudyCompanionLayerFace">
          <span className="live2dStudyCompanionLayerEye left" />
          <span className="live2dStudyCompanionLayerEye right" />
          <span className="live2dStudyCompanionLayerMouth" />
        </span>
        <span className="live2dStudyCompanionLayer live2dStudyCompanionLayerNeck" />
        <span className="live2dStudyCompanionLayer live2dStudyCompanionLayerBody" />
        <span className={`live2dStudyCompanionLayer live2dStudyCompanionLayerTop ${topOption.className}`} />
        <span className="live2dStudyCompanionLayer live2dStudyCompanionLayerArm left" />
        <span className="live2dStudyCompanionLayer live2dStudyCompanionLayerArm right" />
        <span className={`live2dStudyCompanionLayer live2dStudyCompanionLayerBottom ${bottomOption.className}`} />
        <span className="live2dStudyCompanionLayer live2dStudyCompanionLayerLeg left" />
        <span className="live2dStudyCompanionLayer live2dStudyCompanionLayerLeg right" />
        <span className={`live2dStudyCompanionLayer live2dStudyCompanionLayerLegwear ${legwearOption.className}`} />
        <span className={`live2dStudyCompanionLayer live2dStudyCompanionLayerShoes ${shoesOption.className}`} />
        <span className={`live2dStudyCompanionLayer live2dStudyCompanionLayerAccessoryFront ${accessoryOption.className}`} />
      </div>
    </div>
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
  return COMPANION_OUTFITS.find((outfit) => outfit.id === outfitId) ?? DEFAULT_COMPANION_OUTFIT;
}

function resolveCompanionOutfitWardrobePreset(outfit: CompanionOutfit): CompanionWardrobePreset | undefined {
  if (!outfit.wardrobePresetId) {
    return undefined;
  }
  return COMPANION_WARDROBE_PRESETS.find((preset) => preset.id === outfit.wardrobePresetId);
}

function createCompanionImagePath(outfit: CompanionOutfit, pose: CompanionPose): string {
  if (pose === 'idle' && outfit.singleImagePath) {
    return outfit.singleImagePath;
  }

  return createCompanionOutfitPoseImagePath(outfit, pose);
}

function createCompanionOutfitPoseImagePath(outfit: CompanionOutfit, pose: CompanionPose): string {
  const directoryPath = outfit.pathPrefix.includes('/')
    ? outfit.pathPrefix.slice(0, outfit.pathPrefix.lastIndexOf('/') + 1)
    : '';
  return `${directoryPath}${COMPANION_POSE_IMAGE_FILENAMES[pose]}`;
}

function createCompanionImageFallbackPaths(outfit: CompanionOutfit, pose: CompanionPose): string[] {
  return [
    outfit.singleImagePath ?? createCompanionOutfitPoseImagePath(outfit, 'idle'),
    createCompanionOutfitPoseImagePath(DEFAULT_COMPANION_OUTFIT, pose),
    createCompanionOutfitPoseImagePath(DEFAULT_COMPANION_OUTFIT, 'idle'),
  ].filter((imagePath, index, imagePaths) => imagePath && imagePaths.indexOf(imagePath) === index);
}

function resolveNextCompanionImageFallback(currentImageSource: string, fallbackImagePaths: string[]): string | undefined {
  return fallbackImagePaths.find((fallbackImagePath) => !currentImageSource.endsWith(fallbackImagePath));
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

function resolveCompanionPoseGenerationBatch(outfitId: string): CompanionPoseGenerationBatch | undefined {
  return COMPANION_POSE_GENERATION_BATCHES.find((batch) => batch.outfitIds.includes(outfitId));
}

function createCompanionPoseGenerationStatus(outfit: CompanionOutfit): string {
  if (outfit.availablePoses.length >= COMPANION_ALL_POSES.length) {
    return `姿态资源 ${outfit.availablePoses.length}/${COMPANION_ALL_POSES.length}，已接入四姿态。`;
  }

  const missingPoseLabels = COMPANION_ALL_POSES.filter((pose) => !outfit.availablePoses.includes(pose)).join(' / ');
  return `姿态资源 ${outfit.availablePoses.length}/${COMPANION_ALL_POSES.length}，待补 ${missingPoseLabels}。`;
}

function createCompanionWardrobeOption(option: CompanionWardrobeOption): { value: string; label: string } {
  return {
    value: option.id,
    label: option.label,
  };
}

function createCustomWardrobePreset(selection: CompanionWardrobeSelection): CompanionWardrobePreset {
  const topOption = resolveCompanionWardrobeTopOption(selection.top);
  const currentLegwearOption = resolveCompanionWardrobeOption('legwear', selection.legwear);
  const recommendedLegwearOption = resolveCompanionRecommendedLegwearOption(selection);
  const legwearHint = currentLegwearOption.id === recommendedLegwearOption.id
    ? `${topOption.label}已经搭配${recommendedLegwearOption.label}，整体颜色是顺的。`
    : `${topOption.label}更推荐${recommendedLegwearOption.label}；当前是${currentLegwearOption.label}，保留也可以，但会更偏个性搭配。`;
  return {
    id: 'custom',
    label: '自由搭配',
    description: '当前是手动组合的衣物搭配。',
    styleLabel: '自由搭配',
    legwearHint,
    unlockLevel: WARDROBE_UNLOCK_LEVEL_OPEN,
    unlockHint: '自由搭配不受套装解锁限制。',
    selection,
  };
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

function createNextWardrobeSelection(
  currentSelection: CompanionWardrobeSelection,
  slotId: CompanionWardrobeSlotId,
  optionId: string,
): CompanionWardrobeSelection {
  if (!hasCompanionWardrobeOption(slotId, optionId)) {
    return currentSelection;
  }

  if (slotId !== 'top') {
    return {
      ...currentSelection,
      [slotId]: optionId,
    };
  }

  const topOption = resolveCompanionWardrobeTopOption(optionId);

  return {
    ...currentSelection,
    top: topOption.id,
    bottom: topOption.defaultBottomId,
    legwear: topOption.defaultLegwearId,
    shoes: topOption.defaultShoesId,
    accessory: topOption.defaultAccessoryId,
  };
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

function hasCompanionWardrobeOption(slotId: CompanionWardrobeSlotId, optionId: string): boolean {
  const slot = COMPANION_WARDROBE_SLOTS.find((candidateSlot) => candidateSlot.id === slotId);
  return Boolean(slot?.options.some((option) => option.id === optionId));
}

function normalizeCompanionWardrobeSelection(value: unknown): CompanionWardrobeSelection {
  if (!value || typeof value !== 'object') {
    return DEFAULT_COMPANION_WARDROBE_SELECTION;
  }

  const storedSelection = value as Partial<Record<CompanionWardrobeSlotId, unknown>>;
  return COMPANION_WARDROBE_SLOTS.reduce<CompanionWardrobeSelection>((selection, slot) => {
    const optionId = storedSelection[slot.id];
    if (typeof optionId === 'string' && hasCompanionWardrobeOption(slot.id, optionId)) {
      return {
        ...selection,
        [slot.id]: optionId,
      };
    }
    return selection;
  }, DEFAULT_COMPANION_WARDROBE_SELECTION);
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
    return storedValue && COMPANION_OUTFITS.some((outfit) => outfit.id === storedValue)
      ? storedValue
      : DEFAULT_COMPANION_OUTFIT_ID;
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
