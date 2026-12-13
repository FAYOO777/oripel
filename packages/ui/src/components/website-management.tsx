import { Checkbox } from 'radix-ui';
import { beginDataWrite } from '@oripel/core/data-activity';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type RefObject,
} from 'react';
import { motion, Reorder, useDragControls, useMotionValue } from 'motion/react';
import {
  Check,
  FolderOpen,
  Globe,
  GripVertical,
  Minus,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  categorySites,
  mergeCategoryOrder,
  orderedCategories,
  type FavoriteCategory,
  type FavoriteWebsite,
  type NavigationPreferences,
  type WebsiteLogo,
  isWebsiteLogo,
} from '@oripel/core/navigation';
import {
  saveWebsiteIcon,
  discardWebsiteIcon,
} from '@oripel/core/website-icons';
import {
  addCategory,
  renameCategory,
  deleteCategory,
  addWebsite,
  editWebsite,
  deleteWebsite,
  applyWebsiteIconMatches,
  favoriteCatalog,
  reorderWebsites,
  deleteCategories,
  editWebsitesInCategory,
  mergeCategories,
} from '@oripel/core/favorite-catalog';
import {
  planWebsiteIconMatches,
  type WebsiteIconMatchPlan,
} from '@oripel/core/brand-match';
import { formatResultUrl } from '@oripel/core/search';
import { wallpaperError } from '@oripel/core/wallpapers';
import {
  usePreferencesSelector,
  equalPreferenceValues,
  updatePreferences as update,
  readPreferences,
  usePreferencePersistence,
} from '../lib/use-preferences';
import { useReducedMotion } from '../lib/category-motion';
import { motionTiming } from '../lib/motion';
import { Button } from './button';
import { Input } from './input';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from './dialog';
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from './select';
import { SettingsTabs } from './settings-tabs';
import { CategoryTabs } from './category-tabs';
import { Tabs } from './tabs';
import { WebsiteIcon } from './website-icon';
import { ScrollArea } from './scroll-area';
import { WebsiteLogoPicker, type LogoDraft } from './website-logo-picker';
import { loadBrandIndex } from '../lib/website-logos';
import { AiIconMatchPreviewCard } from './ai-preview-cards';
import { useI18n } from '../lib/use-i18n';
import { localizedError } from '../lib/localized-error';
import { categoryDisplayName } from '../lib/category-display';

type Editor = {
  type: 'category' | 'site' | 'delete-category' | 'delete-site';
  id: string | null;
  category: string;
};
type BatchAction =
  'delete-sites' | 'move-sites' | 'delete-categories' | 'merge';
type SelectionItem = { id: string; name: string };
type Batch = { action: BatchAction; items: SelectionItem[] };
type RowSelection = { ids: ReadonlySet<string>; toggle: (id: string) => void };

type Change = (nav: NavigationPreferences) => NavigationPreferences;

