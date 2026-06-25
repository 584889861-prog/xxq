import { afterEach, describe, expect, it, vi } from 'vitest';
import type { StudyQuestion } from '../api/client';
import { ANSWER_CHOICE_GROUP_SELECTOR, KEYBOARD_SHORTCUT_IGNORED_TARGET_SELECTOR } from '../appConstants';
import {
  createReferenceAnswerOptionSummaries,
  isKeyboardEventFromAnswerChoiceControl,
  isKeyboardEventFromTextInput,
} from './questionHelpers';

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

describe('question helpers', () => {
  it('expands choice reference answer keys to readable option summaries', () => {
    const question = createStudyQuestion({
      referenceAnswer: 'A，C',
      options: [
        createQuestionOption('A', '控制内网 P2P 应用滥用公网流量'),
        createQuestionOption('B', '针对扫描攻击进行主动防御'),
        createQuestionOption('C', '<strong>针对漏洞进行主动防御</strong>'),
      ],
    });

    expect(createReferenceAnswerOptionSummaries(question).map((item) => item.label)).toEqual([
      'A. 控制内网 P2P 应用滥用公网流量',
      'C. 针对漏洞进行主动防御',
    ]);
  });
});

function createStudyQuestion(input: {
  referenceAnswer: string;
  options: StudyQuestion['options'];
}): StudyQuestion {
  return {
    id: 1,
    questionNumber: 61,
    type: '多选',
    question: 'question',
    questionHtml: '',
    options: input.options,
    answerConstraint: null,
    images: [],
    referenceAnswer: input.referenceAnswer,
    explanation: '',
    explanationHtml: '',
    chapter: 'chapter',
    knowledgePoint: 'knowledge',
    difficulty: '中',
    source: '',
    tags: [],
    state: {
      questionId: 1,
      isFavorite: false,
      isImportant: false,
      mastery: null,
      reviewLevel: 0,
      nextReviewAt: null,
      wrongCount: 0,
      correctCount: 0,
      answeredCount: 0,
      lastAnsweredAt: null,
    },
  };
}

function createQuestionOption(key: string, text: string): StudyQuestion['options'][number] {
  return {
    key,
    text,
    html: text,
    isReference: false,
    images: [],
  };
}
