import { useEffect, useState, type ReactNode } from 'react';
import {
  createBookmarkStore,
  type BookmarkSource,
} from '@oripel/core/bookmarks';
import { BookmarkContext } from './bookmark-context';

export function BookmarkProvider({
  source,
  children,
}: {
  source?: BookmarkSource;
  children: ReactNode;
}) {
  const [store] = useState(() => createBookmarkStore(source));
  useEffect(() => {
    const stop = store.start();
    // A restored/frozen tab also rechecks optional permissions on return.
    const refresh = () => {
      void store.refresh();
    };
    window.addEventListener('focus', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      stop();
    };
  }, [store]);
  return (
    <BookmarkContext.Provider value={store}>
      {children}
    </BookmarkContext.Provider>
  );
}
