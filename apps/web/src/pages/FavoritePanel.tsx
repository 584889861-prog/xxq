import { useEffect, useState } from 'react';
import { DeleteOutlined, PlayCircleOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import { Button as AntdButton, Empty, Form, Input, Select, Segmented, Table, Tag, type TableColumnsType } from 'antd';
import { apiRequest, type CategoryResponse, type StudyQuestion } from '../api/client';
import {
  QUESTION_BANK_DEFAULT_PAGE_SIZE,
  QUESTION_BANK_FIRST_PAGE,
  QUESTION_BANK_PAGE_SIZE_OPTIONS,
  QUESTION_TAG_FILTER_OPTIONS,
} from '../appConstants';
import { QUESTION_BANK_CONSTANTS } from '../constants';
import { PageHeader } from '../components/PageHeader';
import { useAppFeedback } from '../hooks/useAppFeedback';
import { useIsMobile } from '../responsive';
import type { PracticeMode, PracticeRunMode } from '../types';

interface FavoriteFilters {
  keyword: string;
  chapter: string;
  type: string;
  tag: string;
}

const DEFAULT_FAVORITE_FILTERS: FavoriteFilters = {
  keyword: '',
  chapter: '',
  type: '',
  tag: '',
};

const FAVORITE_TABLE_COLUMNS: TableColumnsType<StudyQuestion> = [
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
    responsive: ['md'],
    ellipsis: true,
  },
];

