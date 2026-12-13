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
  Folder,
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
  bookmarkDisplayName,
  bookmarkDefaultFolder,
  bookmarkWorkspaceEntries,
  bookmarkFolderKey,
  bookmarkFolders,
  bookmarkLinks,
  bookmarkMoveTargets,
  bookmarkRoots,
  isHttpBookmark,
  findOripelWorkspaceFolder,
  type BookmarkDirectory,
  type BookmarkMutation,
  type BookmarkNode,
} from '@oripel/core/bookmarks';
import { isWebsiteIconId, WEBSITE_ICON_IDS } from '@oripel/core/navigation';
import { useBookmarks } from '../lib/bookmark-context';
import { useI18n } from '../lib/use-i18n';
import { localizedError } from '../lib/localized-error';
import { genericLogo } from '../lib/website-logos';
import {
  useBookmarkFolderIcons,
  useBookmarkFolderIds,
  usePreferencesSelector,
  updatePreferences as update,
} from '../lib/use-preferences';
import { BookmarkWorkspaceDialog } from './bookmark-workspace-dialog';
import { BookmarkTreeItems } from './bookmark-folder';
import { BookmarkDragTree } from './bookmark-drag-tree';
import { SidebarMenu } from './sidebar';
import { ScrollArea } from './scroll-area';
import { Button } from './button';
import { Input } from './input';
import { Popover, PopoverContent, PopoverTrigger } from './popover';
import { SelectionCheck } from './selection-check';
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
  displayed,
  location,
  onLocation: setLocation,
}: {
  active: boolean;
  displayed: boolean;
  location: string;
  onLocation: (id: string) => void;
}) {
  const { t, language } = useI18n();
  const openFolders = useBookmarkFolderIds(displayed);
  const folderIcons = useBookmarkFolderIcons();
  const bookmarks = useBookmarks();

  const mode = usePreferencesSelector((prefs) => prefs.bookmarkWorkspace);
  const preferredId = usePreferencesSelector(
    (prefs) => prefs.bookmarkWorkspaceFolderId,
  );
  const [workspaceSetup, setWorkspaceSetup] = useState(false);
  const workspace =
    mode === 'oripel'
      ? findOripelWorkspaceFolder(bookmarks.nodes, preferredId)
      : null;
  const [editor, setEditor] = useState<Editor | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  const dropFocus = useRef('');
  const sortFocus = useRef<{ id: string; direction: -1 | 1 } | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const entries = bookmarkWorkspaceEntries(
    bookmarks.nodes,
    workspace?.id,
    language,
  );
  const entriesById = new Map(entries.map((entry) => [entry.node.id, entry]));
  const siblingLists = new Map<string, BookmarkNode[]>();
  for (const entry of entries)
    if (entry.node.kind === 'folder')
      siblingLists.set(entry.node.id, entry.node.children);
  const targets =
    editor?.type === 'move' && editor.id
      ? bookmarkMoveTargets(bookmarks.nodes, editor.id, language)
          .filter((e) => entriesById.has(e.node.id))
          .map((e) => ({
            node: e.node as BookmarkDirectory,
            path: e.path,
          }))
      : [];
  const folders = bookmarkFolders(bookmarks.nodes, language)
    .filter((e) => entriesById.has(e.node.id))
    .map((e) => ({
      node: e.node as BookmarkDirectory,
      path: e.path,
    }));
  const parent = folders.some((e) => e.node.id === location)
    ? location
    : (workspace?.id ?? bookmarkDefaultFolder(bookmarks.nodes));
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
        `[data-bookmark-tree] [data-bookmark-id="${CSS.escape(id)}"], [data-bookmark-tree] [data-folder="${CSS.escape(id)}"]`,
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
  async function save(command: BookmarkMutation, folderIcon?: string | null) {
    if (pending.current) return;
    pending.current = true;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const createdId = await bookmarks.mutate(command);
      if (command.type === 'create') {
        if (createdId && folderIcon && isWebsiteIconId(folderIcon)) {
          const key = bookmarkFolderKey(bookmarks.scope, createdId);
          update((current) => ({
            bookmarkFolderIcons: withFolderIcon(
              current.bookmarkFolderIcons,
              key,
              folderIcon,
            ),
          }));
        }
        setLocation(command.parentId);
        toggle(bookmarkFolderKey(bookmarks.scope, command.parentId), true);
      }
      if (command.type === 'update' && folderIcon !== undefined) {
        const key = bookmarkFolderKey(
          editor?.scope ?? bookmarks.scope,
          command.id,
        );
        update((current) => ({
          bookmarkFolderIcons: withFolderIcon(
            current.bookmarkFolderIcons,
            key,
            folderIcon,
          ),
        }));
      }
      if (command.type === 'delete') {
        const deletedKeys = [
          command.id,
          ...(command.confirmedDescendants ?? []),
        ].map((id) => bookmarkFolderKey(bookmarks.scope, id));
        if (deletedKeys.some((key) => Object.hasOwn(folderIcons, key))) {
          update((current) => {
            if (!current.bookmarkFolderIcons) return {};
            const next = { ...current.bookmarkFolderIcons };
            let changed = false;
            for (const key of deletedKeys) {
              if (Object.hasOwn(next, key)) {
                delete next[key];
                changed = true;
              }
            }
            if (!changed) return {};
            return {
              bookmarkFolderIcons: next,
            };
          });
        }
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
          ? t('bookmarks.manage.reordered')
          : command.type === 'move'
            ? command.placement
              ? t('bookmarks.manage.movedPlaced')
              : t('bookmarks.manage.movedEnd')
            : command.type === 'delete'
              ? t('bookmarks.manage.deleted')
              : t('bookmarks.manage.saved'),
      );
    } catch (error) {
      setError(
        localizedError(error, language, t('bookmarks.manage.saveFailed')),
      );
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }
  const roots = workspace
    ? workspace.children
    : bookmarkRoots(bookmarks.nodes, true);
  const linkCount = bookmarkLinks(roots).length;
  const hasBookmarkTree = bookmarks.status === 'ready' && roots.length > 0;
  const statusSummary = `${bookmarks.mock ? t('bookmarks.manage.summary.mock') : ''}${
    linkCount
      ? t('bookmarks.manage.summary.count', { count: linkCount })
      : t('bookmarks.manage.summary.empty')
  }`;
  return (
    <div className="website-management bookmark-management">
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="management-controls-header">
          <div className="management-toolbar">
            <div>
              <h2
                ref={heading}
                tabIndex={-1}
                className="type-section-title outline-none"
              >
                {t('bookmarks.manage.title')}
              </h2>
              <p className="mt-2 text-sm text-muted-foreground">
                {t('bookmarks.manage.description')}
              </p>
            </div>
            {writable && (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={saving || !parent}
                  onClick={(e) =>
                    begin({ type: 'folder', parentId: parent }, e.currentTarget)
                  }
                >
                  <FolderPlus />
                  {t('bookmarks.manage.addFolder')}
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
                  {t('bookmarks.manage.addBookmark')}
                </Button>
              </div>
            )}
          </div>
          {writable && (
            <div className="settings-group mb-4 flex flex-wrap items-center justify-between gap-3 p-3">
              <div>
                <p className="type-label">{t('bookmarks.workspace.title')}</p>
                <p className="type-meta text-muted-foreground">
                  {workspace
                    ? entriesById.get(workspace.id)?.path
                    : t('bookmarks.workspace.description')}
                </p>
              </div>
              <Button
                size="sm"
                variant="outline"
                disabled={saving}
                onClick={() => {
                  if (!workspace) {
                    setWorkspaceSetup(true);
                    return;
                  }
                  setLocation('');
                  update({
                    bookmarkWorkspace: 'native',
                    bookmarkWorkspaceDismissed: true,
                  });
                }}
              >
                {t(
                  workspace
                    ? 'bookmarks.workspace.showNative'
                    : 'bookmarks.workspace.enable',
                )}
              </Button>
            </div>
          )}
          {writable ? (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="type-label shrink-0">
                  {t('bookmarks.manage.currentLocation')}
                </span>
                <FolderSelect
                  value={parent}
                  disabled={saving}
                  folders={folders}
                  onChange={setLocation}
                  label={t('bookmarks.manage.currentLocation')}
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
        </div>
        <ScrollArea
          className="settings-controls-scroll"
          viewportProps={{
            role: 'region',
            'aria-label': t('bookmarks.manage.content'),
          }}
        >
          <div className="management-controls management-controls-list">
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
                      aria-label={t('bookmarks.manage.tree')}
                      data-bookmark-tree=""
                      data-bookmark-dragging={dragging}
                    >
                      <BookmarkTreeItems
                        nodes={roots}
                        scope={bookmarks.scope}
                        openFolders={new Set(openFolders)}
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
                                title={t('bookmarks.manage.protectedTitle')}
                              >
                                <LockKeyhole
                                  className="size-3.5"
                                  aria-label={t('bookmarks.manage.protected')}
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
                    ? t('bookmarks.manage.unauthorized')
                    : bookmarks.status === 'error'
                      ? t('bookmarks.manage.readError')
                      : bookmarks.status === 'loading'
                        ? t('bookmarks.manage.loading')
                        : bookmarks.status === 'unavailable'
                          ? t('bookmarks.manage.unavailable')
                          : t('bookmarks.manage.empty')}
                </p>
                <p className="max-w-sm text-xs text-muted-foreground">
                  {bookmarks.status === 'permission'
                    ? t('bookmarks.manage.permissionDescription')
                    : bookmarks.status === 'error'
                      ? language === 'en'
                        ? t('bookmarks.manage.errorDescription')
                        : bookmarks.error ||
                          t('bookmarks.manage.errorDescription')
                      : bookmarks.status === 'loading'
                        ? t('bookmarks.manage.loadingDescription')
                        : bookmarks.status === 'unavailable'
                          ? t('bookmarks.manage.unavailableDescription')
                          : t('bookmarks.manage.emptyDescription')}
                </p>
                {bookmarks.status === 'permission' && (
                  <Button
                    variant="default"
                    size="sm"
                    className="mt-2"
                    onClick={bookmarks.requestPermission}
                  >
                    {t('bookmarks.authorize')}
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
                    {t('bookmarks.retry')}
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
      {workspaceSetup && (
        <BookmarkWorkspaceDialog
          onDone={() => {
            setWorkspaceSetup(false);
            setLocation('');
          }}
        />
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
                initialIcon={
                  editor.type === 'folder' && editor.id
                    ? (folderIcons[
                        bookmarkFolderKey(editor.scope, editor.id)
                      ] ?? null)
                    : null
                }
                folders={folders}
                error={error}
                saving={saving}
                onCancel={() => setEditor(null)}
                onSave={(command, folderIcon) => void save(command, folderIcon)}
                onSaveFolderIcon={(id, scope, folderIcon) => {
                  const key = bookmarkFolderKey(scope, id);
                  update((current) => ({
                    bookmarkFolderIcons: withFolderIcon(
                      current.bookmarkFolderIcons,
                      key,
                      folderIcon,
                    ),
                  }));
                  setEditor(null);
                  setNotice(t('bookmarks.manage.saved'));
                }}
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
  const { t, language } = useI18n();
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
            aria-label={t('bookmarks.manage.up', {
              name: bookmarkDisplayName(item, language),
            })}
            title={t('bookmarks.manage.upTitle')}
            onClick={() => onReorder(-1)}
          >
            <ArrowUp className="size-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            data-reorder="1"
            disabled={busy || !canDown}
            aria-label={t('bookmarks.manage.down', {
              name: bookmarkDisplayName(item, language),
            })}
            title={t('bookmarks.manage.downTitle')}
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
            aria-label={t('bookmarks.manage.more', {
              name: bookmarkDisplayName(item, language),
            })}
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
              {t('bookmarks.manage.moveTo')}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem
            onSelect={() =>
              openEditor(item.kind === 'folder' ? 'folder' : 'bookmark')
            }
          >
            <Pencil />
            {t('bookmarks.manage.edit')}
          </DropdownMenuItem>
          <DropdownMenuItem
            variant="destructive"
            onSelect={() => openEditor('delete')}
          >
            <Trash2 />
            {t('bookmarks.manage.delete')}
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
  const { t, language } = useI18n();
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
        <DialogTitle>{t('bookmarks.manage.moveTitle')}</DialogTitle>
        <DialogDescription>
          {node
            ? node.kind === 'folder'
              ? t('bookmarks.manage.moveFolderDescription', {
                  name: bookmarkDisplayName(node, language),
                })
              : t('bookmarks.manage.moveDescription', {
                  name: bookmarkDisplayName(node, language),
                })
            : t('bookmarks.manage.itemDeleted')}
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-2">
        <p className="type-label">{t('bookmarks.manage.targetFolder')}</p>
        <fieldset disabled={saving}>
          <FolderSelect
            value={target}
            folders={folders}
            label={t('bookmarks.manage.targetFolder')}
            onChange={setTarget}
          />
        </fieldset>
      </div>
      {!folders.length && (
        <p className="text-sm text-muted-foreground">
          {t('bookmarks.manage.noOtherFolder')}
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
          {t('common.cancel')}
        </Button>
        <Button
          type="submit"
          disabled={
            saving ||
            !node ||
            !folders.some((folder) => folder.node.id === target)
          }
        >
          {saving
            ? t('bookmarks.manage.moving')
            : t('bookmarks.manage.confirmMove')}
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
  const { t } = useI18n();
  return (
    <Select
      value={value}
      onValueChange={onChange}
      disabled={disabled || !folders.length}
    >
      <SelectTrigger aria-label={label} className={className}>
        <SelectValue
          placeholder={
            folders.length
              ? t('bookmarks.manage.folderPlaceholder')
              : t('bookmarks.manage.noWritableFolder')
          }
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

function withFolderIcon(
  current: Record<string, string> | undefined,
  key: string,
  iconId: string | null,
): Record<string, string> {
  const next = { ...(current ?? {}) };
  if (iconId && isWebsiteIconId(iconId)) next[key] = iconId;
  else delete next[key];
  return next;
}

function BookmarkFolderIconPicker({
  value,
  onChange,
  disabled,
}: {
  value: string | null;
  onChange: (value: string | null) => void;
  disabled: boolean;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const currentLogo = value ? genericLogo(value) : undefined;
  const PreviewIcon = currentLogo?.Icon ?? Folder;
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const filtered = WEBSITE_ICON_IDS.filter((iconId) => {
    if (!normalizedQuery) return true;
    const label = t(`logo.icon.${iconId}`).toLocaleLowerCase();
    const title = genericLogo(iconId)?.title.toLocaleLowerCase() ?? '';
    return (
      iconId.includes(normalizedQuery) ||
      label.includes(normalizedQuery) ||
      title.includes(normalizedQuery)
    );
  });

  return (
    <div className="space-y-2">
      <p className="type-label">{t('logo.label')}</p>
      <div className="flex flex-wrap items-center gap-2.5">
        <div
          className="grid size-10 shrink-0 place-items-center rounded-md border border-border bg-muted/30"
          aria-label={t('logo.currentPreview')}
        >
          <PreviewIcon
            data-folder-icon={currentLogo ? value : 'default'}
            className="size-5 text-muted-foreground"
          />
        </div>
        <Popover
          open={open}
          onOpenChange={(next) => {
            setOpen(next);
            if (next) setQuery('');
          }}
        >
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={disabled}
            >
              {t('logo.change')}
            </Button>
          </PopoverTrigger>
          <PopoverContent
            className="flex h-[min(22rem,var(--radix-popover-content-available-height))] w-[min(22rem,calc(100vw-2rem))] flex-col gap-3 p-3"
            align="start"
            collisionPadding={16}
            role="dialog"
            aria-label={t('bookmarks.manage.chooseIcon')}
            onOpenAutoFocus={(event) => {
              if (searchRef.current) {
                event.preventDefault();
                searchRef.current.focus();
              }
            }}
            onEscapeKeyDown={(event) => event.stopPropagation()}
          >
            <label className="sr-only" htmlFor="bookmark-folder-icon-search">
              {t('bookmarks.manage.searchIcons')}
            </label>
            <Input
              ref={searchRef}
              id="bookmark-folder-icon-search"
              placeholder={t('bookmarks.manage.searchIconsPlaceholder')}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <ScrollArea
              className="min-h-0 flex-1"
              viewportProps={{
                className: 'pr-3',
                role: 'region',
                'aria-label': t('logo.tabGeneric'),
              }}
            >
              {filtered.length > 0 ? (
                <div className="grid grid-cols-6 gap-1">
                  {filtered.map((iconId) => {
                    const entry = genericLogo(iconId);
                    if (!entry) return null;
                    const Icon = entry.Icon;
                    const label = t(`logo.icon.${iconId}`);
                    const selected = value === iconId;
                    return (
                      <Button
                        key={iconId}
                        type="button"
                        variant="ghost"
                        className="relative h-10 min-w-0 border border-transparent p-2"
                        title={label}
                        aria-label={t('logo.chooseItem', { name: label })}
                        aria-pressed={selected}
                        onClick={() => {
                          onChange(iconId);
                          setOpen(false);
                        }}
                      >
                        <Icon className="size-5 text-muted-foreground" />
                        {selected && (
                          <SelectionCheck
                            tone="theme"
                            className="absolute right-0.5 bottom-0.5"
                          />
                        )}
                      </Button>
                    );
                  })}
                </div>
              ) : (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  {t('logo.noMatch')}
                </p>
              )}
            </ScrollArea>
          </PopoverContent>
        </Popover>
        {currentLogo && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={disabled}
            onClick={() => onChange(null)}
          >
            {t('logo.restoreDefault')}
          </Button>
        )}
      </div>
    </div>
  );
}

function BookmarkForm({
  editor,
  node,
  initialIcon,
  folders,
  error,
  saving,
  onCancel,
  onSave,
  onSaveFolderIcon,
}: {
  editor: Editor;
  node: BookmarkNode | undefined;
  initialIcon: string | null;
  folders: FolderChoice[];
  error: string;
  saving: boolean;
  onCancel: () => void;
  onSave: (command: BookmarkMutation, folderIcon?: string | null) => void;
  onSaveFolderIcon: (id: string, scope: string, iconId: string | null) => void;
}) {
  const { t } = useI18n();
  const id = useId();
  const [name, setName] = useState(node?.name ?? '');
  const [url, setUrl] = useState(node?.kind === 'bookmark' ? node.url : '');
  const [parent, setParent] = useState(editor.parentId);
  const [iconId, setIconId] = useState<string | null>(initialIcon);
  const bookmark = editor.type === 'bookmark';
  const special = node?.kind === 'bookmark' && !isHttpBookmark(node.url);
  const missing = Boolean(editor.id && !node);
  function submit(event: FormEvent) {
    event.preventDefault();
    if (saving || missing) return;
    if (!bookmark && editor.id) {
      const nameChanged = name !== (node?.name ?? '');
      if (!nameChanged) {
        if (iconId !== initialIcon)
          onSaveFolderIcon(editor.id, editor.scope, iconId);
        else onCancel();
        return;
      }
      onSave(
        { type: 'update', id: editor.id, title: name },
        iconId !== initialIcon ? iconId : undefined,
      );
      return;
    }
    const fields = { title: name, ...(bookmark ? { url } : {}) };
    onSave(
      editor.id
        ? { type: 'update', id: editor.id, ...fields }
        : { type: 'create', parentId: parent, ...fields },
      !bookmark ? iconId : undefined,
    );
  }
  return (
    <form onSubmit={submit} className="space-y-5">
      <DialogHeader>
        <DialogTitle>
          {editor.id
            ? bookmark
              ? t('bookmarks.manage.editBookmarkTitle')
              : t('bookmarks.manage.editFolderTitle')
            : bookmark
              ? t('bookmarks.manage.addBookmarkTitle')
              : t('bookmarks.manage.addFolderTitle')}
        </DialogTitle>
        <DialogDescription>
          {editor.id
            ? t('bookmarks.manage.editSyncDescription')
            : t('bookmarks.manage.addDescription')}
        </DialogDescription>
      </DialogHeader>
      <fieldset disabled={saving || missing} className="min-w-0 space-y-5">
        <div className="space-y-2">
          <label htmlFor={`${id}-name`} className="type-label">
            {t('bookmarks.manage.name')}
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
              {t('bookmarks.manage.url')}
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
                {t('bookmarks.manage.specialUrl')}
              </p>
            )}
          </div>
        )}
        {!bookmark && (
          <BookmarkFolderIconPicker
            value={iconId}
            onChange={setIconId}
            disabled={saving || missing}
          />
        )}
        {!editor.id && (
          <div className="space-y-2">
            <p className="type-label">
              {bookmark
                ? t('bookmarks.manage.targetFolder')
                : t('bookmarks.manage.parentFolder')}
            </p>
            <FolderSelect
              value={parent}
              onChange={setParent}
              folders={folders}
              label={
                bookmark
                  ? t('bookmarks.manage.targetFolder')
                  : t('bookmarks.manage.parentFolder')
              }
            />
          </div>
        )}
      </fieldset>
      {(error || missing) && (
        <p role="alert" className="type-body text-destructive">
          {error || t('bookmarks.manage.itemDeleted')}
        </p>
      )}
      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          disabled={saving}
          onClick={onCancel}
        >
          {t('common.cancel')}
        </Button>
        <Button
          type="submit"
          disabled={saving || missing || (!editor.id && !parent)}
        >
          {saving ? t('common.saving') : t('common.save')}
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
  const { t, language } = useI18n();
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
            ? t('bookmarks.manage.deleteFolderContents')
            : node?.kind === 'folder'
              ? t('bookmarks.manage.deleteFolder')
              : t('bookmarks.manage.deleteBookmark')}
        </DialogTitle>
        <DialogDescription>
          {!node
            ? t('bookmarks.manage.itemDeleted')
            : recursive
              ? t('bookmarks.manage.deleteFolderDescription', {
                  name: bookmarkDisplayName(node, language),
                  count: descendants.length,
                })
              : t('bookmarks.manage.deleteConfirm', {
                  name: bookmarkDisplayName(node, language),
                })}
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
          {t('common.cancel')}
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
            ? t('common.deleting')
            : recursive && confirmed === null
              ? t('bookmarks.manage.continueDelete')
              : confirmed
                ? t('bookmarks.manage.confirmDeleteAll')
                : t('sites.confirmDelete')}
        </Button>
      </DialogFooter>
    </>
  );
}
