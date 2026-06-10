import { createContext, useContext, type ReactNode } from 'react';
import type { useAppController } from './useAppController';

export type AppControllerValue = ReturnType<typeof useAppController>;

const AppControllerContext = createContext<AppControllerValue | null>(null);

export function AppControllerProvider({
  children,
  value,
}: {
  children: ReactNode;
  value: AppControllerValue;
}) {
  return (
    <AppControllerContext.Provider value={value}>
      {children}
    </AppControllerContext.Provider>
  );
}

export function useAppControllerContext(): AppControllerValue {
  const controller = useContext(AppControllerContext);
  if (!controller) {
    throw new Error('useAppControllerContext must be used inside AppControllerProvider');
  }
  return controller;
}