export function WebsiteManagement({
  active,
  viewing,
  onViewing: setViewing,
  tab,
  onTabChange: setTab,
}: {
  active: boolean;
  viewing: string;
  onViewing: (id: string) => void;
  tab: string;
  onTabChange: (tab: string) => void;
}) {
  const { t, language } = useI18n();
  const { catalog, categoryOrder, siteOrder } = usePreferencesSelector(
    ({ navigation }) => ({
      catalog: favoriteCatalog(navigation),
      categoryOrder: navigation.categoryOrder,
      siteOrder: navigation.siteOrder,
    }),
    equalPreferenceValues,
  );
  const [saveStatus] = usePreferencePersistence();
  const categories = orderedCategories(categoryOrder, catalog.categories);
  const category = categories.some((c) => c.id === viewing)
    ? viewing
    : (categories[0]?.id ?? '');
  const sites = categorySites(category, siteOrder[category], catalog.sites);
  const reduceMotion = useReducedMotion();
  const siteListRef = useRef<HTMLDivElement>(null);
  const siteListAnimation = useRef<{ id: string; value: Animation } | null>(
    null,
  );
  const [siteSwitch, setSiteSwitch] = useState({
    displayed: category,
    target: category,
    phase: 'idle' as 'idle' | 'exiting' | 'entering',
  });
  const displayedExists = categories.some((c) => c.id === siteSwitch.displayed);
  const snapSiteSwitch =
    reduceMotion ||
    !active ||
    tab !== 'websites' ||
    !category ||
    !displayedExists;
  if (snapSiteSwitch) {
    if (
      siteSwitch.displayed !== category ||
      siteSwitch.target !== category ||
      siteSwitch.phase !== 'idle'
    ) {
      setSiteSwitch({
        displayed: category,
        target: category,
        phase: 'idle',
      });
    }
  } else if (siteSwitch.target !== category) {
    setSiteSwitch((current) => ({
      ...current,
      target: category,
      phase: category === current.displayed ? 'entering' : 'exiting',
    }));
  }
  useLayoutEffect(() => {
    const node = siteListRef.current;
    const from =
      node && siteListAnimation.current?.id === siteSwitch.displayed
        ? Number(getComputedStyle(node).opacity)
        : undefined;
    siteListAnimation.current?.value.cancel();
    siteListAnimation.current = null;
    if (!node || reduceMotion || siteSwitch.phase === 'idle') return;
    const exiting = siteSwitch.phase === 'exiting';
    const next = node.animate(
      [{ opacity: from ?? (exiting ? 1 : 0) }, { opacity: exiting ? 0 : 1 }],
      { ...motionTiming(node, 'content-half'), fill: 'both' },
    );
    siteListAnimation.current = { id: siteSwitch.displayed, value: next };
    next.onfinish = () => {
      if (siteListAnimation.current?.value !== next) return;
      setSiteSwitch((current) =>
        exiting
          ? { ...current, displayed: current.target, phase: 'entering' }
          : { ...current, phase: 'idle' },
      );
    };
  }, [siteSwitch, reduceMotion]);
  useLayoutEffect(() => () => siteListAnimation.current?.value.cancel(), []);
  const displayedCategory = siteSwitch.displayed;
  const displayedSites =
    displayedCategory === category
      ? sites
      : categorySites(
          displayedCategory,
          siteOrder[displayedCategory],
          catalog.sites,
        );
  const [selectionScope, setSelectionScope] = useState({
    active,
    tab,
    category,
  });
  const [selection, setSelection] = useState<string[] | null>(null);
  const [batch, setBatch] = useState<Batch | null>(null);
  const [iconMatchDialog, setIconMatchDialog] = useState<{
    plan: WebsiteIconMatchPlan;
    selectedIds: Set<string>;
  } | null>(null);
  const [matchingIcons, setMatchingIcons] = useState(false);
  const [iconMatchNotice, setIconMatchNotice] = useState('');
  if (
    active !== selectionScope.active ||
    tab !== selectionScope.tab ||
    category !== selectionScope.category
  ) {
    setSelectionScope({ active, tab, category });
    // Users can reach the toolbar while the settings entrance is still settling.
    if (
      !active ||
      tab !== selectionScope.tab ||
      category !== selectionScope.category
    ) {
      setSelection(null);
      setBatch(null);
      setIconMatchDialog(null);
      setIconMatchNotice('');
    }
  }
  const [editor, setEditor] = useState<Editor | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const opener = useRef<HTMLElement | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  function open(next: Editor, element: HTMLElement) {
    opener.current = element;
    setError('');
    setIconMatchNotice('');
    setEditor(next);
  }
  function change(action: Change, message = t('sites.saved')) {
    try {
      const persisted = update((current) => ({
        navigation: action(current.navigation),
      }));
      setError('');
      setIconMatchNotice('');
      setNotice(persisted ? message : '');
      return true;
    } catch (error) {
      setError(localizedError(error, language, t('sites.saveFailed')));
      return false;
    }
  }
  async function startIconMatch(element: HTMLElement) {
    if (!category || matchingIcons) return;
    opener.current = element;
    setError('');
    setNotice('');
    setIconMatchNotice('');
    setMatchingIcons(true);
    const navigation = readPreferences().navigation;
    try {
      const brandIndex = await loadBrandIndex();
      const matchPlan = planWebsiteIconMatches(navigation, brandIndex, {
        categoryId: category,
        onlyUnset: true,
      });
      if (!matchPlan.matches.length) {
        setIconMatchNotice(
          matchPlan.scannedUnsetCount === 0 && matchPlan.skippedCustomCount > 0
            ? t('sites.iconAllSet')
            : t('sites.iconNoMatch'),
        );
        return;
      }
      setIconMatchDialog({
        plan: matchPlan,
        selectedIds: new Set(matchPlan.matches.map((m) => m.siteId)),
      });
    } catch {
      setError(t('sites.iconLoadFailed'));
    } finally {
      setMatchingIcons(false);
    }
  }
  const categoryPage = tab === 'categories';
  const items = categoryPage ? categories : sites;
  const selected = items.filter((item) => selection?.includes(item.id));
  const ids = selected.map((item) => item.id);
  const selectedIds = new Set(ids);
  const siteCount = categoryPage
    ? catalog.sites.filter((site) => selectedIds.has(site.category)).length
    : selected.length;
  const targets = categories.filter((item) =>
    categoryPage ? !selectedIds.has(item.id) : item.id !== category,
  );
  const multiselect = selection !== null;
  const rowSelection: RowSelection | undefined = multiselect
    ? {
        ids: selectedIds,
        toggle: (id) =>
          setSelection((previous) =>
            previous?.includes(id)
              ? previous.filter((key) => key !== id)
              : [...(previous ?? []), id],
          ),
      }
    : undefined;
  const selectAll = Boolean(items.length && ids.length === items.length);
  const openBatch = (action: BatchAction, element: HTMLElement) => {
    opener.current = element;
    setError('');
    setBatch({ action, items: selected });
  };
  const batchToolbar = multiselect && (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      <label className="flex items-center gap-2 text-sm">
        <ManagementCheckbox
          label={t('sites.selectAll')}
          checked={selectAll || (ids.length > 0 ? 'indeterminate' : false)}
          disabled={!items.length}
          onToggle={() =>
            setSelection(selectAll ? [] : items.map((item) => item.id))
          }
        />
        {t('sites.selectAllShort')}
      </label>
      <span role="status" className="text-sm text-muted-foreground">
        {t('sites.selected', { count: ids.length })}
      </span>
      <Button
        size="sm"
        variant="outline"
        disabled={!ids.length || !targets.length}
        onClick={(e) =>
          openBatch(categoryPage ? 'merge' : 'move-sites', e.currentTarget)
        }
      >
        {categoryPage ? t('sites.mergeCategories') : t('sites.moveToCategory')}
      </Button>
      <Button
        size="sm"
        variant="outline"
        disabled={!ids.length || (categoryPage && siteCount > 0)}
        onClick={(e) =>
          openBatch(
            categoryPage ? 'delete-categories' : 'delete-sites',
            e.currentTarget,
          )
        }
      >
        {t('sites.batchDelete')}
      </Button>
      {categoryPage && siteCount > 0 && (
        <p className="basis-full text-sm text-muted-foreground">
          {t('sites.batchDeleteEmptyOnly')}
        </p>
      )}
    </div>
  );
  const toggleSelection = (empty: boolean, current: boolean) => {
    if (empty && !current) return null;
    return (
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          setError('');
          setSelection(current ? null : []);
        }}
      >
        {current ? t('sites.exitMulti') : t('sites.multi')}
      </Button>
    );
  };
  const manageCategory = (id: string) => {
    setViewing(id);
    setTab('websites');
    setEditor(null);
  };
  return (
    <div className="website-management">
      <SettingsTabs
        label={t('sites.tabs')}
        value={tab}
        onChange={setTab}
        tabs={[
          {
            id: 'categories',
            label: t('sites.tabCategories'),
            content: (
              <div className="flex min-h-0 flex-1 flex-col">
                <div className="management-controls-header">
                  <div className="management-toolbar">
                    <div>
                      <h2
                        ref={heading}
                        tabIndex={-1}
                        className="type-section-title outline-none"
                      >
                        {t('sites.categoryTitle')}
                      </h2>
                      <p
                        hidden={categoryPage && multiselect}
                        id="category-order-help"
                        className="mt-2 text-sm text-muted-foreground"
                      >
                        {t('sites.reorderHint')}
                      </p>
                    </div>
                    {toggleSelection(
                      !categories.length,
                      categoryPage && multiselect,
                    )}
                    {!(categoryPage && multiselect) && (
                      <Button
                        size="sm"
                        onClick={(e) =>
                          open(
                            { type: 'category', id: null, category: '' },
                            e.currentTarget,
                          )
                        }
                      >
                        <Plus />
                        {t('sites.addCategory')}
                      </Button>
                    )}
                  </div>
                  {categoryPage && batchToolbar}
                </div>
                <ScrollArea
                  className="settings-controls-scroll"
                  viewportProps={{
                    asChild: true,
                    role: 'region',
                    'aria-label': t('sites.categoryContent'),
                  }}
                >
                  <motion.div
                    layoutScroll
                    className="management-controls management-controls-list"
                  >
                    {categories.length ? (
                      <CategoryOrder
                        selection={categoryPage ? rowSelection : undefined}
                        categories={categories}
                        sites={catalog.sites}
                        active={
                          active && categoryPage && !editor && !multiselect
                        }
                        onOrder={(ids) => {
                          // Pin even the initial/fallback selection before the first item changes.
                          setViewing(category);
                          change((current) => {
                            const latest = favoriteCatalog(current).categories;
                            const valid = [...new Set(ids)].filter((id) =>
                              latest.some((item) => item.id === id),
                            );
                            return {
                              ...current,
                              categoryOrder: mergeCategoryOrder(
                                current.categoryOrder,
                                valid,
                                latest,
                              ),
                            };
                          }, t('sites.categoryOrderSaved'));
                        }}
                        onEdit={(id, element) =>
                          open({ type: 'category', id, category: '' }, element)
                        }
                        onDelete={(id, element) =>
                          open(
                            { type: 'delete-category', id, category: id },
                            element,
                          )
                        }
                      />
                    ) : (
                      <div className="w-full max-w-[50rem] overflow-hidden rounded-xl border border-dashed border-border/70">
                        <ManagementEmptyState
                          icon={FolderOpen}
                          title={t('sites.noCategories')}
                          description={t('sites.noCategoriesDescription')}
                        />
                      </div>
                    )}
                  </motion.div>
                </ScrollArea>
              </div>
            ),
          },
          {
            id: 'websites',
            label: t('sites.tabWebsites'),
            content: (
              <div className="flex min-h-0 flex-1 flex-col">
                <div className="management-controls-header">
                  <div className="management-toolbar">
                    <div>
                      <h2
                        tabIndex={-1}
                        className="type-section-title outline-none"
                      >
                        {t('sites.websiteTitle')}
                      </h2>
                      <p
                        hidden={!categoryPage && multiselect}
                        className="mt-2 text-sm text-muted-foreground"
                        id="website-order-help"
                      >
                        {t('sites.reorderHint')}
                      </p>
                    </div>
                    {!(!categoryPage && multiselect) && sites.length > 0 && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!category || matchingIcons}
                        onClick={(e) => void startIconMatch(e.currentTarget)}
                      >
                        <Sparkles />
                        {t('sites.matchIcons')}
                      </Button>
                    )}
                    {toggleSelection(
                      !sites.length,
                      !categoryPage && multiselect,
                    )}
                    {!(!categoryPage && multiselect) && (
                      <Button
                        size="sm"
                        disabled={!category}
                        onClick={(e) =>
                          open(
                            { type: 'site', id: null, category },
                            e.currentTarget,
                          )
                        }
                      >
                        <Plus />
                        {t('sites.addWebsite')}
                      </Button>
                    )}
                  </div>
                  {categories.length ? (
                    <>
                      <Tabs
                        value={category}
                        onValueChange={setViewing}
                        className="mb-3 w-full min-w-0"
                      >
                        <CategoryTabs
                          categories={categories}
                          value={category}
                          onSelect={setViewing}
                          ariaLabel={t('sites.manageCategory')}
                          className="mx-0 max-w-full"
                        />
                      </Tabs>
                      {!categoryPage && batchToolbar}
                    </>
                  ) : null}
                </div>
                <ScrollArea
                  className="settings-controls-scroll"
                  viewportProps={{
                    asChild: true,
                    role: 'region',
                    'aria-label': t('sites.websiteContent'),
                  }}
                >
                  <motion.div
                    layoutScroll
                    className="website-manager website-order management-controls management-controls-list"
                    data-testid="website-scroll"
                  >
                    {categories.length ? (
                      <div
                        ref={siteListRef}
                        inert={siteSwitch.phase === 'exiting' || undefined}
                        data-site-list-phase={siteSwitch.phase}
                        data-site-list-category={displayedCategory}
                      >
                        <WebsiteOrder
                          selection={!categoryPage ? rowSelection : undefined}
                          key={displayedCategory}
                          sites={displayedSites}
                          active={
                            active &&
                            !categoryPage &&
                            !multiselect &&
                            siteSwitch.phase !== 'exiting'
                          }
                          onOrder={(ids) =>
                            change(
                              (nav) =>
                                reorderWebsites(nav, displayedCategory, ids),
                              t('sites.websiteOrderSaved'),
                            )
                          }
                          onEdit={(site, element) =>
                            open(
                              {
                                type: 'site',
                                id: site.id,
                                category: displayedCategory,
                              },
                              element,
                            )
                          }
                          onDelete={(site, element) =>
                            open(
                              {
                                type: 'delete-site',
                                id: site.id,
                                category: displayedCategory,
                              },
                              element,
                            )
                          }
                        />
                      </div>
                    ) : (
                      <div className="py-8">
                        <p className="mb-4 text-sm text-muted-foreground">
                          {t('sites.addCategoryFirst')}
                        </p>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={(e) => {
                            setTab('categories');
                            open(
                              { type: 'category', id: null, category: '' },
                              e.currentTarget,
                            );
                          }}
                        >
                          {t('sites.addCategory')}
                        </Button>
                      </div>
                    )}
                  </motion.div>
                </ScrollArea>
              </div>
            ),
          },
        ]}
      />
      <div role="status" aria-live="polite" className="management-notice">
        {iconMatchNotice || (saveStatus.state === 'saved' ? notice : '')}
      </div>
      {!editor && !batch && !iconMatchDialog && error && (
        <p role="alert" className="management-error">
          {error}
        </p>
      )}
      <Dialog
        open={active && Boolean(editor || batch || iconMatchDialog)}
        onOpenChange={(open) => {
          if (!open) {
            setEditor(null);
            setBatch(null);
            setIconMatchDialog(null);
          }
        }}
      >
        {(editor || batch || iconMatchDialog) && (
          <DialogContent
            className="max-h-[calc(100svh-2rem)] overflow-y-auto data-[state=open]:animate-none data-[state=closed]:animate-none"
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              const target = opener.current;
              if (
                target?.isConnected &&
                !target.matches(':disabled') &&
                !target.closest('[inert]')
              )
                target.focus({ preventScroll: true });
              else
                heading.current
                  ?.closest('[data-settings-page]')
                  ?.querySelector<HTMLElement>(
                    '.settings-subpanel[data-active=true] h2',
                  )
                  ?.focus({ preventScroll: true });
            }}
          >
            {iconMatchDialog ? (
              <>
                <DialogHeader>
                  <DialogTitle>{t('sites.matchDialogTitle')}</DialogTitle>
                  <DialogDescription>
                    {t('sites.matchDialogDescription')}
                  </DialogDescription>
                </DialogHeader>
                <AiIconMatchPreviewCard
                  matchPlan={iconMatchDialog.plan}
                  selectedIds={iconMatchDialog.selectedIds}
                  editable
                  onToggle={(siteId, checked) => {
                    setIconMatchDialog((current) => {
                      if (!current) return null;
                      const next = new Set(current.selectedIds);
                      if (checked) next.add(siteId);
                      else next.delete(siteId);
                      return { ...current, selectedIds: next };
                    });
                  }}
                />
                {error && (
                  <p role="alert" className="text-sm text-destructive">
                    {error}
                  </p>
                )}
                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setIconMatchDialog(null)}
                  >
                    {t('common.cancel')}
                  </Button>
                  <Button
                    type="button"
                    disabled={!iconMatchDialog.selectedIds.size}
                    onClick={() => {
                      const updates = iconMatchDialog.plan.matches
                        .filter((m) =>
                          iconMatchDialog.selectedIds.has(m.siteId),
                        )
                        .map((m) => ({ siteId: m.siteId, logo: m.logo }));
                      if (
                        change(
                          (latest) => applyWebsiteIconMatches(latest, updates),
                          t('sites.appliedIcons', { count: updates.length }),
                        )
                      ) {
                        setIconMatchDialog(null);
                      }
                    }}
                  >
                    {t('sites.confirmApply')}
                  </Button>
                </DialogFooter>
              </>
            ) : batch ? (
              <BatchConfirmation
                action={batch.action}
                items={batch.items.map(
                  (item) => selected.find(({ id }) => id === item.id) ?? item,
                )}
                targets={targets}
                stale={batch.items.some((item) => !selectedIds.has(item.id))}
                siteCount={siteCount}
                error={error}
                onCancel={() => setBatch(null)}
                onConfirm={(target) => {
                  const confirmedIds = batch.items.map((item) => item.id);
                  const saved = change((latest) => {
                    switch (batch.action) {
                      case 'merge':
                        return mergeCategories(
                          latest,
                          confirmedIds,
                          target,
                          siteCount,
                        );
                      case 'delete-categories':
                        return deleteCategories(latest, confirmedIds);
                      case 'move-sites':
                        return editWebsitesInCategory(
                          latest,
                          category,
                          confirmedIds,
                          target,
                        );
                      case 'delete-sites':
                        return editWebsitesInCategory(
                          latest,
                          category,
                          confirmedIds,
                        );
                    }
                  });
                  if (saved) {
                    if (batch.action === 'merge' && selectedIds.has(category))
                      setViewing(target);
                    setSelection(null);
                    setBatch(null);
                  }
                }}
              />
            ) : editor?.type.startsWith('delete-') ? (
              <DeleteConfirmation
                editor={editor}
                categories={categories}
                sites={catalog.sites}
                error={error}
                onCancel={() => setEditor(null)}
                onManage={manageCategory}
                onConfirm={() => {
                  if (
                    change(
                      (nav) =>
                        editor.type === 'delete-category'
                          ? deleteCategory(nav, editor.id!)
                          : deleteWebsite(nav, editor.id!),
                      t('sites.deleted'),
                    )
                  )
                    setEditor(null);
                }}
              />
            ) : (
              editor && (
                <EditorForm
                  key={`${editor.type}:${editor.id}`}
                  editor={editor}
                  categories={categories}
                  sites={catalog.sites}
                  error={error}
                  onCancel={() => setEditor(null)}
                  onSave={(fields) => {
                    // getRandomValues also works on the LAN HTTP preview origin.
                    const id =
                      editor.id ??
                      `item-${Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('')}`;
                    const saved = change((nav) =>
                      editor.type === 'category'
                        ? editor.id
                          ? renameCategory(nav, id, fields.name)
                          : addCategory(nav, id, fields.name)
                        : editor.id
                          ? editWebsite(nav, id, fields)
                          : addWebsite(nav, id, fields),
                    );
                    if (saved) {
                      if (editor.type === 'category' && !editor.id)
                        setViewing(id);
                      else if (editor.type === 'site')
                        setViewing(fields.category);
                      setEditor(null);
                    }
                    return saved;
                  }}
                />
              )
            )}
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}

