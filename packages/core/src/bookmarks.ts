/** Read-only boundary: no bookmark create/update/move/remove methods. */
export interface NativeBookmark {
  id: string;
  parentId?: string;
  index?: number;
  title: string;
  url?: string;
  type?: string;
  unmodifiable?: string;
  folderType?: string;
  children?: NativeBookmark[];
}
interface BookmarkBase {
  id: string;
  name: string;
  parentId?: string;
  index?: number;
  unmodifiable?: string;
  folderType?: string;
}
export interface BookmarkLink extends BookmarkBase {
  kind: 'bookmark';
  url: string;
}
export interface BookmarkDirectory extends BookmarkBase {
  kind: 'folder';
  children: BookmarkNode[];
}
export interface BookmarkSeparator extends BookmarkBase {
  kind: 'separator';
}
export type BookmarkNode = BookmarkLink | BookmarkDirectory | BookmarkSeparator;

export interface BookmarkSource {
  kind: 'extension' | 'mock';
  getScope(): Promise<string>;
  hasPermission(): Promise<boolean>;
  requestPermission(): Promise<boolean>;
  getTree(): Promise<NativeBookmark[]>;
  onPermissionChange(listener: (allowed: boolean) => void): () => void;
  onChange(listener: () => void): () => void;
}
export interface BookmarkSnapshot {
  status: 'unavailable' | 'permission' | 'loading' | 'ready' | 'error';
  nodes: BookmarkNode[];
  scope: string;
  error: string;
  mock: boolean;
}

export function convertBookmarks(
  tree: readonly NativeBookmark[],
): BookmarkNode[] {
  const result: BookmarkNode[] = [];
  const pending = tree.map((raw) => ({ raw, into: result })).reverse();
  while (pending.length) {
    const { raw, into } = pending.pop()!;
    const { children: rawChildren, title, url, type, ...base } = raw;
    if (type === 'separator')
      into.push({ ...base, name: title, kind: 'separator' });
    else if (typeof url === 'string')
      into.push({ ...base, name: title || url, kind: 'bookmark', url });
    else {
      const children: BookmarkNode[] = [];
      into.push({
        ...base,
        name: title || '未命名文件夹',
        kind: 'folder',
        children,
      });
      for (const child of [...(rawChildren ?? [])].reverse())
        pending.push({ raw: child, into: children });
    }
  }
  return result;
}

// The API's invisible root is not a user folder. Keep all browser-owned folders
// beneath it, including toolbar/menu/other/managed nodes, in their original order.
export function bookmarkRoots(
  nodes: readonly BookmarkNode[],
): readonly BookmarkNode[] {
  return nodes.flatMap((node) =>
    node.kind === 'folder' && node.parentId === undefined
      ? node.children
      : [node],
  );
}

export function bookmarkLinks(nodes: readonly BookmarkNode[]): BookmarkLink[] {
  const result: BookmarkLink[] = [];
  const pending = [...nodes].reverse();
  while (pending.length) {
    const node = pending.pop()!;
    if (node.kind === 'bookmark') result.push(node);
    else if (node.kind === 'folder')
      pending.push(...[...node.children].reverse());
  }
  return result;
}

// Keep special URLs unchanged. Bookmarklets/active data are displayed as disabled
// text, never executed inside the extension or offered as executable search hits.
export function canOpenBookmark(url: string): boolean {
  try {
    return !['javascript:', 'vbscript:', 'data:', 'place:'].includes(
      new URL(url).protocol,
    );
  } catch {
    return false;
  }
}

export function bookmarkFolderKey(scope: string, id: string): string {
  return scope ? `native:${scope}:${id}` : id;
}

export function createBookmarkStore(source?: BookmarkSource) {
  let snapshot: BookmarkSnapshot = {
    status: source ? 'loading' : 'unavailable',
    nodes: [],
    scope: '',
    error: '',
    mock: source?.kind === 'mock',
  };
  const listeners = new Set<() => void>();
  let active = false;
  let epoch = 0;
  let readingEpoch: number | null = null;
  let dirty = false;
  let unsubscribeTree: (() => void) | undefined;
  let unsubscribePermission: (() => void) | undefined;
  const publish = (patch: Partial<BookmarkSnapshot>) => {
    snapshot = { ...snapshot, ...patch };
    listeners.forEach((listener) => listener());
  };
  const fail = (error: unknown) =>
    publish({
      status: 'error',
      error: error instanceof Error ? error.message : '浏览器书签读取失败。',
    });
  function detachTree() {
    const unsubscribe = unsubscribeTree;
    unsubscribeTree = undefined;
    try {
      unsubscribe?.();
    } catch {
      /* revoked browser API handles */
    }
  }
  async function drain() {
    if (!active || !source || readingEpoch === epoch) return;
    const ticket = epoch;
    readingEpoch = ticket;
    try {
      while (active && ticket === epoch && dirty) {
        dirty = false;
        const tree = await source.getTree();
        if (active && ticket === epoch && !dirty)
          publish({
            status: 'ready',
            nodes: convertBookmarks(tree),
            error: '',
          });
      }
    } catch (error) {
      if (active && ticket === epoch) fail(error);
    } finally {
      if (readingEpoch === ticket) readingEpoch = null;
      if (active && dirty) void drain();
    }
  }
  function changed() {
    dirty = true;
    // One read per burst; a change during a read invalidates that result and
    // triggers one more read, so a late response cannot overwrite newer data.
    queueMicrotask(() => {
      void drain();
    });
  }
  async function refresh() {
    if (!active || !source) return;
    const ticket = ++epoch;
    dirty = false;
    detachTree();
    try {
      if (!(await source.hasPermission())) {
        if (active && ticket === epoch)
          publish({ status: 'permission', nodes: [], scope: '', error: '' });
        return;
      }
      const scope = await source.getScope();
      if (!active || ticket !== epoch) return;
      publish({
        scope,
        status:
          snapshot.scope === scope && snapshot.status === 'ready'
            ? 'ready'
            : 'loading',
        error: '',
      });
      unsubscribeTree = source.onChange(changed);
      changed();
    } catch (error) {
      if (active && ticket === epoch) fail(error);
    }
  }
  // Called directly from the click handler: do not await a permission probe or
  // profile lookup before requestPermission, which must retain user activation.
  function requestPermission() {
    if (!source) return;
    try {
      const permission = source.requestPermission();
      void permission
        .then((allowed) => {
          if (!active) return;
          if (allowed) void refresh();
          else
            publish({
              status: 'permission',
              nodes: [],
              error: '未获得书签权限，可再次授权。',
            });
        })
        .catch((error: unknown) => {
          if (active) fail(error);
        });
    } catch (error) {
      if (active) fail(error);
    }
  }
  return {
    getSnapshot: () => snapshot,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    refresh,
    requestPermission,
    start() {
      active = true;
      try {
        unsubscribePermission = source?.onPermissionChange((allowed) => {
          // Clear immediately on revocation, including in-flight read results.
          if (!allowed) {
            epoch++;
            dirty = false;
            detachTree();
            publish({ status: 'permission', nodes: [], scope: '', error: '' });
          } else void refresh();
        });
      } catch (error) {
        fail(error);
      }
      void refresh();
      return () => {
        active = false;
        epoch++;
        dirty = false;
        detachTree();
        unsubscribePermission?.();
      };
    },
  };
}
