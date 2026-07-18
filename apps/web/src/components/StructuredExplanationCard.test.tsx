import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createStructuredExplanation } from '../testFixtures/structuredExplanation';
import { StructuredExplanationCard } from './StructuredExplanationCard';

const motionPreferenceState = vi.hoisted(() => ({ prefersReducedMotion: false }));

vi.mock('@ant-design/icons', () => ({
  LinkOutlined: () => <span aria-hidden="true" />,
  ZoomInOutlined: () => <span aria-hidden="true" />,
}));

vi.mock('@ant-design/pro-components', () => ({
  ProCard: ({
    children,
    className,
    title,
  }: {
    children: React.ReactNode;
    className: string;
    title: React.ReactNode;
  }) => <div className={className}>{title}{children}</div>,
}));

vi.mock('antd', () => ({
  Alert: ({ message }: { message: string }) => <div role="alert">{message}</div>,
  Button: ({
    'aria-label': ariaLabel,
    children,
    className,
    icon,
  }: React.ButtonHTMLAttributes<HTMLButtonElement> & { icon?: React.ReactNode }) => (
    <span aria-label={ariaLabel} className={className} role="button" tabIndex={0}>{icon}{children}</span>
  ),
  Image: ({
    alt,
    loading,
    placeholder,
    preview,
    src,
  }: {
    alt: string;
    loading: 'lazy';
    placeholder: React.ReactNode;
    preview: { visible: boolean; onVisibleChange: (visible: boolean) => void };
    src: string;
  }) => (
    <span className="ant-image" data-preview-controlled={String('visible' in preview)}>
      {placeholder}
      <img alt={alt} loading={loading} src={src} />
    </span>
  ),
  Skeleton: {
    Image: ({ active }: { active: boolean }) => (
      <span className="ant-skeleton-image" data-active={String(active)} aria-hidden="true" />
    ),
  },
  Tabs: ({
    className,
    defaultActiveKey,
    items,
  }: {
    className: string;
    defaultActiveKey: string;
    items: Array<{ key: string; label: React.ReactNode; children: React.ReactNode }>;
  }) => (
    <div className={className} data-default-active-key={defaultActiveKey}>
      {items.map((item) => (
        <section data-tab-key={item.key} key={item.key}>
          <span>{item.label}</span>
          {item.children}
        </section>
      ))}
    </div>
  ),
  Tag: ({ children }: { children: React.ReactNode }) => <span className="ant-tag">{children}</span>,
  Typography: {
    Link: ({ children, ...linkProps }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
      <a {...linkProps}>{children}</a>
    ),
  },
}));

vi.mock('../motion', () => ({
  MotionList: ({ children, className }: { children: React.ReactNode; className: string }) => (
    <div className={className}>{children}</div>
  ),
  usePrefersReducedMotion: () => motionPreferenceState.prefersReducedMotion,
}));

const structuredExplanationCardPath = resolve(
  dirname(fileURLToPath(import.meta.url)),
  'StructuredExplanationCard.tsx',
);