function CategoryOrder({
  categories,
  sites,
  active,
  onOrder,
  selection,
  onEdit,
  onDelete,
}: {
  categories: FavoriteCategory[];
  sites: FavoriteWebsite[];
  active: boolean;
  selection: RowSelection | undefined;
  onOrder: (ids: string[]) => void;
  onEdit: (id: string, element: HTMLElement) => void;
  onDelete: (id: string, element: HTMLElement) => void;
}) {
  const { t } = useI18n();
  const list = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<string[] | null>(null);
  const pending = useRef<string[] | null>(null);
  const ids = [
    ...new Set([
      ...(draft ?? []).filter((id) =>
        categories.some((item) => item.id === id),
      ),
      ...categories.map((item) => item.id),
    ]),
  ];
  const cancel = useCallback(() => {
    pending.current = null;
    setDraft(null);
  }, []);
  const finish = () => {
    const next = pending.current;
    cancel();
    if (next && active && !list.current?.closest('[inert]')) onOrder(next);
  };
  return (
    <div ref={list}>
      <Reorder.Group
        as="ol"
        axis="y"
        values={ids}
        onReorder={(next) => {
          pending.current = next;
          setDraft(next);
        }}
        aria-label={t('sites.categoryList')}
        className="management-list"
      >
        {ids.map((id, index) => {
          const item = categories.find((category) => category.id === id)!;
          return (
            <CategoryRow
              key={id}
              selection={selection}
              item={item}
              index={index}
              count={sites.filter((site) => site.category === id).length}
              list={list}
              active={active}
              onEnd={finish}
              onCancel={cancel}
              onMove={(direction) => {
                const to = index + direction;
                if (!active || to < 0 || to >= ids.length) return;
                const next = [...ids];
                [next[index], next[to]] = [next[to]!, next[index]!];
                onOrder(next);
              }}
              onEdit={onEdit}
              onDelete={onDelete}
            />
          );
        })}
      </Reorder.Group>
    </div>
  );
}

