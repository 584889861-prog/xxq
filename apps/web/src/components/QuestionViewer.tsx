
import { Button, Checkbox, Collapse, Descriptions, Image, Input, Radio, Tag } from 'antd';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { QuestionImage, StudyQuestion } from '../api/client';
import { OPTION_IMAGE_FIELD_PREFIX } from '../appConstants';
import { MotionList } from '../motion';
import type { MemorizeDisplayMode } from '../types';

const QUESTION_META_COLUMN = {
  xs: 1,
  sm: 2,
  md: 4,
} as const;
const QUESTION_ANSWER_COLLAPSE_KEYS = ['answer', 'explanation'];
const CONNECTION_SOURCE_KEY_PATTERN = /^[A-Z]+$/u;
const CONNECTION_TARGET_KEY_PATTERN = /^\d+$/u;
const FALLBACK_EXPLANATION_TITLE = '复盘要点';
const FALLBACK_EXPLANATION_DESCRIPTION = '题库暂未提供人工文字解析，先按参考答案和本次选择生成可读复盘。';
const IMAGE_REFERENCE_EXPLANATION_DESCRIPTION = '本题包含图片参考，需要结合图片中的配置、拓扑或题干条件一起核对。';
const EMPTY_SELECTED_ANSWER_LABEL = '未作答';
const OPTION_SUMMARY_TEXT_LIMIT = 96;

