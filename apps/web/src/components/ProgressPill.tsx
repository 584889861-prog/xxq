
import { Progress, Tag } from 'antd';
import { MotionValue } from '../motion';

export function ProgressPill({ value }: { value: number }) {
  return (
    <span className="progressPill">
      <Progress type="circle" percent={value} size={18} showInfo={false} />
      <Tag color="success"><MotionValue value={`${value}%`} /></Tag>
    </span>
  );
}
