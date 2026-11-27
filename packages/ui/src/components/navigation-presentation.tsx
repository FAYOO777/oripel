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
  readOnly = false,
  text = '',
  color = '',
  font = '',
}: {
  readOnly?: boolean;
  text?: string | undefined;
  color?: string | undefined;
  font?: string | undefined;
}) {
  const custom = text.trim();
  const label = custom || DEFAULT_WORDMARK;
  const resolvedColor = resolveWordmarkColor(color);
  const resolvedFont = resolveWordmarkFont(font);
  const style = resolvedColor ? { color: resolvedColor } : undefined;
  const className =
    'brand-wordmark rounded-sm focus-visible:outline-2 focus-visible:outline-ring';
  return readOnly ? (
    <span
      className={className}
      data-font={resolvedFont}
      style={style}
      title={label}
    >
      {label}
    </span>
  ) : (
    <a
      href="/"
      className={className}
      data-font={resolvedFont}
      style={style}
      title={label}
    >
      {label}
    </a>
  );
}

export function WebsiteMenu({
  sites,
  onNavigate,
  readOnly = false,
}: {
  sites: FavoriteWebsite[];
  onNavigate?: () => void;
  readOnly?: boolean;
}) {
  return (
    <SidebarMenu>
      {sites.map((site) => {
        const content = (
          <>
            <WebsiteIcon site={site} />
            <span>{site.name}</span>
          </>
        );
        return (
          <SidebarMenuItem key={site.id}>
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
        'z-10 shrink-0 flex-none touch-pan-y rounded-lg border-0 px-2.5 type-label after:hidden focus-visible:ring-0 focus-visible:outline-none group-data-[variant=default]/tabs-list:data-[state=active]:shadow-none dark:data-[state=active]:bg-sidebar-accent',
        props.className,
      )}
    />
  );
}
