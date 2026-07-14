import { CheckCircleOutlined, LinkOutlined, SafetyCertificateOutlined, ZoomInOutlined } from '@ant-design/icons';
import { ProCard } from '@ant-design/pro-components';
import { Alert, Button, Image, Skeleton, Tabs, Tag, Typography } from 'antd';
import { useId, useMemo, useState, type ReactNode } from 'react';
import type { PublicStructuredQuestionExplanation } from '@xqq-study/shared';
import { MotionList, usePrefersReducedMotion } from '../motion';
import {
  createStructuredExplanationDisplayModel,
  type StructuredExplanationDisplayModel,
  type StructuredExplanationTone,
} from '../utils/structuredExplanation';

const EMPTY_SECTION_TEXT = '本解析未提供该部分内容。';
const STRUCTURED_EXPLANATION_CARD_TITLE = '正式解析';
const STRUCTURED_EXPLANATION_EYEBROW = '审定版教学讲义';
const BOARD_PREVIEW_ACTION_LABEL = '放大板书';
const STRUCTURED_EXPLANATION_TAB_KEYS = {
  overview: 'overview',
  terms: 'terms',
  reasoning: 'reasoning',
  review: 'review',
} as const;

const TAG_COLORS_BY_TONE: Record<StructuredExplanationTone, string> = {
  success: 'success',
  warning: 'warning',
  error: 'error',
  default: 'default',
};

export function StructuredExplanationCard({
  explanation,
  isRevealed,
  className,
}: {
  explanation: PublicStructuredQuestionExplanation | undefined;
  isRevealed: boolean;
  className?: string;
}) {
  const displayModel = useMemo(
    () => createStructuredExplanationDisplayModel(explanation, isRevealed),
    [explanation, isRevealed],
  );
  const titleId = useId();

  if (!displayModel) {
    return null;
  }

  return (
    <MotionList className={combineClassNames('structuredExplanationMotion', className)} type="alpha">
      <article className="structuredExplanationArticle" aria-labelledby={titleId}>
        <ProCard
          className="structuredExplanationCard"
          bordered
          title={(
            <header className="structuredExplanationHeader">
              <div>
                <span className="structuredExplanationEyebrow">{STRUCTURED_EXPLANATION_EYEBROW}</span>
                <h2 id={titleId}>{STRUCTURED_EXPLANATION_CARD_TITLE}</h2>
              </div>
              <Tag color={TAG_COLORS_BY_TONE[displayModel.review.tone]} icon={<SafetyCertificateOutlined />}>
                {displayModel.review.label}
              </Tag>
            </header>
          )}
        >
          <Tabs
            key={displayModel.questionNumber}
            className="structuredExplanationTabs"
            defaultActiveKey={STRUCTURED_EXPLANATION_TAB_KEYS.overview}
            items={[
              {
                key: STRUCTURED_EXPLANATION_TAB_KEYS.overview,
                label: '考点总览',
                children: (
                  <div className="structuredExplanationTabPanel structuredExplanationOverviewPanel">
                    <CoreConclusionSection displayModel={displayModel} />
                    <div className="structuredExplanationTabGrid structuredExplanationOverviewGrid">
                      <TeachingVisualSection displayModel={displayModel} />
                      <OptionAnalysisSection displayModel={displayModel} />
                    </div>
                  </div>
                ),
              },
              {
                key: STRUCTURED_EXPLANATION_TAB_KEYS.terms,
                label: '专业名词',
                children: (
                  <div className="structuredExplanationTabPanel">
                    <TermGlossarySection displayModel={displayModel} />
                  </div>
                ),
              },
              {
                key: STRUCTURED_EXPLANATION_TAB_KEYS.reasoning,
                label: '推理与关联',
                children: (
                  <div className="structuredExplanationTabPanel structuredExplanationTabGrid structuredExplanationReasoningGrid">
                    <ReasoningSection displayModel={displayModel} />
                    <KnowledgeListSection
                      eyebrow="知识迁移"
                      title="关联知识"
                      items={displayModel.relatedKnowledge}
                      className="structuredExplanationRelatedKnowledge"
                    />
                    <KnowledgeListSection
                      eyebrow="误区辨析"
                      title="易错点"
                      items={displayModel.commonMistakes}
                      className="structuredExplanationMistakes"
                    />
                    <ExplanationSection eyebrow="记忆锚点" title="记忆法" className="structuredExplanationMemoryAid">
                      <p>{displayModel.memoryAid || EMPTY_SECTION_TEXT}</p>
                    </ExplanationSection>
                  </div>
                ),
              },
              {
                key: STRUCTURED_EXPLANATION_TAB_KEYS.review,
                label: '证据与复核',
                children: (
                  <div className="structuredExplanationTabPanel structuredExplanationTabGrid structuredExplanationReviewGrid">
                    <ReviewSection displayModel={displayModel} />
                    <EvidenceSection displayModel={displayModel} />
                  </div>
                ),
              },
            ]}
          />
        </ProCard>
      </article>
    </MotionList>
  );
}

