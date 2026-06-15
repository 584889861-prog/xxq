
import { useEffect, useState } from 'react';
import { CheckCircleOutlined, EditOutlined, FilterOutlined, PlayCircleOutlined, SearchOutlined } from '@ant-design/icons';
import { Button as AntdButton, Drawer, Empty, Form, Input, Select, Spin, Table, Tag, type TableColumnsType } from 'antd';
import { ProForm, ProFormSelect, ProFormText, ProFormTextArea } from '@ant-design/pro-components';
import { apiRequest, type CategoryResponse, type StudyQuestion } from '../api/client';
import {
  IMAGE_RELATIVE_PATH_PATTERN,
  QUESTION_BANK_DEFAULT_PAGE_SIZE,
  QUESTION_BANK_FIRST_PAGE,
  QUESTION_BANK_PAGE_SIZE_OPTIONS,
  QUESTION_TAG_FILTER_OPTIONS,
} from '../appConstants';
import { PageHeader } from '../components/PageHeader';
import { QuestionImageEditor } from '../components/QuestionImageEditor';
import { useAppFeedback } from '../hooks/useAppFeedback';
import type { PracticeMode, PracticeRunMode } from '../types';
import { QUESTION_BANK_CONSTANTS } from '../constants';

interface QuestionBankFilters {
  keyword: string;
  chapter: string;
  type: string;
  difficulty: string;
  tag: string;
}

const DEFAULT_QUESTION_BANK_FILTERS: QuestionBankFilters = {
  keyword: '',
  chapter: '',
  type: '',
  difficulty: '',
  tag: '',
};
const QUESTION_BANK_MOBILE_STEM_PREVIEW_LENGTH = 150;
const QUESTION_BANK_MOBILE_FIELD_PREVIEW_LENGTH = 42;
const QUESTION_BANK_MOBILE_TAG_LIMIT = 3;
const QUESTION_BANK_SELECT_DROPDOWN_WIDTH = 320;

const QUESTION_TABLE_COLUMNS: TableColumnsType<StudyQuestion> = [
  {
    title: '编号',
    dataIndex: 'questionNumber',
    width: 84,
    render: (questionNumber: number) => `#${questionNumber}`,
  },
  {
    title: '题型',
    dataIndex: 'type',
    width: 96,
  },
  {
    title: '题干',
    dataIndex: 'question',
    ellipsis: true,
  },
  {
    title: '章节',
    dataIndex: 'chapter',
    ellipsis: true,
    responsive: ['md'],
  },
  {
    title: '难度',
    dataIndex: 'difficulty',
    width: 96,
    responsive: ['lg'],
  },
];

