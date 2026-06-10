import { ReactNode, useState } from 'react';
import { useEventListener } from 'ahooks';
import QueueAnim from 'rc-queue-anim';
import TweenOne from 'rc-tween-one';

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
const MEDIA_QUERY_CHANGE_EVENT = 'change';
const PAGE_MOTION_DURATION_MS = 260;
const LIST_MOTION_DURATION_MS = 240;
const LIST_MOTION_INTERVAL_MS = 36;
const VALUE_MOTION_DURATION_MS = 220;
const PAGE_MOTION_Y_OFFSET = 12;
const LIST_MOTION_Y_OFFSET = 10;

export function MotionPage({
  motionKey,
  children,
  className = 'motionPage'
}: {
  motionKey: string;
  children: ReactNode;
  className?: string;
}) {
  const prefersReducedMotion = usePrefersReducedMotion();
  if (prefersReducedMotion) {
    return <div className={className}>{children}</div>;
  }

  return (
    <TweenOne
      key={motionKey}
      component="div"
      className={className}
      animation={{ opacity: 0, y: PAGE_MOTION_Y_OFFSET, duration: PAGE_MOTION_DURATION_MS, ease: 'easeOutQuad', type: 'from' }}
    >
      {children}
    </TweenOne>
  );
}

export function MotionList({
  children,
  className,
  type = 'bottom',
}: {
  children: ReactNode;
  className: string;
  type?: 'alpha' | 'left' | 'right' | 'top' | 'bottom' | 'scale';
}) {
  const prefersReducedMotion = usePrefersReducedMotion();
  if (prefersReducedMotion) {
    return <div className={className}>{children}</div>;
  }

  return (
    <QueueAnim
      component="div"
      className={className}
      type={type}
      animConfig={[
        { opacity: [1, 0], translateY: [0, LIST_MOTION_Y_OFFSET] },
        { opacity: [1, 0], translateY: [0, LIST_MOTION_Y_OFFSET] },
      ]}
      duration={LIST_MOTION_DURATION_MS}
      interval={LIST_MOTION_INTERVAL_MS}
      ease="easeOutQuad"
      appear
    >
      {children}
    </QueueAnim>
  );
}

export function MotionValue({ value }: { value: string | number }) {
  const prefersReducedMotion = usePrefersReducedMotion();
  if (prefersReducedMotion) {
    return <span>{value}</span>;
  }

  return (
    <TweenOne
      key={String(value)}
      component="span"
      animation={{ opacity: 0, scale: 0.96, duration: VALUE_MOTION_DURATION_MS, ease: 'easeOutQuad', type: 'from' }}
    >
      {value}
    </TweenOne>
  );
}

function usePrefersReducedMotion(): boolean {
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(getPrefersReducedMotion);

  useEventListener(MEDIA_QUERY_CHANGE_EVENT, (event) => {
    setPrefersReducedMotion((event as MediaQueryListEvent).matches);
  }, { target: getReducedMotionMediaQueryList });

  return prefersReducedMotion;
}

function getPrefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

function getReducedMotionMediaQueryList(): Window | undefined {
  if (typeof window === 'undefined') {
    return undefined;
  }

  return window.matchMedia(REDUCED_MOTION_QUERY) as unknown as Window;
}
