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
    expect(COMPANION_DIALOG_LIBRARY.tap.length).toBeGreaterThanOrEqual(5);
    expect(COMPANION_DIALOG_LIBRARY.studyPrompt.length).toBeGreaterThanOrEqual(5);
    expect(COMPANION_DIALOG_LIBRARY.feed.length).toBeGreaterThanOrEqual(4);
    expect(COMPANION_DIALOG_LIBRARY.pet.length).toBeGreaterThanOrEqual(4);
    expect(COMPANION_DIALOG_LIBRARY.sleep.length).toBeGreaterThanOrEqual(4);
    expect(COMPANION_DIALOG_LIBRARY.coax.length).toBeGreaterThanOrEqual(4);
    expect(COMPANION_DIALOG_LIBRARY.encourage.length).toBeGreaterThanOrEqual(4);
    expect(COMPANION_DIALOG_LIBRARY.story.length).toBeGreaterThanOrEqual(5);
    expect(COMPANION_DIALOG_LIBRARY.correct[0]).toContain('答对');
    expect(COMPANION_DIALOG_LIBRARY.wrong[0]).toContain('错题');
    expect(COMPANION_DIALOG_SAFE_TONE).toBe('成年原创角色、轻恋爱、轻暧昧、非露骨');
    expect(JSON.stringify(COMPANION_DIALOG_LIBRARY)).not.toMatch(/未成年|色情|露骨/u);
  });

  it('creates status messages from practice progress and feedback', () => {
    expect(createCompanionMessage({
      answeredCount: 0,
      correctStreak: 0,
      isActive: false,
      lastFeedback: 'idle',
    })).toBe('选一组题，我们轻轻开始。');
    expect(createCompanionMessage({
      answeredCount: 4,
      correctStreak: 0,
      isActive: true,
      lastFeedback: 'idle',
    })).toBe('已经完成 4 题，节奏不错。');
    expect(createCompanionMessage({
      answeredCount: 5,
      correctStreak: 3,
      isActive: true,
      lastFeedback: 'correct',
    })).toBe('连续答对 3 题，手感已经起来了。');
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

    expect(selectCompanionDialogLine('tap', context, 0)).toBe('我在呢。要不要再做一题给我看看？');
    expect(selectCompanionDialogLine('studyPrompt', context, 1)).toBe('你已经推进 6 题了，这不是一点点进度。');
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
    const summerStoryResult = updateCompanionBondForStudyProgress(streakTrustResult.state, {
      answeredCount: 20,
      correctStreak: 5,
      elapsedStudyMinutes: 35,
      isActive: true,
      lastFeedback: 'correct',
      selectedOutfitId: 'summer-swim',
    });
    const longStudyResult = updateCompanionBondForStudyProgress(summerStoryResult.state, {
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
    expect(summerStoryResult.story?.id).toBe('summer-swim-study-date');
    expect(summerStoryResult.story?.message).toContain('夏日泳池');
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
      unlockedStoryIds: ['first-feed', 'summer-swim-study-date', 'unknown-story-id'],
    });

    expect(storyArchive).toHaveLength(COMPANION_STORY_TOTAL_COUNT);
    expect(storyArchive.map((story) => story.id)).toContain('first-feed');
    expect(storyArchive.map((story) => story.id)).toContain('summer-swim-study-date');
    expect(storyArchive.every((story) => story.title && story.summary && story.lockedHint)).toBe(true);

    const feedStory = storyArchive.find((story) => story.id === 'first-feed');
    const swimStory = storyArchive.find((story) => story.id === 'summer-swim-study-date');
    const petStory = storyArchive.find((story) => story.id === 'first-pet');

    expect(feedStory?.unlocked).toBe(true);
    expect(feedStory?.summary).toContain('小点心');
    expect(swimStory?.unlocked).toBe(true);
    expect(swimStory?.title).toContain('夏日');
    expect(petStory?.unlocked).toBe(false);
    expect(petStory?.lockedHint).toContain('摸头');
    expect(JSON.stringify(storyArchive)).not.toMatch(/未成年|色情|露骨/u);
  });
});
