import { afterEach, describe, expect, it, vi } from 'vitest';
import { ANSWER_CHOICE_GROUP_SELECTOR, KEYBOARD_SHORTCUT_IGNORED_TARGET_SELECTOR } from '../appConstants';
import { isKeyboardEventFromAnswerChoiceControl, isKeyboardEventFromTextInput } from './questionHelpers';

class TestHTMLElement {
  constructor(
    private readonly matchingSelector: string | null,
    private readonly attributes: Record<string, string> = {},
    readonly tagName = 'DIV',
  ) {}

  closest(selector: string) {
    return selector === this.matchingSelector ? this : null;
  }

  getAttribute(name: string) {
    return this.attributes[name] ?? null;
  }
}

describe('isKeyboardEventFromAnswerChoiceControl', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('detects keyboard events from answer choice controls', () => {
    vi.stubGlobal('HTMLElement', TestHTMLElement);
    const event = {
      target: new TestHTMLElement(ANSWER_CHOICE_GROUP_SELECTOR),
    } as unknown as KeyboardEvent;

    expect(isKeyboardEventFromAnswerChoiceControl(event)).toBe(true);
  });

  it('ignores keyboard events outside answer choice controls', () => {
    vi.stubGlobal('HTMLElement', TestHTMLElement);
    const event = {
      target: new TestHTMLElement(null),
    } as unknown as KeyboardEvent;

    expect(isKeyboardEventFromAnswerChoiceControl(event)).toBe(false);
  });

  it('does not treat answer radio inputs as text inputs', () => {
    vi.stubGlobal('HTMLElement', TestHTMLElement);
    const event = {
      target: new TestHTMLElement(
        KEYBOARD_SHORTCUT_IGNORED_TARGET_SELECTOR,
        { type: 'radio' },
        'INPUT',
      ),
    } as unknown as KeyboardEvent;

    expect(isKeyboardEventFromTextInput(event)).toBe(false);
  });
});
