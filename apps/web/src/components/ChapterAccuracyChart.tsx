import { ProgressRailList, type ProgressRailListItem } from './ProgressRailList';

export interface ChapterAccuracyChartItem {
  chapter: string;
  correctRate: number;
  answered?: number;
  questionCount?: number;
  answeredText?: string;
}

export function ChapterAccuracyChart({
  data,
  onChapterClick,
}: {
  data: ChapterAccuracyChartItem[];
  onChapterClick?: (item: ChapterAccuracyChartItem) => void;
}) {
  const itemByChapter = new Map(data.map((item) => [item.chapter, item]));

  return (
    <ProgressRailList
      ariaLabel="章节正确率"
      className="chapterAccuracyProgressList"
      data={data.map(toProgressRailListItem)}
      emptyText="暂无章节数据"
      onItemClick={onChapterClick ? (item) => {
        const chapterItem = itemByChapter.get(item.key);
        if (chapterItem) {
          onChapterClick(chapterItem);
        }
      } : undefined}
    />
  );
}

function toProgressRailListItem(item: ChapterAccuracyChartItem): ProgressRailListItem {
  return {
    key: item.chapter,
    label: item.chapter,
    percent: item.correctRate,
    meta: getAnsweredText(item),
    ariaLabel: `${item.chapter}正确率${item.correctRate}%`,
  };
}

function getAnsweredText(item: ChapterAccuracyChartItem): string {
  if (item.answeredText) {
    return item.answeredText;
  }
  if (typeof item.answered === 'number' && typeof item.questionCount === 'number') {
    return `${item.answered}/${item.questionCount} 题`;
  }
  if (typeof item.answered === 'number') {
    return `${item.answered} 题`;
  }
  return '暂无答题';
}
