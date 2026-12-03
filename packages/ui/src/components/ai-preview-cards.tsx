import type { ReactNode } from 'react';
import { Folder } from 'lucide-react';
import type { AiSitePreview } from '@oripel/core/ai';
import type { WebsiteIconMatchPlan } from '@oripel/core/brand-match';
import type { MessageKey } from '@oripel/core/i18n';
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
  const { t } = useI18n();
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
  onToggleKey?: (key: keyof AiSettingsPatch, checked: boolean) => void;
}) {
  const { t } = useI18n();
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
                    aria-label={t('ai.preview.enable', { label: item.label })}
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
          {t('ai.preview.keepOne')}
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
    <div className="min-w-0 space-y-1">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          {leading}
          <WebsiteIcon
            site={{ name: sitePreview.name, logo: sitePreview.logo }}
            className="size-4 shrink-0 text-foreground"
          />
          <span
            className={
              dimmed
                ? 'truncate type-label text-muted-foreground line-through'
                : 'truncate type-label text-foreground'
            }
          >
            {sitePreview.name}
          </span>
          {categoryName && (
            <span className="min-w-0 max-w-full truncate rounded-md border border-border/75 bg-muted/40 px-1.5 py-0.5 type-meta text-muted-foreground">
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
          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
            {badges}
          </div>
        )}
      </div>
      <div
        className={
          leading
            ? 'flex flex-wrap items-center gap-2 pl-12 type-meta'
            : 'flex flex-wrap items-center gap-2 pl-6 type-meta'
        }
      >
        <a
          href={sitePreview.url}
          target="_blank"
          rel="noopener noreferrer"
          className={
            dimmed
              ? 'truncate text-muted-foreground/60 underline underline-offset-2 line-through'
              : 'truncate text-muted-foreground underline underline-offset-2 hover:text-foreground'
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
    </div>
  );
}

const findFieldValue = (lines: readonly string[], prefix: RegExp) => {
  const match = lines.find((line) => prefix.test(line));
  return match ? match.replace(prefix, '').trim() : '';
};

const ACTION_LABEL_KEYS: Readonly<Record<string, MessageKey>> = {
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

export function AiCompactStepRow({
  index,
  title,
  action,
  lines,
  badges,
  leading,
  dimmed = false,
}: {
  index: number;
  title: string;
  action?: string | undefined;
  lines: readonly string[];
  badges?: ReactNode;
  leading?: ReactNode;
  dimmed?: boolean;
}) {
  const { t } = useI18n();
  const isDestructive =
    action === 'delete_site' ||
    action === 'delete_category' ||
    action === 'delete_bookmark' ||
    action === 'delete_bookmark_folder';
  const actionKey = action ? ACTION_LABEL_KEYS[action] : undefined;
  const actionLabel =
    findFieldValue(lines, /^操作：/u) || (actionKey ? t(actionKey) : title);
  const renameLine =
    findFieldValue(lines, /^书签名称：/u) ||
    findFieldValue(lines, /^网站名称：/u) ||
    findFieldValue(lines, /^分类：/u) ||
    findFieldValue(lines, /^文件夹：/u);
  const renameParts = renameLine.includes(' → ')
    ? renameLine.split(' → ')
    : undefined;
  const primaryName =
    findFieldValue(lines, /^目标网站：/u) ||
    findFieldValue(lines, /^目标书签：/u) ||
    findFieldValue(lines, /^删除分类：/u) ||
    findFieldValue(lines, /^删除文件夹：/u) ||
    findFieldValue(lines, /^文件夹名称：/u) ||
    findFieldValue(lines, /^文件夹：/u) ||
    findFieldValue(lines, /^分类：/u) ||
    findFieldValue(lines, /^分类名称：/u) ||
    findFieldValue(lines, /^书签名称：/u) ||
    findFieldValue(lines, /^目标：/u) ||
    title;
  const sourceCategory =
    findFieldValue(lines, /^来源分类：/u) ||
    findFieldValue(lines, /^所在文件夹：/u) ||
    findFieldValue(lines, /^来源路径：/u);
  const targetCategory =
    findFieldValue(lines, /^目标分类：/u) ||
    findFieldValue(lines, /^目标文件夹：/u) ||
    findFieldValue(lines, /^分类／文件夹：/u) ||
    findFieldValue(lines, /^所在路径：/u);
  const categoryText =
    sourceCategory && targetCategory && sourceCategory !== targetCategory
      ? `${sourceCategory} → ${targetCategory}`
      : targetCategory || sourceCategory;
  const rawUrl =
    findFieldValue(lines, /^原网址：/u) || findFieldValue(lines, /^网址：/u);
  const url = rawUrl.includes(' → ') ? rawUrl.split(' → ')[1] : rawUrl;
  const checkNote = findFieldValue(lines, /^待核对：/u);

  return (
    <div className="min-w-0 space-y-1">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          {leading}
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
            {actionLabel}
          </span>
          {renameParts && renameParts.length === 2 ? (
            <span className="flex min-w-0 flex-wrap items-center gap-1.5 type-label">
              <span className="truncate text-muted-foreground line-through">
                {renameParts[0]}
              </span>
              <span aria-hidden="true" className="text-muted-foreground">
                →
              </span>
              <span
                className={
                  dimmed
                    ? 'truncate text-muted-foreground line-through'
                    : 'truncate text-foreground'
                }
              >
                {renameParts[1]}
              </span>
            </span>
          ) : (
            <span
              className={
                dimmed
                  ? 'truncate type-label text-muted-foreground line-through'
                  : 'truncate type-label text-foreground'
              }
            >
              {primaryName}
            </span>
          )}
          {categoryText && categoryText !== '待补充' && (
            <span className="min-w-0 max-w-full truncate rounded-md border border-border/75 bg-muted/40 px-1.5 py-0.5 type-meta text-muted-foreground">
              {categoryText}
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
        <div
          className={
            leading
              ? 'flex min-w-0 flex-wrap items-center gap-2 pl-6 type-meta'
              : 'flex min-w-0 flex-wrap items-center gap-2 pl-5 type-meta'
          }
        >
          {url && (
            <span
              className={
                dimmed
                  ? 'truncate text-muted-foreground/60 line-through'
                  : 'truncate text-muted-foreground'
              }
            >
              {url}
            </span>
          )}
          {checkNote && (
            <span className="text-destructive">
              {t('ai.preview.checkNote', { note: checkNote })}
            </span>
          )}
        </div>
      )}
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
