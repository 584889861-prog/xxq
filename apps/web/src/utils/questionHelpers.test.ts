import { afterEach, describe, expect, it, vi } from 'vitest';
import type { StudyQuestion } from '../api/client';
import { ANSWER_CHOICE_GROUP_SELECTOR, KEYBOARD_SHORTCUT_IGNORED_TARGET_SELECTOR } from '../appConstants';
import {
  createAnswerOptionReview,
  createMemorizeQuestionSpeechText,
  createQuestionExplanationSpeechText,
  createQuestionSpeechText,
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

  it('creates readable speech text from question stem, options, and image context', () => {
    const question = createStudyQuestion({
      referenceAnswer: 'A',
      questionHtml: '<p>以下关于 <strong>IPSec</strong> 的说法，正确的是？</p>',
      images: [{ field: 'questionHtml', publicPath: '/question-images/topology.png', url: '', relativePath: 'topology.png', localPath: '' }],
      options: [
        createQuestionOption('A', '<strong>AH</strong> 提供数据完整性校验'),
        createQuestionOption('B', 'ESP 不能提供加密'),
      ],
    });

    expect(createQuestionSpeechText(question)).toBe(
      '第 61 题。以下关于 IPSec 的说法，正确的是？本题包含图片，请查看图示。选项 A，AH 提供数据完整性校验。选项 B，ESP 不能提供加密。'
    );
  });

  it('removes question type labels and duplicated option keys from speech text', () => {
    const question = createStudyQuestion({
      referenceAnswer: 'A',
      questionHtml: '<p>多选。以下哪些属于安全策略动作？</p>',
      options: [
        createQuestionOption('A', 'A. 允许'),
        createQuestionOption('B', 'B、拒绝'),
      ],
    });

    expect(createQuestionSpeechText(question)).toBe('第 61 题。以下哪些属于安全策略动作？选项 A，允许。选项 B，拒绝。');
  });

  it('removes duplicated question number prefixes from speech text', () => {
    const question = createStudyQuestion({
      referenceAnswer: 'A',
      questionHtml: '<p>第61题 以下关于安全策略的描述，正确的是？</p>',
      options: [createQuestionOption('A', '允许命中流量')],
    });

    expect(createQuestionSpeechText(question)).toBe('第 61 题。以下关于安全策略的描述，正确的是？选项 A，允许命中流量。');
  });

  it('removes numeric question number prefixes before technical terms', () => {
    const question = createStudyQuestion({
      referenceAnswer: 'A',
      questionHtml: '<p>61. IPSec 策略的描述，正确的是？</p>',
      options: [createQuestionOption('A', 'ESP 支持加密')],
    });

    expect(createQuestionSpeechText(question)).toBe('第 61 题。IPSec 策略的描述，正确的是？选项 A，ESP 支持加密。');
  });

  it('keeps protocol numbers that are part of the question stem', () => {
    const question = createStudyQuestion({
      questionNumber: 802,
      referenceAnswer: 'A',
      questionHtml: '<p>802.1X认证场景中，以下描述正确的是？</p>',
      options: [createQuestionOption('A', '客户端发起认证')],
    });

    expect(createQuestionSpeechText(question)).toBe('第 802 题。802.1X认证场景中，以下描述正确的是？选项 A，客户端发起认证。');
  });

  it('adds a speech sentence break when the question stem has no ending punctuation', () => {
    const question = createStudyQuestion({
      referenceAnswer: 'A',
      questionHtml: '<p>NAT Server 的作用</p>',
      options: [createQuestionOption('A', '发布内网服务器')],
    });

    expect(createQuestionSpeechText(question)).toBe('第 61 题。NAT Server 的作用。选项 A，发布内网服务器。');
  });

  it('creates memorize speech text with only correct options and explanation', () => {
    const question = createStudyQuestion({
      referenceAnswer: 'A，C',
      questionHtml: '<p>以下哪些属于安全策略动作？</p>',
      explanation: '允许和记录属于常见策略动作，关闭策略不是流量处理动作。',
      options: [
        createQuestionOption('A', 'A. 允许'),
        createQuestionOption('B', 'B. 阻断接口'),
        createQuestionOption('C', 'C. 记录日志'),
        createQuestionOption('D', 'D. 关闭设备'),
      ],
    });

    expect(createMemorizeQuestionSpeechText(question)).toBe(
      '第 61 题。以下哪些属于安全策略动作？正确选项 A，允许。正确选项 C，记录日志。解析。允许和记录属于常见策略动作，关闭策略不是流量处理动作。'
    );
  });

  it('creates readable explanation speech text with fallback for empty explanations', () => {
    const questionWithExplanation = createStudyQuestion({
      referenceAnswer: 'A',
      explanation: '',
      explanationHtml: '<p><strong>AH</strong> 主要提供完整性校验，不提供加密。</p>',
      options: [createQuestionOption('A', 'AH 提供数据完整性校验')],
    });
    const questionWithoutExplanation = createStudyQuestion({
      referenceAnswer: 'A',
      explanation: '',
      explanationHtml: '<img src="/question-images/answer.png" />',
      options: [createQuestionOption('A', 'AH 提供数据完整性校验')],
    });

    expect(createQuestionExplanationSpeechText(questionWithExplanation)).toBe('AH 主要提供完整性校验，不提供加密。');
    expect(createQuestionExplanationSpeechText(questionWithoutExplanation)).toBe('本题暂无文字解析，请查看答案或图片参考。');
  });
});

function createStudyQuestion(input: {
  answerText?: string;
  chapter?: string;
  explanation?: string;
  explanationHtml?: string;
  images?: StudyQuestion['images'];
  knowledgePoint?: string;
  questionNumber?: number;
  questionHtml?: string;
  referenceAnswer: string;
  tags?: string[];
  type?: string;
  options: StudyQuestion['options'];
}): StudyQuestion {
  return {
    id: 1,
    questionNumber: input.questionNumber ?? 61,
    type: input.type ?? '多选',
    question: 'question',
    questionHtml: input.questionHtml ?? '',
    options: input.options,
    answerConstraint: null,
    images: input.images ?? [],
    referenceAnswer: input.referenceAnswer,
    answerText: input.answerText,
    explanation: input.explanation ?? '',
    explanationHtml: input.explanationHtml ?? '',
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
