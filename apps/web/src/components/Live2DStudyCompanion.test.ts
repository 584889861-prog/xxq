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
    expect(source).toContain("q-companion-idle.png");
    expect(source).toContain("q-companion-correct.png");
    expect(source).toContain("await import('l2d-widget')");
    expect(source).toContain('disableLive2DWidgetPointerEvents(widget);');
    expect(source).toContain('live2DCanvas.style.pointerEvents = POINTER_EVENTS_NONE;');
    expect(source).toContain("xqq-study.live2d-companion-visible");
    expect(source).toContain("xqq-study.live2d-companion-outfit");
    expect(source).toContain('widget.destroy()');
  });

  it('builds encouragement messages from practice events', () => {
    const source = readFileSync(companionPath, 'utf8');

    expect(source).toContain('createCompanionMessage');
    expect(source).toContain('answeredCount');
    expect(source).toContain('correctStreak');
    expect(source).toContain('lastFeedback === \'correct\'');
    expect(source).toContain('lastFeedback === \'wrong\'');
    expect(source).toContain('已经完成');
  });
});