export function QuestionBankPanel({
  categories,
  onStartPractice,
  onError
}: {
  categories: CategoryResponse | null;
  onStartPractice: (mode: PracticeMode, title: string, extra?: Record<string, unknown>, runMode?: PracticeRunMode) => Promise<void>;
  onError: (message: string) => void;
}) {
  const { message } = useAppFeedback();
  const [keyword, setKeyword] = useState(DEFAULT_QUESTION_BANK_FILTERS.keyword);
  const [chapter, setChapter] = useState(DEFAULT_QUESTION_BANK_FILTERS.chapter);
  const [type, setType] = useState(DEFAULT_QUESTION_BANK_FILTERS.type);
  const [difficulty, setDifficulty] = useState(DEFAULT_QUESTION_BANK_FILTERS.difficulty);
  const [tag, setTag] = useState(DEFAULT_QUESTION_BANK_FILTERS.tag);
  const [questions, setQuestions] = useState<StudyQuestion[]>([]);
  const [selectedQuestion, setSelectedQuestion] = useState<StudyQuestion | null>(null);
  const [editDraft, setEditDraft] = useState<Partial<StudyQuestion & { tagsText: string }>>({});
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [isFilterDrawerOpen, setIsFilterDrawerOpen] = useState(false);
  const [currentPage, setCurrentPage] = useState(QUESTION_BANK_FIRST_PAGE);
  const [pageSize, setPageSize] = useState(QUESTION_BANK_DEFAULT_PAGE_SIZE);
  const [hasNextPage, setHasNextPage] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const paginationTotal = hasNextPage
    ? currentPage * pageSize + 1
    : (currentPage - QUESTION_BANK_FIRST_PAGE) * pageSize + questions.length;
  const activeFilters = { keyword, chapter, type, difficulty, tag };
  const practiceLimit = resolveQuestionBankPracticeLimit(activeFilters, categories, questions.length, hasNextPage, currentPage, pageSize);
  const scopeQuestionCountText = resolveQuestionBankScopeCountText(activeFilters, categories, questions.length, hasNextPage, currentPage, pageSize);
  const chapterOptions = (categories?.chapters ?? []).map((item) => ({ value: item.name, label: item.name }));
  const difficultyOptions = (categories?.difficulties ?? []).map((item) => ({ value: item.difficulty, label: item.difficulty }));
  const tagOptions = QUESTION_TAG_FILTER_OPTIONS
    .filter((item) => item.value)
    .map((item) => ({ value: item.value, label: item.label }));

  async function searchQuestions(
    pageNumber = currentPage,
    nextPageSize = pageSize,
    nextFilters: QuestionBankFilters = activeFilters,
  ) {
    setIsLoading(true);
    try {
      const query = new URLSearchParams();
      const trimmedKeyword = nextFilters.keyword.trim();
      if (trimmedKeyword) query.set('keyword', trimmedKeyword);
      if (nextFilters.chapter) query.set('chapter', nextFilters.chapter);
      if (nextFilters.type) query.set('type', nextFilters.type);
      if (nextFilters.difficulty) query.set('difficulty', nextFilters.difficulty);
      if (nextFilters.tag) query.set('tag', nextFilters.tag);
      query.set('limit', String(nextPageSize + 1));
      query.set('offset', String((pageNumber - QUESTION_BANK_FIRST_PAGE) * nextPageSize));
      const response = await apiRequest<{ questions: StudyQuestion[] }>(`/api/questions?${query.toString()}`);
      const nextQuestions = response.questions.slice(0, nextPageSize);
      setCurrentPage(pageNumber);
      setPageSize(nextPageSize);
      setHasNextPage(response.questions.length > nextPageSize);
      setQuestions(nextQuestions);
      const refreshedSelectedQuestion = selectedQuestion
        ? nextQuestions.find((question) => question.id === selectedQuestion.id)
        : null;
      if (refreshedSelectedQuestion) {
        selectQuestion(refreshedSelectedQuestion);
      }
      if (!refreshedSelectedQuestion) {
        setSelectedQuestion(null);
        setEditDraft({});
        setIsEditorOpen(false);
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '搜索题目失败';
      message.error(errorMessage);
      onError(errorMessage);
    } finally {
      setIsLoading(false);
    }
  }

  function searchFromFirstPage(nextKeyword = keyword) {
    const trimmedKeyword = nextKeyword.trim();
    setKeyword(trimmedKeyword);
    void searchQuestions(QUESTION_BANK_FIRST_PAGE, pageSize, { ...activeFilters, keyword: trimmedKeyword });
  }

  function updateFilters(nextValues: Partial<QuestionBankFilters>) {
    const nextFilters = { ...activeFilters, ...nextValues };
    setKeyword(nextFilters.keyword);
    setChapter(nextFilters.chapter);
    setType(nextFilters.type);
    setDifficulty(nextFilters.difficulty);
    setTag(nextFilters.tag);
    void searchQuestions(QUESTION_BANK_FIRST_PAGE, pageSize, nextFilters);
  }

  async function startFilteredPractice() {
    const practiceExtra = createQuestionBankPracticeExtra(activeFilters);
    const practiceMode: PracticeMode = activeFilters.chapter ? 'chapter' : 'random';
    try {
      await onStartPractice(
        practiceMode,
        createQuestionBankPracticeTitle(activeFilters),
        {
          ...practiceExtra,
          limit: practiceLimit,
        },
      );
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '创建章节练习失败';
      message.error(errorMessage);
      onError(errorMessage);
    }
  }

  function selectQuestion(question: StudyQuestion) {
    setSelectedQuestion(question);
    setEditDraft({
      question: question.question,
      questionHtml: question.questionHtml,
      referenceAnswer: question.referenceAnswer,
      answerText: question.answerText,
      answerHtml: question.answerHtml,
      explanation: question.explanation,
      explanationHtml: question.explanationHtml,
      images: question.images.map((image) => ({ ...image })),
      chapter: question.chapter,
      knowledgePoint: question.knowledgePoint,
      difficulty: question.difficulty,
      source: question.source,
      tagsText: question.tags.join('，')
    });
  }

  function openQuestionEditor(question: StudyQuestion) {
    selectQuestion(question);
    setIsEditorOpen(true);
  }

  async function saveQuestion() {
    if (!selectedQuestion) {
      return;
    }
    if (!String(editDraft.question ?? '').trim() || !String(editDraft.referenceAnswer ?? '').trim()) {
      message.warning('请填写题干和正确答案');
      return;
    }
    try {
      const response = await apiRequest<{ question: StudyQuestion }>(`/api/questions/${selectedQuestion.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          question: editDraft.question,
          questionHtml: editDraft.questionHtml,
          referenceAnswer: editDraft.referenceAnswer,
          answerText: editDraft.answerText,
          answerHtml: editDraft.answerHtml,
          explanation: editDraft.explanation,
          explanationHtml: editDraft.explanationHtml,
          images: (editDraft.images ?? [])
            .filter((image) => image.url && IMAGE_RELATIVE_PATH_PATTERN.test(image.relativePath))
            .map((image) => ({
              field: image.field,
              url: image.url,
              relativePath: image.relativePath,
              publicPath: image.publicPath,
            })),
          chapter: editDraft.chapter,
          knowledgePoint: editDraft.knowledgePoint,
          difficulty: editDraft.difficulty,
          source: editDraft.source,
          tags: splitTagsText(editDraft.tagsText),
        }),
      });
      setSelectedQuestion(response.question);
      setQuestions((current) => current.map((question) => question.id === response.question.id ? response.question : question));
      setIsEditorOpen(false);
      message.success('题目已保存');
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '保存题目失败';
      message.error(errorMessage);
      onError(errorMessage);
    }
  }

  useEffect(() => {
    void searchQuestions();
  }, []);

  function handleQuestionBankSearch(nextKeyword = keyword) {
    searchFromFirstPage(nextKeyword);
    setIsFilterDrawerOpen(false);
  }

  function renderQuestionBankFilterForm(className = 'filterPanel') {
    return (
      <Form className={className} component="div">
        <Form.Item>
          <Input.Search
            allowClear
            placeholder="搜索题干、解析、知识点"
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            onSearch={handleQuestionBankSearch}
          />
        </Form.Item>
        <Form.Item>
          <Select
            value={chapter}
            showSearch
            optionFilterProp="label"
            virtual={false}
            popupMatchSelectWidth={QUESTION_BANK_SELECT_DROPDOWN_WIDTH}
            getPopupContainer={getQuestionBankSelectPopupContainer}
            onChange={(value) => updateFilters({ chapter: value })}
            options={[
              { value: '', label: '全部章节' },
              ...(categories?.chapters ?? []).map((item) => ({ value: item.name, label: item.name })),
            ]}
          />
        </Form.Item>
        <Form.Item>
          <Select
            value={type}
            optionFilterProp="label"
            virtual={false}
            getPopupContainer={getQuestionBankSelectPopupContainer}
            onChange={(value) => updateFilters({ type: value })}
            options={[
              { value: '', label: '全部题型' },
              ...(categories?.questionTypes ?? []).map((item) => ({ value: item.type, label: item.type })),
            ]}
          />
        </Form.Item>
        <Form.Item>
          <Select
            value={difficulty}
            optionFilterProp="label"
            virtual={false}
            getPopupContainer={getQuestionBankSelectPopupContainer}
            onChange={(value) => updateFilters({ difficulty: value })}
            options={[
              { value: '', label: '全部难度' },
              ...(categories?.difficulties ?? []).map((item) => ({ value: item.difficulty, label: item.difficulty })),
            ]}
          />
        </Form.Item>
        <Form.Item>
          <Select
            value={tag}
            optionFilterProp="label"
            virtual={false}
            getPopupContainer={getQuestionBankSelectPopupContainer}
            onChange={(value) => updateFilters({ tag: value })}
            options={[...QUESTION_TAG_FILTER_OPTIONS]}
          />
        </Form.Item>
        <Form.Item>
          <AntdButton type="primary" htmlType="button" icon={<SearchOutlined />} onClick={() => handleQuestionBankSearch()}>
            搜索
          </AntdButton>
        </Form.Item>
      </Form>
    );
  }

  return (
    <section>
      <PageHeader title="题库/章节练习" subtitle="按章节、题型、难度筛题，确认范围后开始专项练习" />
      <div className="questionBankFilterDesktop">
        {renderQuestionBankFilterForm()}
      </div>
      <div className="questionBankMobileToolbar">
        <AntdButton icon={<FilterOutlined />} onClick={() => setIsFilterDrawerOpen(true)}>
          筛选
        </AntdButton>
        <span>{createQuestionBankFilterSummary(activeFilters)}</span>
      </div>
      <div className="questionBankSummaryPanel">
        <div>
          <Tag color={chapter ? 'processing' : 'default'}>{chapter || '全部章节'}</Tag>
          <strong>{scopeQuestionCountText} 道题</strong>
          <span>{createQuestionBankFilterSummary(activeFilters)}</span>
        </div>
        <AntdButton type="primary" icon={<PlayCircleOutlined />} disabled={questions.length === 0} onClick={() => void startFilteredPractice()}>
          {chapter ? '开始章节练习' : '开始筛选练习'}
        </AntdButton>
      </div>
      <div className="managerGrid">
        <div className="questionListPanel">
          <Table<StudyQuestion>
            className="questionTable questionBankDesktopTable"
            rowKey="id"
            columns={QUESTION_TABLE_COLUMNS}
            dataSource={questions}
            loading={isLoading}
            locale={{ emptyText: '暂无题目' }}
            size="middle"
            pagination={{
              current: currentPage,
              pageSize,
              pageSizeOptions: QUESTION_BANK_PAGE_SIZE_OPTIONS.map(String),
              total: paginationTotal,
              showSizeChanger: true,
              hideOnSinglePage: paginationTotal <= pageSize,
            }}
            rowClassName={(question) => selectedQuestion?.id === question.id ? 'questionTableRow active' : 'questionTableRow'}
            onChange={(pagination) => {
              void searchQuestions(
                pagination.current ?? QUESTION_BANK_FIRST_PAGE,
                pagination.pageSize ?? pageSize,
              );
            }}
            onRow={(question) => ({
              onClick: () => openQuestionEditor(question),
              onKeyDown: (event) => {
                if (event.key === 'Enter') {
                  openQuestionEditor(question);
                }
              },
              role: 'button',
              tabIndex: 0,
            })}
          />
          <QuestionBankMobileList
            isLoading={isLoading}
            questions={questions}
            selectedQuestionId={selectedQuestion?.id ?? null}
            onOpenQuestionEditor={openQuestionEditor}
          />
        </div>
        <div className="editorPanel">
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="选择题目查看详情，或直接开始当前范围练习" />
        </div>
      </div>
      <Drawer
        className="questionBankFilterDrawer"
        title="筛选题库范围"
        placement="bottom"
        height="72vh"
        open={isFilterDrawerOpen}
        onClose={() => setIsFilterDrawerOpen(false)}
      >
        {renderQuestionBankFilterForm('filterPanel mobileQuestionBankFilterPanel')}
      </Drawer>
      <Drawer
        className="questionEditorDrawer"
        title={selectedQuestion ? `题目详情 #${selectedQuestion.questionNumber}` : '题目详情'}
        width={820}
        open={isEditorOpen && Boolean(selectedQuestion)}
        mask={false}
        onClose={() => setIsEditorOpen(false)}
      >
        {selectedQuestion && (
          <ProForm submitter={false} layout="vertical" className="questionEditorForm" onFinish={() => void saveQuestion()}>
            <ProFormTextArea
              name="question"
              label="题干"
              rules={[{ required: true, message: '请输入题干' }]}
              fieldProps={{ value: editDraft.question ?? '', onChange: (event) => setEditDraft((current) => ({ ...current, question: event.target.value })) }}
            />
            <ProFormTextArea label="题干 HTML" fieldProps={{ value: editDraft.questionHtml ?? '', onChange: (event) => setEditDraft((current) => ({ ...current, questionHtml: event.target.value })) }} />
            <ProFormText
              name="referenceAnswer"
              label="正确答案"
              rules={[{ required: true, message: '请输入正确答案' }]}
              fieldProps={{ value: editDraft.referenceAnswer ?? '', onChange: (event) => setEditDraft((current) => ({ ...current, referenceAnswer: event.target.value })) }}
            />
            <ProFormTextArea label="答案 HTML" fieldProps={{ value: editDraft.answerHtml ?? '', onChange: (event) => setEditDraft((current) => ({ ...current, answerHtml: event.target.value })) }} />
            <ProFormTextArea label="答案解析" fieldProps={{ value: editDraft.explanation ?? '', onChange: (event) => setEditDraft((current) => ({ ...current, explanation: event.target.value })) }} />
            <ProFormTextArea label="解析 HTML" fieldProps={{ value: editDraft.explanationHtml ?? '', onChange: (event) => setEditDraft((current) => ({ ...current, explanationHtml: event.target.value })) }} />
            <QuestionImageEditor
              images={editDraft.images ?? []}
              onChange={(images) => setEditDraft((current) => ({ ...current, images }))}
            />
            <div className="editorRow">
              <ProFormSelect
                label="章节"
                options={chapterOptions}
                fieldProps={{
                  showSearch: true,
                  optionFilterProp: 'label',
                  virtual: false,
                  popupMatchSelectWidth: QUESTION_BANK_SELECT_DROPDOWN_WIDTH,
                  getPopupContainer: getQuestionBankSelectPopupContainer,
                  value: editDraft.chapter || undefined,
                  onChange: (value) => setEditDraft((current) => ({ ...current, chapter: String(value ?? '') })),
                }}
              />
              <ProFormText label="知识点" fieldProps={{ value: editDraft.knowledgePoint ?? '', onChange: (event) => setEditDraft((current) => ({ ...current, knowledgePoint: event.target.value })) }} />
            </div>
            <div className="editorRow">
              <ProFormSelect
                label="难度"
                options={difficultyOptions}
                fieldProps={{
                  value: editDraft.difficulty || undefined,
                  onChange: (value) => setEditDraft((current) => ({ ...current, difficulty: String(value ?? '') })),
                }}
              />
              <ProFormText label="来源" fieldProps={{ value: editDraft.source ?? '', onChange: (event) => setEditDraft((current) => ({ ...current, source: event.target.value })) }} />
            </div>
            <ProFormSelect
              label="标签"
              options={tagOptions}
              fieldProps={{
                mode: 'tags',
                value: splitTagsText(editDraft.tagsText),
                onChange: (values) => setEditDraft((current) => ({ ...current, tagsText: values.map(String).join('，') })),
              }}
            />
            <div className="questionActions">
              <AntdButton type="primary" htmlType="submit" icon={<CheckCircleOutlined />}>保存题目</AntdButton>
              <AntdButton icon={<FilterOutlined />} onClick={() => onStartPractice('knowledge', selectedQuestion.knowledgePoint, { knowledgePoint: selectedQuestion.knowledgePoint })}>
                练这个知识点
              </AntdButton>
            </div>
          </ProForm>
        )}
      </Drawer>
    </section>
  );
}

function QuestionBankMobileList({
  isLoading,
  questions,
  selectedQuestionId,
  onOpenQuestionEditor,
}: {
  isLoading: boolean;
  questions: StudyQuestion[];
  selectedQuestionId: number | null;
  onOpenQuestionEditor: (question: StudyQuestion) => void;
}) {
  if (isLoading) {
    return (
      <div className="questionBankMobileList loading">
        <Spin />
        <span>加载题库</span>
      </div>
    );
  }

  if (questions.length === 0) {
    return (
      <div className="questionBankMobileList empty">
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无题目" />
      </div>
    );
  }

  return (
    <div className="questionBankMobileList" aria-label="移动端题目列表">
      {questions.map((question) => (
        <article
          key={question.id}
          className={selectedQuestionId === question.id ? 'questionBankMobileCard active' : 'questionBankMobileCard'}
          role="button"
          tabIndex={0}
          onClick={() => onOpenQuestionEditor(question)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              onOpenQuestionEditor(question);
            }
          }}
        >
          <div className="questionBankMobileCardHeader">
            <strong>#{question.questionNumber}</strong>
            <Tag color="processing">{question.type}</Tag>
            <Tag>{question.difficulty || '未标难度'}</Tag>
          </div>
          <p>{createQuestionBankTextPreview(question.questionHtml || question.question, QUESTION_BANK_MOBILE_STEM_PREVIEW_LENGTH)}</p>
          <div className="questionBankMobileCardMeta">
            <span>{question.chapter}</span>
            <span>{question.knowledgePoint || '未标知识点'}</span>
          </div>
          <div className="questionBankMobileCardTags">
            {question.tags.slice(0, QUESTION_BANK_MOBILE_TAG_LIMIT).map((item) => <Tag key={item}>{item}</Tag>)}
          </div>
          <div className="questionBankMobileCardFooter">
            <span>答案：{createQuestionBankTextPreview(question.answerText || question.referenceAnswer, QUESTION_BANK_MOBILE_FIELD_PREVIEW_LENGTH)}</span>
            <span>解析：{createQuestionBankTextPreview(question.explanationHtml || question.explanation, QUESTION_BANK_MOBILE_FIELD_PREVIEW_LENGTH)}</span>
            <AntdButton size="small" icon={<EditOutlined />} onClick={(event) => {
              event.stopPropagation();
              onOpenQuestionEditor(question);
            }}>
              编辑
            </AntdButton>
          </div>
        </article>
      ))}
    </div>
  );
}

function splitTagsText(tagsText: string | undefined): string[] {
  return String(tagsText ?? '').split(/[，,、\s]+/u).filter(Boolean);
}

function createQuestionBankTextPreview(value: string | undefined, maxLength: number): string {
  const plainText = stripQuestionBankHtml(String(value ?? ''));
  if (!plainText) {
    return '未填写';
  }
  return plainText.length > maxLength ? `${plainText.slice(0, maxLength)}...` : plainText;
}

function stripQuestionBankHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/giu, ' ')
    .replace(/<style[\s\S]*?<\/style>/giu, ' ')
    .replace(/<[^>]+>/gu, ' ')
    .replace(/&nbsp;/giu, ' ')
    .replace(/&lt;/giu, '<')
    .replace(/&gt;/giu, '>')
    .replace(/&amp;/giu, '&')
    .replace(/\s+/gu, ' ')
    .trim();
}

