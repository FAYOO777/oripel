import { createContext, useContext, useSyncExternalStore } from 'react';

interface NavigationViewingStore {
  getSnapshot: () => string;
  subscribe: (listener: () => void) => () => void;
  setViewing: (id: string) => void;
}

export const NavigationViewingContext =
  createContext<NavigationViewingStore | null>(null);

const unsubscribe = () => () => {};
const noSelection = () => undefined;

export function useNavigationViewing(subscribed = true) {
  const store = useContext(NavigationViewingContext);
  const viewing = useSyncExternalStore(
    subscribed && store ? store.subscribe : unsubscribe,
    subscribed && store ? store.getSnapshot : noSelection,
    noSelection,
  );
  return store && viewing !== undefined
    ? { viewing, setViewing: store.setViewing }
    : null;
}
