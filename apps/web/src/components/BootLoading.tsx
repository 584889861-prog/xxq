import type { ReactNode } from 'react';

const MIN_BOOT_LOADING_PROGRESS = 0;
const MAX_BOOT_LOADING_PROGRESS = 100;
const DEFAULT_BOOT_LOADING_TEXT = '正在加载人工智能训练师题库';

export const BOOT_LOADING_PROGRESS = {
  routeModule: 64,
  bootstrapData: 86,
  routeAssets: 94,
  slowRouteAssets: 98,
} as const;

interface BootLoadingProps {
  action?: ReactNode;
  progress: number;
  text?: string;
}

export function BootLoading({
  action,
  progress,
  text = DEFAULT_BOOT_LOADING_TEXT,
}: BootLoadingProps) {
  const normalizedProgress = normalizeBootLoadingProgress(progress);

  return (
    <div className="appBootLoading" role="status" aria-live="polite">
      <div className="appBootLoadingMark">AI TRAINER</div>
      <div className="appBootLoadingText">{text}</div>
      <div
        className="appBootLoadingBar"
        role="progressbar"
        aria-label="加载进度"
        aria-valuemin={MIN_BOOT_LOADING_PROGRESS}
        aria-valuemax={MAX_BOOT_LOADING_PROGRESS}
        aria-valuenow={normalizedProgress}
      >
        <span style={{ width: `${normalizedProgress}%` }} />
      </div>
      <div className="appBootLoadingProgress">{normalizedProgress}%</div>
      {action && <div className="appBootLoadingAction">{action}</div>}
    </div>
  );
}

function normalizeBootLoadingProgress(progress: number): number {
  if (!Number.isFinite(progress)) {
    return MIN_BOOT_LOADING_PROGRESS;
  }
  return Math.min(MAX_BOOT_LOADING_PROGRESS, Math.max(MIN_BOOT_LOADING_PROGRESS, Math.round(progress)));
}
