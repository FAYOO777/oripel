import { translate, type AppLanguage } from './i18n';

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
  /** Preserve an empty native title when a plan changes only the URL. */
  nativeTitle?: string;
}
export interface BookmarkDirectory extends BookmarkBase {
  kind: 'folder';
  children: BookmarkNode[];
}
export interface BookmarkSeparator extends BookmarkBase {
  kind: 'separator';
}
export type BookmarkNode = BookmarkLink | BookmarkDirectory | BookmarkSeparator;

export type BookmarkWorkspace = 'native' | 'oripel';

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
  move?(
    id: string,
    destination: { parentId?: string; index?: number },
  ): Promise<unknown>;
}
type BookmarkSort = {
  type: 'sort';
  parentId: string;
  before: readonly string[];
  order: readonly string[];
};
export type BookmarkMutation =
  | { type: 'create'; parentId: string; title: string; url?: string }
  | { type: 'update'; id: string; title: string; url?: string }
  | BookmarkSort
  | { type: 'reorder'; id: string; parentId: string; direction: -1 | 1 }
  | {
      type: 'move';
      id: string;
      parentId: string;
      fromParentId: string;
      placement?: { anchorId: string; side: 'before' | 'after' };
    }
  | { type: 'delete'; id: string; confirmedDescendants: string[] };

// Bookmarks and folders; never recursive removeTree.
export type BookmarkPlanCommand =
  | BookmarkSort
  | { type: 'create'; parentId: string; title: string; url?: string }
  | { type: 'update'; id: string; title: string; url?: string }
  | { type: 'move'; id: string; parentId: string; fromParentId: string }
  | { type: 'delete'; id: string; confirmedDescendants: [] };
export interface BookmarkWritePlan {
  command: BookmarkPlanCommand;
  baseline: string;
}

// Keep separators and protected folders at their original slots. A folder
// containing protected descendants cannot be moved by the browser writer.
export function bookmarkSortChildren(
  entries: ReturnType<typeof bookmarkEntries>,
  parentId: string,
) {
  const parent = entries.find((entry) => entry.node.id === parentId);
  if (!parent?.canAdd || parent.node.kind !== 'folder')
    throw new Error('目标文件夹已不存在或不可写，请重新生成计划。');
  const children = parent.node.children;
  const protectedIds = new Set(
    entries.filter((entry) => entry.protected).map((entry) => entry.node.id),
  );
  const editableIds = new Set(
    entries.filter((entry) => entry.editable).map((entry) => entry.node.id),
  );
  const movable = children.filter(
    (node) =>
      editableIds.has(node.id) &&
      !bookmarkDescendants(node).some((id) => protectedIds.has(id)),
  );
  return { children, movable };
}

const sameBookmarkOrder = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((id, index) => id === b[index]);

function validateBookmarkSort(
  entries: ReturnType<typeof bookmarkEntries>,
  command: BookmarkSort,
) {
  const { children, movable } = bookmarkSortChildren(entries, command.parentId);
  const before = children.map((node) => node.id);
  const movableIds = new Set(movable.map((node) => node.id));
  if (
    !sameBookmarkOrder(before, command.before) ||
    new Set(command.order).size !== before.length ||
    command.order.length !== before.length ||
    command.order.some((id, index) => {
      const current = before[index]!;
      return movableIds.has(current) ? !movableIds.has(id) : id !== current;
    })
  )
    throw new Error('同级书签已变化或排序范围无效，请重新生成计划。');
  return { children, movableIds };
}

