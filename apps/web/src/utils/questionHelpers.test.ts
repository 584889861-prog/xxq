import { afterEach, describe, expect, it, vi } from 'vitest';
import { ANSWER_CHOICE_GROUP_SELECTOR } from '../appConstants';
import { isKeyboardEventFromAnswerChoiceControl } from './questionHelpers';

class TestHTMLElement {
  constructor(private readonly matchingSelector: string | null) {}

  closest(selector: string) {
    return selector === this.matchingSelector ? this : null;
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
});