describe('StructuredExplanationCard', () => {
  afterEach(() => {
    motionPreferenceState.prefersReducedMotion = false;
  });

  it('renders nothing before answer and explanation reveal', () => {
    const html = renderToStaticMarkup(
      <StructuredExplanationCard explanation={createStructuredExplanation()} isRevealed={false} />,
    );

    expect(html).toBe('');
  });

  it('renders the audited teaching content in a compact tabbed review workspace', () => {
    const html = renderToStaticMarkup(
      <StructuredExplanationCard explanation={createStructuredExplanation()} isRevealed />,
    );
    const sectionHeadings = [
      '一句话记住',
      '板书教学图',
      '选项区别',
      '专业名词',
      '逐步推理',
      '关联知识',
      '易错点',
      '记忆法',
      '参考依据',
    ];

    expect(html).toContain('aria-label="考点解析"');
    expect(html).not.toContain('审定版教学讲义');
    expect(html).toContain('data-default-active-key="overview"');
    expect(html).toContain('data-tab-key="overview"');
    expect(html).toContain('data-tab-key="terms"');
    expect(html).toContain('data-tab-key="reasoning"');
    expect(html).toContain('data-tab-key="evidence"');
    expect(html).toContain('考点总览');
    expect(html).toContain('推理与关联');
    expect(html).toContain('依据与异议');
    expect(html).toContain('structuredExplanationOverviewGrid');
    expect(html).toContain('loading="lazy"');
    expect(html).toContain('data-preview-controlled="true"');
    expect(html).toContain('aria-label="打开第 1 题板书教学图大图"');
    expect(html).toContain('放大板书');
    expect(html).toContain('ant-skeleton-image');
    expect(html).toContain('data-active="true"');
    expect(html).toContain('alt="第 1 题板书教学图：区分职业伦理原则"');
    expect(html).toContain('class="ant-image');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');

    for (let headingIndex = 1; headingIndex < sectionHeadings.length; headingIndex += 1) {
      expect(html.indexOf(`>${sectionHeadings[headingIndex - 1] ?? ''}</h3>`)).toBeLessThan(
        html.indexOf(`>${sectionHeadings[headingIndex] ?? ''}</h3>`),
      );
    }
    expect(html.indexOf('A ·')).toBeLessThan(html.indexOf('B ·'));
    expect(html.indexOf('B ·')).toBeLessThan(html.indexOf('C ·'));
    expect(html.indexOf('C ·')).toBeLessThan(html.indexOf('D ·'));
    expect(html).not.toContain('author-q001');
    expect(html).not.toContain('reviewer-q001');
    expect(html).not.toContain('独立复核');
    expect(html).not.toContain('独立盲审');
    expect(html).not.toContain('确认原答案');
    expect(html).not.toContain('最终答案为');
    expect(html).not.toContain('应选择 B');
    expect(html).not.toContain('独立分析与原答案一致');
  });

  it('renders supplied text as escaped text and never uses HTML injection', () => {
    const explanation = createStructuredExplanation();
    explanation.explanation.examPoint = '<script>alert(1)</script>';
    const html = renderToStaticMarkup(
      <StructuredExplanationCard explanation={explanation} isRevealed />,
    );
    const source = readFileSync(structuredExplanationCardPath, 'utf8');

    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(source).not.toContain('dangerouslySetInnerHTML');
  });

  it('uses a controlled preview and an Ant Design keyboard-operable trigger', () => {
    const source = readFileSync(structuredExplanationCardPath, 'utf8');

    expect(source).toContain('const [isVisualPreviewOpen, setIsVisualPreviewOpen] = useState(false);');
    expect(source).toContain('visible: isVisualPreviewOpen');
    expect(source).toContain('onVisibleChange: setIsVisualPreviewOpen');
    expect(source).toContain('onClick={() => setIsVisualPreviewOpen(true)}');
    expect(source).toContain('<Button');
    expect(source).not.toContain('SafetyCertificateOutlined');
  });

  it('disables the board image skeleton animation when reduced motion is preferred', () => {
    motionPreferenceState.prefersReducedMotion = true;

    const html = renderToStaticMarkup(
      <StructuredExplanationCard explanation={createStructuredExplanation()} isRevealed />,
    );

    expect(html).toContain('data-active="false"');
  });

  it('shows the dispute, affected options, answer history and scoring decision for an ambiguous question', () => {
    const explanation = createStructuredExplanation();
    explanation.answerDecision = {
      sourceAnswer: 'D',
      gradingAnswer: null,
      status: 'ambiguous',
      reason: 'B 与 D 同时成立，单选题无法形成唯一答案。',
    };
    explanation.explanation.optionAnalysis = [
      { optionKey: 'A', conclusion: 'incorrect', reason: '绝对化表述不成立。' },
      { optionKey: 'B', conclusion: 'correct', reason: '算法可以完成自动预标注。' },
      { optionKey: 'C', conclusion: 'incorrect', reason: '手写 OCR 仍需人工复核。' },
      { optionKey: 'D', conclusion: 'correct', reason: '数据标注通常具有较高重复性。' },
    ];

    const html = renderToStaticMarkup(
      <StructuredExplanationCard explanation={explanation} isRevealed />,
    );

    expect(html).toContain('题目异议');
    expect(html).toContain('题目存在歧义');
    expect(html).toContain('本题暂不计分');
    expect(html).toContain('歧义在哪里');
    expect(html).toContain('B 与 D 同时成立，单选题无法形成唯一答案。');
    expect(html).toContain('存在问题的选项');
    expect(html).toContain('算法可以完成自动预标注。');
    expect(html).toContain('数据标注通常具有较高重复性。');
    expect(html).not.toContain('独立盲审');
    expect(html).not.toContain('最终计分');
  });

  it('shows an imperfect-but-gradable best answer without presenting it as an unresolved dispute', () => {
    const explanation = createStructuredExplanation();
    explanation.answerDecision.selectionCaveat = 'C 在管理岗位可成立，但普通标注员通常不以管理能力为基础要求。';
    explanation.explanation.optionAnalysis = [
      { optionKey: 'B', conclusion: 'partially-correct', reason: '“才能”略显绝对，但通常语境强调耐心的重要性。' },
      { optionKey: 'C', conclusion: 'correct', reason: '按普通标注员基础素质口径，C 是最佳错误项。' },
    ];

    const html = renderToStaticMarkup(
      <StructuredExplanationCard explanation={explanation} isRevealed />,
    );

    expect(html).toContain('选择边界');
    expect(html).toContain('按通常语境计分');
    expect(html).toContain('选择时看什么');
    expect(html).toContain('容易混淆的选项');
    expect(html).toContain('C 在管理岗位可成立');
    expect(html).not.toContain('本题不计分');
    expect(html).not.toContain('独立盲审');
  });

  it('shows only the original answer, current answer and reason after an answer correction', () => {
    const explanation = createStructuredExplanation();
    explanation.answerDecision = {
      sourceAnswer: 'A',
      gradingAnswer: 'B',
      status: 'corrected',
      reason: 'A 描述的是能力要求，B 才符合题干中的职业伦理原则。',
    };

    const html = renderToStaticMarkup(
      <StructuredExplanationCard explanation={explanation} isRevealed />,
    );

    expect(html).toContain('答案修正');
    expect(html).toContain('题库原答案');
    expect(html).toContain('当前答案');
    expect(html).toContain('修正原因');
    expect(html).toContain('A 描述的是能力要求');
    expect(html).not.toContain('独立盲审');
    expect(html).not.toContain('作者');
  });
});
