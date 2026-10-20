import {
  bookmarkFolderKey,
  canOpenBookmark,
  type BookmarkDirectory,
  type BookmarkNode,
} from '@fff/core/bookmarks';
import { ChevronRight, Folder } from 'lucide-react';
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
}

export function BookmarkTreeItems({
  nodes,
  nested = false,
  ...props
}: BookmarkTreeProps & {
  nodes: readonly BookmarkNode[];
  nested?: boolean;
}) {
  return nodes.map((node) => {
    if (node.kind === 'folder')
      return <BookmarkFolderItem key={node.id} folder={node} {...props} />;
    if (node.kind === 'separator')
      return (
        <li
          key={node.id}
          data-bookmark-id={node.id}
          role="separator"
          className="mx-2 my-1 border-t border-border"
        />
      );
    const Row = nested ? SidebarMenuSubItem : SidebarMenuItem;
    const Link = nested ? SidebarMenuSubButton : SidebarMenuButton;
    const disabled = !canOpenBookmark(node.url);
    return (
      <Row key={node.id} data-bookmark-id={node.id}>
        <Link asChild className="text-sidebar-foreground/85">
          {props.readOnly || disabled ? (
            <span
              aria-disabled={disabled || undefined}
              title={
                disabled ? `${node.url}（请通过浏览器书签菜单使用）` : node.url
              }
            >
              <span>{node.name}</span>
            </span>
          ) : (
            <a href={node.url} onClick={props.onNavigate} title={node.url}>
              <span>{node.name}</span>
            </a>
          )}
        </Link>
      </Row>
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
  const { openFolders, scope, onToggle, readOnly = false } = props;
  const key = bookmarkFolderKey(scope, folder.id);
  const open = openFolders.has(key);
  const label = (
    <>
      <Folder className="text-muted-foreground" />
      <span>{folder.name}</span>
      <ChevronRight
        data-open={open}
        className="bookmark-chevron ml-auto text-muted-foreground"
      />
    </>
  );
  return (
    <Collapsible
      asChild
      open={open}
      onOpenChange={(next) => {
        if (!readOnly) onToggle(key, next);
      }}
    >
      <SidebarMenuItem className="bookmark-folder" data-folder={folder.id}>
        {readOnly ? (
          <SidebarMenuButton asChild className="font-medium">
            <span>{label}</span>
          </SidebarMenuButton>
        ) : (
          <CollapsibleTrigger asChild>
            <SidebarMenuButton aria-label={folder.name} className="font-medium">
              {label}
            </SidebarMenuButton>
          </CollapsibleTrigger>
        )}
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
              <SidebarMenuSub className="empty:py-0">
                <BookmarkTreeItems nodes={folder.children} nested {...props} />
              </SidebarMenuSub>
            </div>
          </div>
        </CollapsibleContent>
      </SidebarMenuItem>
    </Collapsible>
  );
}
