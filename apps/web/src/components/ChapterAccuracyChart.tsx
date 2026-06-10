import { CHART_COLORS } from '../appConstants';
import { clampPercent } from '../utils/questionHelpers';

const STRONG_ACCURACY_THRESHOLD = 85;
const PASS_ACCURACY_THRESHOLD = 60;

export interface ChapterAccuracyChartItem {
  chapter: string;
  correctRate: number;
  answered?: number;
  questionCount?: number;
  answeredText?: string;
}

export function ChapterAccuracyChart({ data }: { data: ChapterAccuracyChartItem[] }) {
  return (
    <div className="chapterAccuracyRailChart" role="list">
      {data.map((item) => {
        const correctRate = clampPercent(item.correctRate);
        const answeredText = getAnsweredText(item);
        return (
          <div
            key={item.chapter}
            className="chapterAccuracyRailItem"
            role="listitem"
            aria-label={`${item.chapter}正确率${correctRate}%`}
          >
            <div className="chapterAccuracyRailMeta">
              <strong>{item.chapter}</strong>
              <span>{answeredText}</span>
            </div>
            <div className="chapterAccuracyRailTrack">
              <span
                className="chapterAccuracyRailFill"
                style={{
                  width: `${correctRate}%`,
                  backgroundColor: getAccuracyColor(correctRate),
                }}
              />
            </div>
            <b>{correctRate}%</b>
          </div>
        );
      })}
    </div>
  );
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

function getAccuracyColor(correctRate: number): string {
  if (correctRate >= STRONG_ACCURACY_THRESHOLD) {
    return CHART_COLORS.success;
  }
  if (correctRate >= PASS_ACCURACY_THRESHOLD) {
    return CHART_COLORS.accuracy;
  }
  if (correctRate > 0) {
    return CHART_COLORS.danger;
  }
  return CHART_COLORS.stable;
}
