# Study Companion Productization Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the current Q-version study companion from a static outfit selector into a modular companionship system with dialog, interactions, layered outfits, lightweight skeleton animation, progression story, and a repeatable asset pipeline.

**Architecture:** Keep the existing `Live2DStudyCompanion` entry component, but move companion domain state, dialog selection, actions, outfits, layered rendering, and progression into focused modules. The first production path is Web layered sprites driven by React/CSS; true Cubism/Live2D production stays behind the existing `live2d-shizuku` entry until a dedicated model pipeline exists.

**Tech Stack:** Umi 4, React 19, TypeScript, Ant Design 5, localStorage for client-only companion preferences/progression, Vitest source-contract tests, CSS animations in `apps/web/src/styles.css` respecting `prefers-reduced-motion`.

---

## Current Baseline

- `apps/web/src/components/Live2DStudyCompanion.tsx` renders the companion, static outfit selector, Live2D fallback entry, click dialog, visibility toggle, and localStorage settings.
- `apps/web/src/components/live2dStudyCompanionDialog.ts` contains the first dialog library and deterministic selection helpers.
- `apps/web/public/live2d/study-companion/outfits/*/q-companion-idle.png` contains the first generated full-body outfit pack.
- `apps/web/src/pages/PracticePanel.tsx` passes `answeredCount`, `correctStreak`, and `lastFeedback`, and already triggers celebration effects and victory sound.
- Missing product-grade pieces: explicit interaction actions, cooldown handling, action state feedback, layered outfit composition, lightweight bone-like animation nodes, affection/story progression, and asset manifest validation.

## File Structure

- Create `apps/web/src/components/studyCompanion/companionTypes.ts`: shared types for feedback, actions, moods, outfit layers, animation states, and progression.
- Create `apps/web/src/components/studyCompanion/companionDialog.ts`: dialog library, safe tone boundaries, context-aware line selection, and action-specific copy.
- Create `apps/web/src/components/studyCompanion/companionInteraction.ts`: action definitions, cooldowns, state reducer, and progression rewards.
- Create `apps/web/src/components/studyCompanion/companionProgression.ts`: localStorage schema, migration, affection/story unlock rules, and safe story snippets.
- Create `apps/web/src/components/studyCompanion/companionOutfits.ts`: current full-body outfits plus future layered outfit manifests.
- Create `apps/web/src/components/studyCompanion/CompanionLayeredFigure.tsx`: Web layered sprite renderer with semantic layer order and animation classes.
- Create `apps/web/src/components/studyCompanion/index.ts`: re-export public companion modules.
- Modify `apps/web/src/components/Live2DStudyCompanion.tsx`: delegate to the new modules, render action controls, layered figure, story/status line, cooldown feedback, and existing Live2D option.
- Modify `apps/web/src/styles.css`: add companion action bar, layered figure stack, breathing/blinking/waving/body-sway animation, sleep state, and reduced-motion overrides.
- Modify `apps/web/src/components/Live2DStudyCompanion.test.ts`: cover action registration, cooldown constants, layer manifest registration, localStorage keys, and animation class contracts.
- Replace `apps/web/src/components/live2dStudyCompanionDialog.ts` with a compatibility re-export during migration so existing imports remain stable.
- Create `apps/web/src/components/studyCompanion/companionDialog.test.ts`.
- Create `apps/web/src/components/studyCompanion/companionInteraction.test.ts`.
- Create `apps/web/src/components/studyCompanion/companionProgression.test.ts`.
- Create `apps/web/src/components/studyCompanion/companionOutfits.test.ts`.
- Create `scripts/validate-companion-assets.mjs`: verify image paths, layer dimensions, alpha channel, max byte size, and missing layer assets.

---

## Task 1: Extract Companion Types And Dialog Library

**Files:**
- Create: `apps/web/src/components/studyCompanion/companionTypes.ts`
- Create: `apps/web/src/components/studyCompanion/companionDialog.ts`
- Create: `apps/web/src/components/studyCompanion/companionDialog.test.ts`
- Modify: `apps/web/src/components/live2dStudyCompanionDialog.ts`
- Modify: `apps/web/src/components/live2dStudyCompanionDialog.test.ts`

- [ ] **Step 1: Create the shared type module**

```ts
export type CompanionFeedback = 'correct' | 'wrong' | 'idle';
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
  elapsedStudyMinutes: number;
  affectionLevel: number;
  isActive: boolean;
  lastFeedback: CompanionFeedback;
  lastActionId?: CompanionActionId;
};

export type CompanionActionId = 'feed' | 'pet' | 'sleep' | 'coax' | 'encourage';

export type CompanionActionState = {
  activeActionId: CompanionActionId | null;
  activeUntil: number;
  cooldownUntilByActionId: Partial<Record<CompanionActionId, number>>;
};
```

