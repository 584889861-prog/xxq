import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { createStructuredExplanation } from '../testFixtures/structuredExplanation';
import { StructuredExplanationCard } from './StructuredExplanationCard';

vi.mock('@ant-design/icons', () => ({
  CheckCircleOutlined: () => <span aria-hidden="true" />,
  LinkOutlined: () => <span aria-hidden="true" />,
  SafetyCertificateOutlined: () => <span aria-hidden="true" />,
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
  Image: ({ alt, loading, src }: { alt: string; loading: 'lazy'; src: string }) => (
    <span className="ant-image"><img alt={alt} loading={loading} src={src} /></span>
  ),
  Tag: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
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
}));

const structuredExplanationCardPath = resolve(
  dirname(fileURLToPath(import.meta.url)),
  'StructuredExplanationCard.tsx',
);

describe('StructuredExplanationCard', () => {
  it('renders nothing before answer and explanation reveal', () => {
    const html = renderToStaticMarkup(
      <StructuredExplanationCard explanation={createStructuredExplanation()} isRevealed={false} />,
    );

    expect(html).toBe('');
  });

  it('renders the audited teaching sequence with a lazy zoomable board image', () => {
    const html = renderToStaticMarkup(
      <StructuredExplanationCard explanation={createStructuredExplanation()} isRevealed />,
    );
    const sectionHeadings = [
      '核心结论',
      '板书教学图',
      '专业名词',
      '选项区别',
      '逐步推理',
      '关联知识',
      '易错点',
      '记忆法',
      '独立复核',
      '证据来源',
    ];

    expect(html).toContain('正式解析');
    expect(html).toContain('loading="lazy"');
    expect(html).toContain('alt="第 1 题板书教学图：区分职业伦理原则"');
    expect(html).toContain('class="ant-image');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');

    for (let headingIndex = 1; headingIndex < sectionHeadings.length; headingIndex += 1) {
      expect(html.indexOf(sectionHeadings[headingIndex - 1] ?? '')).toBeLessThan(
        html.indexOf(sectionHeadings[headingIndex] ?? ''),
      );
    }
    expect(html.indexOf('A ·')).toBeLessThan(html.indexOf('B ·'));
    expect(html.indexOf('B ·')).toBeLessThan(html.indexOf('C ·'));
    expect(html.indexOf('C ·')).toBeLessThan(html.indexOf('D ·'));
  });

  it('renders supplied text as escaped text and never uses HTML injection', () => {
    const explanation = createStructuredExplanation();
    explanation.explanation.coreConclusion = '<script>alert(1)</script>';
    const html = renderToStaticMarkup(
      <StructuredExplanationCard explanation={explanation} isRevealed />,
    );
    const source = readFileSync(structuredExplanationCardPath, 'utf8');

    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(source).not.toContain('dangerouslySetInnerHTML');
  });
});
