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

export function OripelLogo({ className }: { className?: string }) {
  return (
    <svg
      viewBox="10 10 108 108"
      fill="none"
      aria-hidden="true"
      className={cn('shrink-0', className)}
    >
      <path
        d="M55.2 79.25C56.472 77.0468 58.3013 75.217 60.5042 73.9445C62.707 72.6719 65.206 72.0013 67.75 72H94C96.6928 72 99.3324 72.7499 101.623 74.1656C103.914 75.5813 105.765 77.6069 106.969 80.0154C108.173 82.4239 108.683 85.1202 108.441 87.8022C108.2 90.4841 107.216 93.0457 105.6 95.2C100.088 102.548 92.7277 108.305 84.2683 111.884C75.8089 115.464 66.5522 116.739 57.44 115.58C55.0696 115.278 52.8104 114.396 50.8635 113.011C48.9165 111.625 47.3421 109.78 46.2802 107.64C45.2183 105.499 44.7019 103.129 44.7769 100.741C44.8518 98.3525 45.5159 96.0198 46.71 93.95L55.2 79.25Z"
        fill="currentColor"
      />
      <path
        d="M55.1931 48.754C56.4651 50.9572 57.1351 53.4563 57.1358 56.0003C57.1364 58.5443 56.4677 61.0438 55.1968 63.2476L42.0718 85.9808C40.7254 88.3128 38.7562 90.2239 36.3848 91.4998C34.0135 92.7757 31.3337 93.3661 28.6457 93.2047C25.9577 93.0434 23.3677 92.1367 21.166 90.5863C18.9643 89.0359 17.2378 86.903 16.18 84.4267C12.5726 75.979 11.2672 66.7266 12.3967 57.6106C13.5262 48.4947 17.0503 39.8406 22.6104 32.5289C24.0568 30.6268 25.9507 29.1117 28.1239 28.1182C30.2971 27.1247 32.6821 26.6837 35.0669 26.8344C37.4516 26.985 39.7622 27.7227 41.7931 28.9819C43.8239 30.241 45.5121 31.9824 46.7076 34.0514L55.1931 48.754Z"
        fill="currentColor"
      />
      <path
        d="M81.6069 63.996C79.0629 63.996 76.5636 63.3267 74.3601 62.0552C72.1566 60.7838 70.3263 58.9549 69.0532 56.7524L55.9282 34.0192C54.5818 31.6872 53.9114 29.0263 53.9921 26.3347C54.0728 23.643 54.9014 21.0271 56.3851 18.7799C57.8689 16.5327 59.949 14.7431 62.3926 13.6115C64.8361 12.48 67.5465 12.0512 70.22 12.3733C79.3396 13.473 88.0052 16.9687 95.335 22.5049C102.665 28.0411 108.398 35.4201 111.95 43.8911C112.874 46.0947 113.239 48.4925 113.013 50.8713C112.786 53.2501 111.976 55.5361 110.653 57.526C109.33 59.5159 107.536 61.1481 105.43 62.2773C103.324 63.4065 100.972 63.9978 98.5825 63.9986L81.6069 63.996Z"
        fill="currentColor"
      />
    </svg>
  );
}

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
      className="brand-lockup flex min-w-0 items-center gap-3"
      style={style}
      title={label}
    >
      <OripelLogo className="size-[21px] text-current" />
      <span
        className="brand-wordmark rounded-sm"
        data-font={resolvedFont}
        style={style}
        title={label}
      >
        {label}
      </span>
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