- [ ] **Step 2: Write dialog tests for status, actions, and safe romance tone**

```ts
import { describe, expect, it } from 'vitest';
import {
  COMPANION_DIALOG_LIBRARY,
  createCompanionMessage,
  selectCompanionDialogLine,
} from './companionDialog';

describe('companion dialog library', () => {
  it('contains study, action, and safe story groups', () => {
    expect(COMPANION_DIALOG_LIBRARY.studyPrompt.length).toBeGreaterThanOrEqual(6);
    expect(COMPANION_DIALOG_LIBRARY.feed.length).toBeGreaterThanOrEqual(4);
    expect(COMPANION_DIALOG_LIBRARY.pet.length).toBeGreaterThanOrEqual(4);
    expect(COMPANION_DIALOG_LIBRARY.story.length).toBeGreaterThanOrEqual(5);
    expect(JSON.stringify(COMPANION_DIALOG_LIBRARY)).not.toMatch(/未成年|露骨|色情/u);
  });

  it('creates progress and feedback messages from context', () => {
    expect(createCompanionMessage({
      answeredCount: 0,
      correctStreak: 0,
      elapsedStudyMinutes: 0,
      affectionLevel: 0,
      isActive: false,
      lastFeedback: 'idle',
    })).toBe('选一组题，我们轻轻开始。');

    expect(createCompanionMessage({
      answeredCount: 8,
      correctStreak: 4,
      elapsedStudyMinutes: 12,
      affectionLevel: 2,
      isActive: true,
      lastFeedback: 'correct',
    })).toBe('连续答对 4 题，手感已经起来了。');
  });

  it('selects deterministic action dialog lines', () => {
    const context = {
      answeredCount: 6,
      correctStreak: 0,
      elapsedStudyMinutes: 9,
      affectionLevel: 1,
      isActive: true,
      lastFeedback: 'idle' as const,
    };

    expect(selectCompanionDialogLine('feed', context, 0)).toContain('投喂');
    expect(selectCompanionDialogLine('pet', context, 1)).toContain('摸头');
  });
});
```

- [ ] **Step 3: Implement `companionDialog.ts`**

```ts
import type { CompanionDialogContext, CompanionDialogSource } from './companionTypes';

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

export const COMPANION_RANDOM_MESSAGE_INTERVAL_MS = 90_000;
export const COMPANION_TRANSIENT_MESSAGE_DURATION_MS = 8_500;
export const COMPANION_ACTION_MESSAGE_DURATION_MS = 5_500;

export const COMPANION_DIALOG_LIBRARY: Record<CompanionDialogGroup, readonly string[]> = {
  idle: ['选一组题，我们轻轻开始。', '不用一口气变强，先坐下来就是胜利。', '我已经准备好了，等你挑一组题。'],
  firstStep: ['先做一题就好，我在旁边陪你。', '第一题不用快，稳稳看完题干。', '开始的时候慢一点没关系，手感会醒过来。'],
  progress: ['已经完成 {answeredCount} 题，节奏不错。', '你已经推进 {answeredCount} 题了，这不是一点点进度。', '第 {answeredCount} 题已经走过，继续保持这个小节奏。'],
  streak: ['连续答对 {correctStreak} 题，手感已经起来了。', '{correctStreak} 连对，今天的状态很可靠。', '连对 {correctStreak} 题，给自己记一笔漂亮的正反馈。'],
  correct: ['答对了，给自己一点正反馈。', '很好，这题你拿下了。', '判断很稳，继续把下一题也拆开。'],
  wrong: ['错题只是定位器，看完解析就赚到了。', '这题暴露了一个盲点，刚好现在补掉。', '先别急着否定自己，我们把原因抓出来。'],
  tap: ['我在呢。要不要再做一题给我看看？', '被你发现我在偷看进度了。今天已经很努力啦。', '嗯？想休息十秒也可以，但别把状态放跑。', '你点我一下，我就给你加一点勇气。', '我会陪你把这一组题刷完，慢慢来。'],
  studyPrompt: ['肩膀放松一点，眼睛扫题干关键词。', '喝口水也可以，然后我们继续下一题。', '如果犯困，就只要求自己再完成一题。', '现在不用追求完美，先把题目往前推进。', '你已经在学习了，这件事本身就很厉害。', '已经学习 {elapsedStudyMinutes} 分钟了，稳稳的，很漂亮。'],
  feed: ['投喂收到，能量补给完成。', '被投喂了，我也给你回一份专注力。', '这份小点心我记下啦，你继续做题我继续陪。', '投喂成功，今天的努力值加一。'],
  pet: ['摸头许可一次，奖励你继续保持。', '摸头收到，心情变好了。', '好啦好啦，别只顾着摸头，题也要看。', '这一下很温柔，我会更认真陪你。'],
  sleep: ['我先眯一小会儿，你也可以休息十秒。', '进入省电陪伴模式，回来叫我。', '困了就短暂停一下，别硬扛。', '睡眠模式开启，但我还在旁边。'],
  coax: ['别撒娇太久，下一题也想被你拿下。', '可以撒娇五秒，然后我们继续。', '今天你已经很努力了，我看得见。', '靠近一点点没关系，但目标还是刷完这一组。'],
  encourage: ['给你加油：下一题只要先找关键词。', '你不是没动力，你是已经开始累了，我们放小步。', '这一分钟只做一件事：读完题干。', '我站你这边，继续稳住。'],
  celebrate: ['答对庆祝！这一下值得被看见。', '漂亮，烟花和我都在给你鼓掌。', '这题拿下了，信心存档。', '连对的手感来了，趁热继续。'],
  comfort: ['答错不扣勇气，错题是在帮你定位。', '先看解析，我们把这个坑填掉。', '你没有失败，只是找到一个还没熟的点。', '这题慢慢拆，我陪你。'],
  story: ['好感 {affectionLevel} 级解锁：今天也想坐在你旁边学习。', '学习 {elapsedStudyMinutes} 分钟后，我发现你认真起来很可靠。', '轻轻告诉你：稳定比爆发更迷人。', '如果你把这一组做完，我会给你一段新的小剧情。', '这是成年角色的轻陪伴剧情，只保留暧昧气氛，不做露骨内容。'],
};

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

function resolveCompanionDialogGroup(source: CompanionDialogSource, context: CompanionDialogContext): CompanionDialogGroup {
  if (source !== 'studyPrompt') {
    return source;
  }
  if (!context.isActive) {
    return 'idle';
  }
  if (context.lastFeedback === 'wrong') {
    return 'comfort';
  }
  if (context.lastFeedback === 'correct') {
    return 'celebrate';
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
    .replace(/\{elapsedStudyMinutes\}/gu, String(context.elapsedStudyMinutes))
    .replace(/\{affectionLevel\}/gu, String(context.affectionLevel));
}
```