export function FavoritePanel({
  categories,
  onStartPractice,
  onRefresh,
  onError,
}: {
  categories: CategoryResponse | null;
  onStartPractice: (mode: PracticeMode, title: string, extra?: Record<string, unknown>, runMode?: PracticeRunMode) => Promise<void>;
  onRefresh: (options?: { force?: boolean }) => Promise<void>;
  onError: (message: string) => void;
}) {
  const { message } = useAppFeedback();
  const isMobile = useIsMobile();
  const [keyword, setKeyword] = useState(DEFAULT_FAVORITE_FILTERS.keyword);
  const [chapter, setChapter] = useState(DEFAULT_FAVORITE_FILTERS.chapter);
  const [type, setType] = useState(DEFAULT_FAVORITE_FILTERS.type);
  const [tag, setTag] = useState(DEFAULT_FAVORITE_FILTERS.tag);
  const [questions, setQuestions] = useState<StudyQuestion[]>([]);
  const [currentPage, setCurrentPage] = useState(QUESTION_BANK_FIRST_PAGE);
  const [pageSize, setPageSize] = useState(QUESTION_BANK_DEFAULT_PAGE_SIZE);
  const [hasNextPage, setHasNextPage] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [removingQuestionId, setRemovingQuestionId] = useState<number | null>(null);
  const filters = { keyword, chapter, type, tag };
  const paginationTotal = hasNextPage
    ? currentPage * pageSize + 1
    : (currentPage - QUESTION_BANK_FIRST_PAGE) * pageSize + questions.length;
  const favoriteCountText = hasNextPage ? `${currentPage * pageSize}+` : String(paginationTotal);
  const practiceLimit = Math.max(
    1,
    Math.min(hasNextPage ? currentPage * pageSize : questions.length, QUESTION_BANK_CONSTANTS.TOTAL_QUESTIONS),
  );

  useEffect(() => {
    void loadFavorites();
  }, []);

  async function loadFavorites(
    pageNumber = currentPage,
    nextPageSize = pageSize,
    nextFilters: FavoriteFilters = filters,
  ) {
    setIsLoading(true);
    try {
      const query = new URLSearchParams();
      query.set('scope', 'favorite');
      query.set('limit', String(nextPageSize + 1));
      query.set('offset', String((pageNumber - QUESTION_BANK_FIRST_PAGE) * nextPageSize));
      const trimmedKeyword = nextFilters.keyword.trim();
      if (trimmedKeyword) query.set('keyword', trimmedKeyword);
      if (nextFilters.chapter) query.set('chapter', nextFilters.chapter);
      if (nextFilters.type) query.set('type', nextFilters.type);
      if (nextFilters.tag) query.set('tag', nextFilters.tag);
      const response = await apiRequest<{ questions: StudyQuestion[] }>(`/api/questions?${query.toString()}`);
      setCurrentPage(pageNumber);
      setPageSize(nextPageSize);
      setHasNextPage(response.questions.length > nextPageSize);
      setQuestions(response.questions.slice(0, nextPageSize));
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '收藏题加载失败';
      message.error(errorMessage);
      onError(errorMessage);
    } finally {
      setIsLoading(false);
    }
  }

  function updateFilters(nextValues: Partial<FavoriteFilters>) {
    const nextFilters = { ...filters, ...nextValues };
    setKeyword(nextFilters.keyword);
    setChapter(nextFilters.chapter);
    setType(nextFilters.type);
    setTag(nextFilters.tag);
    void loadFavorites(QUESTION_BANK_FIRST_PAGE, pageSize, nextFilters);
  }

  async function startFavoritePractice() {
    try {
      await onStartPractice('favorite', createFavoritePracticeTitle(filters), {
        ...createFavoritePracticeExtra(filters),
        limit: practiceLimit,
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '创建收藏题练习失败';
      message.error(errorMessage);
      onError(errorMessage);
    }
  }

  async function removeFavorite(question: StudyQuestion) {
    setRemovingQuestionId(question.id);
    try {
      await apiRequest(`/api/questions/${question.id}/state`, {
        method: 'PATCH',
        body: JSON.stringify({ isFavorite: false }),
      });
      setQuestions((currentQuestions) => currentQuestions.filter((item) => item.id !== question.id));
      void onRefresh({ force: false });
      message.success(`已取消收藏 #${question.questionNumber}`);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '取消收藏失败';
      message.error(errorMessage);
      onError(errorMessage);
    } finally {
      setRemovingQuestionId(null);
    }
  }

  return (
    <section>
      <PageHeader
        title="收藏题"
        subtitle="先管理收藏列表，再按章节、题型或标签进入复习"
        action={(
          <AntdButton icon={<ReloadOutlined />} onClick={() => loadFavorites()}>
            刷新
          </AntdButton>
        )}
      />
      <div className="favoriteModeBar">
        <Segmented
          value="list"
          options={[
            { label: '列表管理', value: 'list' },
            { label: '刷题练习', value: 'practice' },
          ]}
          onChange={(value) => {
            if (value === 'practice') {
              void startFavoritePractice();
            }
          }}
        />
        <div>
          <strong>{favoriteCountText} 道收藏题</strong>
          <span>{createFavoriteFilterSummary(filters)}</span>
        </div>
        <AntdButton type="primary" icon={<PlayCircleOutlined />} disabled={questions.length === 0} onClick={() => void startFavoritePractice()}>
          开始收藏题练习
        </AntdButton>
      </div>
      <Form className="filterPanel" component="div">
        <Form.Item>
          <Input.Search
            allowClear
            placeholder="搜索收藏题干、知识点"
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            onSearch={(value) => updateFilters({ keyword: value.trim() })}
          />
        </Form.Item>
        <Form.Item>
          <Select
            value={chapter}
            showSearch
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
            onChange={(value) => updateFilters({ type: value })}
            options={[
              { value: '', label: '全部题型' },
              ...(categories?.questionTypes ?? []).map((item) => ({ value: item.type, label: item.type })),
            ]}
          />
        </Form.Item>
        <Form.Item>
          <Select value={tag} onChange={(value) => updateFilters({ tag: value })} options={[...QUESTION_TAG_FILTER_OPTIONS]} />
        </Form.Item>
        <Form.Item>
          <AntdButton type="primary" icon={<SearchOutlined />} onClick={() => updateFilters({ keyword: keyword.trim() })}>
            搜索
          </AntdButton>
        </Form.Item>
      </Form>
      {isMobile ? (
        <FavoriteMobileList
          questions={questions}
          currentPage={currentPage}
          hasNextPage={hasNextPage}
          isLoading={isLoading}
          removingQuestionId={removingQuestionId}
          onLoadPage={(pageNumber) => void loadFavorites(pageNumber, pageSize)}
          onRemoveFavorite={(question) => void removeFavorite(question)}
        />
      ) : (
        <Table<StudyQuestion>
          rowKey="id"
          columns={[
            ...FAVORITE_TABLE_COLUMNS,
            {
              title: '标签',
              dataIndex: 'tags',
              responsive: ['lg'],
              render: (tags: string[]) => (
                <div className="favoriteTagList">
                  {tags.slice(0, 3).map((item) => <Tag className="favoriteTagChip" key={item}>{item}</Tag>)}
                </div>
              ),
            },
            {
              title: '操作',
              key: 'actions',
              width: 116,
              render: (_, question) => (
                <AntdButton
                  danger
                  size="small"
                  icon={<DeleteOutlined />}
                  loading={removingQuestionId === question.id}
                  onClick={() => void removeFavorite(question)}
                >
                  取消收藏
                </AntdButton>
              ),
            },
          ]}
          dataSource={questions}
          loading={isLoading}
          locale={{ emptyText: <Empty description="暂无收藏题" /> }}
          pagination={{
            current: currentPage,
            pageSize,
            pageSizeOptions: QUESTION_BANK_PAGE_SIZE_OPTIONS.map(String),
            total: paginationTotal,
            showSizeChanger: true,
            hideOnSinglePage: paginationTotal <= pageSize,
          }}
          onChange={(pagination) => {
            void loadFavorites(
              pagination.current ?? QUESTION_BANK_FIRST_PAGE,
              pagination.pageSize ?? pageSize,
            );
          }}
        />
      )}
    </section>
  );
}

function FavoriteMobileList({
  questions,
  currentPage,
  hasNextPage,
  isLoading,
  removingQuestionId,
  onLoadPage,
  onRemoveFavorite,
}: {
  questions: StudyQuestion[];
  currentPage: number;
  hasNextPage: boolean;
  isLoading: boolean;
  removingQuestionId: number | null;
  onLoadPage: (pageNumber: number) => void;
  onRemoveFavorite: (question: StudyQuestion) => void;
}) {
  if (isLoading) {
    return <div className="favoriteMobileList loading">收藏题加载中</div>;
  }

  if (questions.length === 0) {
    return <div className="favoriteMobileList empty"><Empty description="暂无收藏题" /></div>;
  }

  return (
    <div className="favoriteMobileList">
      {questions.map((question) => (
        <article key={question.id} className="favoriteMobileCard">
          <div className="favoriteMobileCardHeader">
            <strong>#{question.questionNumber}</strong>
            <Tag>{question.type}</Tag>
            <Tag color="processing">{question.difficulty || '未标注'}</Tag>
          </div>
          <p>{question.question || '题干加载中'}</p>
          <div className="favoriteMobileCardMeta">
            <span>{question.chapter}</span>
            <span>{question.knowledgePoint}</span>
          </div>
          {question.tags.length > 0 && (
            <div className="favoriteMobileCardTags">
              {question.tags.slice(0, 4).map((item) => <Tag key={item}>{item}</Tag>)}
            </div>
          )}
          <div className="favoriteMobileCardActions">
            <AntdButton
              danger
              icon={<DeleteOutlined />}
              loading={removingQuestionId === question.id}
              onClick={() => onRemoveFavorite(question)}
            >
              取消收藏
            </AntdButton>
          </div>
        </article>
      ))}
      <div className="favoriteMobilePager">
        <AntdButton disabled={currentPage <= QUESTION_BANK_FIRST_PAGE} onClick={() => onLoadPage(currentPage - 1)}>
          上一页
        </AntdButton>
        <span>第 {currentPage} 页</span>
        <AntdButton disabled={!hasNextPage} onClick={() => onLoadPage(currentPage + 1)}>
          下一页
        </AntdButton>
      </div>
    </div>
  );
}

function createFavoritePracticeExtra(filters: FavoriteFilters): Record<string, string> {
  return Object.fromEntries(
    Object.entries({
      keyword: filters.keyword.trim(),
      chapter: filters.chapter,
      type: filters.type,
      tag: filters.tag,
    }).filter(([, value]) => value)
  );
}

function createFavoritePracticeTitle(filters: FavoriteFilters): string {
  if (filters.chapter) {
    return `${filters.chapter}收藏题`;
  }
  if (filters.keyword.trim()) {
    return `收藏题搜索：${filters.keyword.trim()}`;
  }
  return '收藏题练习';
}

function createFavoriteFilterSummary(filters: FavoriteFilters): string {
  const labels = [
    filters.chapter && `章节 ${filters.chapter}`,
    filters.type && `题型 ${filters.type}`,
    filters.tag && `标签 ${filters.tag}`,
    filters.keyword.trim() && `关键词 ${filters.keyword.trim()}`,
  ].filter(Boolean);
  return labels.length > 0 ? labels.join(' · ') : '可按章节、题型、标签筛选';
}
