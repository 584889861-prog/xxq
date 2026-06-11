import { APP_BUILD_VERSION } from '../buildInfo';

interface BuildVersionProps {
  className?: string;
}

export function BuildVersion({ className }: BuildVersionProps) {
  return (
    <span
      className={getBuildVersionClassName(className)}
      aria-label={`当前构建版本 ${APP_BUILD_VERSION}`}
    >
      版本 {APP_BUILD_VERSION}
    </span>
  );
}

function getBuildVersionClassName(className?: string): string {
  return ['buildVersion', className].filter(Boolean).join(' ');
}