function CategoryRow({
  item,
  index,
  count,
  list,
  active,
  onEnd,
  onCancel,
  onMove,
  onEdit,
  selection,
  onDelete,
}: {
  item: FavoriteCategory;
  index: number;
  count: number;
  list: RefObject<HTMLDivElement | null>;
  active: boolean;
  onEnd: () => void;
  onCancel: () => void;
  onMove: (direction: number) => void;
  selection: RowSelection | undefined;
  onEdit: (id: string, element: HTMLElement) => void;
  onDelete: (id: string, element: HTMLElement) => void;
}) {
  const { t, language } = useI18n();
  const displayName = categoryDisplayName(item, language);
  const drag = useDragControls();
  const y = useMotionValue(0);
  const reduce = useReducedMotion();
  const dragging = useRef(false);
  const handle = useRef<HTMLButtonElement>(null);
  const keyboardMove = useRef(false);
  const cancelDrag = useCallback(() => {
    // Clear the pending write before Motion can dispatch a late drag-end.
    dragging.current = false;
    onCancel();
    drag.cancel();
    y.jump(0);
  }, [drag, onCancel, y]);
  useLayoutEffect(() => {
    if (!active) cancelDrag();
    return cancelDrag;
  }, [active, cancelDrag]);
  useLayoutEffect(() => {
    if (!keyboardMove.current) return;
    handle.current?.focus({ preventScroll: true });
    handle.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (reduce) keyboardMove.current = false;
  }, [index, reduce]);
  return (
    <Reorder.Item
      value={item.id}
      layout="position"
      initial={false}
      dragListener={false}
      dragControls={drag}
      style={{ y }}
      dragConstraints={list}
      dragElastic={0}
      dragMomentum={false}
      onDragStart={() => {
        dragging.current = true;
      }}
      onDragEnd={() => {
        dragging.current = false;
        onEnd();
      }}
      onPointerCancel={cancelDrag}
      onLayoutAnimationComplete={() => {
        if (!keyboardMove.current) return;
        handle.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        keyboardMove.current = false;
      }}
      transition={{
        type: 'tween',
        duration: reduce ? 0 : 0.15,
        ease: 'easeOut',
      }}
      className="management-category-row"
      data-category-id={item.id}
    >
      {selection ? (
        <div className="grid size-9 shrink-0 place-items-center">
          <ManagementCheckbox
            label={t('sites.selectItem', { name: displayName })}
            checked={selection.ids.has(item.id)}
            onToggle={() => selection.toggle(item.id)}
          />
        </div>
      ) : (
        <>
          <Button
            ref={handle}
            variant="ghost"
            size="icon"
            className="shrink-0 touch-none cursor-grab active:cursor-grabbing"
            aria-label={t('sites.reorderCategory', { name: displayName })}
            aria-describedby="category-order-help"
            onPointerDown={(event) => {
              if (
                active &&
                event.button === 0 &&
                !event.ctrlKey &&
                !event.metaKey &&
                !event.altKey
              ) {
                event.currentTarget.focus({ preventScroll: true });
                drag.start(event, { distanceThreshold: 6 });
              }
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault();
                cancelDrag();
              } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
                event.preventDefault();
                if (dragging.current) return;
                keyboardMove.current = true;
                onMove(event.key === 'ArrowUp' ? -1 : 1);
              }
            }}
          >
            <GripVertical />
          </Button>
          <span
            className="w-7 shrink-0 text-xs tabular-nums text-muted-foreground"
            aria-label={t('sites.sortIndex', { index: index + 1 })}
          >
            {String(index + 1).padStart(2, '0')}
          </span>
        </>
      )}
      <div className="min-w-0 flex-1">
        <p className="truncate type-label" title={displayName}>
          {displayName}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          {t('sites.siteCount', { count })}
          {count === 0 ? ` · ${t('sites.hiddenOnHome')}` : ''}
        </p>
      </div>
      {!selection && (
        <>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('sites.renameCategory', { name: displayName })}
            title={t('sites.rename')}
            onClick={(event) => onEdit(item.id, event.currentTarget)}
          >
            <Pencil />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('sites.deleteCategory', { name: displayName })}
            title={t('sites.deleteCategoryTitle')}
            onClick={(event) => onDelete(item.id, event.currentTarget)}
          >
            <Trash2 />
          </Button>
        </>
      )}
    </Reorder.Item>
  );
}

