/** Native browser nodes remain the only source of bookmark content. */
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
  writer?: BookmarkWriter;
}
export interface BookmarkWriter {
  create(details: {
    parentId: string;
    title: string;
    url?: string;
  }): Promise<unknown>;
  update(
    id: string,
    changes: { title: string; url?: string },
  ): Promise<unknown>;
  remove(id: string): Promise<void>;
  removeTree(id: string): Promise<void>;
}
export type BookmarkMutation =
  | { type: 'create'; parentId: string; title: string; url?: string }
  | { type: 'update'; id: string; title: string; url?: string }
  | { type: 'delete'; id: string; confirmedDescendants: string[] };

// Capabilities derive from actual ancestry/metadata, never browser-specific IDs.
export function bookmarkEntries(nodes: readonly BookmarkNode[]) {
  const entries: {
    node: BookmarkNode;
    depth: number;
    path: string;
    protected: boolean;
    editable: boolean;
    canAdd: boolean;
  }[] = [];
  const roots = new Set(
    nodes.filter((n) => n.parentId === undefined).map((n) => n.id),
  );
  const pending = [...nodes]
    .reverse()
    .map((node) => ({ node, depth: 0, path: '', locked: false }));
  while (pending.length) {
    const { node, depth, path, locked } = pending.pop()!;
    const readOnly =
      locked || Boolean(node.unmodifiable) || node.folderType === 'managed';
    const system =
      roots.has(node.id) ||
      roots.has(node.parentId ?? '') ||
      Boolean(node.folderType);
    const nextPath = roots.has(node.id)
      ? ''
      : path
        ? `${path} / ${node.name}`
        : node.name;
    entries.push({
      node,
      depth,
      path: nextPath,
      protected: readOnly || system,
      editable: !readOnly && !system && node.kind !== 'separator',
      canAdd: !readOnly && !roots.has(node.id) && node.kind === 'folder',
    });
    if (node.kind === 'folder')
      for (const child of [...node.children].reverse())
        pending.push({
          node: child,
          depth: depth + 1,
          path: nextPath,
          locked: readOnly,
        });
  }
  return entries;
}

export function bookmarkDescendants(node: BookmarkNode): string[] {
  const ids: string[] = [];
  const pending = node.kind === 'folder' ? [...node.children] : [];
  while (pending.length) {
    const child = pending.pop()!;
    ids.push(child.id);
    if (child.kind === 'folder') pending.push(...child.children);
  }
  return ids.sort();
}

export function isHttpBookmark(url: string) {
  try {
    const parsed = new URL(url);
    return (
      /^https?:\/\//i.test(url) &&
      /^https?:$/.test(parsed.protocol) &&
      Boolean(parsed.hostname)
    );
  } catch {
    return false;
  }
}

export async function writeBookmark(
  source: BookmarkSource,
  command: BookmarkMutation,
) {
  if (source.kind !== 'extension' || !source.writer)
    throw new Error('当前环境不支持修改浏览器书签。');
  if (!(await source.hasPermission()))
    throw new Error('书签权限已撤销，请重新授权。');
  const entries = bookmarkEntries(convertBookmarks(await source.getTree()));
  if (command.type === 'create') {
    if (!command.title.trim()) throw new Error('请输入名称。');
    if (!entries.some((e) => e.node.id === command.parentId && e.canAdd))
      throw new Error('目标文件夹已不存在或不可写，请重新选择。');
    if (command.url !== undefined && !isHttpBookmark(command.url))
      throw new Error('新书签只支持有效的 HTTP / HTTPS 网址。');
    await source.writer.create({
      parentId: command.parentId,
      title: command.title,
      ...(command.url !== undefined ? { url: command.url } : {}),
    });
    return;
  }
  const entry = entries.find((e) => e.node.id === command.id);
  if (!entry) throw new Error('该项目已被其他页面删除，请关闭后重新选择。');
  if (!entry.editable)
    throw new Error('浏览器系统节点或受保护节点不能修改或删除。');
  if (command.type === 'update') {
    if (!command.title.trim()) throw new Error('请输入名称。');
    if (
      command.url !== undefined &&
      (entry.node.kind !== 'bookmark' ||
        (command.url !== entry.node.url &&
          (!isHttpBookmark(entry.node.url) || !isHttpBookmark(command.url))))
    )
      throw new Error(
        '特殊协议书签仅支持修改名称，网址保持原样；其他网址仅支持 HTTP / HTTPS。',
      );
    // Omitting an unchanged URL preserves special/valid native data byte for byte.
    await source.writer.update(command.id, {
      title: command.title,
      ...(entry.node.kind === 'bookmark' &&
      command.url !== undefined &&
      command.url !== entry.node.url
        ? { url: command.url }
        : {}),
    });
    return;
  }
  const ids = bookmarkDescendants(entry.node);
  if (ids.join('\0') !== [...command.confirmedDescendants].sort().join('\0'))
    throw new Error('文件夹内容已变化，请取消并重新确认删除。');
  const descendants = new Set(ids);
  if (entries.some((e) => descendants.has(e.node.id) && e.protected))
    throw new Error('文件夹包含受保护节点，不能递归删除。');
  if (entry.node.kind === 'folder') await source.writer.removeTree(command.id);
  else await source.writer.remove(command.id);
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
    canWrite: source?.kind === 'extension' && Boolean(source.writer),
    async mutate(command: BookmarkMutation) {
      if (!source) throw new Error('浏览器书签仅在扩展中可修改。');
      try {
        await writeBookmark(source, command);
        // Events and the explicit invalidation share the same coalesced read path.
        changed();
      } catch (error) {
        if (!(await source.hasPermission().catch(() => false))) await refresh();
        throw error;
      }
    },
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
