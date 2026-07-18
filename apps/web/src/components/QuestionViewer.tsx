
import { Button, Checkbox, Collapse, Descriptions, Image, Input, Radio, Tag } from 'antd';
import { useEffect, useMemo, useRef, useState, type MouseEvent, type ReactElement, type ReactNode, type Ref, type WheelEvent } from 'react';
import type { QuestionImage, StudyQuestion } from '../api/client';
import { OPTION_IMAGE_FIELD_PREFIX } from '../appConstants';
import { MotionList } from '../motion';
import type { MemorizeDisplayMode } from '../types';
import { StructuredExplanationCard } from './StructuredExplanationCard';
import {
  createAnswerOptionReview,
  createQuestionAnswerKeyPointItems,
  createReferenceAnswerOptionSummaries,
  formatOptionSummary,
  getOptionsByKeys,
  parseOptionKeysFromAnswer,
  parseSelectedOptionKeys,
  resolveQuestionReferenceAnswer,
  type AnswerOptionReview,
} from '../utils/questionHelpers';

const QUESTION_META_COLUMN = {
  xs: 1,
  sm: 2,
  md: 4,
} as const;
const QUESTION_ANSWER_COLLAPSE_KEYS = ['answer', 'explanation'];
const CONNECTION_SOURCE_KEY_PATTERN = /^[A-Z]+$/u;
const CONNECTION_TARGET_KEY_PATTERN = /^\d+$/u;
const FALLBACK_EXPLANATION_TITLE = '复盘要点';
const FALLBACK_EXPLANATION_DESCRIPTION = '题库暂未提供人工文字解析，先给出本次作答的简要核对提示。';
const IMAGE_REFERENCE_EXPLANATION_DESCRIPTION = '本题包含图片参考，需要结合图片中的配置、拓扑或题干条件一起核对。';
const EMPTY_SELECTED_ANSWER_LABEL = '未作答';
const EMPTY_INLINE_IMAGE_PREVIEW_SRC = '';
const QUESTION_IMAGE_PREVIEW_ROOT_CLASS_NAME = 'questionImagePreview';
const QUESTION_IMAGE_PREVIEW_WHEEL_BOUNDARY_CLASS_NAME = 'questionImagePreviewWheelBoundary';
const QUESTION_STEM_TRAILING_METADATA_MAX_STRIP_PASSES = 16;
const QUESTION_STEM_TRAILING_METADATA_BOUNDARY_PATTERN = String.raw`(?<prefix>^|[\s\u00a0·,，、;；|/／:：?？!！])`;
const QUESTION_STEM_TRAILING_METADATA_CLOSING_TAG_PATTERN = String.raw`(?<trailingTags>(?:\s*</(?:span|em|strong|b|small|p|div|section)>\s*)*)`;
const QUESTION_STEM_TRAILING_SEPARATOR_PATTERN = new RegExp(
  String.raw`[\s\u00a0·,，、;；|/／-]+${QUESTION_STEM_TRAILING_METADATA_CLOSING_TAG_PATTERN}$`,
  'u'
);
const EXPLANATION_SECTION_TITLE_PATTERN = /^(考点|选项区别|为什么这样选|记忆方法|易错点)：\s*(.*)$/u;
const EXPLANATION_LINE_LEAD_PATTERN = /^([^：]{1,14})：(.*)$/u;

