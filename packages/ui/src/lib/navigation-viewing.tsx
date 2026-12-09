import { useState, type ReactNode } from 'react';
import { NavigationViewingContext } from './navigation-viewing-context';

export function NavigationViewingProvider({
  initial,
  children,
}: {
  initial: string;
  children: ReactNode;
}) {
  const [store] = useState(() => {
    let viewing = initial;
    const listeners = new Set<() => void>();
    return {
      getSnapshot: () => viewing,
      subscribe(listener: () => void) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      setViewing(id: string) {
        if (id === viewing) return;
        viewing = id;
        for (const listener of listeners) listener();
      },
    };
  });
  return (
    <NavigationViewingContext.Provider value={store}>
      {children}
    </NavigationViewingContext.Provider>
  );
}