- [ ] **Step 4: Keep the old dialog path as a compatibility re-export**

```ts
export {
  COMPANION_ACTION_MESSAGE_DURATION_MS,
  COMPANION_DIALOG_LIBRARY,
  COMPANION_RANDOM_MESSAGE_INTERVAL_MS,
  COMPANION_TRANSIENT_MESSAGE_DURATION_MS,
  createCompanionMessage,
  selectCompanionDialogLine,
} from './studyCompanion/companionDialog';
export type {
  CompanionDialogContext,
  CompanionDialogSource,
  CompanionFeedback,
} from './studyCompanion/companionTypes';
```

- [ ] **Step 5: Run tests**

Run:

```bash
npx vitest run apps/web/src/components/studyCompanion/companionDialog.test.ts apps/web/src/components/live2dStudyCompanionDialog.test.ts
```

Expected: both test files pass.

---

## Task 2: Add Interaction Actions With Cooldowns

**Files:**
- Create: `apps/web/src/components/studyCompanion/companionInteraction.ts`
- Create: `apps/web/src/components/studyCompanion/companionInteraction.test.ts`
- Modify: `apps/web/src/components/Live2DStudyCompanion.tsx`
- Modify: `apps/web/src/styles.css`

- [ ] **Step 1: Write reducer tests**

```ts
import { describe, expect, it } from 'vitest';
import {
  COMPANION_ACTIONS,
  createInitialCompanionActionState,
  triggerCompanionAction,
} from './companionInteraction';

describe('companion interaction actions', () => {
  it('defines feed, pet, sleep, coax, and encourage actions', () => {
    expect(COMPANION_ACTIONS.map((action) => action.id)).toEqual(['feed', 'pet', 'sleep', 'coax', 'encourage']);
  });

  it('activates an action and applies cooldown', () => {
    const result = triggerCompanionAction(createInitialCompanionActionState(), 'feed', 10_000);

    expect(result.accepted).toBe(true);
    expect(result.state.activeActionId).toBe('feed');
    expect(result.state.activeUntil).toBe(15_500);
    expect(result.state.cooldownUntilByActionId.feed).toBe(70_000);
  });

  it('rejects repeated action during cooldown', () => {
    const firstResult = triggerCompanionAction(createInitialCompanionActionState(), 'pet', 10_000);
    const secondResult = triggerCompanionAction(firstResult.state, 'pet', 12_000);

    expect(secondResult.accepted).toBe(false);
    expect(secondResult.cooldownRemainingMs).toBe(58_000);
  });
});
```

