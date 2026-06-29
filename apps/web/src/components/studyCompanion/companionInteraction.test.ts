import { describe, expect, it } from 'vitest';
import {
  COMPANION_ACTIONS,
  createInitialCompanionActionState,
  formatCompanionActionCooldownMessage,
  triggerCompanionAction,
} from './companionInteraction';

describe('companion interaction actions', () => {
  it('defines the first companion interaction set', () => {
    expect(COMPANION_ACTIONS.map((action) => action.id)).toEqual(['feed', 'pet', 'sleep', 'coax', 'encourage']);
  });

  it('activates an action and applies cooldown', () => {
    const result = triggerCompanionAction(createInitialCompanionActionState(), 'feed', 10_000);

    expect(result.accepted).toBe(true);
    expect(result.definition?.dialogSource).toBe('feed');
    expect(result.state.activeActionId).toBe('feed');
    expect(result.state.activeUntil).toBe(15_500);
    expect(result.state.cooldownUntilByActionId.feed).toBe(70_000);
  });

  it('rejects repeated action during cooldown with readable feedback', () => {
    const firstResult = triggerCompanionAction(createInitialCompanionActionState(), 'pet', 10_000);
    const secondResult = triggerCompanionAction(firstResult.state, 'pet', 12_000);

    expect(secondResult.accepted).toBe(false);
    expect(secondResult.cooldownRemainingMs).toBe(58_000);
    expect(formatCompanionActionCooldownMessage(secondResult.cooldownRemainingMs)).toBe('刚刚互动过啦，58 秒后再来一次。');
  });
});
