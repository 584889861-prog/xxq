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

export interface MetricGridItem {
  key: string;
  label: string;
  value: string | number;
  description?: string;
  progressPercent?: number;
  accentColor?: string;
}

export function MetricGrid({ items }: { items: MetricGridItem[] }) {
  return (
    <Row className="metricGrid" gutter={METRIC_GRID_GUTTER}>
      {items.map((item) => (
        <Col key={item.key} {...METRIC_COLUMN_SPAN}>
          <Card className="metric" bordered>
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
      ))}
    </Row>
  );
}
