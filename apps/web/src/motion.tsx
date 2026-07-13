import { type ReactNode, useEffect, useState } from 'react';

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
const MEDIA_QUERY_CHANGE_EVENT = 'change';
const MOTION_PAGE_ENTER_CLASS = 'motionPageEnter';
const MOTION_LIST_ENTER_CLASS = 'motionListEnter';
const MOTION_VALUE_ENTER_CLASS = 'motionValueEnter';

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
  return (
    <div
      key={motionKey}
      className={combineClassNames(className, !prefersReducedMotion && MOTION_PAGE_ENTER_CLASS)}
    >
      {children}
    </div>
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
  return (
    <div
      className={combineClassNames(className, !prefersReducedMotion && MOTION_LIST_ENTER_CLASS, !prefersReducedMotion && `motionList-${type}`)}
    >
      {children}
    </div>
  );
}

export function MotionValue({ value }: { value: string | number }) {
  const prefersReducedMotion = usePrefersReducedMotion();
  return (
    <span
      key={String(value)}
      className={combineClassNames(!prefersReducedMotion && MOTION_VALUE_ENTER_CLASS)}
    >
      {value}
    </span>
  );
}

export function usePrefersReducedMotion(): boolean {
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(getPrefersReducedMotion);

  useEffect(() => {
    const reducedMotionMediaQueryList = getReducedMotionMediaQueryList();
    if (!reducedMotionMediaQueryList) {
      return undefined;
    }

    function handleMotionPreferenceChange(event: MediaQueryListEvent) {
      if (isMediaQueryListEvent(event)) {
        setPrefersReducedMotion(event.matches);
      }
    }

    reducedMotionMediaQueryList.addEventListener(MEDIA_QUERY_CHANGE_EVENT, handleMotionPreferenceChange);
    return () => reducedMotionMediaQueryList.removeEventListener(MEDIA_QUERY_CHANGE_EVENT, handleMotionPreferenceChange);
  }, []);

  return prefersReducedMotion;
}

function getPrefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

function getReducedMotionMediaQueryList(): MediaQueryList | null {
  if (typeof window === 'undefined') {
    return null;
  }

  return window.matchMedia(REDUCED_MOTION_QUERY);
}

function isMediaQueryListEvent(event: Event): event is MediaQueryListEvent {
  return 'matches' in event;
}

function combineClassNames(...classNames: Array<string | false | undefined>): string {
  return classNames.filter(Boolean).join(' ');
}