function CategorySelect({
  label,
  value,
  onChange,
  categories,
}: {
  label: string;
  value: string;
  onChange: (id: string) => void;
  categories: FavoriteCategory[];
}) {
  const { t, language } = useI18n();
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label={label} className="w-full max-w-xs">
        <SelectValue placeholder={t('sites.selectCategory')} />
      </SelectTrigger>
      <SelectContent>
        {categories.map((c) => (
          <SelectItem key={c.id} value={c.id}>
            {categoryDisplayName(c, language)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function EditorForm({
  editor,
  categories,
  sites,
  error,
  onSave,
  onCancel,
}: {
  editor: Editor;
  categories: FavoriteCategory[];
  sites: FavoriteWebsite[];
  error: string;
  onSave: (fields: {
    name: string;
    url: string;
    category: string;
    logo?: WebsiteLogo | null;
  }) => boolean;
  onCancel: () => void;
}) {
  const { t, language } = useI18n();
  const existing =
    editor.type === 'site'
      ? sites.find((s) => s.id === editor.id)
      : categories.find((c) => c.id === editor.id);
  const site = sites.find((s) => s.id === editor.id);
  const [name, setName] = useState(existing?.name ?? '');
  const [url, setUrl] = useState(site?.url ?? '');
  const [category, setCategory] = useState(site?.category ?? editor.category);
  const [logo, setLogo] = useState<LogoDraft>(
    isWebsiteLogo(site?.logo) ? site.logo : null,
  );
  const [logoEdited, setLogoEdited] = useState(false);
  const [saving, setSaving] = useState(false);
  const [imageError, setImageError] = useState('');
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const id = useId();
  const isSite = editor.type === 'site';
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    const finishWrite = beginDataWrite();
    setSaving(true);
    setImageError('');
    let staged: string | null = null;
    let committed = false;
    try {
      let choice: WebsiteLogo | null = logo?.type === 'file' ? null : logo;
      if (logo?.type === 'file') {
        staged = await saveWebsiteIcon(logo.blob);
        choice = {
          type: 'upload',
          imageId: staged,
          ...(logo.monochrome ? { monochrome: true } : {}),
        };
      }
      if (!mounted.current) return;
      committed = onSave({
        name,
        url,
        category,
        ...(logoEdited ? { logo: choice } : {}),
      });
    } catch (error) {
      if (mounted.current)
        setImageError(
          language === 'en'
            ? localizedError(
                error,
                language,
                t('sites.iconUploadFailed', { error: t('sites.saveFailed') }),
              )
            : wallpaperError(error, language).replaceAll('图片', '图标'),
        );
    } finally {
      if (staged && !committed)
        await discardWebsiteIcon(staged).catch(() => {});
      finishWrite();
      if (mounted.current) setSaving(false);
    }
  }
  return (
    <form onSubmit={submit} className="space-y-5">
      <DialogHeader>
        <DialogTitle>
          {editor.id
            ? isSite
              ? t('sites.editWebsite')
              : t('sites.renameCategoryAction')
            : isSite
              ? t('sites.newWebsite')
              : t('sites.newCategory')}
        </DialogTitle>
        <DialogDescription>
          {isSite
            ? t('sites.siteDialogDescription')
            : t('sites.categoryDialogDescription')}
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-2">
        <label className="type-label" htmlFor={`${id}-name`}>
          {isSite ? t('sites.siteName') : t('sites.categoryName')}
        </label>
        <Input
          id={`${id}-name`}
          required
          maxLength={isSite ? 120 : 80}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </div>
      {isSite && (
        <>
          <div className="space-y-2">
            <label className="type-label" htmlFor={`${id}-url`}>
              {t('sites.siteUrl')}
            </label>
            <Input
              id={`${id}-url`}
              required
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://example.com/docs"
              inputMode="url"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
            />
          </div>
          <div className="space-y-2">
            <p className="type-label">{t('sites.categoryLabel')}</p>
            <CategorySelect
              label={t('sites.categoryLabel')}
              value={category}
              onChange={setCategory}
              categories={categories}
            />
          </div>
          <WebsiteLogoPicker
            site={{ name, ...(site?.icon ? { icon: site.icon } : {}) }}
            value={logo}
            url={url}
            disabled={saving}
            onChange={(value) => {
              setLogo(value);
              setLogoEdited(true);
              setImageError('');
            }}
          />
        </>
      )}
      {(imageError || error) && (
        <p role="alert" className="type-body text-destructive">
          {imageError || error}
        </p>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" disabled={saving}>
          {saving ? t('common.saving') : t('common.save')}
        </Button>
      </DialogFooter>
    </form>
  );
}

function DeleteConfirmation({
  editor,
  categories,
  sites,
  error,
  onCancel,
  onConfirm,
  onManage,
}: {
  editor: Editor;
  categories: FavoriteCategory[];
  sites: FavoriteWebsite[];
  error: string;
  onCancel: () => void;
  onConfirm: () => void;
  onManage: (id: string) => void;
}) {
  const { t } = useI18n();
  const cancel = useRef<HTMLButtonElement>(null);
  const category = editor.type === 'delete-category';
  const item = category
    ? categories.find((c) => c.id === editor.id)
    : sites.find((s) => s.id === editor.id);
  const count = category
    ? sites.filter((s) => s.category === editor.id).length
    : 0;
  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {category
            ? t('sites.deleteCategoryTitle')
            : t('sites.deleteWebsiteTitle')}
        </DialogTitle>
        <DialogDescription>
          {!item
            ? t('sites.itemMissing')
            : count
              ? t('sites.categoryDeleteWithSites', {
                  name: item.name,
                  count,
                })
              : t('sites.deleteConfirm', { name: item.name })}
        </DialogDescription>
      </DialogHeader>
      {error && (
        <p role="alert" className="type-body text-destructive">
          {error}
        </p>
      )}
      <DialogFooter>
        <Button ref={cancel} autoFocus variant="outline" onClick={onCancel}>
          {t('common.cancel')}
        </Button>
        {count > 0 && (
          <Button onClick={() => onManage(editor.id!)}>
            {t('sites.manageCategorySites')}
          </Button>
        )}
        <Button
          variant="destructive"
          disabled={count > 0 || !item}
          onClick={onConfirm}
        >
          {t('sites.confirmDelete')}
        </Button>
      </DialogFooter>
    </>
  );
}

function WebsiteOrder({
  sites,
  active,
  onOrder,
  selection,
  onEdit,
  onDelete,
}: {
  sites: FavoriteWebsite[];
  active: boolean;
  selection: RowSelection | undefined;
  onOrder: (ids: string[]) => void;
  onEdit: (site: FavoriteWebsite, element: HTMLElement) => void;
  onDelete: (site: FavoriteWebsite, element: HTMLElement) => void;
}) {
  const { t } = useI18n();
  const list = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<string[] | null>(null);
  const current = useRef<string[] | null>(null);
  const siteById = useMemo(
    () => new Map(sites.map((site) => [site.id, site])),
    [sites],
  );
  const ids = useMemo(
    () => [
      ...new Set([
        ...(draft ?? []).filter((id) => siteById.has(id)),
        ...sites.map((s) => s.id),
      ]),
    ],
    [draft, siteById, sites],
  );
  const finish = () => {
    if (current.current && active) onOrder(current.current);
    current.current = null;
    setDraft(null);
  };
  return (
    <div ref={list} className="website-order-content">
      <Reorder.Group
        axis="y"
        values={ids}
        onReorder={(ids) => {
          current.current = ids;
          setDraft(ids);
        }}
        aria-label={t('sites.websiteList')}
        className={
          sites.length
            ? 'management-list'
            : 'm-0 w-full max-w-[50rem] list-none overflow-hidden rounded-xl border border-dashed border-border/70 p-0'
        }
      >
        {ids.map((id, index) => {
          const site = siteById.get(id)!;
          return (
            <WebsiteRow
              key={id}
              selection={selection}
              site={site}
              list={list}
              onEnd={finish}
              onCancel={() => {
                current.current = null;
                setDraft(null);
              }}
              onMove={(direction) => {
                const next = [...ids];
                const to = index + direction;
                if (to < 0 || to >= next.length) return;
                [next[index], next[to]] = [next[to]!, next[index]!];
                onOrder(next);
              }}
              onEdit={onEdit}
              onDelete={onDelete}
            />
          );
        })}
        {!sites.length && (
          <li>
            <ManagementEmptyState
              icon={Globe}
              title={t('sites.emptyCategoryTitle')}
              description={t('sites.emptyCategoryDescription')}
            />
          </li>
        )}
      </Reorder.Group>
    </div>
  );
}

function WebsiteRow({
  site,
  list,
  onEnd,
  onCancel,
  onMove,
  onEdit,
  selection,
  onDelete,
}: {
  site: FavoriteWebsite;
  list: RefObject<HTMLDivElement | null>;
  onEnd: () => void;
  onCancel: () => void;
  onMove: (direction: number) => void;
  selection: RowSelection | undefined;
  onEdit: (site: FavoriteWebsite, element: HTMLElement) => void;
  onDelete: (site: FavoriteWebsite, element: HTMLElement) => void;
}) {
  const { t } = useI18n();
  const drag = useDragControls();
  const reduce = useReducedMotion();
  return (
    <Reorder.Item
      value={site.id}
      layout="position"
      initial={false}
      dragListener={false}
      dragControls={drag}
      dragConstraints={list}
      dragElastic={0}
      dragMomentum={false}
      onDragEnd={onEnd}
      transition={{
        type: 'tween',
        duration: reduce ? 0 : 0.15,
        ease: 'easeOut',
      }}
      className="management-site-row"
      data-site-id={site.id}
    >
      {selection ? (
        <div className="grid size-9 shrink-0 place-items-center">
          <ManagementCheckbox
            label={t('sites.selectItem', { name: site.name })}
            checked={selection.ids.has(site.id)}
            onToggle={() => selection.toggle(site.id)}
          />
        </div>
      ) : (
        <Button
          variant="ghost"
          size="icon"
          className="shrink-0 touch-none cursor-grab active:cursor-grabbing"
          aria-label={t('search.settings.reorder', { name: site.name })}
          aria-describedby="website-order-help"
          onPointerDown={(event) => {
            if (
              event.button === 0 &&
              !event.ctrlKey &&
              !event.metaKey &&
              !event.altKey
            )
              drag.start(event, { distanceThreshold: 6 });
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
              event.preventDefault();
              onMove(event.key === 'ArrowUp' ? -1 : 1);
            } else if (event.key === 'Escape') {
              drag.cancel();
              onCancel();
            }
          }}
        >
          <GripVertical />
        </Button>
      )}
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <div className="grid size-7 shrink-0 place-items-center">
          <WebsiteIcon site={site} className="size-5 text-muted-foreground" />
        </div>
        <div className="min-w-0 flex-1">
          {selection ? (
            <p className="truncate type-label" title={site.name}>
              {site.name}
            </p>
          ) : (
            <a
              href={site.url}
              className="block truncate type-label hover:underline"
            >
              {site.name}
            </a>
          )}
          <p
            className="mt-1 truncate text-xs text-muted-foreground"
            title={site.url}
          >
            {formatResultUrl(site.url)}
          </p>
        </div>
      </div>
      {!selection && (
        <>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('sites.editWebsiteAria', { name: site.name })}
            title={t('sites.editWebsite')}
            onClick={(e) => onEdit(site, e.currentTarget)}
          >
            <Pencil />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('sites.deleteWebsiteAria', { name: site.name })}
            title={t('sites.deleteWebsiteTitle')}
            onClick={(e) => onDelete(site, e.currentTarget)}
          >
            <Trash2 />
          </Button>
        </>
      )}
    </Reorder.Item>
  );
}

function ManagementCheckbox({
  label,
  checked,
  disabled,
  onToggle,
}: {
  label: string;
  checked: boolean | 'indeterminate';
  disabled?: boolean;
  onToggle: () => void;
}) {
  return (
    <Checkbox.Root
      aria-label={label}
      checked={checked}
      disabled={disabled}
      onCheckedChange={onToggle}
      className="grid size-6 shrink-0 place-items-center rounded-sm border border-input outline-none focus-visible:ring-2 focus-visible:ring-ring/60 disabled:opacity-50 data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground"
    >
      <Checkbox.Indicator>
        {checked === 'indeterminate' ? (
          <Minus size={16} />
        ) : (
          <Check size={16} />
        )}
      </Checkbox.Indicator>
    </Checkbox.Root>
  );
}

function BatchConfirmation({
  action,
  items,
  targets,
  siteCount,
  stale,
  error,
  onCancel,
  onConfirm,
}: {
  action: BatchAction;
  items: SelectionItem[];
  targets: FavoriteCategory[];
  siteCount: number;
  stale: boolean;
  error: string;
  onCancel: () => void;
  onConfirm: (target: string) => void;
}) {
  const { t } = useI18n();
  const [target, setTarget] = useState('');
  const merge = action === 'merge';
  const deleting = action === 'delete-sites' || action === 'delete-categories';
  const blocked = action === 'delete-categories' && siteCount > 0;
  const title = {
    'delete-sites': t('sites.batchDeleteSites'),
    'move-sites': t('sites.batchMoveSites'),
    'delete-categories': t('sites.batchDeleteCategories'),
    merge: t('sites.merge'),
  }[action];

  return (
    <>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>
          {merge
            ? t('sites.mergeDescription', { count: siteCount })
            : blocked
              ? t('sites.batchDeleteNotEmpty')
              : deleting
                ? t('sites.batchDeleteDescription')
                : t('sites.batchMoveDescription', { count: siteCount })}
        </DialogDescription>
      </DialogHeader>
      <ScrollArea
        className="max-h-[25svh]"
        viewportProps={{ className: 'max-h-[25svh]' }}
      >
        <ul className="list-disc space-y-1 pl-5 pr-3 text-sm">
          {items.map((item) => (
            <li key={item.id} className="wrap-anywhere">
              {item.name}
            </li>
          ))}
        </ul>
      </ScrollArea>
      {!deleting && (
        <CategorySelect
          label={merge ? t('sites.keepCategory') : t('sites.targetCategory')}
          value={target}
          onChange={setTarget}
          categories={targets}
        />
      )}
      {(stale || error) && (
        <p role="alert" className="type-body text-destructive">
          {stale ? t('sites.staleSelection') : error}
        </p>
      )}
      <DialogFooter>
        <Button autoFocus variant="outline" onClick={onCancel}>
          {t('common.cancel')}
        </Button>
        <Button
          variant={deleting ? 'destructive' : 'default'}
          disabled={
            stale ||
            blocked ||
            !items.length ||
            (!deleting && !targets.some((item) => item.id === target))
          }
          onClick={() => onConfirm(target)}
        >
          {merge
            ? t('sites.confirmMerge')
            : deleting
              ? t('sites.confirmDelete')
              : t('sites.confirmMove')}
        </Button>
      </DialogFooter>
    </>
  );
}

/** Shared empty state block for category and website management lists. */
function ManagementEmptyState({
  icon: Icon,
  title,
  description,
}: {
  icon: typeof Globe;
  title: string;
  description: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-1.5 px-6 py-10 text-center">
      <Icon
        aria-hidden="true"
        className="mb-0.5 size-5 text-muted-foreground/50"
      />
      <p className="text-sm font-medium text-foreground/85">{title}</p>
      <p className="text-xs text-muted-foreground">{description}</p>
    </div>
  );
}
