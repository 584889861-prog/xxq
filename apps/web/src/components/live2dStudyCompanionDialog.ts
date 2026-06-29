export type CompanionFeedback = 'correct' | 'wrong' | 'idle';
export type CompanionActionId = 'feed' | 'pet' | 'sleep' | 'coax' | 'encourage';
export type CompanionDialogSource =
  | 'tap'
  | 'studyPrompt'
  | 'feed'
  | 'pet'
  | 'sleep'
  | 'coax'
  | 'encourage'
  | 'celebrate'
  | 'comfort'
  | 'story';
export type CompanionMood = 'calm' | 'happy' | 'proud' | 'comforting' | 'sleepy' | 'shy';

export type CompanionDialogContext = {
  answeredCount: number;
  correctStreak: number;
  isActive: boolean;
  lastFeedback: CompanionFeedback;
  affectionLevel?: number;
  elapsedStudyMinutes?: number;
  lastActionId?: CompanionActionId;
  selectedOutfitId?: string;
};

export type CompanionActionState = {
  activeActionId: CompanionActionId | null;
  activeUntil: number;
  cooldownUntilByActionId: Partial<Record<CompanionActionId, number>>;
};

export type CompanionBondState = {
  affectionPoints: number;
  affectionLevel: number;
  elapsedStudyMinutes: number;
  rewardedAnsweredCount: number;
  rewardedStudyMinutes: number;
  rewardedCorrectStreak: number;
  unlockedStoryIds: string[];
};

export type CompanionBondSummary = {
  affectionPoints: number;
  affectionLevel: number;
  levelProgressPercent: number;
  nextLevelPointsRemaining: number;
  unlockedStoryCount: number;
  totalStoryCount: number;
  nextHint: string;
};

export type CompanionStudyRecap = {
  elapsedLabel: string;
  answeredLabel: string;
  streakLabel: string;
  nextHint: string;
};

export type CompanionStoryUnlock = {
  id: string;
  message: string;
};

export type CompanionStoryArchiveItem = {
  id: string;
  title: string;
  summary: string;
  lockedHint: string;
  unlocked: boolean;
};
export type CompanionConversationReplyId = 'encourage' | 'comfort' | 'celebrate' | 'next-goal' | 'story';
export type CompanionConversationReply = {
  id: CompanionConversationReplyId;
  label: string;
  dialogSource: CompanionDialogSource;
};

type CompanionDialogGroup =
  | 'idle'
  | 'firstStep'
  | 'progress'
  | 'streak'
  | 'correct'
  | 'wrong'
  | 'tap'
  | 'studyPrompt'
  | 'feed'
  | 'pet'
  | 'sleep'
  | 'coax'
  | 'encourage'
  | 'celebrate'
  | 'comfort'
  | 'story';

export type CompanionActionDefinition = {
  id: CompanionActionId;
  label: string;
  dialogSource: CompanionDialogSource;
  mood: CompanionMood;
  cooldownMs: number;
  activeMs: number;
  affectionReward: number;
};

type CompanionActionResult = {
  accepted: boolean;
  cooldownRemainingMs: number;
  definition?: CompanionActionDefinition;
  state: CompanionActionState;
};

type CompanionBondUpdateResult = {
  state: CompanionBondState;
  story?: CompanionStoryUnlock;
};

