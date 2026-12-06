import { createContext, useContext, useSyncExternalStore } from 'react';
import {
  createBookmarkStore,
  visibleSidebarBookmarks,
} from '@oripel/core/bookmarks';
import { usePreferencesSelector } from './use-preferences';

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
    setupWorkspace: store.setupWorkspace,
  };
}

export function useSidebarBookmarks() {
  const bookmarks = useBookmarks();
  const mode = usePreferencesSelector((prefs) => prefs.bookmarkWorkspace);
  const folderId = usePreferencesSelector(
    (prefs) => prefs.bookmarkWorkspaceFolderId,
  );
  return {
    ...bookmarks,
    nodes: visibleSidebarBookmarks(bookmarks.nodes, mode, folderId),
  };
}
