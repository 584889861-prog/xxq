import { afterEach, describe, expect, it, vi } from 'vitest';
import type { StudyQuestion } from '../api/client';
import { ANSWER_CHOICE_GROUP_SELECTOR, KEYBOARD_SHORTCUT_IGNORED_TARGET_SELECTOR } from '../appConstants';
import {
  createAnswerOptionReview,
  createQuestionAnswerKeyPointItems,
  createReferenceAnswerOptionSummaries,
  isKeyboardEventFromAnswerChoiceControl,
  isKeyboardEventFromTextInput,
  resolveQuestionReferenceAnswer,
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

  it('resolves reference answer from answer text when the direct field is absent', () => {
    const question = createStudyQuestion({
      referenceAnswer: '',
      answerText: '回答错误，参考答案：错\n\n防火墙之间是路由器组网，不需要运行 VRRP。',
      type: '判断',
      options: [
        createQuestionOption('A', '对'),
        createQuestionOption('B', '错'),
      ],
    });

    expect(resolveQuestionReferenceAnswer(question)).toBe('错');
    expect(createReferenceAnswerOptionSummaries(question).map((item) => item.label)).toEqual(['B. 错']);
  });

  it('creates concise answer key points from the reference answer and question metadata', () => {
    const question = createStudyQuestion({
      referenceAnswer: 'A，C',
      chapter: '防火墙双机热备',
      knowledgePoint: 'VRRP 场景辨析',
      tags: ['高频', '重点'],
      options: [
        createQuestionOption('A', '使用虚拟地址建隧道'),
        createQuestionOption('B', '直接使用物理地址建隧道'),
        createQuestionOption('C', '联动链路故障检测'),
      ],
    });

    expect(createQuestionAnswerKeyPointItems(question)).toEqual([
      '正确项：A. 使用虚拟地址建隧道；C. 联动链路故障检测',
      '考点：VRRP 场景辨析',
      '章节：防火墙双机热备',
      '标签：高频、重点',
    ]);
  });

  it('marks reference options as correct and other options as wrong for answer review', () => {
    const question = createStudyQuestion({
      referenceAnswer: 'A，C',
      options: [
        createQuestionOption('A', '允许业务流量'),
        createQuestionOption('B', '阻断业务流量'),
        createQuestionOption('C', '记录命中日志'),
        createQuestionOption('D', '关闭安全策略'),
      ],
    });

    expect(createAnswerOptionReview(question)).toEqual({
      correctOptionKeys: ['A', 'C'],
      wrongOptionKeys: ['B', 'D'],
    });
  });
});

function createStudyQuestion(input: {
  answerText?: string;
  chapter?: string;
  knowledgePoint?: string;
  referenceAnswer: string;
  tags?: string[];
  type?: string;
  options: StudyQuestion['options'];
}): StudyQuestion {
  return {
    id: 1,
    questionNumber: 61,
    type: input.type ?? '多选',
    question: 'question',
    questionHtml: '',
    options: input.options,
    answerConstraint: null,
    images: [],
    referenceAnswer: input.referenceAnswer,
    answerText: input.answerText,
    explanation: '',
    explanationHtml: '',
    chapter: input.chapter ?? 'chapter',
    knowledgePoint: input.knowledgePoint ?? 'knowledge',
    difficulty: '中',
    source: '',
    tags: input.tags ?? [],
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
