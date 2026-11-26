import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bookmark,
  FolderInput,
  FolderPlus,
  LockKeyhole,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  bookmarkDescendants,
  bookmarkDefaultFolder,
  bookmarkEntries,
  bookmarkFolderKey,
  bookmarkFolders,
  bookmarkLinks,
  bookmarkMoveTargets,
  bookmarkRoots,
  isHttpBookmark,
  type BookmarkDirectory,
  type BookmarkMutation,
  type BookmarkNode,
} from '@oripel/core/bookmarks';
import { useBookmarks } from '../lib/bookmark-context';
import { usePreferences } from '../lib/use-preferences';
import { BookmarkTreeItems } from './bookmark-folder';
import { BookmarkDragTree } from './bookmark-drag-tree';
import { SidebarMenu } from './sidebar';
import { ScrollArea } from './scroll-area';
import { Button } from './button';
import { Input } from './input';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from './dropdown-menu';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './select';

type Editor = {
  type: 'bookmark' | 'folder' | 'delete' | 'move';
  id?: string;
  parentId: string;
  scope: string;
};

export function BookmarkManagement({
  active,
  location,
  onLocation: setLocation,
}: {
  active: boolean;
  location: string;
  onLocation: (id: string) => void;
}) {
  const bookmarks = useBookmarks();
  const [preferences, update] = usePreferences();
  const [editor, setEditor] = useState<Editor | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  const dropFocus = useRef('');
  const sortFocus = useRef<{ id: string; direction: -1 | 1 } | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const entries = bookmarkEntries(bookmarks.nodes);
  const entriesById = new Map(entries.map((entry) => [entry.node.id, entry]));
  const siblingLists = new Map<string, BookmarkNode[]>();
  for (const entry of entries)
    if (entry.node.kind === 'folder')
      siblingLists.set(entry.node.id, entry.node.children);
  const targets =
    editor?.type === 'move' && editor.id
      ? bookmarkMoveTargets(bookmarks.nodes, editor.id).map((e) => ({
          node: e.node as BookmarkDirectory,
          path: e.path,
        }))
      : [];
  const folders = bookmarkFolders(bookmarks.nodes).map((e) => ({
    node: e.node as BookmarkDirectory,
    path: e.path,
  }));
  const parent = folders.some((e) => e.node.id === location)
    ? location
    : bookmarkDefaultFolder(bookmarks.nodes);
  const writable = bookmarks.status === 'ready' && bookmarks.canWrite;
  const node = editor?.id
    ? entries.find((e) => e.node.id === editor.id)?.node
    : undefined;
  const open = writable && active && editor?.scope === bookmarks.scope;
  useLayoutEffect(() => {
    const request = sortFocus.current;
    const id = dropFocus.current || request?.id;
    if (!active || saving || !id) return;
    const row = heading.current
      ?.closest('.bookmark-management')
      ?.querySelector<HTMLElement>(
        `[aria-label="书签管理树"] [data-bookmark-id="${CSS.escape(id)}"], [aria-label="书签管理树"] [data-folder="${CSS.escape(id)}"]`,
      );
    if (!row) return;
    if (
      document.activeElement !== document.body &&
      !row.contains(document.activeElement)
    ) {
      sortFocus.current = null;
      dropFocus.current = '';
      return;
    }
    const control = dropFocus.current
      ? row.querySelector<HTMLButtonElement>(
          '.bookmark-drag-handle:not(:disabled)',
        )
      : (row.querySelector<HTMLButtonElement>(
          `:scope > div:first-child [data-reorder="${request!.direction}"]:not(:disabled)`,
        ) ??
        row.querySelector<HTMLButtonElement>(
          ':scope > div:first-child [data-bookmark-actions]',
        ));
    control?.focus({ preventScroll: true });
    if (!dropFocus.current) control?.scrollIntoView({ block: 'nearest' });
  }, [active, saving, bookmarks.nodes]);
  function begin(next: Omit<Editor, 'scope'>, element: HTMLElement) {
    if (pending.current) return;
    sortFocus.current = null;
    dropFocus.current = '';
    opener.current = element;
    setEditor({ ...next, scope: bookmarks.scope });
    setError('');
    setNotice('');
  }
  function toggle(key: string, open: boolean) {
    update((current) => {
      const ids = new Set(current.navigation.openFolderIds);
      if (open) ids.add(key);
      else ids.delete(key);
      return { navigation: { ...current.navigation, openFolderIds: [...ids] } };
    });
  }
  async function save(command: BookmarkMutation) {
    if (pending.current) return;
    pending.current = true;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await bookmarks.mutate(command);
      if (command.type === 'create') {
        setLocation(command.parentId);
        toggle(bookmarkFolderKey(bookmarks.scope, command.parentId), true);
      }
      if (
        command.type === 'move' &&
        command.parentId !== command.fromParentId
      ) {
        setLocation(command.parentId);
        update((current) => {
          const ids = new Set(current.navigation.openFolderIds);
          let target = entriesById.get(command.parentId)?.node;
          while (target) {
            ids.add(bookmarkFolderKey(bookmarks.scope, target.id));
            target = target.parentId
              ? entriesById.get(target.parentId)?.node
              : undefined;
          }
          return {
            navigation: { ...current.navigation, openFolderIds: [...ids] },
          };
        });
      }
      setEditor(null);
      setNotice(
        command.type === 'reorder'
          ? '已按浏览器确认的顺序调整。'
          : command.type === 'move'
            ? command.placement
              ? '已按浏览器确认的位置移动。'
              : '已移动到目标文件夹末尾。'
            : command.type === 'delete'
              ? '已从浏览器书签中删除。'
              : '已保存到浏览器书签。',
      );
    } catch (error) {
      setError(
        error instanceof Error ? error.message : '浏览器书签保存失败，请重试。',
      );
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }
  const roots = bookmarkRoots(bookmarks.nodes);
  const linkCount = bookmarkLinks(bookmarks.nodes).length;
  const hasBookmarkTree = bookmarks.status === 'ready' && roots.length > 0;
  const statusSummary = `${bookmarks.mock ? 'Mock 测试书签 · ' : ''}${
    linkCount ? `共 ${linkCount} 条书签` : '还没有书签'
  }`;
  return (
    <div className="website-management bookmark-management">
      <div className="flex min-h-0 flex-1 flex-col">
        <ScrollArea
          className="settings-controls-scroll"
          viewportProps={{ role: 'region', 'aria-label': '书签管理内容' }}
        >
          <div className="management-controls">
            <div className="management-toolbar">
              <div>
                <h2
                  ref={heading}
                  tabIndex={-1}
                  className="type-section-title outline-none"
                >
                  浏览器书签
                </h2>
                <p className="mt-2 text-sm text-muted-foreground">
                  直接管理当前浏览器书签，外部修改会自动同步。
                </p>
              </div>
              {writable && (
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={saving || !parent}
                    onClick={(e) =>
                      begin(
                        { type: 'folder', parentId: parent },
                        e.currentTarget,
                      )
                    }
                  >
                    <FolderPlus />
                    新增文件夹
                  </Button>
                  <Button
                    size="sm"
                    disabled={saving || !parent}
                    onClick={(e) =>
                      begin(
                        { type: 'bookmark', parentId: parent },
                        e.currentTarget,
                      )
                    }
                  >
                    <Plus />
                    新增书签
                  </Button>
                </div>
              )}
            </div>
            {writable ? (
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="type-label shrink-0">当前添加位置</span>
                  <FolderSelect
                    value={parent}
                    disabled={saving}
                    folders={folders}
                    onChange={setLocation}
                    label="当前添加位置"
                    className="w-56 max-w-xs"
                  />
                </div>
                <p role="status" className="text-xs text-muted-foreground">
                  {statusSummary}
                </p>
              </div>
            ) : (
              hasBookmarkTree && (
                <p role="status" className="mb-3 text-xs text-muted-foreground">
                  {statusSummary}
                </p>
              )
            )}
            {hasBookmarkTree ? (
              <div className="settings-group p-2">
                <BookmarkDragTree
                  nodes={bookmarks.nodes}
                  enabled={
                    active && writable && bookmarks.canMove && !saving && !open
                  }
                  onMove={(command) => {
                    sortFocus.current = null;
                    dropFocus.current = command.id;
                    void save(command);
                  }}
                >
                  {({ renderRow, dragging }) => (
                    <SidebarMenu
                      aria-label="书签管理树"
                      data-bookmark-dragging={dragging}
                    >
                      <BookmarkTreeItems
                        nodes={roots}
                        scope={bookmarks.scope}
                        openFolders={
                          new Set(preferences.navigation.openFolderIds)
                        }
                        onToggle={(key, next) => {
                          if (!dragging) toggle(key, next);
                        }}
                        onNavigate={() => {}}
                        readOnly
                        onFolderSelect={(id) => {
                          if (!dragging) setLocation(id);
                        }}
                        renderRow={renderRow}
                        renderActions={(item) => {
                          const entry = entriesById.get(item.id);
                          if (!writable || !entry?.editable)
                            return (
                              <span
                                className="shrink-0 px-2 text-muted-foreground"
                                title="浏览器系统文件夹或受保护节点"
                              >
                                <LockKeyhole
                                  className="size-3.5"
                                  aria-label="受保护"
                                />
                              </span>
                            );
                          const siblings =
                            siblingLists.get(item.parentId ?? '') ?? [];
                          const index = siblings.findIndex(
                            (node) => node.id === item.id,
                          );
                          return (
                            <BookmarkActions
                              item={item}
                              busy={saving || dragging}
                              canMove={bookmarks.canMove}
                              canUp={index > 0}
                              canDown={
                                index >= 0 && index < siblings.length - 1
                              }
                              onReorder={(direction) => {
                                if (pending.current) return;
                                dropFocus.current = '';
                                sortFocus.current = { id: item.id, direction };
                                void save({
                                  type: 'reorder',
                                  id: item.id,
                                  parentId: item.parentId!,
                                  direction,
                                });
                              }}
                              onOpen={(type, element) =>
                                begin(
                                  {
                                    type,
                                    id: item.id,
                                    parentId: item.parentId ?? '',
                                  },
                                  element,
                                )
                              }
                            />
                          );
                        }}
                      />
                    </SidebarMenu>
                  )}
                </BookmarkDragTree>
              </div>
            ) : (
              <div
                className="settings-group flex flex-col items-center justify-center gap-2 px-6 py-12 text-center"
                role="status"
              >
                <Bookmark
                  aria-hidden="true"
                  className="mb-1 size-5 text-muted-foreground/50"
                />
                <p className="text-sm font-medium text-foreground/85">
                  {bookmarks.status === 'permission'
                    ? '尚未授权读取书签'
                    : bookmarks.status === 'error'
                      ? '无法读取浏览器书签'
                      : bookmarks.status === 'loading'
                        ? '正在读取浏览器书签'
                        : bookmarks.status === 'unavailable'
                          ? '当前环境无法读取书签'
                          : '还没有书签'}
                </p>
                <p className="max-w-sm text-xs text-muted-foreground">
                  {bookmarks.status === 'permission'
                    ? '授权后可直接查看、整理和同步当前浏览器的书签。'
                    : bookmarks.status === 'error'
                      ? bookmarks.error || '读取浏览器书签失败，请重试。'
                      : bookmarks.status === 'loading'
                        ? '请稍候…'
                        : bookmarks.status === 'unavailable'
                          ? '浏览器书签仅在扩展中可用，Web 版无法读取。'
                          : '当前浏览器中没有可显示的书签。'}
                </p>
                {bookmarks.status === 'permission' && (
                  <Button
                    variant="default"
                    size="sm"
                    className="mt-2"
                    onClick={bookmarks.requestPermission}
                  >
                    授权读取书签
                  </Button>
                )}
                {bookmarks.status === 'error' && (
                  <Button
                    variant="default"
                    size="sm"
                    className="mt-2"
                    onClick={() => {
                      void bookmarks.refresh();
                    }}
                  >
                    重试读取
                  </Button>
                )}
              </div>
            )}
          </div>
        </ScrollArea>
      </div>
      <div role="status" aria-live="polite" className="management-notice">
        {notice}
      </div>
      {!editor && error && (
        <p role="alert" className="management-error">
          {error}
        </p>
      )}
      <Dialog
        open={Boolean(open)}
        onOpenChange={(next) => {
          if (!next && !pending.current) setEditor(null);
        }}
      >
        {editor && (
          <DialogContent
            showCloseButton={!saving}
            className="max-h-[calc(100svh-2rem)] overflow-y-auto"
            onEscapeKeyDown={(e) => {
              if (saving) e.preventDefault();
            }}
            onPointerDownOutside={(e) => {
              if (saving) e.preventDefault();
            }}
            onCloseAutoFocus={(e) => {
              e.preventDefault();
              const target = opener.current;
              if (target?.isConnected && !target.closest('[inert]'))
                target.focus({ preventScroll: true });
              else if (active) heading.current?.focus({ preventScroll: true });
            }}
          >
            {editor.type === 'delete' ? (
              <BookmarkDelete
                node={node}
                error={error}
                saving={saving}
                onCancel={() => setEditor(null)}
                onConfirm={(ids) =>
                  void save({
                    type: 'delete',
                    id: editor.id!,
                    confirmedDescendants: ids,
                  })
                }
              />
            ) : editor.type === 'move' ? (
              <BookmarkMove
                key={editor.id}
                node={node}
                folders={targets}
                error={error}
                saving={saving}
                onCancel={() => setEditor(null)}
                onSave={(parentId) =>
                  void save({
                    type: 'move',
                    id: editor.id!,
                    parentId,
                    fromParentId: editor.parentId,
                  })
                }
              />
            ) : (
              <BookmarkForm
                key={`${editor.type}:${editor.id ?? 'new'}:${editor.scope}`}
                editor={editor}
                node={node}
                folders={folders}
                error={error}
                saving={saving}
                onCancel={() => setEditor(null)}
                onSave={(command) => void save(command)}
              />
            )}
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}

function BookmarkActions({
  item,
  busy,
  canMove,
  canUp,
  canDown,
  onReorder,
  onOpen,
}: {
  item: BookmarkNode;
  busy: boolean;
  canMove: boolean;
  canUp: boolean;
  canDown: boolean;
  onReorder: (direction: -1 | 1) => void;
  onOpen: (type: Editor['type'], element: HTMLElement) => void;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const opening = useRef(false);
  const openEditor = (type: Editor['type']) => {
    opening.current = true;
    onOpen(type, trigger.current!);
  };
  return (
    <div
      className="flex shrink-0 items-center"
      onKeyDown={(event) => {
        if (
          event.target instanceof HTMLElement &&
          event.target.hasAttribute('data-reorder') &&
          (event.key === 'ArrowUp' || event.key === 'ArrowDown')
        ) {
          event.preventDefault();
          if (
            !busy &&
            ((event.key === 'ArrowUp' && canUp) ||
              (event.key === 'ArrowDown' && canDown))
          )
            onReorder(event.key === 'ArrowUp' ? -1 : 1);
        }
      }}
    >
      {canMove && (
        <>
          <Button
            variant="ghost"
            size="icon-sm"
            data-reorder="-1"
            disabled={busy || !canUp}
            aria-label={`上移 ${item.name}`}
            title="上移；聚焦排序按钮后可按 ↑ ↓"
            onClick={() => onReorder(-1)}
          >
            <ArrowUp className="size-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            data-reorder="1"
            disabled={busy || !canDown}
            aria-label={`下移 ${item.name}`}
            title="下移；聚焦排序按钮后可按 ↑ ↓"
            onClick={() => onReorder(1)}
          >
            <ArrowDown className="size-4" />
          </Button>
        </>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            ref={trigger}
            data-bookmark-actions
            variant="ghost"
            size="icon-sm"
            disabled={busy}
            aria-label={`更多操作 ${item.name}`}
          >
            <MoreHorizontal className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          onCloseAutoFocus={(event) => {
            if (opening.current) {
              event.preventDefault();
              opening.current = false;
            }
          }}
        >
          {canMove && (
            <DropdownMenuItem onSelect={() => openEditor('move')}>
              <FolderInput />
              移动到
            </DropdownMenuItem>
          )}
          <DropdownMenuItem
            onSelect={() =>
              openEditor(item.kind === 'folder' ? 'folder' : 'bookmark')
            }
          >
            <Pencil />
            编辑
          </DropdownMenuItem>
          <DropdownMenuItem
            variant="destructive"
            onSelect={() => openEditor('delete')}
          >
            <Trash2 />
            删除
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

function BookmarkMove({
  node,
  folders,
  error,
  saving,
  onCancel,
  onSave,
}: {
  node: BookmarkNode | undefined;
  folders: FolderChoice[];
  error: string;
  saving: boolean;
  onCancel: () => void;
  onSave: (id: string) => void;
}) {
  const [target, setTarget] = useState('');
  return (
    <form
      className="space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (
          !saving &&
          node &&
          folders.some((folder) => folder.node.id === target)
        )
          onSave(target);
      }}
    >
      <DialogHeader>
        <DialogTitle>移动到其他文件夹</DialogTitle>
        <DialogDescription>
          {node
            ? `将「${node.name}」移动到目标文件夹末尾。${node.kind === 'folder' ? '子文件夹和书签将一并移动。' : ''}`
            : '该项目已被其他页面删除。'}
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-2">
        <p className="type-label">目标文件夹</p>
        <fieldset disabled={saving}>
          <FolderSelect
            value={target}
            folders={folders}
            label="目标文件夹"
            onChange={setTarget}
          />
        </fieldset>
      </div>
      {!folders.length && (
        <p className="text-sm text-muted-foreground">
          没有可移动到的其他文件夹。
        </p>
      )}
      {error && (
        <p role="alert" className="type-body text-destructive">
          {error}
        </p>
      )}
      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          disabled={saving}
          onClick={onCancel}
        >
          取消
        </Button>
        <Button
          type="submit"
          disabled={
            saving ||
            !node ||
            !folders.some((folder) => folder.node.id === target)
          }
        >
          {saving ? '正在移动…' : '确认移动'}
        </Button>
      </DialogFooter>
    </form>
  );
}

type FolderChoice = { node: BookmarkDirectory; path: string };
function FolderSelect({
  value,
  onChange,
  folders,
  label,
  disabled = false,
  className = 'w-full min-w-0',
}: {
  value: string;
  onChange: (id: string) => void;
  folders: FolderChoice[];
  label: string;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <Select
      value={value}
      onValueChange={onChange}
      disabled={disabled || !folders.length}
    >
      <SelectTrigger aria-label={label} className={className}>
        <SelectValue
          placeholder={folders.length ? '请选择文件夹' : '没有可写文件夹'}
        />
      </SelectTrigger>
      <SelectContent>
        {folders.map(({ node, path }) => (
          <SelectItem key={node.id} value={node.id} title={path}>
            <span className="block max-w-80 truncate">{path}</span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function BookmarkForm({
  editor,
  node,
  folders,
  error,
  saving,
  onCancel,
  onSave,
}: {
  editor: Editor;
  node: BookmarkNode | undefined;
  folders: FolderChoice[];
  error: string;
  saving: boolean;
  onCancel: () => void;
  onSave: (command: BookmarkMutation) => void;
}) {
  const id = useId();
  const [name, setName] = useState(node?.name ?? '');
  const [url, setUrl] = useState(node?.kind === 'bookmark' ? node.url : '');
  const [parent, setParent] = useState(editor.parentId);
  const bookmark = editor.type === 'bookmark';
  const special = node?.kind === 'bookmark' && !isHttpBookmark(node.url);
  const missing = Boolean(editor.id && !node);
  function submit(event: FormEvent) {
    event.preventDefault();
    if (saving || missing) return;
    const fields = { title: name, ...(bookmark ? { url } : {}) };
    onSave(
      editor.id
        ? { type: 'update', id: editor.id, ...fields }
        : { type: 'create', parentId: parent, ...fields },
    );
  }
  return (
    <form onSubmit={submit} className="space-y-5">
      <DialogHeader>
        <DialogTitle>
          {editor.id ? '编辑' : '新增'}
          {bookmark ? '书签' : '文件夹'}
        </DialogTitle>
        <DialogDescription>
          {editor.id
            ? '修改会直接同步到浏览器书签。'
            : '选择所属文件夹，保存到浏览器原生书签。'}
        </DialogDescription>
      </DialogHeader>
      <fieldset disabled={saving || missing} className="min-w-0 space-y-5">
        <div className="space-y-2">
          <label htmlFor={`${id}-name`} className="type-label">
            名称
          </label>
          <Input
            id={`${id}-name`}
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        {bookmark && (
          <div className="space-y-2">
            <label htmlFor={`${id}-url`} className="type-label">
              网址
            </label>
            <Input
              id={`${id}-url`}
              required
              readOnly={special}
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              inputMode="url"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="https://example.com"
            />
            {special && (
              <p className="text-xs font-normal text-muted-foreground">
                特殊协议网址仅保留原样，可修改名称；不会访问或执行该网址。
              </p>
            )}
          </div>
        )}
        {!editor.id && (
          <div className="space-y-2">
            <p className="type-label">{bookmark ? '所属文件夹' : '父文件夹'}</p>
            <FolderSelect
              value={parent}
              onChange={setParent}
              folders={folders}
              label={bookmark ? '所属文件夹' : '父文件夹'}
            />
          </div>
        )}
      </fieldset>
      {(error || missing) && (
        <p role="alert" className="type-body text-destructive">
          {error || '该项目已被其他页面删除。'}
        </p>
      )}
      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          disabled={saving}
          onClick={onCancel}
        >
          取消
        </Button>
        <Button
          type="submit"
          disabled={saving || missing || (!editor.id && !parent)}
        >
          {saving ? '正在保存…' : '保存'}
        </Button>
      </DialogFooter>
    </form>
  );
}

function BookmarkDelete({
  node,
  error,
  saving,
  onCancel,
  onConfirm,
}: {
  node: BookmarkNode | undefined;
  error: string;
  saving: boolean;
  onCancel: () => void;
  onConfirm: (ids: string[]) => void;
}) {
  const [confirmed, setConfirmed] = useState<string[] | null>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    cancel.current?.focus();
  }, [confirmed]);
  const descendants = node ? bookmarkDescendants(node) : [];
  const recursive = node?.kind === 'folder' && descendants.length > 0;
  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {confirmed
            ? '删除文件夹及全部内容'
            : `删除${node?.kind === 'folder' ? '文件夹' : '书签'}`}
        </DialogTitle>
        <DialogDescription>
          {!node
            ? '该项目已被其他页面删除。'
            : recursive
              ? `「${node.name}」里还有 ${descendants.length} 项内容，删除后会一并清空且无法恢复。`
              : `确定删除「${node.name}」吗？此操作无法撤销。`}
        </DialogDescription>
      </DialogHeader>
      {error && (
        <p role="alert" className="type-body text-destructive">
          {error}
        </p>
      )}
      <DialogFooter>
        <Button
          ref={cancel}
          autoFocus
          variant="outline"
          disabled={saving}
          onClick={onCancel}
        >
          取消
        </Button>
        <Button
          variant="destructive"
          disabled={saving || !node}
          onClick={() => {
            if (recursive && confirmed === null) setConfirmed(descendants);
            else onConfirm(confirmed ?? descendants);
          }}
        >
          {saving
            ? '正在删除…'
            : recursive && confirmed === null
              ? '继续删除'
              : confirmed
                ? '确认全部删除'
                : '确认删除'}
        </Button>
      </DialogFooter>
    </>
  );
}
