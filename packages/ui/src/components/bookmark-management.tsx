import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { FolderPlus, LockKeyhole, Pencil, Plus, Trash2 } from 'lucide-react';
import {
  bookmarkDescendants,
  bookmarkEntries,
  bookmarkFolderKey,
  bookmarkRoots,
  isHttpBookmark,
  type BookmarkDirectory,
  type BookmarkMutation,
  type BookmarkNode,
} from '@fff/core/bookmarks';
import { useBookmarks } from '../lib/bookmark-context';
import { usePreferences } from '../lib/use-preferences';
import { BookmarkStatus } from './bookmark-status';
import { BookmarkTreeItems } from './bookmark-folder';
import { NavigationIslandPreview } from './resource-sidebar';
import { SidebarMenu } from './sidebar';
import { ScrollArea } from './scroll-area';
import { Button } from './button';
import { Input } from './input';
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
  type: 'bookmark' | 'folder' | 'delete';
  id?: string;
  parentId: string;
  scope: string;
};

export function BookmarkManagement({ active }: { active: boolean }) {
  const bookmarks = useBookmarks();
  const [preferences, update] = usePreferences();
  const [location, setLocation] = useState('');
  const [category, setCategory] = useState('');
  const [editor, setEditor] = useState<Editor | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  const opener = useRef<HTMLElement | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const entries = bookmarkEntries(bookmarks.nodes);
  const entriesById = new Map(entries.map((entry) => [entry.node.id, entry]));
  const folders = entries
    .filter((e) => e.canAdd)
    .map((e) => ({ node: e.node as BookmarkDirectory, path: e.path }));
  const parent = folders.some((e) => e.node.id === location)
    ? location
    : (folders[0]?.node.id ?? '');
  const writable = bookmarks.status === 'ready' && bookmarks.canWrite;
  const node = editor?.id
    ? entries.find((e) => e.node.id === editor.id)?.node
    : undefined;
  const open = writable && active && editor?.scope === bookmarks.scope;
  function begin(next: Omit<Editor, 'scope'>, element: HTMLElement) {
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
    try {
      await bookmarks.mutate(command);
      if (command.type === 'create') {
        setLocation(command.parentId);
        toggle(bookmarkFolderKey(bookmarks.scope, command.parentId), true);
      }
      setEditor(null);
      setNotice(
        command.type === 'delete'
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
  return (
    <div className="website-management bookmark-management">
      <div className="settings-appearance">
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
                  className="text-base font-medium outline-none"
                >
                  浏览器书签
                </h2>
                <p className="mt-2 text-sm text-muted-foreground">
                  直接管理当前浏览器书签，外部修改会自动同步。
                </p>
              </div>
            </div>
            <BookmarkStatus detailed />
            {writable && (
              <div className="mb-4 space-y-3">
                <div className="space-y-2">
                  <p className="text-sm">当前添加位置</p>
                  <FolderSelect
                    value={parent}
                    folders={folders}
                    onChange={setLocation}
                    label="当前添加位置"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    disabled={!parent}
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
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!parent}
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
                </div>
              </div>
            )}
            <SidebarMenu aria-label="书签管理树">
              <BookmarkTreeItems
                nodes={bookmarkRoots(bookmarks.nodes)}
                scope={bookmarks.scope}
                openFolders={new Set(preferences.navigation.openFolderIds)}
                onToggle={toggle}
                onNavigate={() => {}}
                readOnly
                onFolderSelect={setLocation}
                renderActions={(item) => {
                  const entry = entriesById.get(item.id);
                  if (!writable || !entry?.editable)
                    return (
                      <span
                        className="shrink-0 px-2 text-muted-foreground"
                        title="浏览器系统文件夹或受保护节点"
                      >
                        <LockKeyhole className="size-3.5" aria-label="受保护" />
                      </span>
                    );
                  return (
                    <div className="flex shrink-0 items-center">
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`编辑 ${item.name}`}
                        onClick={(e) =>
                          begin(
                            {
                              type:
                                item.kind === 'folder' ? 'folder' : 'bookmark',
                              id: item.id,
                              parentId: item.parentId ?? '',
                            },
                            e.currentTarget,
                          )
                        }
                      >
                        <Pencil className="size-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`删除 ${item.name}`}
                        onClick={(e) =>
                          begin(
                            {
                              type: 'delete',
                              id: item.id,
                              parentId: item.parentId ?? '',
                            },
                            e.currentTarget,
                          )
                        }
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  );
                }}
              />
            </SidebarMenu>
          </div>
        </ScrollArea>
        <NavigationIslandPreview
          category={category}
          onCategory={setCategory}
          onBookmarkFolder={setLocation}
        />
      </div>
      <div role="status" aria-live="polite" className="management-notice">
        {notice}
      </div>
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

type FolderChoice = { node: BookmarkDirectory; path: string };
function FolderSelect({
  value,
  onChange,
  folders,
  label,
}: {
  value: string;
  onChange: (id: string) => void;
  folders: FolderChoice[];
  label: string;
}) {
  return (
    <Select value={value} onValueChange={onChange} disabled={!folders.length}>
      <SelectTrigger aria-label={label} className="w-full min-w-0">
        <SelectValue placeholder="没有可写文件夹" />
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
            ? '修改会直接保存到浏览器；此处不调整所属文件夹或顺序。'
            : '选择所属文件夹，保存到浏览器原生书签。'}
        </DialogDescription>
      </DialogHeader>
      <fieldset disabled={saving || missing} className="min-w-0 space-y-5">
        <div className="space-y-2">
          <label htmlFor={`${id}-name`} className="text-sm">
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
            <label htmlFor={`${id}-url`} className="text-sm">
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
            <p className="text-sm">{bookmark ? '所属文件夹' : '父文件夹'}</p>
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
        <p role="alert" className="text-sm text-destructive">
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
            ? '再次确认递归删除'
            : `删除${node?.kind === 'folder' ? '文件夹' : '书签'}`}
        </DialogTitle>
        <DialogDescription>
          {!node
            ? '该项目已被其他页面删除。'
            : recursive
              ? `「${node.name}」包含 ${descendants.length} 个后代项目。继续后将递归删除所有子文件夹和书签，此操作无法撤销。`
              : `确定删除「${node.name}」吗？此操作无法撤销。`}
        </DialogDescription>
      </DialogHeader>
      {error && (
        <p role="alert" className="text-sm text-destructive">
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
                ? '确认递归删除'
                : '确认删除'}
        </Button>
      </DialogFooter>
    </>
  );
}