export const COMPANION_RANDOM_MESSAGE_INTERVAL_MS = 90_000;
export const COMPANION_TRANSIENT_MESSAGE_DURATION_MS = 8_500;
export const COMPANION_ACTION_MESSAGE_DURATION_MS = 5_500;
export const COMPANION_ACTION_ACTIVE_MS = 5_500;
export const COMPANION_DEFAULT_ACTION_COOLDOWN_MS = 60_000;
export const COMPANION_DIALOG_SAFE_TONE = '成年原创角色、轻恋爱、轻暧昧、非露骨';
export const COMPANION_AFFECTION_POINTS_PER_LEVEL = 5;
export const COMPANION_MAX_AFFECTION_LEVEL = 5;
const COMPANION_STORY_ARCHIVE = [
  {
    id: 'first-study-seat',
    title: '并肩自习',
    summary: '她开始把你认真学习的样子记在心里。',
    lockedHint: '提升好感后解锁第一段并肩学习剧情。',
  },
  {
    id: 'steady-study-pace',
    title: '稳定节奏',
    summary: '一段持续学习后，她会提醒你稳定比爆发更可靠。',
    lockedHint: '累计学习 15 分钟后解锁。',
  },
  {
    id: 'streak-trust',
    title: '连对信任',
    summary: '连续答对让她更相信你的判断。',
    lockedHint: '达到连对目标后解锁。',
  },
  {
    id: 'summer-swim-study-date',
    title: '夏日约定',
    summary: '换上夏日泳池套装后，把清爽的约定留在学习间隙。',
    lockedHint: '穿夏日泳池套装并持续学习后解锁。',
  },
  {
    id: 'late-study-close',
    title: '夜间靠近',
    summary: '长时间学习后，她会记得你今晚的坚持。',
    lockedHint: '累计学习 45 分钟后解锁。',
  },
  {
    id: 'first-feed',
    title: '小点心',
    summary: '第一次投喂的小点心，会变成继续刷题的默契。',
    lockedHint: '投喂一次后解锁。',
  },
  {
    id: 'first-pet',
    title: '温柔摸头',
    summary: '一次温柔摸头，让她更认真地陪在旁边。',
    lockedHint: '摸头一次后解锁。',
  },
  {
    id: 'sleep-rest-promise',
    title: '短休约定',
    summary: '她把灯调暗一点，陪你短暂停十秒再继续。',
    lockedHint: '触发睡觉互动后解锁。',
  },
  {
    id: 'coax-soft-promise',
    title: '撒娇五秒',
    summary: '可以被哄一下，但下一题还是要认真交给她看。',
    lockedHint: '触发撒娇互动后解锁。',
  },
  {
    id: 'encourage-stand-by',
    title: '站在你这边',
    summary: '她会把加油拆成一个很小的动作：先读完题干。',
    lockedHint: '触发鼓励互动后解锁。',
  },
] as const;
export const COMPANION_STORY_TOTAL_COUNT = COMPANION_STORY_ARCHIVE.length;
const COMPANION_STUDY_ANSWER_REWARD_STEP = 5;
const COMPANION_STUDY_MINUTE_REWARD_STEP = 10;
const COMPANION_STREAK_REWARD_STEP = 3;
const COMPANION_FIRST_TINY_GOAL_ANSWER_COUNT = 1;
const COMPANION_SWIM_STORY_MINUTES = 30;
const COMPANION_LONG_STUDY_STORY_MINUTES = 45;

export const COMPANION_ACTIONS: readonly CompanionActionDefinition[] = [
  {
    id: 'feed',
    label: '投喂',
    dialogSource: 'feed',
    mood: 'happy',
    cooldownMs: COMPANION_DEFAULT_ACTION_COOLDOWN_MS,
    activeMs: COMPANION_ACTION_ACTIVE_MS,
    affectionReward: 2,
  },
  {
    id: 'pet',
    label: '摸头',
    dialogSource: 'pet',
    mood: 'shy',
    cooldownMs: COMPANION_DEFAULT_ACTION_COOLDOWN_MS,
    activeMs: COMPANION_ACTION_ACTIVE_MS,
    affectionReward: 2,
  },
  {
    id: 'sleep',
    label: '睡觉',
    dialogSource: 'sleep',
    mood: 'sleepy',
    cooldownMs: 90_000,
    activeMs: 12_000,
    affectionReward: 1,
  },
  {
    id: 'coax',
    label: '撒娇',
    dialogSource: 'coax',
    mood: 'shy',
    cooldownMs: 75_000,
    activeMs: COMPANION_ACTION_ACTIVE_MS,
    affectionReward: 2,
  },
  {
    id: 'encourage',
    label: '鼓励',
    dialogSource: 'encourage',
    mood: 'proud',
    cooldownMs: 45_000,
    activeMs: COMPANION_ACTION_ACTIVE_MS,
    affectionReward: 1,
  },
];

