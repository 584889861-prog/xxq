import { history } from '@@/exports';
import { Typography } from 'antd';
import { APP_BUILD_VERSION, APP_VERSION } from '../buildInfo';
import { getViewPath } from './navigation';

interface BuildVersionProps {
  className?: string;
}

export function BuildVersion({ className }: BuildVersionProps) {
  return (
    <Typography.Link
      className={getBuildVersionClassName(className)}
      aria-label={`当前应用版本 ${APP_VERSION}，构建版本 ${APP_BUILD_VERSION}`}
      onClick={() => history.push(getViewPath('updates'))}
    >
      版本 {APP_VERSION}
    </Typography.Link>
  );
}

function getBuildVersionClassName(className?: string): string {
  return ['buildVersion', className].filter(Boolean).join(' ');
}
