import { browser } from 'wxt/browser';
import type { BookmarkSource } from '@oripel/core/bookmarks';

export const nativeBookmarks: BookmarkSource = {
  kind: 'extension',
  getScope: async () => {
    const scope: unknown = await browser.runtime.sendMessage({
      type: 'fff-bookmark-scope',
    });
    if (typeof scope !== 'string' || !scope)
      throw new Error('无法读取当前浏览器的书签状态标识。');
    return scope;
  },
  hasPermission: () =>
    browser.permissions.contains({ permissions: ['bookmarks'] }),
  requestPermission: () =>
    browser.permissions.request({ permissions: ['bookmarks'] }),
  getTree: () => {
    if (typeof browser.bookmarks?.getTree !== 'function')
      return Promise.reject(
        new Error('当前浏览器的书签 API 不可用，请检查扩展权限。'),
      );
    return browser.bookmarks.getTree();
  },
  writer: {
    create: (details) => browser.bookmarks.create(details),
    update: (id, changes) => browser.bookmarks.update(id, changes),
    remove: (id) => browser.bookmarks.remove(id),
    removeTree: (id) => browser.bookmarks.removeTree(id),
    move: (id, destination) => browser.bookmarks.move(id, destination),
  },
  onPermissionChange(listener) {
    const added = ({ permissions }: { permissions?: string[] }) => {
      if (permissions?.includes('bookmarks')) listener(true);
    };
    const removed = ({ permissions }: { permissions?: string[] }) => {
      if (permissions?.includes('bookmarks')) listener(false);
    };
    browser.permissions.onAdded.addListener(added);
    browser.permissions.onRemoved.addListener(removed);
    return () => {
      browser.permissions.onAdded.removeListener(added);
      browser.permissions.onRemoved.removeListener(removed);
    };
  },
  onChange(listener) {
    const events = [
      browser.bookmarks.onCreated,
      browser.bookmarks.onChanged,
      browser.bookmarks.onRemoved,
      browser.bookmarks.onMoved,
      browser.bookmarks.onChildrenReordered,
      browser.bookmarks.onImportEnded,
    ];
    const removers: (() => void)[] = [];
    for (const event of events) {
      if (
        typeof event?.addListener !== 'function' ||
        typeof event?.removeListener !== 'function'
      )
        continue;
      // Firefox can invalidate API event objects after permission revocation.
      // Capture the remover while authorized, and never let cleanup block clearing.
      const remove = event.removeListener.bind(event);
      event.addListener(listener);
      removers.push(() => {
        try {
          remove(listener);
        } catch {
          /* revoked API */
        }
      });
    }
    return () => {
      for (const remove of removers) remove();
    };
  },
};
