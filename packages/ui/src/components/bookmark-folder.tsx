import {
  bookmarkDisplayName,
  bookmarkFolderKey,
  canOpenBookmark,
  type BookmarkDirectory,
  type BookmarkNode,
} from '@oripel/core/bookmarks';
import { ChevronRight, Folder } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';
import {
  useBookmarkFolderIcons,
  useBookmarkFolderIds,
} from '../lib/use-preferences';
import { genericLogo } from '../lib/website-logos';
import { useI18n } from '../lib/use-i18n';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from './collapsible';
import {
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
} from './sidebar';

interface BookmarkTreeProps {
  openFolders: ReadonlySet<string>;
  scope: string;
  onToggle: (key: string, open: boolean) => void;
  onNavigate: () => void;
  readOnly?: boolean;
  onFolderSelect?: (id: string) => void;
  renderActions?: (node: BookmarkNode) => ReactNode;
  renderRow?: (node: BookmarkNode, row: ReactNode) => ReactNode;
  depth?: number;
}

export function PreferenceBookmarkTreeItems({
  visible,
  ...props
}: Omit<ComponentProps<typeof BookmarkTreeItems>, 'openFolders'> & {
  visible: boolean;
}) {
  const ids = useBookmarkFolderIds(visible);
  return <BookmarkTreeItems {...props} openFolders={new Set(ids)} />;
}

export function BookmarkTreeItems({
  nodes,
  nested = false,
  ...props
}: BookmarkTreeProps & {
  nodes: readonly BookmarkNode[];
  nested?: boolean;
}) {
  const { t } = useI18n();
  return nodes.map((node) => {
    if (node.kind === 'folder')
      return <BookmarkFolderItem key={node.id} folder={node} {...props} />;
    if (node.kind === 'separator')
      return (
        <li
          key={node.id}
          data-bookmark-id={node.id}
          role="separator"
          className={
            props.renderRow ? undefined : 'mx-2 my-1 border-t border-border'
          }
        >
          {props.renderRow
            ? props.renderRow(
                node,
                <div className="mx-2 my-1 border-t border-border" />,
              )
            : null}
        </li>
      );
    const Link = nested ? SidebarMenuSubButton : SidebarMenuButton;
    const disabled = !canOpenBookmark(node.url);
    const content = (
      <Link
        asChild
        className={
          props.renderActions
            ? 'h-auto min-h-10 min-w-0 flex-1'
            : 'text-sidebar-foreground/85'
        }
      >
        {props.readOnly || disabled ? (
          <span
            aria-disabled={disabled || undefined}
            title={
              disabled ? t('nav.bookmarkMenuOnly', { url: node.url }) : node.url
            }
          >
            {props.renderActions ? (
              <span className="min-w-0 truncate">
                <span className="block truncate">{node.name}</span>
                <span className="block truncate text-xs font-normal text-muted-foreground">
                  {node.url}
                </span>
              </span>
            ) : (
              <span>{node.name}</span>
            )}
          </span>
        ) : (
          <a href={node.url} onClick={props.onNavigate} title={node.url}>
            <span>{node.name}</span>
          </a>
        )}
      </Link>
    );
    const body = props.renderActions
      ? wrapRow(
          node,
          <div className="bookmark-manage-row flex min-w-0 items-center gap-1 border-t border-border py-2">
            {content}
            {props.renderActions(node)}
          </div>,
          props.renderRow,
        )
      : content;
    return nested ? (
      <SidebarMenuSubItem key={node.id} data-bookmark-id={node.id}>
        {body}
      </SidebarMenuSubItem>
    ) : (
      <SidebarMenuItem key={node.id} data-bookmark-id={node.id}>
        {body}
      </SidebarMenuItem>
    );
  });
}

// Existing height animation and disclosure structure, now using native mixed children.
export function BookmarkFolderItem({
  folder,
  ...props
}: BookmarkTreeProps & {
  folder: BookmarkDirectory;
}) {
  const {
    openFolders,
    scope,
    onToggle,
    readOnly = false,
    renderActions,
    onFolderSelect,
  } = props;
  const { language } = useI18n();
  const folderIcons = useBookmarkFolderIcons();
  const name = bookmarkDisplayName(folder, language);
  const key = bookmarkFolderKey(scope, folder.id);
  const open = openFolders.has(key);
  const customIconId = folderIcons[key];
  const customLogo = customIconId ? genericLogo(customIconId) : undefined;
  const FolderIcon = customLogo?.Icon ?? Folder;
  const label = (
    <>
      <FolderIcon
        data-folder-icon={customLogo ? customIconId : undefined}
        className="shrink-0 text-muted-foreground"
      />
      <span className="min-w-0 flex-1 truncate">{name}</span>
      <ChevronRight
        data-open={open}
        className="bookmark-chevron ml-auto shrink-0 text-muted-foreground"
      />
    </>
  );
  const trigger =
    readOnly && !onFolderSelect ? (
      <SidebarMenuButton asChild className="min-w-0 font-medium">
        <span title={name}>{label}</span>
      </SidebarMenuButton>
    ) : (
      <CollapsibleTrigger asChild>
        <SidebarMenuButton
          aria-label={name}
          title={name}
          className={
            renderActions ? 'min-w-0 flex-1 font-medium' : 'min-w-0 font-medium'
          }
          onClick={() => onFolderSelect?.(folder.id)}
        >
          {label}
        </SidebarMenuButton>
      </CollapsibleTrigger>
    );
  return (
    <Collapsible
      asChild
      open={open}
      onOpenChange={(next) => {
        if (!readOnly || onFolderSelect) onToggle(key, next);
      }}
    >
      <SidebarMenuItem className="bookmark-folder" data-folder={folder.id}>
        {renderActions
          ? wrapRow(
              folder,
              <div className="bookmark-manage-row flex min-w-0 items-center gap-1 border-t border-border py-2">
                {trigger}
                {renderActions(folder)}
              </div>,
              props.renderRow,
            )
          : trigger}
        <CollapsibleContent
          forceMount
          aria-hidden={!open || undefined}
          inert={!open}
        >
          <div
            className="bookmark-reveal"
            data-bookmark-content={folder.id}
            data-open={open}
          >
            <div className="min-h-0 overflow-hidden">
              <SidebarMenuSub
                className="empty:py-0"
                style={
                  renderActions
                    ? {
                        marginInline: 0,
                        paddingInlineStart: (props.depth ?? 0) < 6 ? 12 : 0,
                        paddingInlineEnd: 0,
                      }
                    : (props.depth ?? 0) >= 2
                      ? {
                          // Keep the first two indents; deeper nodes share the
                          // remaining width without changing their hierarchy.
                          marginInline: 0,
                          paddingInline: 0,
                          borderInlineStartWidth: 0,
                          translate: 'none',
                        }
                      : undefined
                }
              >
                <BookmarkTreeItems
                  nodes={folder.children}
                  nested
                  {...props}
                  depth={(props.depth ?? 0) + 1}
                />
              </SidebarMenuSub>
            </div>
          </div>
        </CollapsibleContent>
      </SidebarMenuItem>
    </Collapsible>
  );
}

function wrapRow(
  node: BookmarkNode,
  row: ReactNode,
  render?: BookmarkTreeProps['renderRow'],
) {
  return render ? render(node, row) : row;
}