- [ ] **Step 2: Implement action definitions and reducer**

```ts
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
  state: CompanionActionState;
};

export const COMPANION_ACTION_ACTIVE_MS = 5_500;
export const COMPANION_DEFAULT_ACTION_COOLDOWN_MS = 60_000;

export const COMPANION_ACTIONS: readonly CompanionActionDefinition[] = [
  { id: 'feed', label: '投喂', dialogSource: 'feed', mood: 'happy', cooldownMs: 60_000, activeMs: COMPANION_ACTION_ACTIVE_MS, affectionReward: 2 },
  { id: 'pet', label: '摸头', dialogSource: 'pet', mood: 'shy', cooldownMs: 60_000, activeMs: COMPANION_ACTION_ACTIVE_MS, affectionReward: 2 },
  { id: 'sleep', label: '睡觉', dialogSource: 'sleep', mood: 'sleepy', cooldownMs: 90_000, activeMs: 12_000, affectionReward: 1 },
  { id: 'coax', label: '撒娇', dialogSource: 'coax', mood: 'shy', cooldownMs: 75_000, activeMs: COMPANION_ACTION_ACTIVE_MS, affectionReward: 2 },
  { id: 'encourage', label: '鼓励', dialogSource: 'encourage', mood: 'proud', cooldownMs: 45_000, activeMs: COMPANION_ACTION_ACTIVE_MS, affectionReward: 1 },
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
  const action = COMPANION_ACTIONS.find((candidateAction) => candidateAction.id === actionId);
  if (!action) {
    return { accepted: false, cooldownRemainingMs: 0, state };
  }

  const cooldownUntil = state.cooldownUntilByActionId[actionId] ?? 0;
  if (cooldownUntil > nowMs) {
    return { accepted: false, cooldownRemainingMs: cooldownUntil - nowMs, state };
  }

  return {
    accepted: true,
    cooldownRemainingMs: 0,
    state: {
      activeActionId: actionId,
      activeUntil: nowMs + action.activeMs,
      cooldownUntilByActionId: {
        ...state.cooldownUntilByActionId,
        [actionId]: nowMs + action.cooldownMs,
      },
    },
  };
}
```

- [ ] **Step 3: Render action buttons in `Live2DStudyCompanion.tsx`**

Use Ant Design `Button` and existing icons. Add this control block below the canvas:

```tsx
<div className="live2dStudyCompanionActions" aria-label="看板娘互动">
  {COMPANION_ACTIONS.map((action) => (
    <AntdButton
      key={action.id}
      size="small"
      type={companionActionState.activeActionId === action.id ? 'primary' : 'default'}
      onClick={() => handleCompanionAction(action.id)}
    >
      {action.label}
    </AntdButton>
  ))}
</div>
```

Add `handleCompanionAction` that calls `triggerCompanionAction`, displays the matching dialog via `selectCompanionDialogLine(action.dialogSource, ...)`, and increments local progression using Task 5 helpers.

- [ ] **Step 4: Add action styles**

```css
.live2dStudyCompanionActions {
  pointer-events: auto;
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 6px;
  max-width: 248px;
}

.live2dStudyCompanionActions .ant-btn {
  min-width: 52px;
}
```

- [ ] **Step 5: Run tests**

Run:

```bash
npx vitest run apps/web/src/components/studyCompanion/companionInteraction.test.ts apps/web/src/components/Live2DStudyCompanion.test.ts
```

Expected: action reducer tests pass and component source-contract tests include `live2dStudyCompanionActions`, `triggerCompanionAction`, and the five action ids.

---

## Task 3: Introduce Layered Outfit Manifests

**Files:**
- Create: `apps/web/src/components/studyCompanion/companionOutfits.ts`
- Create: `apps/web/src/components/studyCompanion/companionOutfits.test.ts`
- Create: `apps/web/src/components/studyCompanion/CompanionLayeredFigure.tsx`
- Modify: `apps/web/src/components/Live2DStudyCompanion.tsx`

- [ ] **Step 1: Define layer contracts**

```ts
export type CompanionOutfitRenderMode = 'fullBody' | 'layered' | 'live2d';

export type CompanionLayerSlot =
  | 'body'
  | 'hairBack'
  | 'face'
  | 'eyes'
  | 'hairFront'
  | 'top'
  | 'bottom'
  | 'legwear'
  | 'shoes'
  | 'accessory'
  | 'handheld';

export type CompanionLayer = {
  slot: CompanionLayerSlot;
  src: string;
  alt: string;
};

export type CompanionOutfit = {
  id: string;
  label: string;
  renderMode: CompanionOutfitRenderMode;
  pathPrefix: string;
  singleImagePath?: string;
  layers?: readonly CompanionLayer[];
};
```

