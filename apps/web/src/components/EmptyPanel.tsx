
import { Empty } from 'antd';
import { PageHeader } from './PageHeader';

export function EmptyPanel({ title, text }: { title: string; text: string }) {
  return (
    <section>
      <PageHeader title={title} />
      <div className="emptyPanel">
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={text} />
      </div>
    </section>
  );
}
