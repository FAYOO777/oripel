import {
  Collapsible,
  CollapsibleTrigger,
  CollapsibleContent,
} from './collapsible';
import { Separator } from './separator';
import {
  AI_OVERVIEW_MAX_METRICS,
  type AiOverview,
  type AiDiscussionOption,
  type AiSuggestion,
} from '@oripel/core/ai-discussion';
import { Button } from './button';
import { cleanAiDisplayText } from '../lib/ai-step-display';
import type { HistoryStepItem } from '@oripel/core/ai-history';
import { useEffect, useState, type ReactNode } from 'react';
import { ChevronRight, Folder } from 'lucide-react';
import type { AiOrderPreview, AiSitePreview } from '@oripel/core/ai';
import { WEBSITE_ICON_IDS, type WebsiteLogo } from '@oripel/core/navigation';
import type { WebsiteIconMatchPlan } from '@oripel/core/brand-match';
import { translate, type MessageKey } from '@oripel/core/i18n';
import type {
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
import { Input } from './input';
import { Popover, PopoverContent, PopoverTrigger } from './popover';
import { ScrollArea } from './scroll-area';
import { SelectionCheck } from './selection-check';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './tabs';
import { WebsiteIcon } from './website-icon';
import { loadBrandIndex } from '../lib/website-logos';
import { useI18n } from '../lib/use-i18n';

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
  canEditIcon = false,
  hideSuggestedBadge = false,
  onChangeCategory,
  onChangeIcon,
}: {
  sitePreview: AiSitePreview;
  categoryName: string;
  categories?: { id: string; name: string }[] | undefined;
  canEditCategory?: boolean;
  canEditIcon?: boolean;
  hideSuggestedBadge?: boolean;
  onChangeCategory?: (categoryName: string) => void;
  onChangeIcon?: (logo: WebsiteLogo | null) => void;
}) {
  const { t } = useI18n();
  const [iconOpen, setIconOpen] = useState(false);
  const [iconTab, setIconTab] = useState<'brand' | 'icon' | 'default'>('brand');
  const [iconQuery, setIconQuery] = useState(sitePreview.name);
  const [brandIndex, setBrandIndex] = useState<
    readonly { id: string; title: string }[] | null
  >(null);

  useEffect(() => {
    if (!iconOpen || iconTab !== 'brand' || brandIndex) return;
    let active = true;
    void loadBrandIndex().then((items) => {
      if (active && items.length) setBrandIndex(items);
    });
    return () => {
      active = false;
    };
  }, [iconOpen, iconTab, brandIndex]);

  const showCategorySelect =
    Boolean(canEditCategory) &&
    Boolean(onChangeCategory) &&
    Boolean(categories && categories.length > 1);
  const editableIcon = Boolean(canEditIcon && onChangeIcon);
  const brandMatches =
    brandIndex?.filter((item) =>
      `${item.id} ${item.title}`
        .toLowerCase()
        .includes(iconQuery.trim().toLowerCase()),
    ) ?? [];

  return (
    <div
      className="rounded-xl border border-border/50 bg-background/50 p-3 space-y-2.5"
      data-testid="ai-site-preview-card"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          {editableIcon ? (
            <Popover
              open={iconOpen}
              onOpenChange={(next) => {
                setIconOpen(next);
                if (next) setIconQuery(sitePreview.name);
              }}
            >
              <PopoverTrigger asChild>
                <button
                  type="button"
                  aria-label={t('logo.change')}
                  title={t('logo.change')}
                  data-testid="ai-site-preview-icon-button"
                  className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-border/75 bg-muted/45 transition-colors hover:border-border hover:bg-muted/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                >
                  <WebsiteIcon
                    site={{ name: sitePreview.name, logo: sitePreview.logo }}
                    className="size-4 text-foreground"
                  />
                </button>
              </PopoverTrigger>
              <PopoverContent
                className="w-[min(22rem,calc(100vw-2rem))] p-3"
                align="start"
                collisionPadding={16}
                aria-label={t('logo.choose')}
                role="dialog"
                onEscapeKeyDown={(event) => event.stopPropagation()}
              >
                <Tabs
                  value={iconTab}
                  onValueChange={(next) =>
                    setIconTab(next as 'brand' | 'icon' | 'default')
                  }
                  className="gap-3"
                >
                  <TabsList className="grid h-auto w-full grid-cols-3">
                    <TabsTrigger value="brand">
                      {t('logo.tabLibrary')}
                    </TabsTrigger>
                    <TabsTrigger value="icon">
                      {t('logo.tabGeneric')}
                    </TabsTrigger>
                    <TabsTrigger value="default">
                      {t('ai.preview.defaultBadge')}
                    </TabsTrigger>
                  </TabsList>
                  <TabsContent value="brand" className="space-y-2.5">
                    <Input
                      aria-label={t('logo.search')}
                      placeholder={t('logo.searchPlaceholder')}
                      value={iconQuery}
                      onChange={(event) => setIconQuery(event.target.value)}
                    />
                    <ScrollArea
                      className="h-48"
                      viewportProps={{
                        className: 'pr-5',
                        role: 'region',
                        'aria-label': t('logo.candidates'),
                      }}
                    >
                      <div className="grid grid-cols-5 gap-1">
                        {brandMatches.slice(0, 60).map((item) => {
                          const selected =
                            sitePreview.logo?.type === 'brand' &&
                            sitePreview.logo.id === item.id;
                          return (
                            <Button
                              key={item.id}
                              type="button"
                              variant="ghost"
                              className="relative h-10 min-w-0 p-2"
                              title={item.title}
                              aria-label={t('logo.chooseItem', {
                                name: item.title,
                              })}
                              aria-pressed={selected}
                              onClick={() => {
                                onChangeIcon!({ type: 'brand', id: item.id });
                                setIconOpen(false);
                              }}
                            >
                              <WebsiteIcon
                                site={{
                                  name: item.title,
                                  logo: { type: 'brand', id: item.id },
                                }}
                                className="size-4 text-muted-foreground"
                              />
                              {selected && (
                                <SelectionCheck
                                  tone="theme"
                                  className="absolute right-0.5 bottom-0.5"
                                />
                              )}
                            </Button>
                          );
                        })}
                      </div>
                      {!brandIndex && (
                        <p className="py-5 text-sm text-muted-foreground">
                          {t('logo.loading')}
                        </p>
                      )}
                      {brandIndex && !brandMatches.length && (
                        <p className="py-5 text-sm text-muted-foreground">
                          {t('logo.noMatch')}
                        </p>
                      )}
                    </ScrollArea>
                  </TabsContent>
                  <TabsContent value="icon">
                    <ScrollArea
                      className="h-48"
                      viewportProps={{
                        className: 'pr-5',
                        role: 'region',
                        'aria-label': t('logo.tabGeneric'),
                      }}
                    >
                      <div className="grid grid-cols-5 gap-1">
                        {WEBSITE_ICON_IDS.map((id) => {
                          const title = t(`logo.icon.${id}`);
                          const selected =
                            sitePreview.logo?.type === 'icon' &&
                            sitePreview.logo.id === id;
                          return (
                            <Button
                              key={id}
                              type="button"
                              variant="ghost"
                              className="relative h-10 min-w-0 p-2"
                              title={title}
                              aria-label={t('logo.chooseItem', { name: title })}
                              aria-pressed={selected}
                              onClick={() => {
                                onChangeIcon!({ type: 'icon', id });
                                setIconOpen(false);
                              }}
                            >
                              <WebsiteIcon
                                site={{
                                  name: title,
                                  logo: { type: 'icon', id },
                                }}
                                className="size-4 text-muted-foreground"
                              />
                              {selected && (
                                <SelectionCheck
                                  tone="theme"
                                  className="absolute right-0.5 bottom-0.5"
                                />
                              )}
                            </Button>
                          );
                        })}
                      </div>
                    </ScrollArea>
                  </TabsContent>
                  <TabsContent value="default" className="space-y-2.5">
                    <div className="flex items-center gap-3 rounded-lg border border-border/60 bg-muted/30 p-3">
                      <WebsiteIcon
                        site={{ name: sitePreview.name, logo: null }}
                        className="size-5 shrink-0 text-foreground"
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          onChangeIcon!(null);
                          setIconOpen(false);
                        }}
                      >
                        {t('ai.preview.defaultBadge')}
                      </Button>
                    </div>
                  </TabsContent>
                </Tabs>
              </PopoverContent>
            </Popover>
          ) : (
            <div className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-border/75 bg-muted/45">
              <WebsiteIcon
                site={{ name: sitePreview.name, logo: sitePreview.logo }}
                className="size-4 text-foreground"
              />
            </div>
          )}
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
            <span className="type-meta text-muted-foreground">
              {t('ai.preview.targetCategory')}
            </span>
            <Select
              value={categoryName}
              onValueChange={(value) => onChangeCategory?.(value)}
            >
              <SelectTrigger
                aria-label={t('ai.preview.targetCategory')}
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
            <span className="type-meta text-muted-foreground">
              {t('ai.preview.category')}
            </span>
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
            {t('ai.preview.suggestedUrl')}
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
  onToggleKey?: (key: string, checked: boolean) => void;
}) {
  const { t } = useI18n();
  const rows = allItems && allItems.length ? allItems : settingsPlan.items;
  const activeCount = settingsPlan.items.length;
  const showCheckboxes = editable && rows.length >= 2 && Boolean(onToggleKey);
  const destructiveCount = settingsPlan.items.filter(
    (item) => item.destructive,
  ).length;

  return (
    <div
      className="rounded-xl border border-border/50 bg-background/50 p-3 space-y-2"
      data-testid="ai-settings-preview-card"
    >
      {destructiveCount > 0 && (
        <p className="rounded-lg border border-destructive/35 bg-destructive/10 px-2.5 py-1.5 type-meta text-destructive">
          {t('ai.preview.deleteWarning', {
            summary: t('ai.preview.deleteCustomEngines', {
              count: destructiveCount,
            }),
          })}
        </p>
      )}
      <ul className="divide-y divide-border/50">
        {rows.map((item) => {
          const itemKey = item.id ?? item.key;
          const checked = Boolean(
            settingsPlan.items.some(
              (active) => (active.id ?? active.key) === itemKey,
            ),
          );
          const disableUncheck =
            checked && activeCount <= 1 && !hasNavOperations;
          const isDestructive = Boolean(
            item.destructive && (checked || !showCheckboxes),
          );
          return (
            <li
              key={itemKey}
              className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
            >
              <label className="flex min-w-0 items-center gap-2 type-body">
                {showCheckboxes && (
                  <input
                    type="checkbox"
                    aria-label={t('ai.preview.enable', {
                      label: item.detail
                        ? `${item.label} ${item.key === 'addCustomSearchEngines' ? item.to : item.from}`
                        : item.label,
                    })}
                    checked={checked}
                    disabled={disableUncheck}
                    onChange={(event) =>
                      onToggleKey?.(itemKey, event.target.checked)
                    }
                    className="size-4 rounded border-border accent-foreground disabled:opacity-45"
                  />
                )}
                <span
                  className={
                    isDestructive
                      ? 'rounded-md border border-destructive/35 bg-destructive/10 px-1.5 py-0.5 type-meta font-medium text-destructive'
                      : checked || !showCheckboxes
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
                <span
                  className={
                    isDestructive
                      ? 'font-medium text-destructive'
                      : 'text-foreground'
                  }
                >
                  {item.to}
                </span>
              </span>
              {item.detail && (
                <div
                  className={
                    checked || !showCheckboxes
                      ? 'w-full type-meta text-muted-foreground break-all'
                      : 'w-full type-meta text-muted-foreground/55 line-through break-all'
                  }
                >
                  {item.detail}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {showCheckboxes && activeCount <= 1 && !hasNavOperations && (
        <p className="type-meta text-muted-foreground">
          {t('ai.preview.keepOne')}
        </p>
      )}
    </div>
  );
}

function AiStepColumns({
  leading,
  children,
}: {
  leading: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 items-start gap-2">
      {leading && <div className="flex shrink-0 pt-0.5">{leading}</div>}
      <div data-ai-step-content="" className="min-w-0 flex-1 space-y-1">
        {children}
      </div>
    </div>
  );
}

export function AiOrderList({
  order,
  showContainer = false,
}: {
  order: AiOrderPreview;
  showContainer?: boolean;
}) {
  const { t } = useI18n();
  return (
    <div className="space-y-1">
      {showContainer && order.container && (
        <p className="type-label [overflow-wrap:anywhere]">{order.container}</p>
      )}
      <p className="type-meta text-muted-foreground">
        {t('ai.preview.newOrder')}
      </p>
      <ol
        aria-label={t('ai.preview.newOrder')}
        className="list-decimal space-y-0.5 pl-5 type-meta [overflow-wrap:anywhere] marker:text-muted-foreground"
      >
        {order.names.map((name, index) => (
          <li key={index}>{name}</li>
        ))}
      </ol>
    </div>
  );
}

export function AiCompactSiteRow({
  sitePreview,
  categoryName,
  actionLabel,
  hideSuggestedBadge = false,
  badges,
  leading,
  dimmed = false,
}: {
  sitePreview: AiSitePreview;
  categoryName?: string | undefined;
  actionLabel?: string | undefined;
  hideSuggestedBadge?: boolean;
  badges?: ReactNode;
  leading?: ReactNode;
  dimmed?: boolean;
}) {
  const { t } = useI18n();
  return (
    <AiStepColumns leading={leading}>
      <div className="flex min-w-0 items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <WebsiteIcon
            site={{ name: sitePreview.name, logo: sitePreview.logo }}
            className="size-4 shrink-0 text-foreground"
          />
          <span
            className={
              dimmed
                ? 'min-w-0 truncate type-label text-muted-foreground line-through'
                : 'min-w-0 truncate type-label text-foreground'
            }
          >
            {sitePreview.name}
          </span>
          {categoryName && (
            <span className="max-w-[min(9rem,35%)] shrink-0 truncate rounded-md border border-border/75 bg-muted/40 px-1.5 py-0.5 type-meta text-muted-foreground">
              {categoryName}
            </span>
          )}
          {actionLabel && actionLabel.trim() !== sitePreview.name.trim() && (
            <span className="shrink-0 type-meta whitespace-nowrap text-muted-foreground">
              {actionLabel}
            </span>
          )}
        </div>
        {badges && (
          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
            {badges}
          </div>
        )}
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-2 type-meta">
        <a
          href={sitePreview.url}
          target="_blank"
          rel="noopener noreferrer"
          className={
            dimmed
              ? 'min-w-0 truncate text-muted-foreground/60 underline underline-offset-2 line-through'
              : 'min-w-0 truncate text-muted-foreground underline underline-offset-2 hover:text-foreground'
          }
        >
          {sitePreview.url}
        </a>
        {sitePreview.suggestedUrl && !hideSuggestedBadge && (
          <span className="inline-flex items-center rounded-md border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 type-meta font-medium text-amber-700 dark:text-amber-300">
            {t('ai.preview.suggestedUrl')}
          </span>
        )}
      </div>
    </AiStepColumns>
  );
}

const ACTION_LABEL_KEYS: Readonly<Record<string, MessageKey>> = {
  reorder_category: 'ai.action.reorder_category',
  reorder_site: 'ai.action.reorder_site',
  reorder_bookmark_folder: 'ai.action.reorder_bookmark_folder',
  create_category: 'ai.action.create_category',
  rename_category: 'ai.action.rename_category',
  delete_category: 'ai.action.delete_category',
  create_site: 'ai.action.create_site',
  edit_site: 'ai.action.edit_site',
  move_site: 'ai.action.move_site',
  delete_site: 'ai.action.delete_site',
  create_bookmark: 'ai.action.create_bookmark',
  edit_bookmark: 'ai.action.edit_bookmark',
  move_bookmark: 'ai.action.move_bookmark',
  delete_bookmark: 'ai.action.delete_bookmark',
  create_bookmark_folder: 'ai.action.create_bookmark_folder',
  rename_bookmark_folder: 'ai.action.rename_bookmark_folder',
  move_bookmark_folder: 'ai.action.move_bookmark_folder',
  delete_bookmark_folder: 'ai.action.delete_bookmark_folder',
};

const ACTION_TITLE_KEYS: MessageKey[] = [
  ...Object.values(ACTION_LABEL_KEYS),
  'ai.preview.mixedBookmarks',
  'ai.preview.mixedNavigation',
];

// eslint-disable-next-line react-refresh/only-export-components
export function localizedActionTitle(
  title: string,
  t: (key: MessageKey) => string,
): string {
  const key = ACTION_TITLE_KEYS.find(
    (candidate) => translate('zh-CN', candidate) === title,
  );
  return key ? t(key) : title;
}

// eslint-disable-next-line react-refresh/only-export-components
export function aiActionLabel(
  action: string | undefined,
  t: (key: MessageKey) => string,
  fallback: string,
): string {
  const key =
    action && Object.hasOwn(ACTION_LABEL_KEYS, action)
      ? ACTION_LABEL_KEYS[action]
      : undefined;
  return key ? t(key) : fallback;
}

export function AiCompactStepRow({
  index,
  step,
  actionLabel: customActionLabel,
  checkNote,
  badges,
  leading,
  order,
  dimmed = false,
}: {
  index: number;
  step: HistoryStepItem;
  actionLabel?: string;
  checkNote?: string;
  badges?: ReactNode;
  leading?: ReactNode;
  order?: AiOrderPreview | undefined;
  dimmed?: boolean;
}) {
  const { t, language } = useI18n();
  const display = (text: string) => cleanAiDisplayText(text, language);
  const { action, title } = step;
  const isDestructive =
    action === 'delete_site' ||
    action === 'delete_category' ||
    action === 'delete_bookmark' ||
    action === 'delete_bookmark_folder';
  const actionLabel = aiActionLabel(action, t, customActionLabel || title);
  const renameParts =
    step.renameFrom !== undefined && step.renameTo !== undefined
      ? ([step.renameFrom, step.renameTo] as const)
      : undefined;
  const { category: categoryText, url } = step;
  const primaryName = order ? order.container : title;

  return (
    <div data-ai-compact-step="">
      <AiStepColumns leading={leading}>
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            <span className="shrink-0 type-meta tabular-nums text-muted-foreground">
              {index + 1}.
            </span>
            <span
              className={
                isDestructive
                  ? 'shrink-0 rounded-md border border-destructive/35 bg-destructive/10 px-1.5 py-0.5 type-meta font-medium text-destructive'
                  : 'shrink-0 rounded-md border border-border/75 bg-muted/45 px-1.5 py-0.5 type-meta font-medium text-foreground'
              }
            >
              {display(actionLabel)}
            </span>
            {renameParts ? (
              <span className="flex min-w-0 max-w-full flex-wrap items-center gap-1.5 type-label [overflow-wrap:anywhere]">
                <span className="min-w-0 text-muted-foreground line-through">
                  {display(renameParts[0])}
                </span>
                <span aria-hidden="true" className="text-muted-foreground">
                  →
                </span>
                <span
                  className={
                    dimmed
                      ? 'min-w-0 text-muted-foreground line-through'
                      : 'min-w-0 text-foreground'
                  }
                >
                  {display(renameParts[1])}
                </span>
              </span>
            ) : primaryName ? (
              <span
                className={
                  dimmed
                    ? 'min-w-0 type-label [overflow-wrap:anywhere] text-muted-foreground line-through'
                    : 'min-w-0 type-label [overflow-wrap:anywhere] text-foreground'
                }
              >
                {display(primaryName)}
              </span>
            ) : null}
            {!order && categoryText && categoryText !== '待补充' && (
              <span className="min-w-0 max-w-full rounded-md [overflow-wrap:anywhere] border border-border/75 bg-muted/40 px-1.5 py-0.5 type-meta text-muted-foreground">
                {display(categoryText)}
              </span>
            )}
          </div>
          {badges && (
            <div className="flex shrink-0 flex-wrap items-center gap-1.5">
              {badges}
            </div>
          )}
        </div>
        {(url || checkNote) && (
          <div className="flex min-w-0 flex-wrap items-center gap-2 type-meta">
            {url && (
              <span
                className={
                  dimmed
                    ? 'truncate text-muted-foreground/60 line-through'
                    : 'truncate text-muted-foreground'
                }
              >
                {display(url)}
              </span>
            )}
            {checkNote && (
              <span className="text-destructive">
                {t('ai.preview.checkNote', { note: display(checkNote) })}
              </span>
            )}
          </div>
        )}
        {order && <AiOrderList order={order} />}
      </AiStepColumns>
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
  const { t } = useI18n();
  const showCheckboxes = editable && Boolean(onToggle);
  return (
    <div
      className="rounded-xl border border-border/50 bg-background/50 p-3 space-y-2.5"
      data-testid="ai-icon-match-preview-card"
    >
      <p className="type-meta text-muted-foreground">
        {t('ai.preview.matchSummary', {
          matched: matchPlan.matches.length,
          unmatched: matchPlan.unmatchedCount,
          skipped: matchPlan.skippedCustomCount,
        })}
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
                      aria-label={t('ai.preview.applyIcon', {
                        name: item.name,
                      })}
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
          {t('ai.preview.pickOne')}
        </p>
      )}
    </div>
  );
}

export function AiOverviewCard({ overview }: { overview: AiOverview }) {
  const { t, language } = useI18n();
  const display = (text: string) => cleanAiDisplayText(text, language);
  const metrics = overview.metrics.slice(0, AI_OVERVIEW_MAX_METRICS);
  return (
    <section
      aria-label={t('ai.usage.overview')}
      className="settings-group w-full min-w-0 space-y-2 px-4 py-3"
    >
      {metrics.length > 0 && (
        <dl className="flex flex-wrap gap-x-6 gap-y-2">
          {metrics.map(({ label, value }, index) => (
            <div
              key={index}
              className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 [overflow-wrap:anywhere]"
            >
              <dt className="type-meta text-muted-foreground">
                {display(label)}
              </dt>
              <dd className="type-label font-semibold tabular-nums">
                {display(value)}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {metrics.length > 0 && Boolean(overview.groups?.length) && <Separator />}
      {overview.groups && (
        <div className="space-y-0.5">
          {overview.groups.map(({ title, items }, index) => (
            <Collapsible key={index} defaultOpen={false}>
              <CollapsibleTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="group h-auto min-h-8 w-full justify-start py-1.5 text-start whitespace-normal motion-reduce:transition-none"
                >
                  <ChevronRight
                    aria-hidden="true"
                    className="size-3.5 text-muted-foreground group-data-[state=open]:rotate-90"
                  />
                  <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                    {display(title)}
                  </span>
                  <span className="type-meta text-muted-foreground tabular-nums">
                    {items.length.toLocaleString(language)}
                  </span>
                </Button>
              </CollapsibleTrigger>
              <CollapsibleContent>
                <ul className="space-y-0.5 py-0.5" role="list">
                  {items.map(({ name, url, badge }, index) => (
                    <li
                      key={index}
                      className="flex items-center gap-2 rounded-md px-2.5 py-1 type-body hover:bg-muted/40"
                    >
                      <span
                        title={display(name)}
                        className="min-w-0 flex-1 truncate"
                      >
                        {display(name)}
                      </span>
                      {(url || badge) && (
                        <div className="flex max-w-[70%] shrink-0 items-center gap-2">
                          {url && (
                            <span
                              title={url}
                              className="min-w-0 truncate type-meta text-muted-foreground"
                            >
                              {display(formatHost(url))}
                            </span>
                          )}
                          {badge && (
                            <span className="min-w-0 truncate rounded-md bg-muted px-1.5 type-meta text-muted-foreground">
                              {display(badge)}
                            </span>
                          )}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              </CollapsibleContent>
            </Collapsible>
          ))}
        </div>
      )}
    </section>
  );
}

type AiQuickReplies = { disabled?: boolean; onSend: (prompt: string) => void };

export function AiOptionCards({
  options,
  disabled,
  onSend,
}: AiQuickReplies & { options: AiDiscussionOption[] }) {
  const { t, language } = useI18n();
  return (
    <div
      role="group"
      aria-label={t('ai.usage.options')}
      className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,12rem),1fr))] gap-2"
    >
      {options.map(({ title, summary, recommended, prompt }, index) => (
        <Button
          key={index}
          type="button"
          variant="outline"
          disabled={disabled}
          className="h-auto min-h-11 min-w-0 flex-col items-start justify-start gap-1 rounded-lg p-3 text-left whitespace-normal [overflow-wrap:anywhere]"
          onClick={() => onSend(prompt)}
        >
          <span className="flex w-full min-w-0 flex-wrap items-start justify-between gap-x-2 gap-y-1">
            <span className="min-w-0">
              {cleanAiDisplayText(title, language)}
            </span>
            {recommended && (
              <span className="rounded-full bg-primary/10 px-1.5 py-0.5 type-meta text-primary">
                {t('ai.usage.recommended')}
              </span>
            )}
          </span>
          <span className="w-full type-meta text-muted-foreground">
            {cleanAiDisplayText(summary, language)}
          </span>
        </Button>
      ))}
    </div>
  );
}

export function AiSuggestionChips({
  suggestions,
  disabled,
  onSend,
}: AiQuickReplies & { suggestions: AiSuggestion[] }) {
  const { t, language } = useI18n();
  return (
    <div
      role="group"
      aria-label={t('ai.usage.suggestions')}
      className="flex flex-wrap gap-1.5"
    >
      {suggestions.map(({ label, prompt }, index) => (
        <Button
          key={index}
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled}
          className="h-auto min-h-8 min-w-0 rounded-full px-2.5 py-1 type-meta whitespace-normal text-muted-foreground shadow-none [overflow-wrap:anywhere]"
          onClick={() => onSend(prompt)}
        >
          {cleanAiDisplayText(label, language)}
        </Button>
      ))}
    </div>
  );
}