export const COMPANION_DIALOG_LIBRARY: Record<CompanionDialogGroup, readonly string[]> = {
  idle: [
    '选一组题，我们轻轻开始。',
    '不用一口气变强，先坐下来就是胜利。',
    '我已经准备好了，等你挑一组题。',
  ],
  firstStep: [
    '先做一题就好，我在旁边陪你。',
    '第一题不用快，稳稳看完题干。',
    '开始的时候慢一点没关系，手感会醒过来。',
  ],
  progress: [
    '已经完成 {answeredCount} 题，节奏不错。',
    '你已经推进 {answeredCount} 题了，这不是一点点进度。',
    '第 {answeredCount} 题已经走过，继续保持这个小节奏。',
  ],
  streak: [
    '连续答对 {correctStreak} 题，手感已经起来了。',
    '{correctStreak} 连对，今天的状态很可靠。',
    '连对 {correctStreak} 题，给自己记一笔漂亮的正反馈。',
  ],
  correct: [
    '答对了，给自己一点正反馈。',
    '很好，这题你拿下了。',
    '判断很稳，继续把下一题也拆开。',
  ],
  wrong: [
    '错题只是定位器，看完解析就赚到了。',
    '这题暴露了一个盲点，刚好现在补掉。',
    '先别急着否定自己，我们把原因抓出来。',
  ],
  tap: [
    '我在呢。要不要再做一题给我看看？',
    '被你发现我在偷看进度了。今天已经很努力啦。',
    '嗯？想休息十秒也可以，但别把状态放跑。',
    '你点我一下，我就给你加一点勇气。',
    '我会陪你把这一组题刷完，慢慢来。',
  ],
  studyPrompt: [
    '肩膀放松一点，眼睛扫题干关键词。',
    '喝口水也可以，然后我们继续下一题。',
    '如果犯困，就只要求自己再完成一题。',
    '现在不用追求完美，先把题目往前推进。',
    '你已经在学习了，这件事本身就很厉害。',
    '已经学习 {elapsedStudyMinutes} 分钟了，稳稳的，很漂亮。',
  ],
  feed: [
    '投喂收到，能量补给完成。',
    '被投喂了，我也给你回一份专注力。',
    '这份小点心我记下啦，你继续做题我继续陪。',
    '投喂成功，今天的努力值加一。',
  ],
  pet: [
    '摸头许可一次，奖励你继续保持。',
    '摸头收到，心情变好了。',
    '好啦好啦，别只顾着摸头，题也要看。',
    '这一下很温柔，我会更认真陪你。',
  ],
  sleep: [
    '我先眯一小会儿，你也可以休息十秒。',
    '进入省电陪伴模式，回来叫我。',
    '困了就短暂停一下，别硬扛。',
    '睡眠模式开启，但我还在旁边。',
  ],
  coax: [
    '可以撒娇五秒，然后我们继续。',
    '今天你已经很努力了，我看得见。',
    '靠近一点点没关系，但目标还是刷完这一组。',
    '要我哄你也可以，不过下一题要认真看。',
  ],
  encourage: [
    '给你加油：下一题只要先找关键词。',
    '你不是没动力，你是已经开始累了，我们放小步。',
    '这一分钟只做一件事：读完题干。',
    '我站你这边，继续稳住。',
  ],
  celebrate: [
    '答对庆祝！这一下值得被看见。',
    '漂亮，烟花和我都在给你鼓掌。',
    '这题拿下了，信心存档。',
    '连对的手感来了，趁热继续。',
  ],
  comfort: [
    '答错不扣勇气，错题是在帮你定位。',
    '先看解析，我们把这个坑填掉。',
    '你没有失败，只是找到一个还没熟的点。',
    '这题慢慢拆，我陪你。',
  ],
  story: [
    '好感 {affectionLevel} 级解锁：今天也想坐在你旁边学习。',
    '学习 {elapsedStudyMinutes} 分钟后，我发现你认真起来很可靠。',
    '轻轻告诉你：稳定比爆发更迷人。',
    '如果你把这一组做完，我会给你一段新的小剧情。',
    '靠近一点点就好，我们把这份默契留在学习间隙。',
  ],
};

