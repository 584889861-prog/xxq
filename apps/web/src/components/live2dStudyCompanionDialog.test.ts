import { describe, expect, it } from 'vitest';
import {
  COMPANION_ACTIONS,
  COMPANION_DIALOG_LIBRARY,
  COMPANION_DIALOG_SAFE_TONE,
  COMPANION_STORY_TOTAL_COUNT,
  createCompanionBondSummary,
  createCompanionConversationReplies,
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
} from './live2dStudyCompanionDialog';

describe('live2d study companion dialog', () => {
  it('keeps a reusable line library for practice companionship', () => {
    expect(COMPANION_DIALOG_LIBRARY.idle.length).toBeGreaterThanOrEqual(8);
    expect(COMPANION_DIALOG_LIBRARY.firstStep.length).toBeGreaterThanOrEqual(8);
    expect(COMPANION_DIALOG_LIBRARY.progress.length).toBeGreaterThanOrEqual(10);
    expect(COMPANION_DIALOG_LIBRARY.streak.length).toBeGreaterThanOrEqual(8);
    expect(COMPANION_DIALOG_LIBRARY.correct.length).toBeGreaterThanOrEqual(10);
    expect(COMPANION_DIALOG_LIBRARY.wrong.length).toBeGreaterThanOrEqual(10);
    expect(COMPANION_DIALOG_LIBRARY.tap.length).toBeGreaterThanOrEqual(12);
    expect(COMPANION_DIALOG_LIBRARY.studyPrompt.length).toBeGreaterThanOrEqual(12);
    expect(COMPANION_DIALOG_LIBRARY.feed.length).toBeGreaterThanOrEqual(8);
    expect(COMPANION_DIALOG_LIBRARY.pet.length).toBeGreaterThanOrEqual(8);
    expect(COMPANION_DIALOG_LIBRARY.sleep.length).toBeGreaterThanOrEqual(8);
    expect(COMPANION_DIALOG_LIBRARY.coax.length).toBeGreaterThanOrEqual(8);
    expect(COMPANION_DIALOG_LIBRARY.encourage.length).toBeGreaterThanOrEqual(10);
    expect(COMPANION_DIALOG_LIBRARY.celebrate.length).toBeGreaterThanOrEqual(8);
    expect(COMPANION_DIALOG_LIBRARY.comfort.length).toBeGreaterThanOrEqual(10);
    expect(COMPANION_DIALOG_LIBRARY.story.length).toBeGreaterThanOrEqual(14);
    expect(COMPANION_DIALOG_LIBRARY.correct[0]).toContain('答对');
    expect(COMPANION_DIALOG_LIBRARY.wrong[0]).toContain('错题');
    expect(COMPANION_DIALOG_SAFE_TONE).toBe('成年原创角色、轻恋爱、轻暧昧、非露骨');
    expect(JSON.stringify(COMPANION_DIALOG_LIBRARY)).toMatch(/眼镜|脸红|笨蛋|嘴硬|喜欢|在意/u);
    expect(JSON.stringify(COMPANION_DIALOG_LIBRARY)).not.toMatch(/栗山未来|境界的彼方|不愉快|未成年|色情|露骨|倒计时|限时|截止|必须/u);
  });

  it('keeps dialogue groups aligned with the shy study companion persona', () => {
    const progressLines = COMPANION_DIALOG_LIBRARY.progress.join(' ');
    const wrongLines = COMPANION_DIALOG_LIBRARY.wrong.join(' ');
    const tapLines = COMPANION_DIALOG_LIBRARY.tap.join(' ');
    const comfortLines = COMPANION_DIALOG_LIBRARY.comfort.join(' ');
    const storyLines = COMPANION_DIALOG_LIBRARY.story.join(' ');

    expect(COMPANION_DIALOG_LIBRARY.progress.every((line) => line.includes('{answeredCount}'))).toBe(true);
    expect(COMPANION_DIALOG_LIBRARY.streak.every((line) => line.includes('{correctStreak}'))).toBe(true);
    expect(progressLines).toMatch(/认真|可靠|漂亮|在旁边/u);
    expect(wrongLines).toMatch(/错题|盲点|解析|陪你/u);
    expect(tapLines).toMatch(/脸红|笨蛋|眼镜|陪你|在意/u);
    expect(comfortLines).toMatch(/陪你|不丢人|羞耻感|拆开/u);
    expect(storyLines).toMatch(/好感 \{affectionLevel\} 级|喜欢|靠近|记得/u);
  });

  it('creates status messages from practice progress and feedback', () => {
    expect(createCompanionMessage({
      answeredCount: 0,
      correctStreak: 0,
      isActive: false,
      lastFeedback: 'idle',
    })).toBe('我就在旁边看书，你开始了我也会注意到的。');
    expect(createCompanionMessage({
      answeredCount: 4,
      correctStreak: 0,
      isActive: true,
      lastFeedback: 'idle',
    })).toBe('已经完成 4 题了，节奏比你想的稳。');
    expect(createCompanionMessage({
      answeredCount: 5,
      correctStreak: 3,
      isActive: true,
      lastFeedback: 'correct',
    })).toBe('连续 3 题了，手感热起来了。');
  });

  it('creates pressure-free study recap text with a tiny next goal', () => {
    const initialRecap = createCompanionStudyRecap({
      answeredCount: 0,
      correctStreak: 0,
      elapsedStudyMinutes: 0,
      isActive: true,
      lastFeedback: 'idle',
    });

    expect(initialRecap.elapsedLabel).toBe('已学习 0 分钟');
    expect(initialRecap.answeredLabel).toBe('已完成 0 题');
    expect(initialRecap.streakLabel).toBe('连对 0 题');
    expect(initialRecap.nextHint).toBe('下一小目标：先完成 1 题，我会在旁边陪你。');
    expect(Object.values(initialRecap).join(' ')).not.toMatch(/倒计时|限时|必须|截止/u);

    const progressRecap = createCompanionStudyRecap({
      answeredCount: 7,
      correctStreak: 3,
      elapsedStudyMinutes: 18,
      isActive: true,
      lastFeedback: 'correct',
    });

    expect(progressRecap.elapsedLabel).toBe('已学习 18 分钟，太棒了');
    expect(progressRecap.answeredLabel).toBe('已完成 7 题');
    expect(progressRecap.streakLabel).toBe('连对 3 题，手感在线');
    expect(progressRecap.nextHint).toBe('下一小目标：再做 3 题，拿一份好感奖励。');
  });

  it('selects deterministic tap and study prompt lines from context', () => {
    const context = {
      answeredCount: 6,
      correctStreak: 0,
      isActive: true,
      lastFeedback: 'idle' as const,
    };

    expect(selectCompanionDialogLine('tap', context, 0)).toBe('嗯？你又点我……题做完了吗？');
    expect(selectCompanionDialogLine('studyPrompt', context, 1)).toBe('6 题写过去了，注意力还在，很不错。');
  });

  it('creates safe click conversation replies from the current study context', () => {
    const steadyReplies = createCompanionConversationReplies({
      answeredCount: 6,
      correctStreak: 1,
      elapsedStudyMinutes: 12,
      affectionLevel: 2,
      isActive: true,
      lastFeedback: 'idle',
    });

    expect(steadyReplies).toHaveLength(3);
    expect(steadyReplies.map((reply) => reply.id)).toEqual(['encourage', 'next-goal', 'story']);
    expect(steadyReplies[0]).toMatchObject({
      label: '再鼓励我',
      dialogSource: 'encourage',
    });
    expect(steadyReplies[1]).toMatchObject({
      label: '看看下一小目标',
      dialogSource: 'studyPrompt',
    });
    expect(steadyReplies[2]).toMatchObject({
      label: '讲一句小剧情',
      dialogSource: 'story',
    });

    const wrongReplies = createCompanionConversationReplies({
      answeredCount: 8,
      correctStreak: 0,
      elapsedStudyMinutes: 16,
      affectionLevel: 2,
      isActive: true,
      lastFeedback: 'wrong',
    });
    expect(wrongReplies[0]).toMatchObject({
      id: 'comfort',
      label: '陪我拆错题',
      dialogSource: 'comfort',
    });
    expect(JSON.stringify([...steadyReplies, ...wrongReplies])).not.toMatch(/未成年|色情|露骨|倒计时|必须/u);
  });

  it('selects deterministic action and story lines', () => {
    const context = {
      answeredCount: 12,
      correctStreak: 2,
      elapsedStudyMinutes: 18,
      affectionLevel: 3,
      isActive: true,
      lastFeedback: 'idle' as const,
    };

    expect(selectCompanionDialogLine('feed', context, 0)).toContain('投喂');
    expect(selectCompanionDialogLine('pet', context, 0)).toContain('摸头');
    expect(selectCompanionDialogLine('sleep', context, 0)).toContain('眯一小会儿');
    expect(selectCompanionDialogLine('coax', context, 0)).toContain('撒娇');
    expect(selectCompanionDialogLine('encourage', context, 0)).toContain('加油');
    expect(selectCompanionDialogLine('story', context, 0)).toContain('好感 3 级');
  });

  it('defines companion actions with cooldown feedback', () => {
    expect(COMPANION_ACTIONS.map((action) => action.id)).toEqual(['feed', 'pet', 'sleep', 'coax', 'encourage']);

    const firstResult = triggerCompanionAction(createInitialCompanionActionState(), 'feed', 10_000);
    expect(firstResult.accepted).toBe(true);
    expect(firstResult.definition?.dialogSource).toBe('feed');
    expect(firstResult.state.activeActionId).toBe('feed');
    expect(firstResult.state.activeUntil).toBe(15_500);
    expect(firstResult.state.cooldownUntilByActionId.feed).toBe(70_000);

    const secondResult = triggerCompanionAction(firstResult.state, 'feed', 12_000);
    expect(secondResult.accepted).toBe(false);
    expect(secondResult.cooldownRemainingMs).toBe(58_000);
    expect(formatCompanionActionCooldownMessage(secondResult.cooldownRemainingMs)).toBe(
      '刚刚互动过啦，58 秒后再来一次。',
    );
  });

  it('rewards study progress and interactions with story unlocks once', () => {
    const progressResult = updateCompanionBondForStudyProgress(createInitialCompanionBondState(), {
      answeredCount: 10,
      correctStreak: 3,
      elapsedStudyMinutes: 20,
      isActive: true,
      lastFeedback: 'correct',
    });

    expect(progressResult.state.affectionPoints).toBe(5);
    expect(progressResult.state.affectionLevel).toBe(1);
    expect(progressResult.state.rewardedAnsweredCount).toBe(10);
    expect(progressResult.state.rewardedStudyMinutes).toBe(20);
    expect(progressResult.state.rewardedCorrectStreak).toBe(3);
    expect(progressResult.state.unlockedStoryIds).toContain('first-study-seat');
    expect(progressResult.story?.message).toContain('好感 1 级');

    const duplicateProgressResult = updateCompanionBondForStudyProgress(progressResult.state, {
      answeredCount: 10,
      correctStreak: 3,
      elapsedStudyMinutes: 20,
      isActive: true,
      lastFeedback: 'correct',
    });
    expect(duplicateProgressResult.state.affectionPoints).toBe(5);
    expect(duplicateProgressResult.story).toBeUndefined();

    const feedResult = updateCompanionBondForAction(progressResult.state, 'feed');
    expect(feedResult.state.affectionPoints).toBe(7);
    expect(feedResult.state.unlockedStoryIds).toContain('first-feed');
    expect(feedResult.story?.message).toContain('投喂');

    const petResult = updateCompanionBondForAction(feedResult.state, 'pet');
    expect(petResult.state.affectionPoints).toBe(9);
    expect(petResult.state.unlockedStoryIds).toContain('first-pet');
    expect(petResult.story?.message).toContain('摸头');
  });

  it('continues unlocking distinct study, action, and outfit stories after the first story', () => {
    const firstStudyResult = updateCompanionBondForStudyProgress(createInitialCompanionBondState(), {
      answeredCount: 10,
      correctStreak: 3,
      elapsedStudyMinutes: 20,
      isActive: true,
      lastFeedback: 'correct',
    });
    const steadyStudyResult = updateCompanionBondForStudyProgress(firstStudyResult.state, {
      answeredCount: 15,
      correctStreak: 3,
      elapsedStudyMinutes: 30,
      isActive: true,
      lastFeedback: 'correct',
    });
    const streakTrustResult = updateCompanionBondForStudyProgress(steadyStudyResult.state, {
      answeredCount: 15,
      correctStreak: 5,
      elapsedStudyMinutes: 30,
      isActive: true,
      lastFeedback: 'correct',
    });
    const formalStoryResult = updateCompanionBondForStudyProgress(streakTrustResult.state, {
      answeredCount: 20,
      correctStreak: 5,
      elapsedStudyMinutes: 35,
      isActive: true,
      lastFeedback: 'correct',
      selectedOutfitId: 'white-lolita',
    });
    const longStudyResult = updateCompanionBondForStudyProgress(formalStoryResult.state, {
      answeredCount: 25,
      correctStreak: 5,
      elapsedStudyMinutes: 45,
      isActive: true,
      lastFeedback: 'correct',
    });

    expect(steadyStudyResult.story?.id).toBe('steady-study-pace');
    expect(steadyStudyResult.story?.message).toContain('学习 30 分钟');
    expect(streakTrustResult.story?.id).toBe('streak-trust');
    expect(streakTrustResult.story?.message).toContain('5 连对');
    expect(formalStoryResult.story?.id).toBe('formal-study-promise');
    expect(formalStoryResult.story?.message).toContain('白色洛丽塔');
    expect(longStudyResult.story?.id).toBe('late-study-close');
    expect(longStudyResult.story?.message).toContain('45 分钟');

    const sleepResult = updateCompanionBondForAction(longStudyResult.state, 'sleep');
    const coaxResult = updateCompanionBondForAction(sleepResult.state, 'coax');
    const encourageResult = updateCompanionBondForAction(coaxResult.state, 'encourage');

    expect(sleepResult.story?.id).toBe('sleep-rest-promise');
    expect(sleepResult.story?.message).toContain('短休');
    expect(coaxResult.story?.id).toBe('coax-soft-promise');
    expect(coaxResult.story?.message).toContain('撒娇');
    expect(encourageResult.story?.id).toBe('encourage-stand-by');
    expect(encourageResult.story?.message).toContain('站在你这边');
  });

  it('summarizes bond progress for a visible companion story panel', () => {
    const initialSummary = createCompanionBondSummary(createInitialCompanionBondState());

    expect(COMPANION_STORY_TOTAL_COUNT).toBeGreaterThanOrEqual(10);
    expect(initialSummary.affectionLevel).toBe(0);
    expect(initialSummary.levelProgressPercent).toBe(0);
    expect(initialSummary.nextLevelPointsRemaining).toBe(5);
    expect(initialSummary.unlockedStoryCount).toBe(0);
    expect(initialSummary.totalStoryCount).toBe(COMPANION_STORY_TOTAL_COUNT);
    expect(initialSummary.nextHint).toContain('再获得 5 点好感');

    const progressSummary = createCompanionBondSummary({
      ...createInitialCompanionBondState(),
      affectionPoints: 13,
      unlockedStoryIds: ['first-study-seat', 'first-feed'],
    });

    expect(progressSummary.affectionLevel).toBe(2);
    expect(progressSummary.levelProgressPercent).toBe(60);
    expect(progressSummary.nextLevelPointsRemaining).toBe(2);
    expect(progressSummary.unlockedStoryCount).toBe(2);
    expect(progressSummary.nextHint).toContain('再获得 2 点好感');
  });

  it('creates a safe story archive that keeps unlocked relationship memories visible', () => {
    const storyArchive = createCompanionStoryArchive({
      ...createInitialCompanionBondState(),
      unlockedStoryIds: ['first-feed', 'formal-study-promise', 'unknown-story-id'],
    });

    expect(storyArchive).toHaveLength(COMPANION_STORY_TOTAL_COUNT);
    expect(storyArchive.map((story) => story.id)).toContain('first-feed');
    expect(storyArchive.map((story) => story.id)).toContain('formal-study-promise');
    expect(storyArchive.every((story) => story.title && story.summary && story.lockedHint)).toBe(true);

    const feedStory = storyArchive.find((story) => story.id === 'first-feed');
    const formalStory = storyArchive.find((story) => story.id === 'formal-study-promise');
    const petStory = storyArchive.find((story) => story.id === 'first-pet');

    expect(feedStory?.unlocked).toBe(true);
    expect(feedStory?.summary).toContain('小点心');
    expect(formalStory?.unlocked).toBe(true);
    expect(formalStory?.title).toContain('精致');
    expect(petStory?.unlocked).toBe(false);
    expect(petStory?.lockedHint).toContain('摸头');
    expect(JSON.stringify(storyArchive)).not.toMatch(/未成年|色情|露骨|summer-swim|夏日泳池/u);
  });
});
