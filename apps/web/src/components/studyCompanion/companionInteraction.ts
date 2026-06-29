import type { CompanionActionId, CompanionActionState, CompanionDialogSource, CompanionMood } from './companionTypes';

type CompanionActionDefinition = {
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

export const COMPANION_ACTION_ACTIVE_MS = 5_500;
export const COMPANION_DEFAULT_ACTION_COOLDOWN_MS = 60_000;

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