export function createInitialCompanionBondState(): CompanionBondState {
  return {
    affectionPoints: 0,
    affectionLevel: 0,
    elapsedStudyMinutes: 0,
    rewardedAnsweredCount: 0,
    rewardedStudyMinutes: 0,
    rewardedCorrectStreak: 0,
    unlockedStoryIds: [],
  };
}

export function updateCompanionBondForStudyProgress(
  state: CompanionBondState,
  context: CompanionDialogContext,
): CompanionBondUpdateResult {
  const elapsedStudyMinutes = Math.max(state.elapsedStudyMinutes, context.elapsedStudyMinutes ?? 0);
  const answerRewardPoints = calculateStepRewardPoints(
    state.rewardedAnsweredCount,
    context.answeredCount,
    COMPANION_STUDY_ANSWER_REWARD_STEP,
  );
  const minuteRewardPoints = calculateStepRewardPoints(
    state.rewardedStudyMinutes,
    elapsedStudyMinutes,
    COMPANION_STUDY_MINUTE_REWARD_STEP,
  );
  const streakRewardPoints = context.correctStreak >= COMPANION_STREAK_REWARD_STEP
    && context.correctStreak > state.rewardedCorrectStreak
    ? 1
    : 0;
  const hasNewStudyProgress = context.answeredCount > state.rewardedAnsweredCount
    || elapsedStudyMinutes > state.rewardedStudyMinutes
    || context.correctStreak > state.rewardedCorrectStreak;
  const nextState = normalizeCompanionBondState({
    ...state,
    affectionPoints: state.affectionPoints + answerRewardPoints + minuteRewardPoints + streakRewardPoints,
    elapsedStudyMinutes,
    rewardedAnsweredCount: Math.max(state.rewardedAnsweredCount, context.answeredCount),
    rewardedStudyMinutes: Math.max(state.rewardedStudyMinutes, elapsedStudyMinutes),
    rewardedCorrectStreak: Math.max(state.rewardedCorrectStreak, context.correctStreak),
  });

  return hasNewStudyProgress ? unlockCompanionStory(nextState, context, 'study') : { state: nextState };
}

export function updateCompanionBondForAction(
  state: CompanionBondState,
  actionId: CompanionActionId,
): CompanionBondUpdateResult {
  const actionDefinition = COMPANION_ACTIONS.find((action) => action.id === actionId);
  if (!actionDefinition) {
    return { state };
  }

  const nextState = normalizeCompanionBondState({
    ...state,
    affectionPoints: state.affectionPoints + actionDefinition.affectionReward,
  });

  return unlockCompanionStory(nextState, {
    answeredCount: 0,
    correctStreak: 0,
    isActive: true,
    lastActionId: actionId,
    lastFeedback: 'idle',
    affectionLevel: nextState.affectionLevel,
    elapsedStudyMinutes: nextState.elapsedStudyMinutes,
  }, actionId);
}

export function createCompanionBondSummary(state: CompanionBondState): CompanionBondSummary {
  const normalizedState = normalizeCompanionBondState(state);
  const isMaxLevel = normalizedState.affectionLevel >= COMPANION_MAX_AFFECTION_LEVEL;
  const currentLevelPoints = isMaxLevel
    ? COMPANION_AFFECTION_POINTS_PER_LEVEL
    : normalizedState.affectionPoints % COMPANION_AFFECTION_POINTS_PER_LEVEL;
  const nextLevelPointsRemaining = isMaxLevel
    ? 0
    : COMPANION_AFFECTION_POINTS_PER_LEVEL - currentLevelPoints;
  const levelProgressPercent = isMaxLevel
    ? 100
    : Math.floor((currentLevelPoints / COMPANION_AFFECTION_POINTS_PER_LEVEL) * 100);
  const unlockedStoryCount = Math.min(
    COMPANION_STORY_TOTAL_COUNT,
    new Set(normalizedState.unlockedStoryIds).size,
  );
  const nextHint = isMaxLevel
    ? '好感已满，新的剧情会在后续更新里继续开放。'
    : `再获得 ${nextLevelPointsRemaining} 点好感，解锁下一段关系进度。`;

  return {
    affectionPoints: normalizedState.affectionPoints,
    affectionLevel: normalizedState.affectionLevel,
    levelProgressPercent,
    nextLevelPointsRemaining,
    unlockedStoryCount,
    totalStoryCount: COMPANION_STORY_TOTAL_COUNT,
    nextHint,
  };
}