/** Compare the target and folder ancestry, without invalidating unrelated links. */
export function bookmarkPlanVersion(
  nodes: readonly BookmarkNode[],
  command: BookmarkPlanCommand,
): string {
  if (
    !['create', 'update', 'move', 'sort', 'delete'].includes(command.type) ||
    (command.type === 'create' &&
      command.url !== undefined &&
      typeof command.url !== 'string') ||
    (command.type === 'move' && 'placement' in command) ||
    (command.type === 'delete' && command.confirmedDescendants.length !== 0)
  )
    throw new Error('书签操作参数无效，不支持递归删除。');
  const entries = bookmarkEntries(nodes);
  const selected = new Set<string>();
  const include = (id: string) => {
    let entry = entries.find((e) => e.node.id === id);
    if (!entry) throw new Error('书签或文件夹已不存在，请重新生成计划。');
    while (entry && !selected.has(entry.node.id)) {
      selected.add(entry.node.id);
      entry = entries.find((e) => e.node.id === entry!.node.parentId);
    }
  };
  if (command.type === 'sort') {
    const { children } = validateBookmarkSort(entries, command);
    include(command.parentId);
    for (const child of children) include(child.id);
  } else if (command.type !== 'create') {
    const target = entries.find((e) => e.node.id === command.id);
    if (!target?.editable || target.node.kind === 'separator')
      throw new Error('仅支持修改可写书签或文件夹，不能修改受保护节点。');
    if (command.type === 'delete' && target.node.kind === 'folder') {
      if (target.node.children.length > 0)
        throw new Error('该书签文件夹非空，请先删除内部书签后再删除空文件夹。');
    }
    include(command.id);
    if (command.type === 'move' && target.node.kind === 'folder') {
      if (
        command.parentId === command.id ||
        bookmarkDescendants(target.node).includes(command.parentId)
      )
        throw new Error('不能将文件夹移动到自身或其子文件夹中。');
    }
  }
  if (command.type === 'create' || command.type === 'move') {
    const destination = entries.find((e) => e.node.id === command.parentId);
    if (!destination?.canAdd)
      throw new Error('目标文件夹已不存在或不可写，请重新生成计划。');
    include(command.parentId);
  }
  return JSON.stringify(
    entries
      .filter((e) => selected.has(e.node.id))
      .map((e) => {
        return {
          id: e.node.id,
          name: e.node.name,
          kind: e.node.kind,
          parentId: e.node.parentId,
          unmodifiable: e.node.unmodifiable,
          folderType: e.node.folderType,
          ...(e.node.kind === 'bookmark'
            ? { nativeTitle: e.node.nativeTitle, url: e.node.url }
            : {}),
          editable: e.editable,
          canAdd: e.canAdd,
          // Concurrent creates must re-confirm after another item was added.
          ...(command.type === 'create' && e.node.id === command.parentId
            ? {
                children:
                  e.node.kind === 'folder'
                    ? e.node.children.map((child) => child.id)
                    : [],
              }
            : {}),
          ...(command.type === 'delete' &&
          e.node.id === command.id &&
          e.node.kind === 'folder'
            ? {
                children: e.node.children.map((child) => child.id),
              }
            : {}),
        };
      }),
  );
}

/** Pure in-memory projection for multi-step bookmark & folder planning. */
export function applyBookmarkCommand(
  nodes: readonly BookmarkNode[],
  command: BookmarkPlanCommand,
  createdId = `virtual-${crypto.randomUUID()}`,
): BookmarkNode[] {
  const next = structuredClone([...nodes]) as BookmarkNode[];
  const findFolder = (
    list: BookmarkNode[],
    id: string,
  ): BookmarkDirectory | undefined => {
    for (const node of list) {
      if (node.kind === 'folder') {
        if (node.id === id) return node;
        const found = findFolder(node.children, id);
        if (found) return found;
      }
    }
    return undefined;
  };
  const detachNode = (
    list: BookmarkNode[],
    id: string,
  ): BookmarkNode | undefined => {
    const idx = list.findIndex((n) => n.id === id);
    if (idx !== -1) return list.splice(idx, 1)[0];
    for (const node of list) {
      if (node.kind === 'folder') {
        const removed = detachNode(node.children, id);
        if (removed) return removed;
      }
    }
    return undefined;
  };
  if (command.type === 'sort') {
    const { children } = validateBookmarkSort(bookmarkEntries(next), command);
    const parent = findFolder(next, command.parentId)!;
    const byId = new Map(children.map((node) => [node.id, node]));
    parent.children = command.order.map((id) => byId.get(id)!);
    return next;
  }
  if (command.type === 'create') {
    const parent = findFolder(next, command.parentId);
    if (!parent)
      throw new Error('目标文件夹已不存在或不可写，请重新生成计划。');
    if (command.url !== undefined) {
      parent.children.push({
        kind: 'bookmark',
        id: createdId,
        parentId: parent.id,
        name: command.title,
        nativeTitle: command.title,
        url: command.url,
      });
    } else {
      parent.children.push({
        kind: 'folder',
        id: createdId,
        parentId: parent.id,
        name: command.title,
        children: [],
      });
    }
    return next;
  }
  if (command.type === 'delete') {
    detachNode(next, command.id);
    return next;
  }
  if (command.type === 'update') {
    const entries = bookmarkEntries(next);
    const target = entries.find((e) => e.node.id === command.id)?.node;
    if (!target || target.kind === 'separator')
      throw new Error('书签或文件夹已不存在，请重新生成计划。');
    if (target.kind === 'bookmark') {
      target.nativeTitle = command.title;
      target.name = command.title || target.url;
      if (command.url !== undefined) target.url = command.url;
    } else {
      target.name = command.title;
    }
    return next;
  }
  if (command.type === 'move') {
    const dest = findFolder(next, command.parentId);
    const moved = detachNode(next, command.id);
    if (!dest || !moved)
      throw new Error('书签或文件夹已不存在，请重新生成计划。');
    moved.parentId = dest.id;
    dest.children.push(moved);
    return next;
  }
  return next;
}