- [ ] **Step 2: Move existing outfit config into `companionOutfits.ts`**

Export `COMPANION_OUTFITS`, `DEFAULT_COMPANION_OUTFIT`, `LIVE2D_COMPANION_OUTFIT_ID`, and `createCompanionImagePath`. Keep all current outfit ids and labels unchanged.

- [ ] **Step 3: Add first layered manifest**

Create an adult original base manifest using these exact paths:

```ts
export const DEFAULT_LAYERED_OUTFIT_ID = 'layered-study-base';

const DEFAULT_LAYERED_OUTFIT: CompanionOutfit = {
  id: DEFAULT_LAYERED_OUTFIT_ID,
  label: '分层试衣',
  renderMode: 'layered',
  pathPrefix: '/live2d/study-companion/layers/study-base/q-companion',
  layers: [
    { slot: 'body', src: '/live2d/study-companion/layers/shared/body.png', alt: '身体底层' },
    { slot: 'hairBack', src: '/live2d/study-companion/layers/shared/hair-back.png', alt: '后发' },
    { slot: 'face', src: '/live2d/study-companion/layers/shared/face.png', alt: '脸部' },
    { slot: 'eyes', src: '/live2d/study-companion/layers/shared/eyes-open.png', alt: '眼睛' },
    { slot: 'hairFront', src: '/live2d/study-companion/layers/shared/hair-front.png', alt: '前发' },
    { slot: 'top', src: '/live2d/study-companion/layers/study-base/top.png', alt: '上衣' },
    { slot: 'bottom', src: '/live2d/study-companion/layers/study-base/bottom.png', alt: '下装' },
    { slot: 'legwear', src: '/live2d/study-companion/layers/study-base/legwear.png', alt: '袜子' },
    { slot: 'shoes', src: '/live2d/study-companion/layers/study-base/shoes.png', alt: '鞋子' },
    { slot: 'accessory', src: '/live2d/study-companion/layers/study-base/accessory.png', alt: '配饰' },
  ],
};
```

Generate those layer PNGs from the current base image in Task 8, then enable this entry.

- [ ] **Step 4: Implement `CompanionLayeredFigure.tsx`**

```tsx
import type { CompanionActionId, CompanionMood } from './companionTypes';
import type { CompanionLayer } from './companionOutfits';

type CompanionLayeredFigureProps = {
  actionId: CompanionActionId | null;
  layers: readonly CompanionLayer[];
  mood: CompanionMood;
};

export function CompanionLayeredFigure({ actionId, layers, mood }: CompanionLayeredFigureProps) {
  return (
    <div className={`companionLayeredFigure mood-${mood}`} data-action={actionId ?? 'idle'}>
      {layers.map((layer) => (
        <img
          key={`${layer.slot}-${layer.src}`}
          className={`companionLayer companionLayer-${layer.slot}`}
          src={layer.src}
          alt={layer.alt}
          draggable={false}
        />
      ))}
    </div>
  );
}
```

- [ ] **Step 5: Test manifest completeness**

```ts
import { describe, expect, it } from 'vitest';
import { COMPANION_OUTFITS } from './companionOutfits';

describe('companion outfits', () => {
  it('keeps full-body and layered outfits renderable', () => {
    for (const outfit of COMPANION_OUTFITS) {
      if (outfit.renderMode === 'fullBody') {
        expect(outfit.singleImagePath || outfit.pathPrefix).toBeTruthy();
      }
      if (outfit.renderMode === 'layered') {
        expect(outfit.layers?.map((layer) => layer.slot)).toEqual(expect.arrayContaining(['body', 'face', 'top', 'bottom']));
      }
    }
  });
});
```

---

## Task 4: Add Lightweight Bone-Like CSS Animation

**Files:**
- Modify: `apps/web/src/styles.css`
- Modify: `apps/web/src/components/Live2DStudyCompanion.test.ts`

- [ ] **Step 1: Add animation class contract tests**

```ts
expect(styles).toMatch(/\.companionLayeredFigure\s*\{[\s\S]*animation:\s*companionBreathing/u);
expect(styles).toMatch(/\.companionLayer-eyes\s*\{[\s\S]*animation:\s*companionBlink/u);
expect(styles).toMatch(/data-action='encourage'/u);
expect(styles).toMatch(/@media \(prefers-reduced-motion:\s*reduce\)/u);
```

- [ ] **Step 2: Add CSS animation**