export function createCompanionStoryArchive(state: CompanionBondState): CompanionStoryArchiveItem[] {
  const unlockedStoryIds = new Set(normalizeCompanionBondState(state).unlockedStoryIds);
  return COMPANION_STORY_ARCHIVE.map((story) => ({
    id: story.id,
    title: story.title,
    summary: story.summary,
    lockedHint: story.lockedHint,
    unlocked: unlockedStoryIds.has(story.id),
  }));
}

export function createCompanionStudyRecap(context: CompanionDialogContext): CompanionStudyRecap {
  const answeredCount = readNonNegativeIntegerValue(context.answeredCount);
  const correctStreak = readNonNegativeIntegerValue(context.correctStreak);
  const elapsedStudyMinutes = readNonNegativeIntegerValue(context.elapsedStudyMinutes ?? 0);
  const remainingAnswerCount = answeredCount === 0
    ? COMPANION_FIRST_TINY_GOAL_ANSWER_COUNT
    : COMPANION_STUDY_ANSWER_REWARD_STEP - (answeredCount % COMPANION_STUDY_ANSWER_REWARD_STEP || 0);

  return {
    elapsedLabel: elapsedStudyMinutes > 0
      ? `已学习 ${elapsedStudyMinutes} 分钟，太棒了`
      : '已学习 0 分钟',
    answeredLabel: `已完成 ${answeredCount} 题`,
    streakLabel: correctStreak >= COMPANION_STREAK_REWARD_STEP
      ? `连对 ${correctStreak} 题，手感在线`
      : `连对 ${correctStreak} 题`,
    nextHint: answeredCount === 0
      ? '下一小目标：先完成 1 题，我会在旁边陪你。'
      : `下一小目标：再做 ${remainingAnswerCount} 题，拿一份好感奖励。`,
  };
}

export function createCompanionConversationReplies(context: CompanionDialogContext): CompanionConversationReply[] {
  return [
    createCompanionPrimaryConversationReply(context),
    {
      id: 'next-goal',
      label: '看看下一小目标',
      dialogSource: 'studyPrompt',
    },
    {
      id: 'story',
      label: '讲一句小剧情',
      dialogSource: 'story',
    },
  ];
}

export function createInitialCompanionActionState(): CompanionActionState {
  return {
    activeActionId: null,
    activeUntil: 0,
    cooldownUntilByActionId: {},
  };
}

export function triggerCompanionAction(
  state: CompanionActionState,
  actionId: CompanionActionId,
  nowMs: number,
): CompanionActionResult {
  const actionDefinition = COMPANION_ACTIONS.find((action) => action.id === actionId);
  if (!actionDefinition) {
    return {
      accepted: false,
      cooldownRemainingMs: 0,
      state,
    };
  }

  const cooldownUntil = state.cooldownUntilByActionId[actionId] ?? 0;
  if (cooldownUntil > nowMs) {
    return {
      accepted: false,
      cooldownRemainingMs: cooldownUntil - nowMs,
      definition: actionDefinition,
      state,
    };
  }

  return {
    accepted: true,
    cooldownRemainingMs: 0,
    definition: actionDefinition,
    state: {
      activeActionId: actionId,
      activeUntil: nowMs + actionDefinition.activeMs,
      cooldownUntilByActionId: {
        ...state.cooldownUntilByActionId,
        [actionId]: nowMs + actionDefinition.cooldownMs,
      },
    },
  };
}

