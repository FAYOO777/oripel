import type { ReactNode } from 'react';
import { Folder } from 'lucide-react';
import type { AiSitePreview } from '@oripel/core/ai';
import type { WebsiteIconMatchPlan } from '@oripel/core/brand-match';
import type {
  AiSettingsPatch,
  AiSettingsPlan,
  AiSettingsPlanItem,
} from '@oripel/core/ai-settings';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './select';
import { ScrollArea } from './scroll-area';
import { WebsiteIcon } from './website-icon';

function formatHost(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

export function AiSitePreviewCard({
  sitePreview,
  categoryName,
  categories,
  canEditCategory = false,
  hideSuggestedBadge = false,
  onChangeCategory,
}: {
  sitePreview: AiSitePreview;
  categoryName: string;
  categories?: { id: string; name: string }[] | undefined;
  canEditCategory?: boolean;
  hideSuggestedBadge?: boolean;
  onChangeCategory?: (categoryName: string) => void;
}) {
  const showCategorySelect =
    Boolean(canEditCategory) &&
    Boolean(onChangeCategory) &&
    Boolean(categories && categories.length > 1);

  return (
    <div
      className="rounded-xl border border-border/50 bg-background/50 p-3 space-y-2.5"
      data-testid="ai-site-preview-card"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-border/75 bg-muted/45">
            <WebsiteIcon
              site={{ name: sitePreview.name, logo: sitePreview.logo }}
              className="size-4 text-foreground"
            />
          </div>
          <div className="min-w-0">
            <p className="truncate type-label text-foreground">
              {sitePreview.name}
            </p>
            <p className="truncate type-meta text-muted-foreground">
              {formatHost(sitePreview.url)}
            </p>
          </div>
        </div>
        {showCategorySelect ? (
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="type-meta text-muted-foreground">目标分类</span>
            <Select
              value={categoryName}
              onValueChange={(value) => onChangeCategory?.(value)}
            >
              <SelectTrigger
                aria-label="目标分类"
                className="h-7 min-w-[6.5rem] px-2 type-meta"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {categories!.map((cat) => (
                  <SelectItem key={cat.id} value={cat.name}>
                    {cat.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : categoryName ? (
          <div className="flex shrink-0 items-center gap-1.5">
            <span className="type-meta text-muted-foreground">分类</span>
            <span className="inline-flex items-center gap-1.5 rounded-md border border-border/75 bg-accent/70 px-2.5 py-0.5 type-meta font-medium text-foreground">
              <Folder
                aria-hidden="true"
                className="size-3.5 shrink-0 text-muted-foreground"
              />
              <span>{categoryName}</span>
            </span>
          </div>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-border/50 pt-2 type-meta">
        <a
          href={sitePreview.url}
          target="_blank"
          rel="noopener noreferrer"
          className="truncate text-muted-foreground underline underline-offset-2 hover:text-foreground"
        >
          {sitePreview.url}
        </a>
        {sitePreview.suggestedUrl && !hideSuggestedBadge && (
          <span className="inline-flex items-center rounded-md border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 type-meta font-medium text-amber-700 dark:text-amber-300">
            Pel 建议网址 · 请核对
          </span>
        )}
      </div>
    </div>
  );
}

export function AiSettingsPreviewCard({
  settingsPlan,
  allItems,
  editable = false,
  hasNavOperations = false,
  onToggleKey,
}: {
  settingsPlan: AiSettingsPlan;
  allItems?: AiSettingsPlanItem[] | undefined;
  editable?: boolean;
  hasNavOperations?: boolean;
  onToggleKey?: (key: keyof AiSettingsPatch, checked: boolean) => void;
}) {
  const rows = allItems && allItems.length ? allItems : settingsPlan.items;
  const activeCount = settingsPlan.items.length;
  const showCheckboxes = editable && rows.length >= 2 && Boolean(onToggleKey);

  return (
    <div
      className="rounded-xl border border-border/50 bg-background/50 p-3 space-y-2"
      data-testid="ai-settings-preview-card"
    >
      <ul className="divide-y divide-border/50">
        {rows.map((item) => {
          const checked = Boolean(
            settingsPlan.items.some((active) => active.key === item.key),
          );
          const disableUncheck =
            checked && activeCount <= 1 && !hasNavOperations;
          return (
            <li
              key={item.key}
              className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
            >
              <label className="flex min-w-0 items-center gap-2 type-body">
                {showCheckboxes && (
                  <input
                    type="checkbox"
                    aria-label={`启用 ${item.label}`}
                    checked={checked}
                    disabled={disableUncheck}
                    onChange={(event) =>
                      onToggleKey?.(item.key, event.target.checked)
                    }
                    className="size-4 rounded border-border accent-foreground disabled:opacity-45"
                  />
                )}
                <span
                  className={
                    checked || !showCheckboxes
                      ? 'text-foreground'
                      : 'text-muted-foreground line-through'
                  }
                >
                  {item.label}
                </span>
              </label>
              <span
                className={
                  checked || !showCheckboxes
                    ? 'flex flex-wrap items-center gap-1.5 type-meta text-muted-foreground'
                    : 'flex flex-wrap items-center gap-1.5 type-meta text-muted-foreground/55 line-through'
                }
              >
                {item.fromSwatch && (
                  <span
                    aria-hidden="true"
                    className="inline-block size-3 rounded-full border border-border/80"
                    style={{ backgroundColor: item.fromSwatch }}
                  />
                )}
                <span>{item.from}</span>
                <span aria-hidden="true">→</span>
                {item.toSwatch && (
                  <span
                    aria-hidden="true"
                    className="inline-block size-3 rounded-full border border-border/80"
                    style={{ backgroundColor: item.toSwatch }}
                  />
                )}
                <span className="text-foreground">{item.to}</span>
              </span>
            </li>
          );
        })}
      </ul>
      {showCheckboxes && activeCount <= 1 && !hasNavOperations && (
        <p className="type-meta text-muted-foreground">
          至少保留 1 项设置变更，或直接点击下方取消。
        </p>
      )}
    </div>
  );
}

export function AiCompactSiteRow({
  sitePreview,
  categoryName,
  actionLabel,
  hideSuggestedBadge = false,
  badges,
}: {
  sitePreview: AiSitePreview;
  categoryName?: string | undefined;
  actionLabel?: string | undefined;
  hideSuggestedBadge?: boolean;
  badges?: ReactNode;
}) {
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <WebsiteIcon
            site={{ name: sitePreview.name, logo: sitePreview.logo }}
            className="size-4 shrink-0 text-foreground"
          />
          <span className="truncate type-label text-foreground">
            {sitePreview.name}
          </span>
          {categoryName && (
            <span className="shrink-0 rounded-md border border-border/75 bg-muted/40 px-1.5 py-0.5 type-meta text-muted-foreground">
              {categoryName}
            </span>
          )}
          {actionLabel && (
            <span className="shrink-0 type-meta text-muted-foreground">
              {actionLabel}
            </span>
          )}
        </div>
        {badges && (
          <div className="flex flex-wrap items-center gap-1.5">{badges}</div>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2 pl-6 type-meta">
        <a
          href={sitePreview.url}
          target="_blank"
          rel="noopener noreferrer"
          className="truncate text-muted-foreground underline underline-offset-2 hover:text-foreground"
        >
          {sitePreview.url}
        </a>
        {sitePreview.suggestedUrl && !hideSuggestedBadge && (
          <span className="inline-flex items-center rounded-md border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 type-meta font-medium text-amber-700 dark:text-amber-300">
            Pel 建议网址 · 请核对
          </span>
        )}
      </div>
    </div>
  );
}

export function AiIconMatchPreviewCard({
  matchPlan,
  selectedIds,
  editable = false,
  onToggle,
}: {
  matchPlan: WebsiteIconMatchPlan;
  selectedIds: ReadonlySet<string>;
  editable?: boolean;
  onToggle?: (siteId: string, checked: boolean) => void;
}) {
  const showCheckboxes = editable && Boolean(onToggle);
  return (
    <div
      className="rounded-xl border border-border/50 bg-background/50 p-3 space-y-2.5"
      data-testid="ai-icon-match-preview-card"
    >
      <p className="type-meta text-muted-foreground">
        匹配到 {matchPlan.matches.length} 个，其余 {matchPlan.unmatchedCount}{' '}
        个本地库未收录保持不变（已设图标的 {matchPlan.skippedCustomCount}{' '}
        个已跳过）
      </p>
      <ScrollArea
        className="max-h-64"
        viewportProps={{ className: 'max-h-64 pr-5' }}
      >
        <ul className="divide-y divide-border/50">
          {matchPlan.matches.map((item) => {
            const checked = selectedIds.has(item.siteId);
            return (
              <li
                key={item.siteId}
                className="flex items-center justify-between gap-2.5 py-2 first:pt-0 last:pb-0"
              >
                <label className="flex min-w-0 flex-1 items-center gap-2.5">
                  {showCheckboxes && (
                    <input
                      type="checkbox"
                      aria-label={`应用 ${item.name} 图标`}
                      checked={checked}
                      onChange={(event) =>
                        onToggle?.(item.siteId, event.target.checked)
                      }
                      className="size-4 shrink-0 rounded border-border accent-foreground"
                    />
                  )}
                  <div className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-border/75 bg-muted/45">
                    <WebsiteIcon
                      site={{ name: item.name, logo: item.logo }}
                      className="size-4 text-foreground"
                    />
                  </div>
                  <div className="min-w-0">
                    <p
                      className={
                        checked || !showCheckboxes
                          ? 'truncate type-label text-foreground'
                          : 'truncate type-label text-muted-foreground line-through'
                      }
                    >
                      {item.name}
                    </p>
                    <p className="truncate type-meta text-muted-foreground">
                      {formatHost(item.url)}
                    </p>
                  </div>
                </label>
                <span className="shrink-0 rounded-md border border-border/75 bg-muted/40 px-2 py-0.5 type-meta text-muted-foreground">
                  {item.categoryName}
                </span>
              </li>
            );
          })}
        </ul>
      </ScrollArea>
      {showCheckboxes && selectedIds.size === 0 && (
        <p className="type-meta text-muted-foreground">
          请至少勾选 1 个网站，或点击取消。
        </p>
      )}
    </div>
  );
}