function CoreConclusionSection({ displayModel }: { displayModel: StructuredExplanationDisplayModel }) {
  return (
    <ExplanationSection eyebrow="审定结论" title="核心结论" className="structuredExplanationConclusion">
      <div className="structuredExplanationClassification" aria-label="知识定位">
        <Tag color="blue">{displayModel.classification.chapter}</Tag>
        <Tag>{displayModel.classification.knowledgePoint}</Tag>
      </div>
      <span className="structuredExplanationExamPoint">考点 · {displayModel.examPoint}</span>
      <p>{displayModel.coreConclusion || EMPTY_SECTION_TEXT}</p>
    </ExplanationSection>
  );
}

function TeachingVisualSection({ displayModel }: { displayModel: StructuredExplanationDisplayModel }) {
  const [isVisualPreviewOpen, setIsVisualPreviewOpen] = useState(false);
  const prefersReducedMotion = usePrefersReducedMotion();
  const imageAlt = `第 ${displayModel.questionNumber} 题板书教学图：${displayModel.examPoint}`;
  const previewActionAriaLabel = `打开第 ${displayModel.questionNumber} 题板书教学图大图`;

  return (
    <ExplanationSection eyebrow="图解" title="板书教学图" className="structuredExplanationVisual">
      {displayModel.visual.assetPublicPath ? (
        <figure>
          <div className="structuredExplanationVisualCanvas">
            <Image
              alt={imageAlt}
              loading="lazy"
              placeholder={(
                <div className="structuredExplanationVisualPlaceholder" aria-hidden="true">
                  <Skeleton.Image active={!prefersReducedMotion} />
                </div>
              )}
              preview={{
                mask: BOARD_PREVIEW_ACTION_LABEL,
                visible: isVisualPreviewOpen,
                onVisibleChange: setIsVisualPreviewOpen,
              }}
              src={displayModel.visual.assetPublicPath}
            />
            <Button
              className="structuredExplanationPreviewButton"
              icon={<ZoomInOutlined />}
              aria-label={previewActionAriaLabel}
              onClick={() => setIsVisualPreviewOpen(true)}
            >
              {BOARD_PREVIEW_ACTION_LABEL}
            </Button>
          </div>
          <figcaption>
            <span>{displayModel.visual.generated ? 'AI 绘制并经复核' : '课件图示并经复核'}</span>
            <div aria-label="板书覆盖概念">
              {displayModel.visual.conceptBindings.map((concept) => <Tag key={concept}>{concept}</Tag>)}
            </div>
          </figcaption>
        </figure>
      ) : (
        <Alert type="warning" showIcon message="板书教学图暂不可用" description="资源路径未通过安全校验。" />
      )}
    </ExplanationSection>
  );
}

function TermGlossarySection({ displayModel }: { displayModel: StructuredExplanationDisplayModel }) {
  return (
    <ExplanationSection eyebrow="概念卡" title="专业名词" className="structuredExplanationTerms">
      {displayModel.classification.professionalTerms.length > 0 && (
        <div className="structuredExplanationTermIndex" aria-label="本题专业名词">
          {displayModel.classification.professionalTerms.map((term) => <Tag key={term}>{term}</Tag>)}
        </div>
      )}
      <div className="structuredExplanationTermList" role="list">
        {displayModel.termGlossary.length > 0 ? displayModel.termGlossary.map((termEntry) => (
          <article className="structuredExplanationTerm" key={termEntry.term} role="listitem">
            <h4>{termEntry.term}</h4>
            <dl>
              <div><dt>定义</dt><dd>{termEntry.definition}</dd></div>
              <div><dt>机制</dt><dd>{termEntry.mechanism}</dd></div>
              <div><dt>边界</dt><dd>{termEntry.boundary}</dd></div>
              <div>
                <dt>关联</dt>
                <dd>{termEntry.relatedConcepts.length > 0 ? termEntry.relatedConcepts.join('、') : '无'}</dd>
              </div>
            </dl>
          </article>
        )) : <p>{EMPTY_SECTION_TEXT}</p>}
      </div>
    </ExplanationSection>
  );
}

