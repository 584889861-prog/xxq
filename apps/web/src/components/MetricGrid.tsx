import type { KeyboardEvent } from 'react';
import { Card, Col, Row, Statistic } from 'antd';
import { MotionValue } from '../motion';

const METRIC_GRID_GUTTER: [number, number] = [14, 14];
const METRIC_COLUMN_SPAN = {
  xs: 12,
  sm: 12,
  md: 6,
  lg: 4,
  xl: 3,
  xxl: 3,
} as const;
const KEYBOARD_ACTIVATE_KEYS = new Set(['Enter', ' ']);

export interface MetricGridItem {
  key: string;
  label: string;
  value: string | number;
  ariaLabel?: string;
  description?: string;
  onClick?: () => void;
  progressPercent?: number;
  accentColor?: string;
}

export function MetricGrid({ items }: { items: MetricGridItem[] }) {
  return (
    <Row className="metricGrid" gutter={METRIC_GRID_GUTTER}>
      {items.map((item) => {
        const handleMetricClick = item.onClick;

        return (
          <Col key={item.key} {...METRIC_COLUMN_SPAN}>
            <Card
              className={getMetricClassName(item)}
              variant="outlined"
              role={handleMetricClick ? 'button' : undefined}
              tabIndex={handleMetricClick ? 0 : undefined}
              aria-label={handleMetricClick ? item.ariaLabel ?? `${item.label}${item.value}` : undefined}
              onClick={handleMetricClick}
              onKeyDown={handleMetricClick ? (event) => handleMetricKeyDown(event, handleMetricClick) : undefined}
            >
              <Statistic title={item.label} value={item.value} valueRender={() => <MotionValue value={item.value} />} />
              {item.description && <span className="metricDescription">{item.description}</span>}
              {typeof item.progressPercent === 'number' && (
                <span className="metricTrack" aria-hidden="true">
                  <span
                    className="metricTrackFill"
                    style={{
                      width: `${Math.max(0, Math.min(100, item.progressPercent))}%`,
                      background: item.accentColor,
                    }}
                  />
                </span>
              )}
            </Card>
          </Col>
        );
      })}
    </Row>
  );
}

function handleMetricKeyDown(event: KeyboardEvent<HTMLDivElement>, onClick: () => void): void {
  if (!KEYBOARD_ACTIVATE_KEYS.has(event.key)) {
    return;
  }

  event.preventDefault();
  onClick();
}

function getMetricClassName(item: MetricGridItem): string {
  return ['metric', item.onClick ? 'metricInteractive' : ''].filter(Boolean).join(' ');
}
