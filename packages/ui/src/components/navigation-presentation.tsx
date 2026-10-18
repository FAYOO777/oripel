import type { ComponentProps } from 'react';
import type { FavoriteWebsite } from '@fff/core/navigation';
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from './sidebar';
import { WebsiteIcon } from './website-icon';
import { TabsTrigger } from './tabs';
import { cn } from '../lib/utils';

export function BrandWordmark({ readOnly = false }: { readOnly?: boolean }) {
  const className =
    'brand-wordmark rounded-sm focus-visible:outline-2 focus-visible:outline-ring';
  return readOnly ? (
    <span className={className}>Start</span>
  ) : (
    <a href="/" className={className}>
      Start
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
        'z-10 shrink-0 flex-none touch-pan-y rounded-lg border-0 px-2.5 text-[13px] after:hidden focus-visible:ring-0 focus-visible:outline-none group-data-[variant=default]/tabs-list:data-[state=active]:shadow-none dark:data-[state=active]:bg-sidebar-accent',
        props.className,
      )}
    />
  );
}
