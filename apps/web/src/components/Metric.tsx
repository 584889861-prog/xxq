
import { Card, Statistic } from 'antd';
import { MotionValue } from '../motion';

export function Metric({ label, value }: { label: string; value: string | number }) {
  return (
    <Card className="metric" bordered>
      <Statistic title={label} value={value} valueRender={() => <MotionValue value={value} />} />
    </Card>
  );
}
