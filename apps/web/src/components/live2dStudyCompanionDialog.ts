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
    id: 'formal-study-promise',
    title: '精致约定',
    summary: '换上精致套装后，她把陪你学习说得很普通，细节却藏不住期待。',
    lockedHint: '穿白色洛丽塔套装并持续学习后解锁。',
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
const COMPANION_FORMAL_STORY_MINUTES = 30;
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
    '我就在旁边看书，你开始了我也会注意到的。',
    '别误会，我不是在等你，只是刚好把笔都准备好了。',
    '今天也可以慢一点进入状态，我会陪你。',
    '眼镜擦好了，题也摆好了，就差你坐过来了。',
    '不想刷题也没关系，先坐一会儿吧。',
    '我才没有担心你分心，只是提醒一下而已。',
    '安静一点也挺好，像我们在一起自习。',
    '你回来就好，我刚才没有一直看门口。',
  ],
  firstStep: [
    '第一题写下去，今天就算正式开始了。',
    '嗯，动笔了，很好，我会认真看着的。',
    '别紧张，第一步本来就最值得夸一下。',
    '才不是替你高兴，只是你开始得很稳。',
    '很好，状态已经被你轻轻拉起来了。',
    '第一题不求漂亮，先把节奏找回来。',
    '你一开始，我这边也安心了一点。',
    '坐稳了，我们把今天的题一点点吃掉。',
  ],
  progress: [
    '已经完成 {answeredCount} 题了，节奏比你想的稳。',
    '{answeredCount} 题写过去了，注意力还在，很不错。',
    '做到 {answeredCount} 题了，别急，我陪你慢慢推。',
    '{answeredCount} 题不是小数目，别装作没努力。',
    '你已经答了 {answeredCount} 题，我有在认真记着。',
    '做到 {answeredCount} 题时还能稳住，挺厉害的。',
    '{answeredCount} 题之后，手感应该开始回来了。',
    '嗯，{answeredCount} 题了，今天的你很可靠。',
    '已经推进到 {answeredCount} 题，别小看这份坚持。',
    '{answeredCount} 题完成，我只是客观地觉得你很棒。',
  ],
  streak: [
    '连续 {correctStreak} 题了，手感热起来了。',
    '{correctStreak} 连对，别太得意，不过确实很好。',
    '连续答稳 {correctStreak} 题，我有点替你开心。',
    '{correctStreak} 题连着对，思路很清楚。',
    '已经 {correctStreak} 连对了，保持这个呼吸就好。',
    '{correctStreak} 连击达成，眼镜后面也看得很清楚。',
    '连续 {correctStreak} 题正确，今天状态不错嘛。',
    '{correctStreak} 题不断线，嗯，你认真起来很好看。',
  ],
  correct: [
    '答对了，思路很干净。',
    '嗯，这题你拿得很稳。',
    '很好，刚才那一步判断很漂亮。',
    '别看我，我只是觉得你做得不错。',
    '这题过关，继续保持这个节奏。',
    '对，就是这样，不用怀疑自己。',
    '你刚才的选择很清楚，值得记住。',
    '很好，脑子和笔都在线。',
    '这一下挺帅的，当然只是学习意义上。',
    '正确，给你一枚很克制的夸奖。',
  ],
  wrong: [
    '错题出现了，正好把漏洞抓出来。',
    '没关系，这题只是提醒我们换个角度。',
    '先别皱眉，错在这里反而更好修。',
    '这一步有点偏，我陪你拉回来。',
    '不是失败，是题目把薄弱点递给你看了。',
    '停一下，慢慢看，答案不会跑。',
    '这题先标住，回头你会赢回来的。',
    '别急着否定自己，错因比结果更重要。',
    '嗯，这里要小心，我会帮你记着。',
    '做错也没关系，你认真修正的样子很好。',
  ],
  tap: [
    '嗯？你又点我……题做完了吗？',
    '别戳啦，眼镜要歪了。',
    '我才没有一直等你回来。',
    '手这么闲，不如翻一题。',
    '看我也可以，但答案不会自己出现哦。',
    '再点一下，我就要记小本本了。',
    '你靠这么近，是想让我帮你看题吗？',
    '咳，专心一点，我会陪着你的。',
    '被你发现我在看你了？才没有。',
    '点我之前，先把思路说给我听。',
    '别闹，我刚整理好重点。',
    '好啦好啦，我在呢。',
  ],
  studyPrompt: [
    '要不要再写一题？我会安静陪着你。',
    '已经学了 {elapsedStudyMinutes} 分钟，喝口水也可以。',
    '你答到 {answeredCount} 题了，今天不算白来。',
    '现在的状态不错，再往前一点点吧。',
    '别把自己逼太紧，稳稳来就很好。',
    '如果还不累，我们可以再看一道。',
    '我把重点页翻好了，你只管慢慢想。',
    '休息也可以，但别偷偷说自己不行。',
    '你已经坐下来认真学了，这本身就很好。',
    '再坚持一小段，我会一直在旁边。',
    '今天不用完美，只要比刚才更清楚一点。',
    '嗯，我没有催你，只是觉得你还能发光一下。',
  ],
  feed: [
    '投喂收到，我会把精神分你一点。',
    '嗯……甜度刚好，学习也要刚好。',
    '谢谢，不许拿零食贿赂我偷懒。',
    '吃一点就继续，我陪你看下一题。',
    '这份心意我收下，错题你也要收下。',
    '别只喂我，你也要记得补充能量。',
    '好吃是好吃，但我不会因此放松检查。',
    '现在状态回来了，我们慢慢攻克。',
  ],
  pet: [
    '摸头可以，但只能一小会儿。',
    '头发会乱啦……不过不讨厌。',
    '你这样，我还怎么保持严肃啊。',
    '嗯，今天也辛苦了。',
    '别突然这么温柔，我会分心的。',
    '摸完就继续，别想赖掉复盘。',
    '好啦，我知道你在努力。',
    '这算奖励？那下一题也要认真。',
  ],
  sleep: [
    '眯一小会儿吧，醒来再把难题拆开。',
    '短休不是偷懒，是给大脑换气。',
    '我帮你守着进度，你安心闭眼两分钟。',
    '眼睛酸了就休息，别硬撑到读错题。',
    '先放下笔，等思路重新变清楚。',
    '休息后从最小的一步开始，不急。',
    '我也把书签夹好，等你回来。',
    '睡意来了就承认，认真也需要恢复。',
  ],
  coax: [
    '撒娇也不是不行……但先喝口水。',
    '好啦，今天已经很努力了。',
    '别皱眉，我在这里陪你拆题。',
    '想被哄的话，就把错因说给我听。',
    '嗯嗯，我听着，不会笑你的。',
    '靠过来一点也行，别把题本合上。',
    '这题欺负你了？我们一起还回去。',
    '别逞强，偶尔依赖我也可以。',
  ],
  encourage: [
    '加油，这一步你已经找对方向了。',
    '先抓关键词，答案会慢慢露出来。',
    '别急着否定自己，先验证条件。',
    '你不是不会，只是卡在入口了。',
    '把题干拆短一点，难度会降下来。',
    '这次错得很有价值，暴露了盲点。',
    '继续，你的判断比刚才更稳了。',
    '先写已知，再看它想问什么。',
    '我看见你在变熟练，不是安慰你。',
    '做完这题，我们一起把方法记牢。',
  ],
  celebrate: [
    '做对了？嗯……挺厉害的嘛。',
    '这次思路很漂亮，值得记下来。',
    '看吧，你明明可以的。',
    '满分不是运气，是你刚才够认真。',
    '这一题赢得很干净。',
    '我宣布，今天的小高光出现了。',
    '别偷笑太久，趁热复盘一下。',
    '奖励你被我多夸一句。',
  ],
  comfort: [
    '错题不是判决，是定位问题的坐标。',
    '先别看分数，先看错在概念还是审题。',
    '如果是计算错，就把关键步骤单独标出来。',
    '这题不会，说明它正好该进复习清单。',
    '把错误选项为什么诱人写下来，下次会更稳。',
    '连续错时先停一下，可能是注意力在下降。',
    '别把一道题扩展成对自己的评价。',
    '我们先改最小的点，不一次解决全部。',
    '你已经找到薄弱处了，这比盲目刷题更有用。',
    '今天没做好也有收获，至少知道该补哪里。',
    '难题卡住不丢人，真正有用的是把羞耻感放下。',
    '我会陪你把这一题拆开，不把一道题变成对你的否定。',
  ],
  story: [
    '好感 {affectionLevel} 级了呢……别误会，我只是觉得你今天的专注度，比昨天更让人放心一点。',
    '你已经学了 {elapsedStudyMinutes} 分钟。累的话就把眼镜摘下来歇一会儿，我会帮你看着进度。',
    '答了 {answeredCount} 题，不是小数目。就算错了几题，也说明你真的在往前走。',
    '我才没有一直盯着你看……只是你认真思考的时候，确实很容易让人安静下来。',
    '今天不用证明自己很厉害。能坐回来继续看题，就已经很像你了。',
    '如果脑袋有点乱，就先从最容易的一题开始。不是退缩，是把节奏找回来。',
    '你皱眉的时候，我会有点担心……咳，只是担心题目影响你的心情。',
    '好感 {affectionLevel} 级以后，我是不是可以稍微多管你一点？比如提醒你喝水，或者别太勉强。',
    '{elapsedStudyMinutes} 分钟过去了，你没有逃走。这个事实，比任何漂亮计划都可靠。',
    '你答到第 {answeredCount} 题的时候，我忽然觉得，陪你刷题也不是一件无聊的事。',
    '别因为一次卡住就觉得丢脸。难题本来就该让人停下来，不是让人否定自己。',
    '我会坐在这里。你想继续，我陪你；你想休息，我也不会笑你。',
    '今天的努力已经有形状了：{answeredCount} 道题、{elapsedStudyMinutes} 分钟，还有你没有放弃的样子。',
    '下次也一起学吧。不是约定也可以……但如果你记得回来，我会有点高兴。',
    '说喜欢学习有点夸张，但喜欢你认真回来的样子，这句我可以承认一点点。',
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
      message: `${context.correctStreak} 连对解锁：她没有夸张地庆祝，只是把热茶放到你手边，说既然你会回来，那她也会等。`,
    });
  }
  if (
    trigger === 'study'
    && context.selectedOutfitId === 'white-lolita'
    && state.elapsedStudyMinutes >= COMPANION_FORMAL_STORY_MINUTES
  ) {
    storyUnlocks.push({
      id: 'formal-study-promise',
      message: '白色洛丽塔剧情解锁：她把精致裙摆理好，小声说只是换个心情陪你复习，别想得太特别。',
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
