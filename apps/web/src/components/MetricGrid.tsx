import { Card, Col, Row, Statistic } from 'antd';
import { MotionValue } from '../motion';

const METRIC_GRID_GUTTER: [number, number] = [14, 14];
const METRIC_COLUMN_SPAN = {
  xs: 12,
  sm: 12,
  md: 8,
  lg: 6,
  xl: 6,
} as const;

export interface MetricGridItem {
  key: string;
  label: string;
  value: string | number;
}

export function MetricGrid({ items }: { items: MetricGridItem[] }) {
  return (
    <Row className="metricGrid" gutter={METRIC_GRID_GUTTER}>
      {items.map((item) => (
        <Col key={item.key} {...METRIC_COLUMN_SPAN}>
          <Card className="metric" bordered>
            <Statistic title={item.label} value={item.value} valueRender={() => <MotionValue value={item.value} />} />
          </Card>
        </Col>
      ))}
    </Row>
  );
}