function createQuestionBankPracticeExtra(filters: QuestionBankFilters): Record<string, string> {
  return Object.fromEntries(
    Object.entries({
      chapter: filters.chapter,
      type: filters.type,
      difficulty: filters.difficulty,
      tag: filters.tag,
      keyword: filters.keyword.trim(),
    }).filter(([, value]) => value)
  );
}

function createQuestionBankPracticeTitle(filters: QuestionBankFilters): string {
  if (filters.chapter) {
    return `${filters.chapter}章节练习`;
  }
  if (filters.keyword.trim()) {
    return `题库搜索：${filters.keyword.trim()}`;
  }
  if (filters.type || filters.difficulty || filters.tag) {
    return '题库筛选练习';
  }
  return '题库练习';
}

function createQuestionBankFilterSummary(filters: QuestionBankFilters): string {
  const filterLabels = [
    filters.chapter && `章节 ${filters.chapter}`,
    filters.type && `题型 ${filters.type}`,
    filters.difficulty && `难度 ${filters.difficulty}`,
    filters.tag && `标签 ${filters.tag}`,
    filters.keyword.trim() && `关键词 ${filters.keyword.trim()}`,
  ].filter(Boolean);
  return filterLabels.length > 0 ? filterLabels.join(' · ') : '当前范围可直接进入练习';
}

