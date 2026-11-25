import { createContext, useContext, useSyncExternalStore } from 'react';
import { createBookmarkStore } from '@oripel/core/bookmarks';

export const BookmarkContext = createContext(createBookmarkStore());

export function useBookmarks() {
  const store = useContext(BookmarkContext);
  const snapshot = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getSnapshot,
  );
  return {
    ...snapshot,
    requestPermission: store.requestPermission,
    refresh: store.refresh,
    canWrite: store.canWrite,
    canMove: store.canMove,
    mutate: store.mutate,
    executePlan: store.executePlan,
  };
}