```css
.companionLayeredFigure {
  position: relative;
  width: 174px;
  aspect-ratio: 2 / 3;
  transform-origin: 50% 82%;
  animation: companionBreathing 3.2s ease-in-out infinite;
}

.companionLayer {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: contain;
  pointer-events: none;
  user-select: none;
}

.companionLayer-eyes {
  animation: companionBlink 4.8s steps(1, end) infinite;
}

.companionLayeredFigure[data-action='encourage'] {
  animation: companionWave 0.9s ease-in-out 2, companionBreathing 3.2s ease-in-out infinite;
}

.companionLayeredFigure[data-action='sleep'] {
  animation: companionSleepSway 4s ease-in-out infinite;
}

@keyframes companionBreathing {
  0%, 100% { transform: translateY(0) scale(1); }
  50% { transform: translateY(2px) scale(1.012); }
}

@keyframes companionBlink {
  0%, 92%, 100% { opacity: 1; }
  94%, 96% { opacity: 0.08; }
}

@keyframes companionWave {
  0%, 100% { transform: rotate(0deg); }
  35% { transform: rotate(-3deg); }
  70% { transform: rotate(3deg); }
}

@keyframes companionSleepSway {
  0%, 100% { transform: translateY(0) rotate(0deg); opacity: 0.92; }
  50% { transform: translateY(3px) rotate(-1deg); opacity: 0.82; }
}
```

- [ ] **Step 3: Add reduced-motion override**

```css
@media (prefers-reduced-motion: reduce) {
  .companionLayeredFigure,
  .companionLayeredFigure[data-action],
  .companionLayer-eyes {
    animation: none;
  }
}
```

---

## Task 5: Add Progression And Light Romance Story Unlocks

**Files:**
- Create: `apps/web/src/components/studyCompanion/companionProgression.ts`
- Create: `apps/web/src/components/studyCompanion/companionProgression.test.ts`
- Modify: `apps/web/src/components/Live2DStudyCompanion.tsx`

- [ ] **Step 1: Write progression tests**

```ts
import { describe, expect, it } from 'vitest';
import {
  createInitialCompanionProgression,
  applyCompanionProgressEvent,
  selectUnlockedStoryLine,
} from './companionProgression';

describe('companion progression', () => {
  it('adds affection from study and interactions', () => {
    const afterStudy = applyCompanionProgressEvent(createInitialCompanionProgression(), { type: 'answerCorrect', nowMs: 1_000 });
    const afterPet = applyCompanionProgressEvent(afterStudy, { type: 'interaction', actionId: 'pet', nowMs: 2_000 });

    expect(afterPet.affectionPoints).toBe(4);
    expect(afterPet.affectionLevel).toBe(1);
  });

  it('unlocks safe adult light-romance story lines by level', () => {
    const line = selectUnlockedStoryLine({ ...createInitialCompanionProgression(), affectionLevel: 2 }, 0);

    expect(line).toContain('认真');
    expect(line).not.toMatch(/露骨|色情|未成年/u);
  });
});
```

- [ ] **Step 2: Implement local progression model**

```ts
import type { CompanionActionId } from './companionTypes';

export type CompanionProgression = {
  affectionPoints: number;
  affectionLevel: number;
  correctAnswerCount: number;
  interactionCount: number;
  studyMinutes: number;
  unlockedStoryIds: string[];
};

export type CompanionProgressEvent =
  | { type: 'answerCorrect'; nowMs: number }
  | { type: 'answerWrong'; nowMs: number }
  | { type: 'studyMinute'; minutes: number; nowMs: number }
  | { type: 'interaction'; actionId: CompanionActionId; nowMs: number };

export const COMPANION_PROGRESSION_STORAGE_KEY = 'xqq-study.live2d-companion-progression';
export const COMPANION_AFFECTION_POINTS_PER_LEVEL = 4;

const STORY_LINES = [
  { id: 'level-1-study', minimumLevel: 1, line: '你认真读题的时候，我会忍不住安静下来陪你。' },
  { id: 'level-2-steady', minimumLevel: 2, line: '今天的你很稳，这种可靠感有点让人心动。' },
  { id: 'level-3-finish', minimumLevel: 3, line: '如果把这一组做完，我想给你一个只属于今天的小奖励。' },
];

export function createInitialCompanionProgression(): CompanionProgression {
  return {
    affectionPoints: 0,
    affectionLevel: 0,
    correctAnswerCount: 0,
    interactionCount: 0,
    studyMinutes: 0,
    unlockedStoryIds: [],
  };
}

export function applyCompanionProgressEvent(
  progression: CompanionProgression,
  event: CompanionProgressEvent,
): CompanionProgression {
  const affectionDelta = resolveAffectionDelta(event);
  const nextAffectionPoints = progression.affectionPoints + affectionDelta;
  const nextProgression = {
    ...progression,
    affectionPoints: nextAffectionPoints,
    affectionLevel: Math.floor(nextAffectionPoints / COMPANION_AFFECTION_POINTS_PER_LEVEL),
    correctAnswerCount: event.type === 'answerCorrect' ? progression.correctAnswerCount + 1 : progression.correctAnswerCount,
    interactionCount: event.type === 'interaction' ? progression.interactionCount + 1 : progression.interactionCount,
    studyMinutes: event.type === 'studyMinute' ? progression.studyMinutes + event.minutes : progression.studyMinutes,
  };
  return {
    ...nextProgression,
    unlockedStoryIds: STORY_LINES
      .filter((storyLine) => storyLine.minimumLevel <= nextProgression.affectionLevel)
      .map((storyLine) => storyLine.id),
  };
}

export function selectUnlockedStoryLine(progression: CompanionProgression, seed: number): string {
  const unlockedLines = STORY_LINES.filter((storyLine) => storyLine.minimumLevel <= progression.affectionLevel);
  const selectedLine = unlockedLines[Math.abs(seed) % Math.max(1, unlockedLines.length)];
  return selectedLine?.line ?? '先把第一组题推进一点，我们的剧情慢慢解锁。';
}

function resolveAffectionDelta(event: CompanionProgressEvent): number {
  if (event.type === 'answerCorrect') {
    return 2;
  }
  if (event.type === 'interaction') {
    return event.actionId === 'sleep' ? 1 : 2;
  }
  if (event.type === 'studyMinute') {
    return event.minutes >= 10 ? 1 : 0;
  }
  return 0;
}
```

