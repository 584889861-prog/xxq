import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';
import { CHART_COLORS, CHART_PERCENT_MIN } from '../appConstants';
import { clampPercent } from '../utils/questionHelpers';

export interface ProgressRailListItem {
  key: string;
  label: string;
  percent: number;
  meta?: string;
  ariaLabel?: string;
}

export interface ProgressRailColorStop {
  minPercent: number;
  color: string;
}

interface ProgressRailListProps {
  ariaLabel?: string;
  className?: string;
  colorStops?: readonly ProgressRailColorStop[];
  data: ProgressRailListItem[];
  emptyText?: string;
  getItemClassName?: (item: ProgressRailListItem, safePercent: number) => string | undefined;
  onItemClick?: (item: ProgressRailListItem) => void;
  renderMeta?: (item: ProgressRailListItem, safePercent: number) => ReactNode;
  renderValue?: (item: ProgressRailListItem, safePercent: number) => ReactNode;
}

type ProgressRailFillStyle = CSSProperties & {
  '--progress-rail-color': string;
  '--progress-rail-percent': string;
};

const STRONG_PROGRESS_MIN_PERCENT = 85;
const STABLE_PROGRESS_MIN_PERCENT = 60;
const LOW_PROGRESS_MIN_PERCENT = 1;
const KEYBOARD_ACTIVATE_KEYS = new Set(['Enter', ' ']);

export const DEFAULT_PROGRESS_RAIL_COLOR_STOPS: readonly ProgressRailColorStop[] = [
  { minPercent: STRONG_PROGRESS_MIN_PERCENT, color: CHART_COLORS.success },
  { minPercent: STABLE_PROGRESS_MIN_PERCENT, color: CHART_COLORS.accuracy },
  { minPercent: LOW_PROGRESS_MIN_PERCENT, color: CHART_COLORS.danger },
  { minPercent: CHART_PERCENT_MIN, color: CHART_COLORS.stable },
];

export function ProgressRailList({
  ariaLabel,
  className,
  colorStops = DEFAULT_PROGRESS_RAIL_COLOR_STOPS,
  data,
  emptyText = '暂无数据',
  getItemClassName,
  onItemClick,
  renderMeta = renderDefaultProgressRailMeta,
  renderValue = renderDefaultProgressRailValue,
}: ProgressRailListProps) {
  if (data.length === 0) {
    return <span className="emptyText">{emptyText}</span>;
  }

  return (
    <div className={getProgressRailListClassName(className)} role="list" aria-label={ariaLabel}>
      {data.map((item) => {
        const safePercent = clampPercent(item.percent);
        const itemClassName = getProgressRailItemClassName(item, safePercent, getItemClassName, Boolean(onItemClick));
        const itemContent = (
          <>
            {renderMeta(item, safePercent)}
            <div className="progressRailTrack">
              <span
                className="progressRailFill"
                style={getProgressRailFillStyle(safePercent, colorStops)}
              />
            </div>
            <b>{renderValue(item, safePercent)}</b>
          </>
        );

        if (onItemClick) {
          return (
            <div
              key={item.key}
              className={itemClassName}
              role="button"
              tabIndex={0}
              aria-label={item.ariaLabel ?? `${item.label}${safePercent}%`}
              onClick={() => onItemClick(item)}
              onKeyDown={(event) => handleProgressRailItemKeyDown(event, item, onItemClick)}
            >
              {itemContent}
            </div>
          );
        }

        return (
          <div
            key={item.key}
            className={itemClassName}
            role="listitem"
            aria-label={item.ariaLabel ?? `${item.label}${safePercent}%`}
          >
            {itemContent}
          </div>
        );
      })}
    </div>
  );
}

function renderDefaultProgressRailMeta(item: ProgressRailListItem): ReactNode {
  return (
    <div className="progressRailMeta">
      <strong>{item.label}</strong>
      {item.meta && <span>{item.meta}</span>}
    </div>
  );
}

function renderDefaultProgressRailValue(_item: ProgressRailListItem, safePercent: number): ReactNode {
  return `${safePercent}%`;
}

function handleProgressRailItemKeyDown(
  event: KeyboardEvent<HTMLDivElement>,
  item: ProgressRailListItem,
  onItemClick: (item: ProgressRailListItem) => void,
): void {
  if (!KEYBOARD_ACTIVATE_KEYS.has(event.key)) {
    return;
  }

  event.preventDefault();
  onItemClick(item);
}

function getProgressRailListClassName(className?: string): string {
  return ['progressRailList', className].filter(Boolean).join(' ');
}

function getProgressRailItemClassName(
  item: ProgressRailListItem,
  safePercent: number,
  getItemClassName: ProgressRailListProps['getItemClassName'],
  isInteractive: boolean,
): string {
  return [
    'progressRailItem',
    isInteractive ? 'progressRailItemInteractive' : '',
    getItemClassName?.(item, safePercent) ?? '',
  ].filter(Boolean).join(' ');
}

function getProgressRailFillStyle(
  safePercent: number,
  colorStops: readonly ProgressRailColorStop[],
): ProgressRailFillStyle {
  return {
    '--progress-rail-percent': `${safePercent}%`,
    '--progress-rail-color': getProgressRailColor(safePercent, colorStops),
  };
}

function getProgressRailColor(percent: number, colorStops: readonly ProgressRailColorStop[]): string {
  const sortedColorStops = [...colorStops].sort((left, right) => right.minPercent - left.minPercent);
  return sortedColorStops.find((item) => percent >= item.minPercent)?.color ?? CHART_COLORS.stable;
}
