import { Skeleton, Spin, Typography } from 'antd';

export function AiResult({
  content,
  isLoading,
  className = 'aiResult',
}: {
  content: string;
  isLoading: boolean;
  className?: string;
}) {
  if (!content && !isLoading) {
    return null;
  }

  return (
    <div className={className} aria-busy={isLoading}>
      {!content && isLoading ? (
        <Skeleton active paragraph={{ rows: 3 }} title={false} />
      ) : (
        <Typography.Paragraph className="aiResultText">{content}</Typography.Paragraph>
      )}
      {content && isLoading && <Spin size="small" />}
    </div>
  );
}
