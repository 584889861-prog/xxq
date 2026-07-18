import { LinkOutlined, ZoomInOutlined } from '@ant-design/icons';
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
const STRUCTURED_EXPLANATION_CARD_TITLE = '考点解析';
const BOARD_PREVIEW_ACTION_LABEL = '放大板书';
const STRUCTURED_EXPLANATION_TAB_KEYS = {
  overview: 'overview',
  terms: 'terms',
  reasoning: 'reasoning',
  evidence: 'evidence',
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
  if (!displayModel) {
    return null;
  }

  return (
    <MotionList className={combineClassNames('structuredExplanationMotion', className)} type="alpha">
      <article className="structuredExplanationArticle" aria-label={STRUCTURED_EXPLANATION_CARD_TITLE}>
        <ProCard
          className="structuredExplanationCard"
          bordered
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
                    <AdjudicationSection displayModel={displayModel} />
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
                key: STRUCTURED_EXPLANATION_TAB_KEYS.evidence,
                label: '依据与异议',
                children: (
                  <div className="structuredExplanationTabPanel">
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
    <ExplanationSection eyebrow="本题考点" title="一句话记住" className="structuredExplanationConclusion">
      <p>{displayModel.examPoint || EMPTY_SECTION_TEXT}</p>
    </ExplanationSection>
  );
}

function AdjudicationSection({ displayModel }: { displayModel: StructuredExplanationDisplayModel }) {
  const { answerDecision } = displayModel;
  const hasSelectionCaveat = Boolean(answerDecision.selectionCaveat);
  const isBestAnswerCaveat = answerDecision.status === 'confirmed' && hasSelectionCaveat;
  if (answerDecision.status === 'confirmed' && !hasSelectionCaveat) {
    return null;
  }

  const answerKeysInDispute = new Set([
    answerDecision.sourceAnswer,
    answerDecision.gradingAnswer,
  ].filter((answerKey): answerKey is string => Boolean(answerKey)));
  const relevantOptions = displayModel.optionAnalysis.filter((optionEntry) => (
    isBestAnswerCaveat
      ? optionEntry.optionKey === answerDecision.gradingAnswer || optionEntry.conclusionTone === 'warning'
      : answerDecision.status === 'ambiguous'
      ? optionEntry.conclusionTone === 'success' || optionEntry.conclusionTone === 'warning'
      : answerKeysInDispute.has(optionEntry.optionKey)
  ));
  const adjudicationTitle = isBestAnswerCaveat
    ? '选择边界'
    : answerDecision.status === 'ambiguous'
      ? '题目异议'
      : answerDecision.status === 'corrected'
        ? '答案修正'
        : '答案问题';
  const adjudicationEyebrow = isBestAnswerCaveat
    ? '答题提示'
    : answerDecision.status === 'ambiguous'
      ? '异议说明'
      : '修正记录';
  const answerStatusLabel = isBestAnswerCaveat
    ? '存在选择边界'
    : answerDecision.status === 'ambiguous'
      ? '题目存在歧义'
      : answerDecision.status === 'corrected'
        ? '题库答案已修正'
        : '题库答案有误';
  const scoringLabel = answerDecision.gradingAnswer
    ? answerDecision.status === 'corrected' || answerDecision.status === 'answer-error'
      ? '修正后正常计分'
      : '按通常语境计分'
    : '本题暂不计分';
  const reasonTitle = isBestAnswerCaveat
    ? '选择时看什么'
    : answerDecision.status === 'ambiguous'
      ? '歧义在哪里'
      : answerDecision.status === 'corrected'
        ? '修正原因'
        : '问题原因';
  const relevantOptionsTitle = isBestAnswerCaveat
    ? '容易混淆的选项'
    : answerDecision.status === 'ambiguous'
      ? '存在问题的选项'
      : '修正涉及的选项';
  const shouldShowAnswerCorrection = answerDecision.status === 'corrected'
    || answerDecision.status === 'answer-error';
  const adjudicationTone: StructuredExplanationTone = answerDecision.status === 'answer-error'
    ? 'error'
    : 'warning';

  return (
    <ExplanationSection
      eyebrow={adjudicationEyebrow}
      title={adjudicationTitle}
      className="structuredExplanationAdjudication"
    >
      <div className="structuredExplanationAdjudicationStatus">
        <Tag color={TAG_COLORS_BY_TONE[adjudicationTone]}>{answerStatusLabel}</Tag>
        <strong>{scoringLabel}</strong>
      </div>
      {shouldShowAnswerCorrection && (
        <dl className="structuredExplanationDecision structuredExplanationAdjudicationDecision">
          <div><dt>题库原答案</dt><dd>{answerDecision.sourceAnswer || '未记录'}</dd></div>
          <div><dt>当前答案</dt><dd>{answerDecision.gradingAnswer ?? '暂不计分'}</dd></div>
        </dl>
      )}
      <div className="structuredExplanationAdjudicationReason">
        <strong>{reasonTitle}</strong>
        <p>{isBestAnswerCaveat ? answerDecision.selectionCaveat : answerDecision.reason || EMPTY_SECTION_TEXT}</p>
        {!isBestAnswerCaveat && hasSelectionCaveat && (
          <p>通常语境：{answerDecision.selectionCaveat}</p>
        )}
      </div>
      {relevantOptions.length > 0 && (
        <div className="structuredExplanationDisputedOptions">
          <strong>{relevantOptionsTitle}</strong>
          <ul>
            {relevantOptions.map((optionEntry) => (
              <li key={`${optionEntry.optionKey}-${optionEntry.reason}`}>
                <Tag color={TAG_COLORS_BY_TONE[optionEntry.conclusionTone]}>{optionEntry.optionKey}</Tag>
                <div>
                  <strong>{optionEntry.conclusionLabel}</strong>
                  <p>{optionEntry.reason}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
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
            <span>图中重点</span>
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

function EvidenceSection({ displayModel }: { displayModel: StructuredExplanationDisplayModel }) {
  return (
    <ExplanationSection eyebrow="资料来源" title="参考依据" className="structuredExplanationEvidence">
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