export function formatCompanionActionCooldownMessage(cooldownRemainingMs: number): string {
  const remainingSeconds = Math.max(1, Math.ceil(cooldownRemainingMs / 1000));
  return `刚刚互动过啦，${remainingSeconds} 秒后再来一次。`;
}

export function createCompanionMessage(context: CompanionDialogContext): string {
  if (!context.isActive) {
    return COMPANION_DIALOG_LIBRARY.idle[0]!;
  }
  if (context.lastFeedback === 'correct' && context.correctStreak >= 3) {
    return formatCompanionDialogLine(COMPANION_DIALOG_LIBRARY.streak[0]!, context);
  }
  if (context.lastFeedback === 'correct') {
    return COMPANION_DIALOG_LIBRARY.correct[0]!;
  }
  if (context.lastFeedback === 'wrong') {
    return COMPANION_DIALOG_LIBRARY.wrong[0]!;
  }
  if (context.answeredCount > 0) {
    return formatCompanionDialogLine(COMPANION_DIALOG_LIBRARY.progress[0]!, context);
  }
  return COMPANION_DIALOG_LIBRARY.firstStep[0]!;
}

export function selectCompanionDialogLine(
  source: CompanionDialogSource,
  context: CompanionDialogContext,
  seed: number,
): string {
  const dialogGroup = resolveCompanionDialogGroup(source, context);
  const dialogLines = COMPANION_DIALOG_LIBRARY[dialogGroup];
  const selectedLine = dialogLines[Math.abs(seed) % dialogLines.length] ?? createCompanionMessage(context);
  return formatCompanionDialogLine(selectedLine, context);
}

function createCompanionPrimaryConversationReply(context: CompanionDialogContext): CompanionConversationReply {
  if (context.lastFeedback === 'wrong') {
    return {
      id: 'comfort',
      label: '陪我拆错题',
      dialogSource: 'comfort',
    };
  }
  if (context.lastFeedback === 'correct' || context.correctStreak >= COMPANION_STREAK_REWARD_STEP) {
    return {
      id: 'celebrate',
      label: '夸我一下',
      dialogSource: 'celebrate',
    };
  }
  return {
    id: 'encourage',
    label: '再鼓励我',
    dialogSource: 'encourage',
  };
}

function resolveCompanionDialogGroup(
  source: CompanionDialogSource,
  context: CompanionDialogContext,
): CompanionDialogGroup {
  if (source !== 'studyPrompt') {
    return source;
  }
  if (!context.isActive) {
    return 'idle';
  }
  if (context.lastFeedback === 'wrong') {
    return 'wrong';
  }
  if (context.correctStreak >= 3) {
    return 'streak';
  }
  if (context.answeredCount > 0) {
    return 'progress';
  }
  return 'studyPrompt';
}

function formatCompanionDialogLine(line: string, context: CompanionDialogContext): string {
  return line
    .replace(/\{answeredCount\}/gu, String(context.answeredCount))
    .replace(/\{correctStreak\}/gu, String(context.correctStreak))
    .replace(/\{elapsedStudyMinutes\}/gu, String(context.elapsedStudyMinutes ?? 0))
    .replace(/\{affectionLevel\}/gu, String(context.affectionLevel ?? 0));
}

function calculateStepRewardPoints(previousValue: number, nextValue: number, step: number): number {
  const previousStepCount = Math.floor(Math.max(0, previousValue) / step);
  const nextStepCount = Math.floor(Math.max(0, nextValue) / step);
  return Math.max(0, nextStepCount - previousStepCount);
}

