
import type { ReactNode } from 'react';
import { Empty } from 'antd';
import { PageHeader } from './PageHeader';

export function EmptyPanel({
  title,
  text,
  actions,
}: {
  title: string;
  text: string;
  actions?: ReactNode;
}) {
  return (
    <section>
      <PageHeader title={title} />
      <div className="emptyPanel">
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={text} />
        {actions && <div className="emptyPanelActions">{actions}</div>}
      </div>
    </section>
  );
}
