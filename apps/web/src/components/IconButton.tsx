
import type { ReactNode } from 'react';
import { Button as AntdButton, Tooltip } from 'antd';

export function IconButton({ label, icon, onClick }: { label: string; icon: ReactNode; onClick: () => void | Promise<void> }) {
  return (
    <Tooltip title={label}>
      <AntdButton className="iconButton" icon={icon} onClick={onClick} aria-label={label}>
        {label}
      </AntdButton>
    </Tooltip>
  );
}
