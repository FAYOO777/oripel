import {
  DEFAULT_WORDMARK,
  resolveWordmarkColor,
  resolveWordmarkFont,
} from '@oripel/core/identity';
import type { ComponentProps } from 'react';
import type { FavoriteWebsite } from '@oripel/core/navigation';
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from './sidebar';
import { WebsiteIcon } from './website-icon';
import { TabsTrigger } from './tabs';
import { cn } from '../lib/utils';

export function BrandWordmark({
  text = '',
  color = '',
  font = '',
}: {
  text?: string | undefined;
  color?: string | undefined;
  font?: string | undefined;
}) {
  const custom = text.trim();
  const label = custom || DEFAULT_WORDMARK;
  const resolvedColor = resolveWordmarkColor(color);
  const resolvedFont = resolveWordmarkFont(font);
  const style = resolvedColor ? { color: resolvedColor } : undefined;
  return (
    <span
      className="brand-wordmark rounded-sm"
      data-font={resolvedFont}
      style={style}
      title={label}
    >
      {label}
    </span>
  );
}

export type WebsiteMenuWindow = {
  start: number;
  end: number;
  step: number;
  pinned: number | null;
};

export function WebsiteMenu({
  sites,
  onNavigate,
  readOnly = false,
  window,
}: {
  sites: FavoriteWebsite[];
  onNavigate?: () => void;
  readOnly?: boolean;
  window?: WebsiteMenuWindow | undefined;
}) {
  const distance = (rows: number) =>
    window?.step ? rows * window.step : `calc(var(--spacing) * ${rows * 9})`;
  const start = window?.start ?? 0;
  const end = window?.end ?? sites.length;
  const indexes = window
    ? Array.from({ length: end - start }, (_, i) => start + i)
    : undefined;
  const pinned = window?.pinned;
  if (pinned != null && pinned < start) indexes?.unshift(pinned);
  if (pinned != null && pinned >= end) indexes?.push(pinned);
  const visibleSites = indexes ? indexes.map((index) => sites[index]!) : sites;
  return (
    <SidebarMenu
      style={
        window
          ? {
              position: 'relative',
              paddingTop: distance(start),
              paddingBottom: distance(sites.length - end),
            }
          : undefined
      }
    >
      {visibleSites.map((site, row) => {
        const index = indexes?.[row] ?? row;
        const content = (
          <>
            <WebsiteIcon site={site} />
            <span>{site.name}</span>
          </>
        );
        return (
          <SidebarMenuItem
            key={site.id}
            aria-posinset={window ? index + 1 : undefined}
            aria-setsize={window ? sites.length : undefined}
            style={
              index === pinned
                ? { position: 'absolute', top: distance(index), insetInline: 0 }
                : undefined
            }
          >
            <SidebarMenuButton asChild>
              {readOnly ? (
                <span>{content}</span>
              ) : (
                <a href={site.url} onClick={onNavigate}>
                  {content}
                </a>
              )}
            </SidebarMenuButton>
          </SidebarMenuItem>
        );
      })}
    </SidebarMenu>
  );
}

export function CategoryTab(props: ComponentProps<typeof TabsTrigger>) {
  return (
    <TabsTrigger
      {...props}
      className={cn(
        'z-10 h-full shrink-0 flex-none touch-pan-y rounded-lg border-0 px-2.5 py-1.5 type-label text-muted-foreground after:hidden hover:text-sidebar-foreground focus-visible:ring-0 focus-visible:outline-none group-data-[variant=default]/tabs-list:data-[state=active]:shadow-none data-[state=active]:text-sidebar-foreground dark:text-muted-foreground dark:hover:text-sidebar-foreground dark:data-[state=active]:bg-sidebar-accent dark:data-[state=active]:text-sidebar-foreground',
        props.className,
      )}
    />
  );
}