export function bookmarkDisplayName(node: BookmarkNode, language: AppLanguage) {
  return node.kind === 'folder' && !node.name
    ? translate(language, 'bookmarks.untitledFolder')
    : node.name;
}

// Capabilities derive from actual ancestry/metadata, never browser-specific IDs.
export function bookmarkEntries(
  nodes: readonly BookmarkNode[],
  language?: AppLanguage,
) {
  const entries: {
    node: BookmarkNode;
    depth: number;
    name: string;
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
    const name = language ? bookmarkDisplayName(node, language) : node.name;
    const nextPath = roots.has(node.id)
      ? ''
      : path
        ? `${path} / ${name}`
        : name;
    entries.push({
      node,
      depth,
      name,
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

export function bookmarkMoveTargets(
  nodes: readonly BookmarkNode[],
  id: string,
  language?: AppLanguage,
) {
  const node = bookmarkEntries(nodes).find(
    (entry) => entry.node.id === id,
  )?.node;
  if (!node) return [];
  const excluded = new Set([id, node.parentId, ...bookmarkDescendants(node)]);
  return bookmarkFolders(nodes, language).filter(
    (entry) => !excluded.has(entry.node.id),
  );
}

/** Resolve a visual drop to native IDs, never a stale numeric index. */
export function bookmarkDropCommand(
  nodes: readonly BookmarkNode[],
  id: string,
  fromParentId: string,
  targetId: string,
  edge: 'before' | 'inside' | 'after',
): Extract<BookmarkMutation, { type: 'move' }> | undefined {
  const entries = bookmarkEntries(nodes);
  const source = entries.find((entry) => entry.node.id === id);
  const target = entries.find((entry) => entry.node.id === targetId);
  if (
    !source?.editable ||
    source.node.parentId !== fromParentId ||
    !target ||
    id === targetId
  )
    return;
  const descendants = new Set(bookmarkDescendants(source.node));
  if (
    descendants.has(targetId) ||
    entries.some((entry) => descendants.has(entry.node.id) && entry.protected)
  )
    return;
  const parentId = edge === 'inside' ? targetId : target.node.parentId;
  const parent = entries.find((entry) => entry.node.id === parentId);
  if (
    !parent?.canAdd ||
    !parentId ||
    parentId === id ||
    descendants.has(parentId) ||
    (edge === 'inside' && parentId === fromParentId)
  )
    return;
  return {
    type: 'move',
    id,
    fromParentId,
    parentId,
    ...(edge === 'inside'
      ? {}
      : { placement: { anchorId: targetId, side: edge } }),
  };
}

async function moveBookmark(
  source: BookmarkSource,
  command: Extract<BookmarkMutation, { type: 'move' | 'reorder' }>,
  entries: ReturnType<typeof bookmarkEntries>,
) {
  const writer = source.writer!;
  if (!writer.move) throw new Error('当前浏览器不支持书签移动。');
  const entry = entries.find((entry) => entry.node.id === command.id);
  if (!entry?.editable) throw new Error('项目已不存在或不可移动。');
  const { node } = entry;
  const fromParentId =
    command.type === 'reorder' ? command.parentId : command.fromParentId;
  if (node.parentId !== fromParentId)
    throw new Error('项目所在文件夹已变化，请重新选择。');
  const parent = entries.find((entry) => entry.node.id === fromParentId);
  if (!parent?.canAdd || parent.node.kind !== 'folder')
    throw new Error('来源文件夹已不存在或不可写。');
  const descendants = new Set(bookmarkDescendants(node));
  if (
    entries.some((entry) => descendants.has(entry.node.id) && entry.protected)
  )
    throw new Error('文件夹包含受保护节点，不能移动。');
  const ids = (folder: BookmarkDirectory) =>
    folder.children.map((child) => child.id);
  const read = async () =>
    bookmarkEntries(convertBookmarks(await source.getTree()));
  const original = ids(parent.node);
  const index = original.indexOf(node.id);
  let targetId = command.parentId;
  let placement = command.type === 'move' ? command.placement : undefined;
  if (command.type === 'reorder') {
    const adjacent = index + command.direction;
    if (index < 0 || adjacent < 0 || adjacent >= original.length)
      throw new Error('已经位于同级列表首尾，无法继续移动。');
    placement = {
      anchorId: original[adjacent]!,
      side: command.direction === 1 ? 'after' : 'before',
    };
    targetId = fromParentId;
  }
  const target = entries.find((entry) => entry.node.id === targetId);
  if (
    !target?.canAdd ||
    target.node.kind !== 'folder' ||
    targetId === node.id ||
    descendants.has(targetId) ||
    (targetId === fromParentId && !placement)
  )
    throw new Error(
      '目标不可用：不能选择当前父文件夹、自身、后代或不可写文件夹。',
    );
  const sameParent = targetId === fromParentId;
  const remaining = ids(target.node).filter((id) => id !== node.id);
  let targetIndex = remaining.length;
  if (placement) {
    const at = remaining.indexOf(placement.anchorId);
    if (at < 0) throw new Error('目标位置已变化，请重新拖放。');
    targetIndex = at + (placement.side === 'after' ? 1 : 0);
  }
  const insert = (at: number) => {
    const next = [...remaining];
    next.splice(at, 0, node.id);
    return next;
  };
  const expected = insert(targetIndex);
  if (sameParent && sameBookmarkOrder(expected, original)) return entries;
  await writer.move(node.id, {
    ...(sameParent ? {} : { parentId: targetId }),
    ...(placement ? { index: targetIndex } : {}),
  });
  let latest = await read();
  let actual = latest.find((entry) => entry.node.id === targetId)?.node;
  // Chromium counts forward same-parent indices before removal. Compensate
  // once only when the entire fresh sequence matches that exact intermediate.
  if (
    sameParent &&
    index < targetIndex &&
    actual?.kind === 'folder' &&
    !sameBookmarkOrder(ids(actual), expected) &&
    sameBookmarkOrder(ids(actual), insert(targetIndex - 1))
  ) {
    const current = latest.find((entry) => entry.node.id === node.id);
    const container = latest.find((entry) => entry.node.id === fromParentId);
    const protectedChildren = new Set(
      current ? bookmarkDescendants(current.node) : [],
    );
    if (
      !current?.editable ||
      current.node.parentId !== fromParentId ||
      !container?.canAdd ||
      latest.some(
        (entry) => protectedChildren.has(entry.node.id) && entry.protected,
      )
    )
      throw new Error('项目或文件夹已变化，请重新选择。');
    if (!(await source.hasPermission()))
      throw new Error('书签权限已撤销，请重新授权。');
    await writer.move(node.id, { index: targetIndex + 1 });
    latest = await read();
    actual = latest.find((entry) => entry.node.id === targetId)?.node;
  }
  const moved = latest.find((entry) => entry.node.id === node.id)?.node;
  const origin = latest.find((entry) => entry.node.id === fromParentId)?.node;
  if (
    moved?.parentId !== targetId ||
    actual?.kind !== 'folder' ||
    !sameBookmarkOrder(ids(actual), expected) ||
    (!sameParent &&
      (origin?.kind !== 'folder' ||
        !sameBookmarkOrder(
          ids(origin),
          original.filter((id) => id !== node.id),
        )))
  )
    throw new Error(
      command.type === 'reorder'
        ? '浏览器未确认预期排序，已同步实际位置，请重新检查。'
        : '浏览器未确认预期移动结果，已同步实际位置，请重新检查。',
    );
  return latest;
}

async function sortBookmarks(
  source: BookmarkSource,
  command: BookmarkSort,
  entries: ReturnType<typeof bookmarkEntries>,
  signal?: AbortSignal,
) {
  const { movableIds } = validateBookmarkSort(entries, command);
  let current = entries;
  // Build the desired suffix from right to left. Fixed nodes can act as
  // anchors, but only editable nodes are ever passed to bookmarks.move.
  for (let index = command.order.length - 1; index >= 0; index--) {
    const id = command.order[index]!;
    if (!movableIds.has(id)) continue;
    const { children } = bookmarkSortChildren(current, command.parentId);
    const position = children.findIndex((child) => child.id === id);
    const next = command.order[index + 1];
    if (position >= 0 && children[position + 1]?.id === next) continue;
    const anchor = next ?? children.at(-1)!.id;
    signal?.throwIfAborted();
    if (!(await source.hasPermission()))
      throw new Error('书签权限已撤销，请重新授权。');
    signal?.throwIfAborted();
    current = await moveBookmark(
      source,
      {
        type: 'move',
        id,
        parentId: command.parentId,
        fromParentId: command.parentId,
        placement: { anchorId: anchor, side: next ? 'before' : 'after' },
      },
      current,
    );
  }
  const { children } = bookmarkSortChildren(current, command.parentId);
  if (
    !sameBookmarkOrder(
      children.map((node) => node.id),
      command.order,
    )
  )
    throw new Error('浏览器未确认预期排序，已同步实际位置，请重新检查。');
}

export async function writeBookmark(
  source: BookmarkSource,
  command: BookmarkMutation,
  plan?: BookmarkWritePlan,
  signal?: AbortSignal,
) {
  if (source.kind !== 'extension' || !source.writer)
    throw new Error('当前环境不支持修改浏览器书签。');
  if (!(await source.hasPermission()))
    throw new Error('书签权限已撤销，请重新授权。');
  const nodes = convertBookmarks(await source.getTree());
  const entries = bookmarkEntries(nodes);
  if (plan) {
    if (
      JSON.stringify(command) !== JSON.stringify(plan.command) ||
      bookmarkPlanVersion(nodes, plan.command) !== plan.baseline
    )
      throw new Error('浏览器书签数据已变化，计划已过期，请重新生成并确认。');
  }
  signal?.throwIfAborted();
  const verify = async (id: string, deleted = false) => {
    if (!plan) return;
    const actual = bookmarkEntries(
      convertBookmarks(await source.getTree()),
    ).find((e) => e.node.id === id)?.node;
    const original = entries.find((e) => e.node.id === id)?.node;
    const expectedKind =
      command.type === 'create'
        ? command.url === undefined
          ? 'folder'
          : 'bookmark'
        : original?.kind;
    if (
      deleted
        ? actual !== undefined
        : !actual ||
          actual.kind !== expectedKind ||
          actual.parentId !==
            (command.type === 'create' || command.type === 'move'
              ? command.parentId
              : original?.parentId) ||
          (actual.kind === 'bookmark'
            ? (actual.nativeTitle ?? actual.name) !==
                (command.type === 'create' || command.type === 'update'
                  ? command.title
                  : original?.kind === 'bookmark'
                    ? (original.nativeTitle ?? original.name)
                    : undefined) ||
              actual.url !==
                (command.type === 'create' || command.type === 'update'
                  ? (command.url ??
                    (original?.kind === 'bookmark' ? original.url : undefined))
                  : original?.kind === 'bookmark'
                    ? original.url
                    : undefined)
            : actual.kind === 'folder'
              ? actual.name !==
                (command.type === 'create' || command.type === 'update'
                  ? command.title
                  : original?.name)
              : false)
    )
      throw new Error(
        '未能确认原生书签的实际结果，请检查书签后重新生成计划，勿重复执行。',
      );
  };
  if (command.type === 'create') {
    if (!command.title.trim()) throw new Error('请输入名称。');
    if (!entries.some((e) => e.node.id === command.parentId && e.canAdd))
      throw new Error('目标文件夹已不存在或不可写，请重新选择。');
    if (command.url !== undefined && !isHttpBookmark(command.url))
      throw new Error('新书签只支持有效的 HTTP / HTTPS 网址。');
    const created = await source.writer.create({
      parentId: command.parentId,
      title: command.title,
      ...(command.url !== undefined ? { url: command.url } : {}),
    });
    if (plan) {
      if (
        !created ||
        typeof created !== 'object' ||
        !('id' in created) ||
        typeof created.id !== 'string'
      )
        throw new Error('未能确认新书签 ID，请检查书签，勿重复创建。');
      await verify(created.id);
      return created.id;
    }
    return created &&
      typeof created === 'object' &&
      'id' in created &&
      typeof created.id === 'string'
      ? created.id
      : undefined;
  }
  if (command.type === 'sort') {
    if (!plan) throw new Error('书签排序需要已确认的计划。');
    await sortBookmarks(source, command, entries, signal);
    return;
  }
  const entry = entries.find((e) => e.node.id === command.id);
  if (!entry) throw new Error('该项目已被其他页面删除，请关闭后重新选择。');
  if (!entry.editable)
    throw new Error('浏览器系统节点或受保护节点不能修改或删除。');
  if (command.type === 'move' || command.type === 'reorder') {
    await moveBookmark(source, command, entries);
    await verify(command.id);
    return;
  }
  if (command.type === 'update') {
    if (
      !command.title.trim() &&
      !(
        plan &&
        entry.node.kind === 'bookmark' &&
        entry.node.nativeTitle === '' &&
        command.url !== undefined
      )
    )
      throw new Error('请输入名称。');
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
    await verify(command.id);
    return;
  }
  const ids = bookmarkDescendants(entry.node);
  if (ids.join('\0') !== [...command.confirmedDescendants].sort().join('\0'))
    throw new Error('文件夹内容已变化，请取消并重新确认删除。');
  const descendants = new Set(ids);
  if (entries.some((e) => descendants.has(e.node.id) && e.protected))
    throw new Error('文件夹包含受保护节点，不能递归删除。');
  if (entry.node.kind === 'folder') {
    if (plan) {
      if (entry.node.children.length > 0)
        throw new Error('该书签文件夹非空，请先删除内部书签后再删除空文件夹。');
      await source.writer.remove(command.id);
    } else {
      await source.writer.removeTree(command.id);
    }
  } else {
    await source.writer.remove(command.id);
  }
  await verify(command.id, true);
  return undefined;
}
export interface BookmarkSnapshot {
  status: 'unavailable' | 'permission' | 'loading' | 'ready' | 'error';
  nodes: BookmarkNode[];
  scope: string;
  error: string;
  mock: boolean;
  justAuthorized?: boolean;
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
      into.push({
        ...base,
        name: title || url,
        nativeTitle: title,
        kind: 'bookmark',
        url,
      });
    else {
      const children: BookmarkNode[] = [];
      into.push({
        ...base,
        name: title,
        kind: 'folder',
        children,
      });
      for (const child of [...(rawChildren ?? [])].reverse())
        pending.push({ raw: child, into: children });
    }
  }
  return result;
}

// Firefox guarantees these reserved root GUIDs. They identify presentation roles
// only: capability checks above still derive protection from ancestry/metadata.
// See Mozilla Bookmarks.sys.mjs and nsNavHistory.cpp SelectAsRoots().
const firefoxRootRoles: Readonly<Record<string, string>> = {
  toolbar_____: 'bookmarks-bar',
  menu________: 'menu',
  unfiled_____: 'other',
  mobile______: 'mobile',
};
function bookmarkRootRole(node: BookmarkNode, nodes: readonly BookmarkNode[]) {
  const root = nodes.find(
    (parent) => parent.parentId === undefined && parent.id === node.parentId,
  );
  if (!root) return undefined;
  return root.id === 'root________'
    ? firefoxRootRoles[node.id]
    : node.folderType;
}

// Keep the raw tree untouched; only the visible root view follows Firefox's
// toolbar/menu/other/mobile order. Never hide a mobile root containing data.
export function bookmarkRoots(
  nodes: readonly BookmarkNode[],
  includeEmptyMobile = false,
): readonly BookmarkNode[] {
  const roots = nodes.flatMap((node) =>
    node.kind === 'folder' && node.parentId === undefined
      ? node.children
      : [node],
  );
  if (
    !nodes.some(
      (node) => node.parentId === undefined && node.id === 'root________',
    )
  )
    return roots;
  const rank: Readonly<Record<string, number>> = {
    'bookmarks-bar': 0,
    menu: 1,
    other: 2,
    mobile: 3,
  };
  return roots
    .filter(
      (node) =>
        includeEmptyMobile ||
        bookmarkRootRole(node, nodes) !== 'mobile' ||
        node.kind !== 'folder' ||
        node.children.length > 0,
    )
    .sort(
      (a, b) =>
        (rank[bookmarkRootRole(a, nodes) ?? ''] ?? 4) -
        (rank[bookmarkRootRole(b, nodes) ?? ''] ?? 4),
    );
}

export function findOtherBookmarksRoot(nodes: readonly BookmarkNode[]) {
  const entries = bookmarkEntries(nodes);
  const writableRoots = bookmarkRoots(nodes, true).filter(
    (node): node is BookmarkDirectory =>
      node.kind === 'folder' &&
      entries.some((entry) => entry.node.id === node.id && entry.canAdd),
  );
  return (
    writableRoots.find((node) => bookmarkRootRole(node, nodes) === 'other') ??
    writableRoots.find(
      (node) =>
        node.id === 'unfiled_____' ||
        node.id === '2' ||
        /^(?:其他书签|Other Bookmarks)$/iu.test(node.name),
    ) ??
    writableRoots[0] ??
    null
  );
}

export function findOripelWorkspaceFolder(
  nodes: readonly BookmarkNode[],
  preferredId?: string,
) {
  const folders = bookmarkEntries(nodes).flatMap(
    ({ node, editable, canAdd }) =>
      node.kind === 'folder' && editable && canAdd ? [node] : [],
  );
  const other = findOtherBookmarksRoot(nodes);
  return (
    folders.find((folder) => folder.id === preferredId) ??
    folders.find(
      (folder) => folder.parentId === other?.id && folder.name === 'Oripel',
    ) ??
    folders.find((folder) => folder.name === 'Oripel') ??
    null
  );
}

export function visibleSidebarBookmarks(
  nodes: readonly BookmarkNode[],
  workspace: BookmarkWorkspace = 'native',
  preferredId?: string,
): readonly BookmarkNode[] {
  const folder =
    workspace === 'oripel' && findOripelWorkspaceFolder(nodes, preferredId);
  return folder
    ? folder.children
    : bookmarkRoots(nodes).filter(
        (node) => node.kind !== 'folder' || node.children.length > 0,
      );
}

/** Limit selection to the workspace while retaining native paths and write baselines. */
export function bookmarkWorkspaceEntries(
  nodes: readonly BookmarkNode[],
  workspaceId?: string,
  language?: AppLanguage,
) {
  const entries = bookmarkEntries(nodes, language);
  if (!workspaceId) return entries;
  const included = new Set([workspaceId]);
  return entries.flatMap((entry) => {
    if (entry.node.id === workspaceId) return [{ ...entry, editable: false }];
    if (!entry.node.parentId || !included.has(entry.node.parentId)) return [];
    included.add(entry.node.id);
    return [entry];
  });
}

export async function setupOripelBookmarkWorkspace(
  writer: BookmarkWriter,
  nodes: readonly BookmarkNode[],
  {
    copyExisting,
    preferredId,
  }: { copyExisting: boolean; preferredId?: string | undefined },
) {
  const workspace = findOripelWorkspaceFolder(nodes, preferredId);
  async function createFolder(parentId: string, title: string) {
    const result = await writer.create({ parentId, title });
    if (
      !result ||
      typeof result !== 'object' ||
      !('id' in result) ||
      typeof result.id !== 'string' ||
      !result.id
    )
      throw new Error('Could not identify the newly created bookmark folder.');
    return result.id;
  }
  let folderId = workspace?.id;
  if (!folderId) {
    const root = findOtherBookmarksRoot(nodes);
    if (!root) throw new Error('No writable bookmark root is available.');
    folderId = await createFolder(root.id, 'Oripel');
  }
  const statistics = { folderId, copiedBookmarks: 0, copiedFolders: 0 };
  if (!copyExisting || workspace?.children.length) return statistics;

  function containsLink(node: BookmarkNode): boolean {
    return (
      node.id !== folderId &&
      (node.kind === 'bookmark' ||
        (node.kind === 'folder' && node.children.some(containsLink)))
    );
  }
  async function copy(items: readonly BookmarkNode[], parentId: string) {
    for (const item of items) {
      if (!containsLink(item)) continue;
      if (item.kind === 'bookmark') {
        await writer.create({
          parentId,
          title: item.nativeTitle ?? item.name,
          url: item.url,
        });
        statistics.copiedBookmarks++;
      } else if (item.kind === 'folder') {
        const id = await createFolder(parentId, item.name);
        statistics.copiedFolders++;
        await copy(item.children, id);
      }
    }
  }
  for (const root of bookmarkRoots(nodes, true))
    await copy(root.kind === 'folder' ? root.children : [root], folderId);
  return statistics;
}

export function bookmarkFolders(
  nodes: readonly BookmarkNode[],
  language?: AppLanguage,
) {
  const entries = new Map(
    bookmarkEntries(nodes, language).map((entry) => [entry.node.id, entry]),
  );
  const result: ReturnType<typeof bookmarkEntries> = [];
  const pending = [...bookmarkRoots(nodes, true)].reverse();
  while (pending.length) {
    const node = pending.pop()!;
    const entry = entries.get(node.id);
    if (entry?.canAdd) result.push(entry);
    if (node.kind === 'folder')
      for (const child of [...node.children].reverse()) pending.push(child);
  }
  return result;
}

export function bookmarkDefaultFolder(nodes: readonly BookmarkNode[]) {
  const folders = bookmarkFolders(nodes);
  return (
    (
      folders.find(
        (entry) => bookmarkRootRole(entry.node, nodes) === 'other',
      ) ??
      folders.find((entry) => bookmarkRootRole(entry.node, nodes) !== 'mobile')
    )?.node.id ?? ''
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
  let writing = false;
  const attemptedPlans = new WeakSet<BookmarkWritePlan>();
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
    if (!active || !source || writing || readingEpoch === epoch) return;
    const ticket = epoch;
    readingEpoch = ticket;
    try {
      while (active && ticket === epoch && dirty && !writing) {
        dirty = false;
        const tree = await source.getTree();
        if (active && ticket === epoch && !dirty && !writing)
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
      if (active && dirty && !writing) void drain();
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
          publish({
            status: 'permission',
            nodes: [],
            scope: '',
            error: '',
            justAuthorized: false,
          });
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
          if (allowed) {
            publish({ justAuthorized: true });
            void refresh();
          } else {
            publish({
              status: 'permission',
              nodes: [],
              justAuthorized: false,
              error: '未获得书签权限，可再次授权。',
            });
          }
        })
        .catch((error: unknown) => {
          if (active) fail(error);
        });
    } catch (error) {
      if (active) fail(error);
    }
  }
  async function mutate(
    command: BookmarkMutation,
    plan?: BookmarkWritePlan,
    signal?: AbortSignal,
  ) {
    if (!source) throw new Error('浏览器书签仅在扩展中可修改。');
    if (writing) throw new Error('上一项书签操作尚未完成，请稍后重试。');
    writing = true;
    dirty = true;
    try {
      const createdId = await writeBookmark(source, command, plan, signal);
      changed();
      return createdId;
    } catch (error) {
      if (!(await source.hasPermission().catch(() => false))) await refresh();
      throw error;
    } finally {
      writing = false;
      // Also refresh after uncertain API failures: a native write may have landed.
      if (dirty) changed();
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
    canMove: source?.kind === 'extension' && Boolean(source.writer?.move),
    mutate: (command: BookmarkMutation) => mutate(command),
    async setupWorkspace(options: {
      copyExisting: boolean;
      preferredId?: string | undefined;
    }) {
      if (!source?.writer || source.kind !== 'extension')
        throw new Error('Bookmark writing is unavailable.');
      const writer = source.writer;
      const setup = async () => {
        if (writing) throw new Error('上一项书签操作尚未完成，请稍后重试。');
        writing = true;
        try {
          return await setupOripelBookmarkWorkspace(
            writer,
            convertBookmarks(await source.getTree()),
            options,
          );
        } finally {
          writing = false;
          changed();
        }
      };
      return globalThis.navigator?.locks
        ? navigator.locks.request('oripel:ai-bookmarks', setup)
        : setup();
    },
    async executePlan(plan: BookmarkWritePlan, signal: AbortSignal) {
      signal.throwIfAborted();
      if (attemptedPlans.has(plan))
        throw new Error('此计划已处理，请重新生成。');
      attemptedPlans.add(plan);
      if (source?.kind !== 'extension' || !source.writer)
        throw new Error('原生书签写入仅在已授权的浏览器扩展中可用。');
      if (!globalThis.navigator?.locks)
        throw new Error('当前环境不支持安全执行锁，请使用书签管理界面。');
      return await navigator.locks.request(
        'oripel:ai-bookmarks',
        { signal },
        async () => {
          signal.throwIfAborted();
          return await mutate(plan.command, plan, signal);
        },
      );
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
            publish({
              status: 'permission',
              nodes: [],
              scope: '',
              error: '',
              justAuthorized: false,
            });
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
