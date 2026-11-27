import {
  bookmarkFolderKey,
  canOpenBookmark,
  type BookmarkDirectory,
  type BookmarkNode,
} from '@oripel/core/bookmarks';
import { cn } from 'cn';
import { ChevronRight, Folder } from 'lucide-react';
import { motion } from 'motion/react';
import type { ComponentProps, ReactNode } from 'react';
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

const BOOKMARK_LAYOUT_TRANSITION = {
  duration: 0.6,
  ease: [0.45, 0, 0.55, 1],
} as const;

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
  animateRootLayout?: boolean;
  layoutDependency?: unknown;
  reduceMotion?: boolean;
}

function BookmarkRootListItem({
  animateLayout,
  layoutDependency,
  bare = false,
  className,
  children,
  ...props
}: Pick<ComponentProps<'li'>, 'role' | 'className' | 'id'> & {
  [key: `data-${string}`]: unknown;
  animateLayout: boolean;
  layoutDependency?: unknown;
  bare?: boolean;
  children?: ReactNode;
}) {
  if (animateLayout)
    return (
      <motion.li
        data-slot={bare ? undefined : 'sidebar-menu-item'}
        data-sidebar={bare ? undefined : 'menu-item'}
        className={bare ? className : cn('group/menu-item relative', className)}
        layout="position"
        layoutDependency={layoutDependency}
        transition={BOOKMARK_LAYOUT_TRANSITION}
        {...props}
      >
        {children}
      </motion.li>
    );
  if (bare)
    return (
      <li className={className} {...props}>
        {children}
      </li>
    );
  return (
    <SidebarMenuItem className={className} {...props}>
      {children}
    </SidebarMenuItem>
  );
}

export function BookmarkTreeItems({
  nodes,
  nested = false,
  ...props
}: BookmarkTreeProps & {
  nodes: readonly BookmarkNode[];
  nested?: boolean;
}) {
  const animateRoot =
    !nested && Boolean(props.animateRootLayout) && !props.reduceMotion;
  return nodes.map((node) => {
    if (node.kind === 'folder')
      return (
        <BookmarkFolderItem
          key={node.id}
          folder={node}
          nested={nested}
          {...props}
        />
      );
    if (node.kind === 'separator')
      return (
        <BookmarkRootListItem
          key={node.id}
          bare
          animateLayout={animateRoot}
          layoutDependency={props.layoutDependency}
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
        </BookmarkRootListItem>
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
              disabled ? `${node.url}（请通过浏览器书签菜单使用）` : node.url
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
      <BookmarkRootListItem
        key={node.id}
        animateLayout={animateRoot}
        layoutDependency={props.layoutDependency}
        data-bookmark-id={node.id}
      >
        {body}
      </BookmarkRootListItem>
    );
  });
}

// Existing height animation and disclosure structure, now using native mixed children.
export function BookmarkFolderItem({
  folder,
  nested = false,
  ...props
}: BookmarkTreeProps & {
  folder: BookmarkDirectory;
  nested?: boolean;
}) {
  const {
    openFolders,
    scope,
    onToggle,
    readOnly = false,
    renderActions,
    onFolderSelect,
    animateRootLayout,
    layoutDependency,
    reduceMotion,
  } = props;
  const animateRoot = !nested && Boolean(animateRootLayout) && !reduceMotion;
  const key = bookmarkFolderKey(scope, folder.id);
  const open = openFolders.has(key);
  const label = (
    <>
      <Folder className="shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1 truncate">{folder.name}</span>
      <ChevronRight
        data-open={open}
        className="bookmark-chevron ml-auto shrink-0 text-muted-foreground"
      />
    </>
  );
  const trigger =
    readOnly && !onFolderSelect ? (
      <SidebarMenuButton asChild className="min-w-0 font-medium">
        <span title={folder.name}>{label}</span>
      </SidebarMenuButton>
    ) : (
      <CollapsibleTrigger asChild>
        <SidebarMenuButton
          aria-label={folder.name}
          title={folder.name}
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
      <BookmarkRootListItem
        animateLayout={animateRoot}
        layoutDependency={layoutDependency}
        className="bookmark-folder"
        data-folder={folder.id}
      >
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
      </BookmarkRootListItem>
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