- [ ] **Step 3: Persist progression in component**

Read `COMPANION_PROGRESSION_STORAGE_KEY` on mount with JSON parse fallback to `createInitialCompanionProgression()`. Write progression after accepted action and correct answer feedback changes. Clamp corrupt localStorage by discarding invalid payloads.

---

## Task 6: Generate Real Layer Assets For One Outfit

**Files:**
- Create assets under `apps/web/public/live2d/study-companion/layers/shared/`
- Create assets under `apps/web/public/live2d/study-companion/layers/study-base/`
- Create: `scripts/validate-companion-assets.mjs`
- Modify: `package.json`

- [ ] **Step 1: Generate these shared transparent PNG layers**

Use the current adult original Q-version mascot as the reference. Create each image at `1024x1536`, transparent background, same canvas alignment:

```text
apps/web/public/live2d/study-companion/layers/shared/body.png
apps/web/public/live2d/study-companion/layers/shared/hair-back.png
apps/web/public/live2d/study-companion/layers/shared/face.png
apps/web/public/live2d/study-companion/layers/shared/eyes-open.png
apps/web/public/live2d/study-companion/layers/shared/hair-front.png
```

- [ ] **Step 2: Generate these outfit transparent PNG layers**

```text
apps/web/public/live2d/study-companion/layers/study-base/top.png
apps/web/public/live2d/study-companion/layers/study-base/bottom.png
apps/web/public/live2d/study-companion/layers/study-base/legwear.png
apps/web/public/live2d/study-companion/layers/study-base/shoes.png
apps/web/public/live2d/study-companion/layers/study-base/accessory.png
```

Layer prompts must say: adult original Q-version study companion, pink short hair, red round glasses where relevant, no child, no explicit content, no copyrighted character name, transparent or chroma-key removable background.

- [ ] **Step 3: Implement asset validator**

