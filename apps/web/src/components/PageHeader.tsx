
import type { ReactNode } from 'react';
import { Space, Typography } from 'antd';

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <header className="pageHeader">
      <Space className="pageHeaderCopy" direction="vertical" size={4}>
        <Typography.Title className="pageHeaderTitle" level={1}>{title}</Typography.Title>
        {subtitle && <Typography.Text className="pageHeaderSubtitle" type="secondary">{subtitle}</Typography.Text>}
      </Space>
      {action}
    </header>
  );
}
