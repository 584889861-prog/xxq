import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const componentDirectory = dirname(fileURLToPath(import.meta.url));
const companionPath = resolve(componentDirectory, 'Live2DStudyCompanion.tsx');
const companionInteractionPath = resolve(componentDirectory, 'studyCompanion/companionInteraction.ts');
const publicOutfitRoot = resolve(componentDirectory, '../../public/live2d/study-companion/outfits');

const NEW_COMPANION_OUTFIT_IDS = [
  'street-sailor-pink',
  'yellow-vest-uniform',
  'plaid-jacket-uniform',
  'retro-garden-dress',
  'rabbit-sleepwear',
  'retro-gym-sport',
  'cat-chef',
  'summer-swim',
  'hoodie-backpack',
  'white-lolita',
];
const GENERATED_OUTFIT_IMAGE_FILENAME = 'q-companion-idle.png';
const MINIMUM_COMPANION_IMAGE_BYTES = 100_000;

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
    expect(source).toContain("xqq-study.live2d-companion-visible");
    expect(source).toContain("xqq-study.live2d-companion-outfit");
    expect(source).toContain('widget.destroy()');
  });

  it('connects practice events, random prompts, and click dialog', () => {
    const source = readFileSync(companionPath, 'utf8');
    const interactionSource = readFileSync(companionInteractionPath, 'utf8');

    expect(source).toContain('createCompanionMessage');
    expect(source).toContain('selectCompanionDialogLine');
    expect(source).toContain("showCompanionDialog('studyPrompt')");
    expect(source).toContain("showCompanionDialog('tap')");
    expect(source).toContain('aria-label="和看板娘说话"');
    expect(source).toContain('answeredCount');
    expect(source).toContain('correctStreak');
    expect(source).toContain('lastFeedback');
    expect(source).toContain('COMPANION_ACTIONS');
    expect(source).toContain('triggerCompanionAction');
    expect(source).toContain('live2dStudyCompanionActions');
    expect(source).toContain("data-companion-action={companionActionState.activeActionId ?? 'idle'}");
    expect(source).toContain('autoInsertSpace={false}');
    expect(source).toContain('formatCompanionActionCooldownMessage');
    expect(interactionSource).toContain("id: 'feed'");
    expect(interactionSource).toContain("id: 'pet'");
    expect(interactionSource).toContain("id: 'sleep'");
    expect(interactionSource).toContain("id: 'coax'");
    expect(interactionSource).toContain("id: 'encourage'");
  });

  it('registers the generated outfit pack in the companion selector', () => {
    const source = readFileSync(companionPath, 'utf8');

    for (const outfitId of NEW_COMPANION_OUTFIT_IDS) {
      expect(source).toContain(`id: '${outfitId}'`);
      expect(source).toContain(`/live2d/study-companion/outfits/${outfitId}/q-companion`);
      expect(source).toContain(
        `singleImagePath: '/live2d/study-companion/outfits/${outfitId}/${GENERATED_OUTFIT_IMAGE_FILENAME}'`,
      );
    }
  });

  it('keeps each generated outfit image available for static rendering', () => {
    for (const outfitId of NEW_COMPANION_OUTFIT_IDS) {
      const assetPath = resolve(publicOutfitRoot, outfitId, GENERATED_OUTFIT_IMAGE_FILENAME);

      expect(existsSync(assetPath), `${outfitId}/${GENERATED_OUTFIT_IMAGE_FILENAME}`).toBe(true);
      expect(statSync(assetPath).size, `${outfitId}/${GENERATED_OUTFIT_IMAGE_FILENAME}`).toBeGreaterThan(
        MINIMUM_COMPANION_IMAGE_BYTES,
      );
    }
  });
});