```js
import { existsSync, statSync } from 'node:fs';
import path from 'node:path';

const PROJECT_ROOT = path.resolve(new URL('..', import.meta.url).pathname);
const REQUIRED_ASSETS = [
  'apps/web/public/live2d/study-companion/layers/shared/body.png',
  'apps/web/public/live2d/study-companion/layers/shared/hair-back.png',
  'apps/web/public/live2d/study-companion/layers/shared/face.png',
  'apps/web/public/live2d/study-companion/layers/shared/eyes-open.png',
  'apps/web/public/live2d/study-companion/layers/shared/hair-front.png',
  'apps/web/public/live2d/study-companion/layers/study-base/top.png',
  'apps/web/public/live2d/study-companion/layers/study-base/bottom.png',
  'apps/web/public/live2d/study-companion/layers/study-base/legwear.png',
  'apps/web/public/live2d/study-companion/layers/study-base/shoes.png',
  'apps/web/public/live2d/study-companion/layers/study-base/accessory.png',
];
const MAX_ASSET_BYTES = 1_800_000;

const failures = [];
for (const relativePath of REQUIRED_ASSETS) {
  const absolutePath = path.join(PROJECT_ROOT, relativePath);
  if (!existsSync(absolutePath)) {
    failures.push(`missing ${relativePath}`);
    continue;
  }
  const fileSize = statSync(absolutePath).size;
  if (fileSize > MAX_ASSET_BYTES) {
    failures.push(`${relativePath} is ${fileSize} bytes`);
  }
}

if (failures.length > 0) {
  process.stderr.write(`${failures.join('\n')}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write('Companion assets passed\n');
}
```

- [ ] **Step 4: Add package script**

Add to root `package.json`:

```json
"check:companion-assets": "node scripts/validate-companion-assets.mjs"
```

- [ ] **Step 5: Run asset validation**

Run:

```bash
npm run check:companion-assets
```

Expected: `Companion assets passed`.

---

## Task 7: Settings And Safety Boundaries

**Files:**
- Modify: `apps/web/src/pages/PracticePanel.tsx`
- Modify: `apps/web/src/components/Live2DStudyCompanion.tsx`
- Modify: `apps/web/src/components/Live2DStudyCompanion.test.ts`

- [ ] **Step 1: Add companion settings state**

Add settings for:

```ts
companionRandomMessagesEnabled: boolean;
companionInteractionsEnabled: boolean;
companionStoryEnabled: boolean;
companionLightRomanceEnabled: boolean;
companionMotionEnabled: boolean;
```

Default all to `true` except `companionLightRomanceEnabled`, which defaults to `false`.

- [ ] **Step 2: Wire settings into component**

Pass settings to `Live2DStudyCompanion`. If `companionInteractionsEnabled` is false, hide action buttons. If `companionStoryEnabled` is false, hide story unlock prompts. If `companionLightRomanceEnabled` is false, use study-only story lines.

- [ ] **Step 3: Add tests**

Extend source-contract tests to assert:

```ts
expect(source).toContain('companionLightRomanceEnabled');
expect(source).toContain('companionInteractionsEnabled');
expect(source).toContain('companionStoryEnabled');
```

---

## Task 8: Browser QA And Deployment

**Files:**
- No new files unless screenshots are intentionally stored in `docs/evidence/`.

- [ ] **Step 1: Run local verification**

```bash
npx vitest run apps/web/src/components/Live2DStudyCompanion.test.ts apps/web/src/components/studyCompanion/companionDialog.test.ts apps/web/src/components/studyCompanion/companionInteraction.test.ts apps/web/src/components/studyCompanion/companionProgression.test.ts apps/web/src/components/studyCompanion/companionOutfits.test.ts apps/web/src/styles.test.ts
npm run design:check -w apps/web
npm run build -w apps/web
git diff --check
```

Expected: all commands exit 0.

- [ ] **Step 2: Browser-check viewports**

Verify `/practice` in:

```text
1920x1080
1366x768
414x896
390x844
```

Acceptance:

- Companion does not overlap primary submit/next controls.
- Action buttons fit without text overflow.
- Layered figure is visible and nonblank.
- Reduced-motion mode disables blinking/breathing.
- Settings switches hide/show random messages, interactions, motion, and story.

- [ ] **Step 3: Commit, push, MR, AI review**

Use the existing `auto/live2d-waifu` branch unless a new branch is required by conflict. Keep MR file count at or below 100 for Yunxiao AI review. Push to Codeup and check MR #49 for unresolved inline comments.

- [ ] **Step 4: Deploy and verify production**

Use the project release flow:

```powershell
$version = Get-Date -Format 'yyyyMMdd-HHmmss'
$env:XQQ_STUDY_BUILD_VERSION = $version
$env:XQQ_STUDY_RELEASE_VERSION = $version
npm run build
npm run ci:package
```

Upload the generated archive to `overseas-server`, run `deploy/deploy-host.sh`, then verify:

```bash
systemctl is-active xqq-study
nginx -t
```

Local production verification:

```powershell
$env:XQQ_STUDY_VERIFY_VERSION='<version>'
$env:XQQ_STUDY_VERIFY_DASHBOARD_PATH='/practice'
$env:XQQ_STUDY_VERIFY_IMAGE_PATH='/live2d/study-companion/outfits/street-sailor-pink/q-companion-idle.png'
npm run ci:verify:production
```

Expected: production verification passes and the selected companion asset returns HTTP 200.

---

## Self-Review

- Spec coverage: dialog core is covered by Tasks 1 and 7; interactions by Task 2; outfit system by Tasks 3 and 6; simple skeleton animation by Task 4; romance/story progression by Task 5 and Task 7; asset generation pipeline by Task 6; deployment by Task 8.
- Safety boundary: story and adult charm content is explicitly constrained to adult original, light romance, light ambiguity, and non-explicit lines. Child-coded and explicit requests are not part of the implementation path.
- Type consistency: `CompanionActionId`, `CompanionDialogSource`, `CompanionMood`, `CompanionOutfit`, and storage key names are defined before use and reused across tasks.
- Verification: every implementation task has Vitest or asset validation coverage; UI changes require design check and build; production deployment requires `ci:verify:production`.
