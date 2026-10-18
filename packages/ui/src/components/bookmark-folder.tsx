import type { BookmarkFolder } from '@fff/core/navigation';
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

// Height timing follows SmoothUI File Tree; see SmoothUI-LICENSE and NAVIGATION.md.
export function BookmarkFolderItem({
  folder,
  openFolders,
  onToggle,
  onNavigate,
}: {
  folder: BookmarkFolder;
  openFolders: ReadonlySet<string>;
  onToggle: (id: string, open: boolean) => void;
  onNavigate: () => void;
}) {
  const open = openFolders.has(folder.id);
  return (
    <Collapsible
      asChild
      open={open}
      onOpenChange={(next) => onToggle(folder.id, next)}
    >
      <SidebarMenuItem className="bookmark-folder" data-folder={folder.id}>
        <CollapsibleTrigger asChild>
          <SidebarMenuButton aria-label={folder.name} className="font-medium">
            <Folder className="text-muted-foreground" />
            <span>{folder.name}</span>
            <ChevronRight
              data-open={open}
              className="bookmark-chevron ml-auto text-muted-foreground"
            />
          </SidebarMenuButton>
        </CollapsibleTrigger>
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
                {folder.links.map((site) => (
                  <SidebarMenuSubItem key={site.url}>
                    <SidebarMenuSubButton
                      asChild
                      className="text-sidebar-foreground/85"
                    >
                      <a href={site.url} onClick={onNavigate}>
                        <span>{site.name}</span>
                      </a>
                    </SidebarMenuSubButton>
                  </SidebarMenuSubItem>
                ))}
                {folder.children?.map((child) => (
                  <BookmarkFolderItem
                    key={child.id}
                    folder={child}
                    openFolders={openFolders}
                    onToggle={onToggle}
                    onNavigate={onNavigate}
                  />
                ))}
              </SidebarMenuSub>
            </div>
          </div>
        </CollapsibleContent>
      </SidebarMenuItem>
    </Collapsible>
  );
}