function resolveQuestionBankScopeCountText(
  filters: QuestionBankFilters,
  categories: CategoryResponse | null,
  visibleQuestionCount: number,
  hasNextPage: boolean,
  currentPage: number,
  pageSize: number,
): string {
  const hasCompositeFilter = Boolean(filters.keyword.trim() || filters.type || filters.difficulty || filters.tag);
  if (!hasCompositeFilter && filters.chapter) {
    const chapterQuestionCount = categories?.chapters.find((item) => item.name === filters.chapter)?.questionCount;
    if (typeof chapterQuestionCount === 'number') {
      return String(Math.min(chapterQuestionCount, QUESTION_BANK_CONSTANTS.TOTAL_QUESTIONS));
    }
  }
  if (!hasCompositeFilter && !filters.chapter) {
    return String(QUESTION_BANK_CONSTANTS.TOTAL_QUESTIONS);
  }
  return hasNextPage ? `${currentPage * pageSize}+` : String(visibleQuestionCount);
}

function getQuestionBankSelectPopupContainer(): HTMLElement {
  return document.body;
}

function resolveQuestionBankPracticeLimit(
  filters: QuestionBankFilters,
  categories: CategoryResponse | null,
  visibleQuestionCount: number,
  hasNextPage: boolean,
  currentPage: number,
  pageSize: number,
): number {
  const hasCompositeFilter = Boolean(filters.keyword.trim() || filters.type || filters.difficulty || filters.tag);
  if (!hasCompositeFilter && filters.chapter) {
    const chapterQuestionCount = categories?.chapters.find((item) => item.name === filters.chapter)?.questionCount;
    if (chapterQuestionCount) {
      return Math.min(chapterQuestionCount, QUESTION_BANK_CONSTANTS.TOTAL_QUESTIONS);
    }
  }
  if (!hasCompositeFilter && !filters.chapter) {
    return QUESTION_BANK_CONSTANTS.TOTAL_QUESTIONS;
  }
  const knownQuestionCount = hasNextPage ? currentPage * pageSize : visibleQuestionCount;
  return Math.max(1, Math.min(knownQuestionCount, QUESTION_BANK_CONSTANTS.TOTAL_QUESTIONS));
}