function readNonNegativeIntegerValue(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

function normalizeCompanionBondState(state: CompanionBondState): CompanionBondState {
  const affectionPoints = Math.max(0, Math.floor(state.affectionPoints));
  return {
    ...state,
    affectionPoints,
    affectionLevel: Math.min(COMPANION_MAX_AFFECTION_LEVEL, Math.floor(affectionPoints / COMPANION_AFFECTION_POINTS_PER_LEVEL)),
    elapsedStudyMinutes: Math.max(0, Math.floor(state.elapsedStudyMinutes)),
    rewardedAnsweredCount: Math.max(0, Math.floor(state.rewardedAnsweredCount)),
    rewardedStudyMinutes: Math.max(0, Math.floor(state.rewardedStudyMinutes)),
    rewardedCorrectStreak: Math.max(0, Math.floor(state.rewardedCorrectStreak)),
    unlockedStoryIds: [...new Set(state.unlockedStoryIds)],
  };
}

function unlockCompanionStory(
  state: CompanionBondState,
  context: CompanionDialogContext,
  trigger: 'study' | CompanionActionId,
): CompanionBondUpdateResult {
  const story = resolveCompanionStoryUnlocks(state, context, trigger)
    .find((candidateStory) => !state.unlockedStoryIds.includes(candidateStory.id));
  if (!story) {
    return { state };
  }

  return {
    state: {
      ...state,
      unlockedStoryIds: [...state.unlockedStoryIds, story.id],
    },
    story,
  };
}

function resolveCompanionStoryUnlocks(
  state: CompanionBondState,
  context: CompanionDialogContext,
  trigger: 'study' | CompanionActionId,
): CompanionStoryUnlock[] {
  const storyUnlocks: CompanionStoryUnlock[] = [];
  if (trigger === 'study' && state.affectionLevel >= 1) {
    storyUnlocks.push({
      id: 'first-study-seat',
      message: `好感 ${state.affectionLevel} 级解锁：今天也想坐在你旁边学习。`,
    });
  }
  if (trigger === 'study' && state.elapsedStudyMinutes >= 15) {
    storyUnlocks.push({
      id: 'steady-study-pace',
      message: `学习 ${state.elapsedStudyMinutes} 分钟后，我发现你认真起来很可靠。`,
    });
  }
  if (trigger === 'study' && context.correctStreak >= COMPANION_STREAK_REWARD_STEP) {
    storyUnlocks.push({
      id: 'streak-trust',
      message: `${context.correctStreak} 连对解锁：稳定比爆发更迷人。`,
    });
  }
  if (
    trigger === 'study'
    && context.selectedOutfitId === 'summer-swim'
    && state.elapsedStudyMinutes >= COMPANION_SWIM_STORY_MINUTES
  ) {
    storyUnlocks.push({
      id: 'summer-swim-study-date',
      message: '夏日泳池剧情解锁：换上清爽的约定，也要把这一组题稳稳做完。',
    });
  }
  if (trigger === 'study' && state.elapsedStudyMinutes >= COMPANION_LONG_STUDY_STORY_MINUTES) {
    storyUnlocks.push({
      id: 'late-study-close',
      message: `学习 ${state.elapsedStudyMinutes} 分钟解锁：今晚的坚持我都记得，靠近一点点休息也可以。`,
    });
  }
  if (trigger === 'feed') {
    storyUnlocks.push({
      id: 'first-feed',
      message: '投喂剧情解锁：这份小点心我收下啦，下一题我陪你一起看。',
    });
  }
  if (trigger === 'pet') {
    storyUnlocks.push({
      id: 'first-pet',
      message: '摸头剧情解锁：这一下很温柔，我会更认真陪你。',
    });
  }
  if (trigger === 'sleep') {
    storyUnlocks.push({
      id: 'sleep-rest-promise',
      message: '短休剧情解锁：我陪你把灯调暗一点，十秒后我们再继续。',
    });
  }
  if (trigger === 'coax') {
    storyUnlocks.push({
      id: 'coax-soft-promise',
      message: '撒娇剧情解锁：可以被哄一下，但下一题要认真交给我看。',
    });
  }
  if (trigger === 'encourage') {
    storyUnlocks.push({
      id: 'encourage-stand-by',
      message: '鼓励剧情解锁：我一直站在你这边，先把题干读完就算赢一小步。',
    });
  }
  return storyUnlocks;
}
