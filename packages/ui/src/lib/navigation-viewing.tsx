import { useMemo, useState, type ReactNode } from 'react';
import { NavigationViewingContext } from './navigation-viewing-context';

export function NavigationViewingProvider({
  initial,
  children,
}: {
  initial: string;
  children: ReactNode;
}) {
  const [viewing, setViewing] = useState(initial);
  const value = useMemo(() => ({ viewing, setViewing }), [viewing]);
  return (
    <NavigationViewingContext.Provider value={value}>
      {children}
    </NavigationViewingContext.Provider>
  );
}
