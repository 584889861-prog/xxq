
import { useEffect, useState } from 'react';
import { CheckCircleOutlined, FilterOutlined, SearchOutlined } from '@ant-design/icons';
import { Button as AntdButton, Drawer, Empty, Form, Input, Select, Table, type TableColumnsType } from 'antd';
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
  const [keyword, setKeyword] = useState('');
  const [chapter, setChapter] = useState('');
  const [type, setType] = useState('');
  const [difficulty, setDifficulty] = useState('');
  const [tag, setTag] = useState('');
  const [questions, setQuestions] = useState<StudyQuestion[]>([]);
  const [selectedQuestion, setSelectedQuestion] = useState<StudyQuestion | null>(null);
  const [editDraft, setEditDraft] = useState<Partial<StudyQuestion & { tagsText: string }>>({});
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [currentPage, setCurrentPage] = useState(QUESTION_BANK_FIRST_PAGE);
  const [pageSize, setPageSize] = useState(QUESTION_BANK_DEFAULT_PAGE_SIZE);
  const [hasNextPage, setHasNextPage] = useState(false);
  const paginationTotal = hasNextPage
    ? currentPage * pageSize + 1
    : (currentPage - QUESTION_BANK_FIRST_PAGE) * pageSize + questions.length;
  const chapterOptions = (categories?.chapters ?? []).map((item) => ({ value: item.name, label: item.name }));
  const difficultyOptions = (categories?.difficulties ?? []).map((item) => ({ value: item.difficulty, label: item.difficulty }));
  const tagOptions = QUESTION_TAG_FILTER_OPTIONS
    .filter((item) => item.value)
    .map((item) => ({ value: item.value, label: item.label }));

  async function searchQuestions(pageNumber = currentPage, nextPageSize = pageSize, nextKeyword = keyword) {
    try {
      const query = new URLSearchParams();
      const trimmedKeyword = nextKeyword.trim();
      if (trimmedKeyword) query.set('keyword', trimmedKeyword);
      if (chapter) query.set('chapter', chapter);
      if (type) query.set('type', type);
      if (difficulty) query.set('difficulty', difficulty);
      if (tag) query.set('tag', tag);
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
    }
  }

  function searchFromFirstPage(nextKeyword = keyword) {
    const trimmedKeyword = nextKeyword.trim();
    setKeyword(trimmedKeyword);
    void searchQuestions(QUESTION_BANK_FIRST_PAGE, pageSize, trimmedKeyword);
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

  return (
    <section>
      <PageHeader title="题库管理" subtitle="编辑题干、答案、解析、分类、难度、来源和标签" />
      <Form className="filterPanel" component="div">
        <Form.Item>
          <Input.Search
            allowClear
            placeholder="搜索题干、解析、知识点"
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            onSearch={(value) => searchFromFirstPage(value)}
          />
        </Form.Item>
        <Form.Item>
          <Select
            value={chapter}
            onChange={setChapter}
            options={[
              { value: '', label: '全部章节' },
              ...(categories?.chapters ?? []).map((item) => ({ value: item.name, label: item.name })),
            ]}
          />
        </Form.Item>
        <Form.Item>
          <Select
            value={type}
            onChange={setType}
            options={[
              { value: '', label: '全部题型' },
              ...(categories?.questionTypes ?? []).map((item) => ({ value: item.type, label: item.type })),
            ]}
          />
        </Form.Item>
        <Form.Item>
          <Select
            value={difficulty}
            onChange={setDifficulty}
            options={[
              { value: '', label: '全部难度' },
              ...(categories?.difficulties ?? []).map((item) => ({ value: item.difficulty, label: item.difficulty })),
            ]}
          />
        </Form.Item>
        <Form.Item>
          <Select value={tag} onChange={setTag} options={[...QUESTION_TAG_FILTER_OPTIONS]} />
        </Form.Item>
        <Form.Item>
          <AntdButton type="primary" htmlType="button" icon={<SearchOutlined />} onClick={() => searchFromFirstPage()}>搜索</AntdButton>
        </Form.Item>
      </Form>
      <div className="managerGrid">
        <div className="questionListPanel">
          <Table<StudyQuestion>
            className="questionTable"
            rowKey="id"
            columns={QUESTION_TABLE_COLUMNS}
            dataSource={questions}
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
        </div>
        <div className="editorPanel">
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="选择左侧题目后在抽屉中编辑" />
        </div>
      </div>
      <Drawer
        className="questionEditorDrawer"
        title={selectedQuestion ? `编辑题目 #${selectedQuestion.questionNumber}` : '题目编辑'}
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

function splitTagsText(tagsText: string | undefined): string[] {
  return String(tagsText ?? '').split(/[，,、\s]+/u).filter(Boolean);
}
