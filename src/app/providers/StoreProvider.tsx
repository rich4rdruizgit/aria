import type { ReactNode } from 'react';

interface StoreProviderProps {
  children: ReactNode;
}

/**
 * Placeholder provider — will initialize Zustand stores on mount
 * once stores are implemented. For now, a transparent wrapper.
 */
export function StoreProvider({ children }: StoreProviderProps) {
  return <>{children}</>;
}
