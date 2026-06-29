import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const companionPath = resolve(dirname(fileURLToPath(import.meta.url)), 'Live2DStudyCompanion.tsx');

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

    expect(source).toContain('createCompanionMessage');
    expect(source).toContain('selectCompanionDialogLine');
    expect(source).toContain("showCompanionDialog('studyPrompt')");
    expect(source).toContain("showCompanionDialog('tap')");
    expect(source).toContain('aria-label="和看板娘说话"');
    expect(source).toContain('answeredCount');
    expect(source).toContain('correctStreak');
    expect(source).toContain('lastFeedback');
  });
});