function OptionAnalysisSection({ displayModel }: { displayModel: StructuredExplanationDisplayModel }) {
  return (
    <ExplanationSection eyebrow="选项对照" title="选项区别" className="structuredExplanationOptions">
      {displayModel.optionAnalysis.length > 0 ? (
        <ul>
          {displayModel.optionAnalysis.map((optionEntry) => (
            <li key={`${optionEntry.optionKey}-${optionEntry.reason}`} data-option-conclusion={optionEntry.conclusionTone}>
              <div>
                <strong>{optionEntry.optionKey} · {optionEntry.conclusionLabel}</strong>
                <Tag color={TAG_COLORS_BY_TONE[optionEntry.conclusionTone]}>{optionEntry.conclusionLabel}</Tag>
              </div>
              <p>{optionEntry.reason}</p>
            </li>
          ))}
        </ul>
      ) : <p>{EMPTY_SECTION_TEXT}</p>}
    </ExplanationSection>
  );
}

function ReasoningSection({ displayModel }: { displayModel: StructuredExplanationDisplayModel }) {
  return (
    <ExplanationSection eyebrow="推理链" title="逐步推理" className="structuredExplanationReasoning">
      {displayModel.reasoningSteps.length > 0 ? (
        <ol>
          {displayModel.reasoningSteps.map((reasoningStep, stepIndex) => (
            <li key={`${stepIndex}-${reasoningStep}`}>
              <span aria-hidden="true">{String(stepIndex + 1).padStart(2, '0')}</span>
              <p>{reasoningStep}</p>
            </li>
          ))}
        </ol>
      ) : <p>{EMPTY_SECTION_TEXT}</p>}
    </ExplanationSection>
  );
}

function KnowledgeListSection({
  eyebrow,
  title,
  items,
  className,
}: {
  eyebrow: string;
  title: string;
  items: string[];
  className: string;
}) {
  return (
    <ExplanationSection eyebrow={eyebrow} title={title} className={className}>
      {items.length > 0 ? (
        <ul className="structuredExplanationKnowledgeList">
          {items.map((item) => <li key={item}>{item}</li>)}
        </ul>
      ) : <p>{EMPTY_SECTION_TEXT}</p>}
    </ExplanationSection>
  );
}

function ReviewSection({ displayModel }: { displayModel: StructuredExplanationDisplayModel }) {
  return (
    <ExplanationSection eyebrow="复核记录" title="独立复核" className="structuredExplanationReview">
      <div className="structuredExplanationReviewStatus">
        <Tag color={TAG_COLORS_BY_TONE[displayModel.review.tone]} icon={<CheckCircleOutlined />}>
          {displayModel.review.label}
        </Tag>
        <strong>{displayModel.review.answerStatusLabel}</strong>
      </div>
      <p>{displayModel.review.detail}</p>
      <dl className="structuredExplanationDecision">
        <div><dt>原答案</dt><dd>{displayModel.answerDecision.sourceAnswer || '未记录'}</dd></div>
        <div><dt>审定答案</dt><dd>{displayModel.answerDecision.gradingAnswer ?? '不作为评分题'}</dd></div>
      </dl>
      <p className="structuredExplanationDecisionReason">判定依据：{displayModel.answerDecision.reason}</p>
    </ExplanationSection>
  );
}

function EvidenceSection({ displayModel }: { displayModel: StructuredExplanationDisplayModel }) {
  return (
    <ExplanationSection eyebrow="证据链" title="证据来源" className="structuredExplanationEvidence">
      {displayModel.evidence.length > 0 ? (
        <ol>
          {displayModel.evidence.map((evidenceEntry, evidenceIndex) => (
            <li key={`${evidenceEntry.title}-${evidenceEntry.locator}-${evidenceIndex}`}>
              <div className="structuredExplanationEvidenceHeader">
                <Tag>{evidenceEntry.sourceType}</Tag>
                {evidenceEntry.annotatedImagePublicPath && <Tag color="processing">含课件标注图</Tag>}
              </div>
              <strong>
                {evidenceEntry.sourceUrl ? (
                  <Typography.Link
                    href={evidenceEntry.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {evidenceEntry.title} <LinkOutlined aria-hidden="true" />
                  </Typography.Link>
                ) : evidenceEntry.title}
              </strong>
              <span>{evidenceEntry.locator}</span>
              <p>{evidenceEntry.supportedClaim}</p>
            </li>
          ))}
        </ol>
      ) : <p>{EMPTY_SECTION_TEXT}</p>}
    </ExplanationSection>
  );
}

function ExplanationSection({
  eyebrow,
  title,
  className,
  children,
}: {
  eyebrow: string;
  title: string;
  className: string;
  children: ReactNode;
}) {
  const sectionTitleId = useId();
  return (
    <section className={combineClassNames('structuredExplanationSection', className)} aria-labelledby={sectionTitleId}>
      <header>
        <span>{eyebrow}</span>
        <h3 id={sectionTitleId}>{title}</h3>
      </header>
      <div className="structuredExplanationSectionBody">{children}</div>
    </section>
  );
}

function combineClassNames(...classNames: Array<string | undefined>): string {
  return classNames.filter(Boolean).join(' ');
}