export function QuestionViewer({
  question,
  selectedAnswers,
  answered,
  displayMode = 'questionFirst',
  revealAnswer,
  revealExplanation,
  revealOptions = true,
  showMeta = true,
  showTags = true,
  showAnswerPanel,
  answerPanelDefaultActiveKeys,
  emptyExplanationAction,
  explanationLabel,
  answerPresentation = 'referencePanel',
  structuredExplanationPlacement = 'answer-panel',
  explanationFocusTargetRef,
  onSelectedAnswersChange
}: {
  question: StudyQuestion;
  selectedAnswers: string[];
  answered: boolean;
  displayMode?: MemorizeDisplayMode;
  revealAnswer?: boolean;
  revealExplanation?: boolean;
  revealOptions?: boolean;
  showMeta?: boolean;
  showTags?: boolean;
  showAnswerPanel?: boolean;
  answerPanelDefaultActiveKeys?: string[];
  emptyExplanationAction?: ReactNode;
  explanationLabel?: string;
  answerPresentation?: 'referencePanel' | 'optionHighlight';
  structuredExplanationPlacement?: 'side' | 'answer-panel';
  explanationFocusTargetRef?: Ref<HTMLDivElement>;
  onSelectedAnswersChange: (answers: string[]) => void;
}) {
  const shouldShowQuestionContent = displayMode !== 'answerFirst' || revealAnswer;
  const shouldShowAnswerContent = revealAnswer ?? answered;
  const shouldShowExplanationContent = revealExplanation ?? answered;
  const answerOptionReview = answerPresentation === 'optionHighlight' && shouldShowAnswerContent
    ? createAnswerOptionReview(question)
    : null;
  const referenceAnswer = resolveQuestionReferenceAnswer(question);
  const referenceAnswerOptionSummaries = createReferenceAnswerOptionSummaries(question);
  const questionStemHtml = stripQuestionStemTrailingMetadata(question.questionHtml || question.question, question);
  const visibleQuestionTags = showTags ? createVisibleQuestionTags(question) : [];
  const shouldShowAnswerBox = (showAnswerPanel ?? answered) && (
    shouldShowAnswerContent
    || shouldShowExplanationContent
    || displayMode === 'answerMasked'
    || displayMode === 'explanationMasked'
  );
  const explanationFocusTarget = resolveQuestionExplanationFocusTarget({
    hasStructuredExplanation: Boolean(question.structuredExplanation),
    shouldShowAnswerBox,
    shouldShowExplanationContent,
    structuredExplanationPlacement,
  });
  const shouldShowSideStructuredExplanation = explanationFocusTarget === 'structured';
  const shouldShowSideFallbackExplanation = explanationFocusTarget === 'fallback';
  const shouldFocusAnswerPanelExplanation = structuredExplanationPlacement === 'answer-panel'
    && shouldShowAnswerBox
    && shouldShowExplanationContent;
  const questionMetaItems = [
    { key: 'number', label: '题号', children: <Tag color="default">#{question.questionNumber}</Tag> },
    { key: 'type', label: '题型', children: <Tag color="processing">{question.type}</Tag> },
    { key: 'chapter', label: '章节', children: <Tag>{question.chapter}</Tag> },
    { key: 'difficulty', label: '难度', children: <Tag color="warning">{question.difficulty || '未标注'}</Tag> },
  ];

  return (
    <article className={shouldShowAnswerBox && shouldShowExplanationContent ? 'questionPanel hasAnswerReview' : 'questionPanel'}>
      <div className={shouldShowSideStructuredExplanation ? 'questionLearningLayout hasStructuredExplanation' : 'questionLearningLayout'}>
        <div className="questionInteractionColumn">
          {showMeta && <Descriptions className="questionMeta" size="small" column={QUESTION_META_COLUMN} items={questionMetaItems} />}
          {shouldShowQuestionContent ? (
            <HtmlContentWithImages
              className="questionText"
              html={questionStemHtml}
              images={question.images.filter((image) => image.field === 'questionHtml')}
            />
          ) : (
            <div className="reversePrompt">
              <span>参考答案</span>
              <strong>{referenceAnswer || EMPTY_SELECTED_ANSWER_LABEL}</strong>
              <ReferenceAnswerOptionList summaries={referenceAnswerOptionSummaries} />
            </div>
          )}
          {revealOptions ? (
            <AnswerControl
              question={question}
              selectedAnswers={selectedAnswers}
              disabled={answered}
              answerOptionReview={answerOptionReview}
              onChange={onSelectedAnswersChange}
            />
          ) : (
            <div className="maskedBlock">选项已遮挡</div>
          )}
          {visibleQuestionTags.length > 0 && (
            <div className="tagLine">
              {visibleQuestionTags.map((tag) => <em key={tag}>{tag}</em>)}
            </div>
          )}
          {shouldShowAnswerBox && (
            <QuestionAnswerPanel
              question={question}
              selectedAnswers={selectedAnswers}
              showAnswer={shouldShowAnswerContent}
              showExplanation={shouldShowExplanationContent}
              defaultActiveKeys={answerPanelDefaultActiveKeys}
              emptyExplanationAction={emptyExplanationAction}
              explanationLabel={explanationLabel}
              hideAnswerSection={Boolean(answerOptionReview)}
              hideExplanationSection={shouldShowSideStructuredExplanation}
              explanationFocusTargetRef={
                shouldFocusAnswerPanelExplanation || shouldShowSideFallbackExplanation
                  ? explanationFocusTargetRef
                  : undefined
              }
            />
          )}
        </div>
        {shouldShowSideStructuredExplanation && (
          <div
            className="structuredExplanationFocusTarget"
            ref={explanationFocusTargetRef}
            role="region"
            tabIndex={-1}
            aria-label="正式解析区域"
          >
            <StructuredExplanationCard
              explanation={question.structuredExplanation}
              isRevealed={shouldShowExplanationContent}
            />
          </div>
        )}
      </div>
    </article>
  );
}

export function resolveQuestionExplanationFocusTarget({
  hasStructuredExplanation,
  shouldShowAnswerBox,
  shouldShowExplanationContent,
  structuredExplanationPlacement,
}: {
  hasStructuredExplanation: boolean;
  shouldShowAnswerBox: boolean;
  shouldShowExplanationContent: boolean;
  structuredExplanationPlacement: 'side' | 'answer-panel';
}): 'structured' | 'fallback' | null {
  if (
    structuredExplanationPlacement !== 'side'
    || !shouldShowAnswerBox
    || !shouldShowExplanationContent
  ) {
    return null;
  }

  return hasStructuredExplanation ? 'structured' : 'fallback';
}

export function stripQuestionStemTrailingMetadata(
  rawHtml: string,
  question: Pick<StudyQuestion, 'chapter' | 'difficulty' | 'knowledgePoint' | 'source' | 'tags' | 'type'>,
): string {
  let cleanedHtml = rawHtml.trim();
  if (!cleanedHtml) {
    return cleanedHtml;
  }

  const metadataValues = createQuestionStemTrailingMetadataValues(question);
  for (let stripPassIndex = 0; stripPassIndex < QUESTION_STEM_TRAILING_METADATA_MAX_STRIP_PASSES; stripPassIndex += 1) {
    const nextHtml = stripQuestionStemTrailingMetadataOnce(cleanedHtml, metadataValues);
    if (nextHtml === cleanedHtml) {
      return cleanedHtml;
    }
    cleanedHtml = nextHtml;
  }

  return cleanedHtml;
}

function stripQuestionStemTrailingMetadataOnce(html: string, metadataValues: string[]): string {
  for (const metadataValue of metadataValues) {
    const metadataPattern = new RegExp(
      `${QUESTION_STEM_TRAILING_METADATA_BOUNDARY_PATTERN}${escapeRegExp(metadataValue)}${QUESTION_STEM_TRAILING_METADATA_CLOSING_TAG_PATTERN}$`,
      'u'
    );
    const strippedHtml = html.replace(metadataPattern, (...replaceArguments: unknown[]) => {
      const groups = replaceArguments[replaceArguments.length - 1] as { prefix?: string; trailingTags?: string } | undefined;
      return `${groups?.prefix ?? ''}${groups?.trailingTags ?? ''}`;
    });
    if (strippedHtml !== html) {
      return stripQuestionStemTrailingSeparator(strippedHtml.trim());
    }
  }

  return html;
}

function stripQuestionStemTrailingSeparator(html: string): string {
  return html.replace(QUESTION_STEM_TRAILING_SEPARATOR_PATTERN, (...replaceArguments: unknown[]) => {
    const groups = replaceArguments[replaceArguments.length - 1] as { trailingTags?: string } | undefined;
    return groups?.trailingTags ?? '';
  }).trim();
}

function createQuestionStemTrailingMetadataValues(
  question: Pick<StudyQuestion, 'chapter' | 'difficulty' | 'knowledgePoint' | 'source' | 'tags' | 'type'>,
): string[] {
  return Array.from(new Set([
    question.type,
    question.knowledgePoint,
    question.difficulty,
    question.source,
    question.chapter,
    ...question.tags,
  ]
    .map((metadataValue) => metadataValue.trim())
    .filter(Boolean)))
    .sort((leftValue, rightValue) => rightValue.length - leftValue.length);
}

function createVisibleQuestionTags(question: StudyQuestion): string[] {
  return Array.from(new Set(question.tags.map((tag) => tag.trim()).filter(Boolean)));
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}

export function QuestionAnswerPanel({
  question,
  selectedAnswers = [],
  showAnswer,
  showExplanation,
  defaultActiveKeys = QUESTION_ANSWER_COLLAPSE_KEYS,
  emptyExplanationAction,
  explanationLabel = '答案解析',
  hideAnswerSection = false,
  hideExplanationSection = false,
  explanationFocusTargetRef,
}: {
  question: StudyQuestion;
  selectedAnswers?: string[];
  showAnswer: boolean;
  showExplanation: boolean;
  defaultActiveKeys?: string[];
  emptyExplanationAction?: ReactNode;
  explanationLabel?: string;
  hideAnswerSection?: boolean;
  hideExplanationSection?: boolean;
  explanationFocusTargetRef?: Ref<HTMLDivElement>;
}) {
  const explanationText = question.explanation?.trim() ?? '';
  const explanationHtml = question.explanationHtml?.trim() ?? '';
  const explanationImages = question.images.filter((image) => image.field === 'explanationHtml');
  const hasTextExplanationContent = Boolean(explanationText) || hasDisplayableHtml(explanationHtml);
  const hasImageOnlyExplanationContent = !hasTextExplanationContent && explanationImages.length > 0;
  const hasStructuredExplanation = Boolean(question.structuredExplanation);
  const referenceAnswer = resolveQuestionReferenceAnswer(question);
  const answerKeyPointItems = createQuestionAnswerKeyPointItems(question);
  const answerContent = showAnswer
    ? (
        <div className="answerReferenceBlock">
          <span>参考答案</span>
          <strong>{referenceAnswer || EMPTY_SELECTED_ANSWER_LABEL}</strong>
        </div>
      )
    : <div className="maskedBlock">答案已遮挡</div>;
  const revealedExplanationContent = (
    <>
      {hasStructuredExplanation ? (
        <StructuredExplanationCard explanation={question.structuredExplanation} isRevealed={showExplanation} />
      ) : hasTextExplanationContent ? (
        <div className="answerExplanationContent">
          <HtmlContentWithImages html={explanationHtml} images={explanationImages} />
          {explanationText && <StructuredExplanationText text={explanationText} />}
          <AnswerKeyPointList items={answerKeyPointItems} />
        </div>
      ) : (
        <FallbackExplanation
          question={question}
          selectedAnswers={selectedAnswers}
          hasImageReference={hasImageOnlyExplanationContent}
          emptyExplanationAction={emptyExplanationAction}
          explanationHtml={explanationHtml}
          explanationImages={explanationImages}
        />
      )}
    </>
  );
  const explanationContent = showExplanation
    ? explanationFocusTargetRef ? (
        <div
          className={hasStructuredExplanation
            ? 'structuredExplanationFocusTarget'
            : 'structuredExplanationFocusTarget fallbackExplanationFocusTarget'}
          ref={explanationFocusTargetRef}
          role="region"
          tabIndex={-1}
          aria-label={hasStructuredExplanation ? '正式解析区域' : '题库解析区域'}
        >
          {revealedExplanationContent}
        </div>
      ) : revealedExplanationContent
    : <div className="maskedBlock">解析已遮挡</div>;

  if (hasStructuredExplanation && showExplanation && !hideExplanationSection) {
    return (
      <section className="structuredAnswerReview" aria-label="答案与解析">
        {!hideAnswerSection && <div className="structuredAnswerSummary">{answerContent}</div>}
        <div
          className="structuredExplanationFocusTarget"
          ref={explanationFocusTargetRef}
          role="region"
          tabIndex={-1}
          aria-label="正式解析区域"
        >
          <StructuredExplanationCard explanation={question.structuredExplanation} isRevealed />
        </div>
      </section>
    );
  }

  const answerPanelItems = [
    hideAnswerSection ? null : { key: 'answer', label: '参考答案', children: answerContent },
    hideExplanationSection ? null : { key: 'explanation', label: explanationLabel, children: explanationContent },
  ].filter((item): item is NonNullable<typeof item> => Boolean(item));

  if (answerPanelItems.length === 0) {
    return null;
  }

  return (
    <Collapse
      className="answerBox"
      bordered={false}
      defaultActiveKey={defaultActiveKeys}
      items={answerPanelItems}
    />
  );
}

function StructuredExplanationText({ text }: { text: string }) {
  const sections = createStructuredExplanationSections(text);

  if (sections.length === 0) {
    return <p className="answerExplanationTextPlain">{text}</p>;
  }

  return (
    <div className="answerExplanationText">
      {sections.map((section) => (
        <section className="answerExplanationSection" key={section.title}>
          <strong className="answerExplanationSectionTitle">{section.title}</strong>
          <ul className="answerExplanationLines">
            {section.lines.map((line, index) => (
              <li className="answerExplanationLine" key={`${section.title}-${index}`}>
                {renderExplanationLine(line)}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function createStructuredExplanationSections(text: string): Array<{ title: string; lines: string[] }> {
  const sections: Array<{ title: string; lines: string[] }> = [];
  let currentSection: { title: string; lines: string[] } | undefined;

  for (const rawLine of text.split(/\r?\n/u)) {
    const line = rawLine.trim();
    if (!line) {
      continue;
    }

    const titleMatch = line.match(EXPLANATION_SECTION_TITLE_PATTERN);
    if (titleMatch) {
      const sectionTitle = titleMatch[1];
      if (!sectionTitle) {
        return [];
      }

      const nextSection: { title: string; lines: string[] } = {
        title: sectionTitle,
        lines: [],
      };
      currentSection = nextSection;
      sections.push(nextSection);
      const inlineContent = (titleMatch[2] ?? '').trim();
      if (inlineContent) {
        nextSection.lines.push(cleanExplanationLine(inlineContent));
      }
      continue;
    }

    if (!currentSection) {
      return [];
    }

    currentSection.lines.push(cleanExplanationLine(line));
  }

  return sections.filter((section) => section.lines.length > 0);
}

function cleanExplanationLine(line: string): string {
  return line.replace(/^[-•]\s*/u, '').trim();
}

function renderExplanationLine(line: string): ReactNode {
  const leadMatch = line.match(EXPLANATION_LINE_LEAD_PATTERN);
  if (!leadMatch) {
    return line;
  }

  return (
    <>
      <b>{leadMatch[1]}</b>
      <span>：{leadMatch[2]}</span>
    </>
  );
}

function AnswerKeyPointList({ items }: { items: string[] }) {
  if (items.length === 0) {
    return null;
  }

  return (
    <div className="answerKeyPoints">
      <strong>复盘要点</strong>
      <ul>
        {items.map((item) => <li key={item}>{item}</li>)}
      </ul>
    </div>
  );
}

function ReferenceAnswerOptionList({ summaries }: { summaries: ReturnType<typeof createReferenceAnswerOptionSummaries> }) {
  if (summaries.length === 0) {
    return null;
  }

  return (
    <ul className="answerReferenceOptions">
      {summaries.map((summary) => (
        <li key={summary.key}>{summary.label}</li>
      ))}
    </ul>
  );
}

function FallbackExplanation({
  question,
  selectedAnswers,
  hasImageReference,
  emptyExplanationAction,
  explanationHtml,
  explanationImages,
}: {
  question: StudyQuestion;
  selectedAnswers: string[];
  hasImageReference: boolean;
  emptyExplanationAction?: ReactNode;
  explanationHtml: string;
  explanationImages: QuestionImage[];
}) {
  const referenceAnswer = resolveQuestionReferenceAnswer(question);
  const referenceOptionKeys = parseOptionKeysFromAnswer(question, referenceAnswer);
  const selectedOptionKeys = parseSelectedOptionKeys(question, selectedAnswers);
  const referenceOptionKeySet = new Set(referenceOptionKeys);
  const selectedOptionKeySet = new Set(selectedOptionKeys);
  const missedReferenceKeys = referenceOptionKeys.filter((optionKey) => !selectedOptionKeySet.has(optionKey));
  const extraSelectedKeys = selectedOptionKeys.filter((optionKey) => !referenceOptionKeySet.has(optionKey));
  const selectedAnswerText = selectedAnswers.length > 0 ? selectedAnswers.join('、') : EMPTY_SELECTED_ANSWER_LABEL;
  const hasComparableOptions = referenceOptionKeys.length > 0 || selectedOptionKeys.length > 0;
  const comparisonText = createFallbackComparisonText(missedReferenceKeys, extraSelectedKeys, hasComparableOptions);
  const shouldRenderOptionComparisonBlocks = hasComparableOptions;

  return (
    <div className="answerEmptyState">
      <strong>{FALLBACK_EXPLANATION_TITLE}</strong>
      <span>{FALLBACK_EXPLANATION_DESCRIPTION}</span>
      <div className="answerReviewSummary">
        {hasComparableOptions && (
          <span><b>参考答案</b>{referenceAnswer || EMPTY_SELECTED_ANSWER_LABEL}</span>
        )}
        <span><b>{hasComparableOptions ? '本次选择' : '本次作答'}</b>{selectedAnswerText}</span>
        <span><b>对比结果</b>{comparisonText}</span>
      </div>
      {shouldRenderOptionComparisonBlocks && (
        <div className="answerReviewGrid">
          <OptionSummaryBlock title="正确项" options={getOptionsByKeys(question, referenceOptionKeys)} fallback={referenceAnswer || EMPTY_SELECTED_ANSWER_LABEL} />
          {extraSelectedKeys.length > 0 && (
            <OptionSummaryBlock title="本次误选" options={getOptionsByKeys(question, extraSelectedKeys)} />
          )}
          {missedReferenceKeys.length > 0 && (
            <OptionSummaryBlock title="本次漏选" options={getOptionsByKeys(question, missedReferenceKeys)} />
          )}
        </div>
      )}
      {emptyExplanationAction && (
        <div className="answerAiHint">
          {emptyExplanationAction}
          <span>需要更细的推理时，可生成 AI 补充讲解；生成中会在助手面板显示等待状态。</span>
        </div>
      )}
      {hasImageReference && (
        <>
          <span>{IMAGE_REFERENCE_EXPLANATION_DESCRIPTION}</span>
          <div className="answerImageReference">
            <span>原题图片参考</span>
            <HtmlContentWithImages html={explanationHtml} images={explanationImages} />
          </div>
        </>
      )}
    </div>
  );
}

function OptionSummaryBlock({
  title,
  options,
  fallback,
}: {
  title: string;
  options: StudyQuestion['options'];
  fallback?: string;
}) {
  if (options.length === 0 && !fallback) {
    return null;
  }

  return (
    <div className="answerReviewBlock">
      <span>{title}</span>
      {options.length > 0 ? (
        <ul>
          {options.map((option) => (
            <li key={option.key}>{formatOptionSummary(option)}</li>
          ))}
        </ul>
      ) : (
        <p>{fallback}</p>
      )}
    </div>
  );
}

function HtmlContentWithImages({ className, html, images }: { className?: string; html: string; images: QuestionImage[] }) {
  const [previewImageSrc, setPreviewImageSrc] = useState(EMPTY_INLINE_IMAGE_PREVIEW_SRC);
  const missingImages = images.filter((image) => !htmlContainsImage(html, image));

  function openInlineImagePreview(event: MouseEvent<HTMLDivElement>) {
    const target = event.target;
    if (!(target instanceof HTMLImageElement)) {
      return;
    }

    const imageSrc = target.currentSrc || target.src;
    if (imageSrc) {
      setPreviewImageSrc(imageSrc);
    }
  }

  return (
    <div className={className} onClick={openInlineImagePreview}>
      {html && <div dangerouslySetInnerHTML={{ __html: html }} />}
      <ImageGallery images={missingImages} />
      {previewImageSrc && (
        <Image
          className="inlineImagePreviewController"
          wrapperClassName="inlineImagePreviewController"
          src={previewImageSrc}
          preview={{
            visible: Boolean(previewImageSrc),
            src: previewImageSrc,
            rootClassName: QUESTION_IMAGE_PREVIEW_ROOT_CLASS_NAME,
            imageRender: renderQuestionImagePreviewNode,
            onVisibleChange: (visible) => {
              if (!visible) {
                setPreviewImageSrc(EMPTY_INLINE_IMAGE_PREVIEW_SRC);
              }
            },
          }}
        />
      )}
    </div>
  );
}

function ImageGallery({ images }: { images: QuestionImage[] }) {
  if (images.length === 0) {
    return null;
  }

  return (
    <Image.PreviewGroup
      preview={{
        rootClassName: QUESTION_IMAGE_PREVIEW_ROOT_CLASS_NAME,
        imageRender: renderQuestionImagePreviewNode,
      }}
    >
      <div className="imageGallery">
        <span className="imageGalleryHint">点击图片放大查看</span>
        {images.map((image) => (
          <Image key={`${image.field}:${image.relativePath}`} src={image.publicPath} alt="题目图片" />
        ))}
      </div>
    </Image.PreviewGroup>
  );
}

function renderQuestionImagePreviewNode(originalNode: ReactElement): ReactElement {
  return (
    <div className={QUESTION_IMAGE_PREVIEW_WHEEL_BOUNDARY_CLASS_NAME} onWheel={stopQuestionImagePreviewWheel}>
      {originalNode}
    </div>
  );
}

function stopQuestionImagePreviewWheel(event: WheelEvent<HTMLDivElement>) {
  event.preventDefault();
  event.stopPropagation();
}

function htmlContainsImage(html: string, image: QuestionImage): boolean {
  return html.includes(image.publicPath) || html.includes(image.url) || html.includes(image.relativePath);
}

function hasDisplayableHtml(html: string): boolean {
  return html
    .replace(/<script[\s\S]*?<\/script>/giu, '')
    .replace(/<style[\s\S]*?<\/style>/giu, '')
    .replace(/<[^>]+>/gu, '')
    .replace(/&nbsp;/giu, ' ')
    .trim()
    .length > 0;
}

function createFallbackComparisonText(missedReferenceKeys: string[], extraSelectedKeys: string[], hasComparableOptions: boolean): string {
  if (!hasComparableOptions) {
    return '对照上方参考答案检查术语、大小写和符号。';
  }
  if (missedReferenceKeys.length === 0 && extraSelectedKeys.length === 0) {
    return '本次选择与参考答案一致。';
  }

  const comparisonParts = [];
  if (extraSelectedKeys.length > 0) {
    comparisonParts.push(`误选 ${extraSelectedKeys.join('、')}`);
  }
  if (missedReferenceKeys.length > 0) {
    comparisonParts.push(`漏选 ${missedReferenceKeys.join('、')}`);
  }
  return comparisonParts.join('；');
}

function AnswerControl({
  question,
  selectedAnswers,
  disabled,
  answerOptionReview,
  onChange
}: {
  question: StudyQuestion;
  selectedAnswers: string[];
  disabled: boolean;
  answerOptionReview?: AnswerOptionReview | null;
  onChange: (answers: string[]) => void;
}) {
  if (question.type === '填空') {
    return (
      <Input
        className="answerInput"
        disabled={disabled}
        value={selectedAnswers[0] ?? ''}
        onChange={(event) => onChange([event.target.value])}
      />
    );
  }

  if (question.type === '连线') {
    return <ConnectionAnswerControl question={question} selectedAnswers={selectedAnswers} disabled={disabled} onChange={onChange} />;
  }

  if (question.type === '拖拽') {
    return (
      <Input.TextArea
        className="answerInput mapInput"
        disabled={disabled}
        value={selectedAnswers.join('，')}
        onChange={(event) => onChange(event.target.value.split(/[，,、\s]+/u).filter(Boolean))}
      />
    );
  }

  const isMultiple = question.type === '多选';
  if (isMultiple) {
    return (
      <Checkbox.Group
        className="answerChoiceGroup"
        disabled={disabled}
        value={selectedAnswers}
        onChange={(values) => onChange(values.map(String))}
      >
        <MotionList className="optionList">
          {question.options.map((option) => {
            const checked = selectedAnswers.includes(option.key);
            return (
              <Checkbox
                key={option.key}
                className={getAnswerOptionClassName(checked, option.key, answerOptionReview)}
                value={option.key}
              >
                <span>
                  {option.key ? `${option.key}. ` : ''}{option.text}
                </span>
                <ImageGallery images={getOptionImages(question, option)} />
              </Checkbox>
            );
          })}
        </MotionList>
      </Checkbox.Group>
    );
  }

  const selectedRadioValue = selectedAnswers[0] ?? '';
  return (
    <Radio.Group
      className="answerChoiceGroup"
      disabled={disabled}
      value={selectedRadioValue}
      onChange={(event) => onChange([String(event.target.value)])}
    >
      <MotionList className="optionList">
        {question.options.map((option) => {
          const optionValue = question.type === '判断' ? option.text : option.key;
          const checked = selectedRadioValue === optionValue;
          return (
            <Radio
              key={option.key}
              className={getAnswerOptionClassName(checked, option.key, answerOptionReview)}
              value={optionValue}
            >
              <span>
                {option.key && question.type !== '判断' ? `${option.key}. ` : ''}{option.text}
              </span>
              <ImageGallery images={getOptionImages(question, option)} />
            </Radio>
          );
        })}
      </MotionList>
    </Radio.Group>
  );
}

function getAnswerOptionClassName(
  checked: boolean,
  optionKey: string,
  answerOptionReview: AnswerOptionReview | null | undefined,
): string {
  const normalizedOptionKey = optionKey.trim().toUpperCase();
  const reviewClassName = answerOptionReview?.correctOptionKeys.includes(normalizedOptionKey)
    ? 'answerOptionCorrect'
    : answerOptionReview?.wrongOptionKeys.includes(normalizedOptionKey)
      ? 'answerOptionWrong'
      : '';

  return [
    checked ? 'selected' : '',
    reviewClassName,
  ].filter(Boolean).join(' ');
}

function ConnectionAnswerControl({
  question,
  selectedAnswers,
  disabled,
  onChange,
}: {
  question: StudyQuestion;
  selectedAnswers: string[];
  disabled: boolean;
  onChange: (answers: string[]) => void;
}) {
  const sourceItems = useMemo(
    () => question.options.filter((option) => CONNECTION_SOURCE_KEY_PATTERN.test(option.key)),
    [question.options]
  );
  const targetItems = useMemo(
    () => question.options.filter((option) => CONNECTION_TARGET_KEY_PATTERN.test(option.key)),
    [question.options]
  );
  const selectedPairMap = useMemo(() => createSelectedPairMap(selectedAnswers), [selectedAnswers]);
  const firstUnpairedSource = sourceItems.find((item) => !selectedPairMap.has(item.key))?.key ?? sourceItems[0]?.key ?? '';
  const [activeSourceKey, setActiveSourceKey] = useState(firstUnpairedSource);
  const boardRef = useRef<HTMLDivElement | null>(null);
  const sourceElementMapRef = useRef(new Map<string, HTMLElement>());
  const targetElementMapRef = useRef(new Map<string, HTMLElement>());
  const [connectionLines, setConnectionLines] = useState<ConnectionLine[]>([]);

  useEffect(() => {
    if (!sourceItems.some((item) => item.key === activeSourceKey)) {
      setActiveSourceKey(firstUnpairedSource);
    }
  }, [activeSourceKey, firstUnpairedSource, sourceItems]);

  useEffect(() => {
    const boardElement = boardRef.current;
    if (!boardElement) {
      return;
    }

    const updateConnectionLines = () => {
      setConnectionLines(createConnectionLines(boardElement, sourceElementMapRef.current, targetElementMapRef.current, selectedPairMap));
    };
    updateConnectionLines();

    const resizeObserver = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(updateConnectionLines);
    resizeObserver?.observe(boardElement);
    for (const sourceElement of sourceElementMapRef.current.values()) {
      resizeObserver?.observe(sourceElement);
    }
    for (const targetElement of targetElementMapRef.current.values()) {
      resizeObserver?.observe(targetElement);
    }

    return () => resizeObserver?.disconnect();
  }, [selectedPairMap, sourceItems, targetItems]);

  if (sourceItems.length === 0 || targetItems.length === 0) {
    return (
      <Input.TextArea
        className="answerInput mapInput"
        disabled={disabled}
        value={selectedAnswers.join('，')}
        onChange={(event) => onChange(event.target.value.split(/[，,、\s]+/u).filter(Boolean))}
      />
    );
  }

  function connectTarget(targetKey: string) {
    if (disabled || !activeSourceKey) {
      return;
    }

    const nextPairMap = new Map(selectedPairMap);
    for (const [sourceKey, pairedTargetKey] of nextPairMap.entries()) {
      if (pairedTargetKey === targetKey && sourceKey !== activeSourceKey) {
        nextPairMap.delete(sourceKey);
      }
    }
    nextPairMap.set(activeSourceKey, targetKey);
    onChange(sourceItems
      .filter((sourceItem) => nextPairMap.has(sourceItem.key))
      .map((sourceItem) => `${sourceItem.key}-${nextPairMap.get(sourceItem.key)}`));

    const nextSource = sourceItems.find((sourceItem) => sourceItem.key !== activeSourceKey && !nextPairMap.has(sourceItem.key));
    if (nextSource) {
      setActiveSourceKey(nextSource.key);
    }
  }

  return (
    <div className="connectionAnswerBoard" ref={boardRef}>
      <svg className="connectionAnswerLines" aria-hidden="true">
        {connectionLines.map((line) => (
          <line
            key={`${line.sourceKey}-${line.targetKey}`}
            x1={line.x1}
            y1={line.y1}
            x2={line.x2}
            y2={line.y2}
          />
        ))}
      </svg>
      <MotionList className="connectionColumn connectionSourceColumn">
        {sourceItems.map((sourceItem) => {
          const pairedTargetKey = selectedPairMap.get(sourceItem.key);
          return (
            <Button
              key={sourceItem.key}
              ref={(element) => updateElementRef(sourceElementMapRef.current, sourceItem.key, element)}
              htmlType="button"
              className={getConnectionItemClassName('connectionSourceItem', activeSourceKey === sourceItem.key, Boolean(pairedTargetKey))}
              disabled={disabled}
              onClick={() => setActiveSourceKey(sourceItem.key)}
            >
              <span>{sourceItem.key}</span>
              <strong>{sourceItem.text}</strong>
            </Button>
          );
        })}
      </MotionList>
      <MotionList className="connectionColumn connectionTargetColumn">
        {targetItems.map((targetItem) => {
          const pairedSourceKey = findPairedSourceKey(selectedPairMap, targetItem.key);
          return (
            <Button
              key={targetItem.key}
              ref={(element) => updateElementRef(targetElementMapRef.current, targetItem.key, element)}
              htmlType="button"
              className={getConnectionItemClassName('connectionTargetItem', pairedSourceKey === activeSourceKey, Boolean(pairedSourceKey))}
              disabled={disabled}
              onClick={() => connectTarget(targetItem.key)}
            >
              <span>{targetItem.key}</span>
              <strong>{targetItem.text}</strong>
            </Button>
          );
        })}
      </MotionList>
    </div>
  );
}

type ConnectionLine = {
  sourceKey: string;
  targetKey: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
};

function createSelectedPairMap(selectedAnswers: string[]): Map<string, string> {
  const pairMap = new Map<string, string>();
  for (const selectedAnswer of selectedAnswers) {
    const pairMatch = /^([A-Z]+)-(\d+)$/iu.exec(selectedAnswer.trim());
    const sourceKey = pairMatch?.[1];
    const targetKey = pairMatch?.[2];
    if (sourceKey && targetKey) {
      pairMap.set(sourceKey.toUpperCase(), targetKey);
    }
  }
  return pairMap;
}

function createConnectionLines(
  boardElement: HTMLElement,
  sourceElementMap: Map<string, HTMLElement>,
  targetElementMap: Map<string, HTMLElement>,
  selectedPairMap: Map<string, string>
): ConnectionLine[] {
  const boardRect = boardElement.getBoundingClientRect();
  const lines: ConnectionLine[] = [];

  for (const [sourceKey, targetKey] of selectedPairMap.entries()) {
    const sourceElement = sourceElementMap.get(sourceKey);
    const targetElement = targetElementMap.get(targetKey);
    if (!sourceElement || !targetElement) {
      continue;
    }

    const sourceRect = sourceElement.getBoundingClientRect();
    const targetRect = targetElement.getBoundingClientRect();
    lines.push({
      sourceKey,
      targetKey,
      x1: sourceRect.right - boardRect.left,
      y1: sourceRect.top + sourceRect.height / 2 - boardRect.top,
      x2: targetRect.left - boardRect.left,
      y2: targetRect.top + targetRect.height / 2 - boardRect.top,
    });
  }

  return lines;
}

function updateElementRef(elementMap: Map<string, HTMLElement>, key: string, element: HTMLElement | null) {
  if (element) {
    elementMap.set(key, element);
    return;
  }

  elementMap.delete(key);
}

function getConnectionItemClassName(baseClassName: string, active: boolean, paired: boolean): string {
  return [
    baseClassName,
    active ? 'active' : '',
    paired ? 'paired' : '',
  ].filter(Boolean).join(' ');
}

function findPairedSourceKey(selectedPairMap: Map<string, string>, targetKey: string): string | null {
  for (const [sourceKey, pairedTargetKey] of selectedPairMap.entries()) {
    if (pairedTargetKey === targetKey) {
      return sourceKey;
    }
  }

  return null;
}

function getOptionImages(question: StudyQuestion, option: StudyQuestion['options'][number]): QuestionImage[] {
  const optionImages = option.images ?? [];
  if (optionImages.length > 0) {
    return optionImages;
  }

  return question.images.filter((image) => image.field === optionImageField(option.key));
}

function optionImageField(optionKey: string): string {
  return `${OPTION_IMAGE_FIELD_PREFIX}${optionKey.trim().toUpperCase()}`;
}