export function QuestionViewer({
  question,
  selectedAnswers,
  answered,
  displayMode = 'questionFirst',
  revealAnswer,
  revealExplanation,
  revealOptions = true,
  showMeta = true,
  showAnswerPanel,
  answerPanelDefaultActiveKeys,
  emptyExplanationAction,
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
  showAnswerPanel?: boolean;
  answerPanelDefaultActiveKeys?: string[];
  emptyExplanationAction?: ReactNode;
  onSelectedAnswersChange: (answers: string[]) => void;
}) {
  const shouldShowQuestionContent = displayMode !== 'answerFirst' || revealAnswer;
  const shouldShowAnswerContent = revealAnswer ?? answered;
  const shouldShowExplanationContent = revealExplanation ?? answered;
  const shouldShowAnswerBox = (showAnswerPanel ?? answered) && (
    shouldShowAnswerContent
    || shouldShowExplanationContent
    || displayMode === 'answerMasked'
    || displayMode === 'explanationMasked'
  );
  const questionMetaItems = [
    { key: 'number', label: '题号', children: <Tag color="default">#{question.questionNumber}</Tag> },
    { key: 'type', label: '题型', children: <Tag color="processing">{question.type}</Tag> },
    { key: 'chapter', label: '章节', children: <Tag>{question.chapter}</Tag> },
    { key: 'difficulty', label: '难度', children: <Tag color="warning">{question.difficulty || '未标注'}</Tag> },
  ];

  return (
    <article className="questionPanel">
      {showMeta && <Descriptions className="questionMeta" size="small" column={QUESTION_META_COLUMN} items={questionMetaItems} />}
      {shouldShowQuestionContent ? (
        <HtmlContentWithImages
          className="questionText"
          html={question.questionHtml || question.question}
          images={question.images.filter((image) => image.field === 'questionHtml')}
        />
      ) : (
        <div className="reversePrompt">
          <span>参考答案</span>
          <strong>{question.referenceAnswer}</strong>
        </div>
      )}
      {revealOptions ? (
        <AnswerControl question={question} selectedAnswers={selectedAnswers} disabled={answered} onChange={onSelectedAnswersChange} />
      ) : (
        <div className="maskedBlock">选项已遮挡</div>
      )}
      <div className="tagLine">
        <span>{question.knowledgePoint}</span>
        {question.tags.map((tag) => <em key={tag}>{tag}</em>)}
      </div>
      {shouldShowAnswerBox && (
        <QuestionAnswerPanel
          question={question}
          selectedAnswers={selectedAnswers}
          showAnswer={shouldShowAnswerContent}
          showExplanation={shouldShowExplanationContent}
          defaultActiveKeys={answerPanelDefaultActiveKeys}
          emptyExplanationAction={emptyExplanationAction}
        />
      )}
    </article>
  );
}

export function QuestionAnswerPanel({
  question,
  selectedAnswers = [],
  showAnswer,
  showExplanation,
  defaultActiveKeys = QUESTION_ANSWER_COLLAPSE_KEYS,
  emptyExplanationAction,
}: {
  question: StudyQuestion;
  selectedAnswers?: string[];
  showAnswer: boolean;
  showExplanation: boolean;
  defaultActiveKeys?: string[];
  emptyExplanationAction?: ReactNode;
}) {
  const explanationText = question.explanation?.trim() ?? '';
  const explanationHtml = question.explanationHtml?.trim() ?? '';
  const explanationImages = question.images.filter((image) => image.field === 'explanationHtml');
  const hasTextExplanationContent = Boolean(explanationText) || hasDisplayableHtml(explanationHtml);
  const hasImageOnlyExplanationContent = !hasTextExplanationContent && explanationImages.length > 0;
  const answerContent = showAnswer
    ? <strong>参考答案：{question.referenceAnswer}</strong>
    : <div className="maskedBlock">答案已遮挡</div>;
  const explanationContent = showExplanation ? (
    <>
      {hasTextExplanationContent ? (
        <>
          {explanationText && <p>{explanationText}</p>}
          <HtmlContentWithImages html={explanationHtml} images={explanationImages} />
        </>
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
  ) : (
    <div className="maskedBlock">解析已遮挡</div>
  );

  return (
    <Collapse
      className="answerBox"
      bordered={false}
      defaultActiveKey={defaultActiveKeys}
      items={[
        { key: 'answer', label: '参考答案', children: answerContent },
        { key: 'explanation', label: '答案解析', children: explanationContent },
      ]}
    />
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
  const referenceOptionKeys = parseOptionKeysFromAnswer(question, question.referenceAnswer ?? '');
  const selectedOptionKeys = parseSelectedOptionKeys(question, selectedAnswers);
  const referenceOptionKeySet = new Set(referenceOptionKeys);
  const selectedOptionKeySet = new Set(selectedOptionKeys);
  const missedReferenceKeys = referenceOptionKeys.filter((optionKey) => !selectedOptionKeySet.has(optionKey));
  const extraSelectedKeys = selectedOptionKeys.filter((optionKey) => !referenceOptionKeySet.has(optionKey));
  const selectedAnswerText = selectedAnswers.length > 0 ? selectedAnswers.join('、') : EMPTY_SELECTED_ANSWER_LABEL;
  const hasComparableOptions = referenceOptionKeys.length > 0 || selectedOptionKeys.length > 0;
  const comparisonText = createFallbackComparisonText(missedReferenceKeys, extraSelectedKeys, hasComparableOptions);

  return (
    <div className="answerEmptyState">
      <strong>{FALLBACK_EXPLANATION_TITLE}</strong>
      <span>{FALLBACK_EXPLANATION_DESCRIPTION}</span>
      <div className="answerReviewSummary">
        <span><b>参考答案</b>{question.referenceAnswer || EMPTY_SELECTED_ANSWER_LABEL}</span>
        <span><b>本次选择</b>{selectedAnswerText}</span>
        <span><b>对比结果</b>{comparisonText}</span>
      </div>
      <div className="answerReviewGrid">
        <OptionSummaryBlock title="正确项" options={getOptionsByKeys(question, referenceOptionKeys)} fallback={question.referenceAnswer || EMPTY_SELECTED_ANSWER_LABEL} />
        {extraSelectedKeys.length > 0 && (
          <OptionSummaryBlock title="本次误选" options={getOptionsByKeys(question, extraSelectedKeys)} />
        )}
        {missedReferenceKeys.length > 0 && (
          <OptionSummaryBlock title="本次漏选" options={getOptionsByKeys(question, missedReferenceKeys)} />
        )}
      </div>
      {emptyExplanationAction && (
        <div className="answerAiHint">
          {emptyExplanationAction}
          <span>需要更细的推理时，可生成 AI 讲解；生成中会在助手面板显示等待状态。</span>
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
  const missingImages = images.filter((image) => !htmlContainsImage(html, image));

  return (
    <div className={className}>
      {html && <div dangerouslySetInnerHTML={{ __html: html }} />}
      <ImageGallery images={missingImages} />
    </div>
  );
}

function ImageGallery({ images }: { images: QuestionImage[] }) {
  if (images.length === 0) {
    return null;
  }

  return (
    <Image.PreviewGroup>
      <div className="imageGallery">
        {images.map((image) => (
          <Image key={`${image.field}:${image.relativePath}`} src={image.publicPath} alt="题目图片" />
        ))}
      </div>
    </Image.PreviewGroup>
  );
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

function parseOptionKeysFromAnswer(question: StudyQuestion, answer: string): string[] {
  const optionKeySet = createOptionKeySet(question);
  const normalizedAnswer = stripHtmlText(answer).trim();
  if (!normalizedAnswer) {
    return [];
  }

  const matchedTextOption = question.options.find((option) => normalizeAnswerToken(option.text) === normalizeAnswerToken(normalizedAnswer));
  if (matchedTextOption) {
    return [matchedTextOption.key];
  }

  const compactAnswer = normalizedAnswer
    .replace(/[,\s，、;；|/\\]+/gu, '')
    .toUpperCase();
  if (compactAnswer && [...compactAnswer].every((char) => optionKeySet.has(char))) {
    return uniqueValues([...compactAnswer]);
  }

  const answerTokens = normalizedAnswer.toUpperCase().match(/[A-Z]+/gu) ?? [];
  const optionKeys = answerTokens.flatMap((token) => {
    if (optionKeySet.has(token)) {
      return [token];
    }
    if ([...token].every((char) => optionKeySet.has(char))) {
      return [...token];
    }
    return [];
  });

  return uniqueValues(optionKeys);
}

function parseSelectedOptionKeys(question: StudyQuestion, selectedAnswers: string[]): string[] {
  const optionKeySet = createOptionKeySet(question);
  const optionKeys = selectedAnswers.flatMap((selectedAnswer) => {
    const selectedToken = normalizeAnswerToken(selectedAnswer);
    if (optionKeySet.has(selectedToken)) {
      return [selectedToken];
    }
    const matchedOption = question.options.find((option) => normalizeAnswerToken(option.text) === selectedToken);
    return matchedOption ? [matchedOption.key] : [];
  });

  return uniqueValues(optionKeys);
}

function createOptionKeySet(question: StudyQuestion): Set<string> {
  return new Set(question.options.map((option) => option.key.trim().toUpperCase()).filter(Boolean));
}

function getOptionsByKeys(question: StudyQuestion, optionKeys: string[]): StudyQuestion['options'] {
  const optionKeySet = new Set(optionKeys);
  return question.options.filter((option) => optionKeySet.has(option.key.trim().toUpperCase()));
}

function createFallbackComparisonText(missedReferenceKeys: string[], extraSelectedKeys: string[], hasComparableOptions: boolean): string {
  if (!hasComparableOptions) {
    return '请按参考答案核对作答步骤。';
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

function formatOptionSummary(option: StudyQuestion['options'][number]): string {
  const optionText = stripHtmlText(option.text);
  const summaryText = optionText.length > OPTION_SUMMARY_TEXT_LIMIT
    ? `${optionText.slice(0, OPTION_SUMMARY_TEXT_LIMIT)}...`
    : optionText;
  return option.key ? `${option.key}. ${summaryText}` : summaryText;
}

function stripHtmlText(value: string): string {
  return value
    .replace(/<script[\s\S]*?<\/script>/giu, '')
    .replace(/<style[\s\S]*?<\/style>/giu, '')
    .replace(/<[^>]+>/gu, '')
    .replace(/&nbsp;/giu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
}

function normalizeAnswerToken(value: string): string {
  return stripHtmlText(value)
    .replace(/[.。:：]/gu, '')
    .trim()
    .toUpperCase();
}

function uniqueValues(values: string[]): string[] {
  return Array.from(new Set(values));
}

function AnswerControl({
  question,
  selectedAnswers,
  disabled,
  onChange
}: {
  question: StudyQuestion;
  selectedAnswers: string[];
  disabled: boolean;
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
              <Checkbox key={option.key} className={checked ? 'selected' : ''} value={option.key}>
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
            <Radio key={option.key} className={checked ? 'selected' : ''} value={optionValue}>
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
