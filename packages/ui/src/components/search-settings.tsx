import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { ChevronDown, GripVertical } from 'lucide-react';
import { Reorder, useDragControls } from 'motion/react';
import { parseEngineOrder } from '@oripel/core/preferences';
import { SEARCH_ENGINES, type SearchEngineId } from '@oripel/core/search';
import { useReducedMotion } from '../lib/category-motion';
import {
  usePreferencesSelector,
  equalPreferenceValues,
  updatePreferences as update,
} from '../lib/use-preferences';
import { cn } from '../lib/utils';
import { useI18n } from '../lib/use-i18n';
import { engineDisplayName } from '../lib/engine-display';
import { Button } from './button';
import { Label } from './label';
import { Switch } from './switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './select';
import { SearchEngineIcon } from './search-engine-icon';
import { ToggleGroup, ToggleGroupItem } from './toggle-group';
import { Tooltip, TooltipContent, TooltipTrigger } from './tooltip';

export function SearchSettings() {
  const { t, language } = useI18n();
  const preferences = usePreferencesSelector(
    ({
      engine,
      engineOrder,
      enabledEngineIds,
      searchOpenMode,
      onlineSuggestions,
    }) => ({
      engine,
      engineOrder,
      enabledEngineIds,
      searchOpenMode,
      onlineSuggestions,
    }),
    equalPreferenceValues,
  );
  const [moreOpen, setMoreOpen] = useState(false);
  const order = parseEngineOrder(
    preferences.engineOrder,
    preferences.enabledEngineIds,
  );
  const enabledOrder = order.filter((id) =>
    preferences.enabledEngineIds.includes(id),
  );
  const disabledOrder = order.filter(
    (id) => !preferences.enabledEngineIds.includes(id),
  );

  function commitEnabledOrder(nextEnabled: SearchEngineId[]) {
    update((current) => {
      const currentOrder = parseEngineOrder(
        current.engineOrder,
        current.enabledEngineIds,
      );
      const valid = nextEnabled.filter((id) =>
        current.enabledEngineIds.includes(id),
      );
      const mergedEnabled = [
        ...new Set([
          ...valid,
          ...currentOrder.filter((id) => current.enabledEngineIds.includes(id)),
        ]),
      ];
      const disabled = currentOrder.filter((id) => !mergedEnabled.includes(id));
      return {
        engineOrder: [...mergedEnabled, ...disabled],
        enabledEngineIds: mergedEnabled,
      };
    });
  }

  function toggleEngine(id: SearchEngineId, checked: boolean) {
    update((current) => {
      if (current.engine === id && !checked) return {};
      const keys = parseEngineOrder(
        current.engineOrder,
        current.enabledEngineIds,
      );
      const currentEnabled = keys.filter((key) =>
        current.enabledEngineIds.includes(key),
      );
      const nextEnabled = checked
        ? [...currentEnabled.filter((key) => key !== id), id]
        : currentEnabled.filter((key) => key !== id);
      const disabled = keys.filter((key) => !nextEnabled.includes(key));
      return {
        engineOrder: [...nextEnabled, ...disabled],
        enabledEngineIds: nextEnabled,
      };
    });
  }

  return (
    <div className="space-y-7" data-search-settings-content="">
      <section aria-label={t('search.settings.engineSection')}>
        <div className="settings-section-head">
          <h2 className="type-section-title">
            {t('search.settings.engineTitle')}
          </h2>
        </div>
        <div className="space-y-3">
          <div className="settings-group">
            <div className="settings-group-row flex flex-wrap items-center justify-between gap-3">
              <Label htmlFor="default-search-engine">
                {t('search.settings.defaultEngine')}
              </Label>
              <Select
                value={preferences.engine}
                onValueChange={(id) =>
                  update((current) =>
                    current.enabledEngineIds.includes(
                      id as typeof current.engine,
                    )
                      ? { engine: id as typeof current.engine }
                      : {},
                  )
                }
              >
                <SelectTrigger
                  id="default-search-engine"
                  className="w-40"
                  aria-describedby="engine-help"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {enabledOrder.map((id) => (
                    <SelectItem key={id} value={id}>
                      {SEARCH_ENGINES.find((engine) => engine.id === id)!.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="border-t border-border">
              <div className="flex items-center justify-between px-4 pt-3 pb-1">
                <p className="type-meta text-muted-foreground">
                  {t('search.settings.enabled')}
                </p>
                <p id="engine-help" className="type-meta text-muted-foreground">
                  {t('search.settings.reorderHint')}
                </p>
              </div>
              <EnabledEngineOrder
                ids={enabledOrder}
                defaultEngine={preferences.engine}
                onOrder={commitEnabledOrder}
                onToggle={toggleEngine}
              />
            </div>
          </div>

          {disabledOrder.length > 0 && (
            <div className="settings-group">
              <button
                type="button"
                aria-expanded={moreOpen}
                aria-controls="more-search-engines"
                className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-accent/50"
                onClick={() => setMoreOpen((open) => !open)}
              >
                <span className="type-label text-foreground">
                  {t('search.settings.more', {
                    count: disabledOrder.length,
                  })}
                </span>
                <ChevronDown
                  aria-hidden="true"
                  className={cn(
                    'size-4 text-muted-foreground transition-transform duration-200 motion-reduce:transition-none',
                    moreOpen && 'rotate-180',
                  )}
                />
              </button>
              <div
                id="more-search-engines"
                aria-hidden={!moreOpen || undefined}
                inert={!moreOpen || undefined}
                className={cn(
                  'grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none',
                  moreOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]',
                )}
              >
                <div className="min-h-0 overflow-hidden">
                  <ul className="divide-y divide-border border-t border-border">
                    {disabledOrder.map((id) => {
                      const engine = SEARCH_ENGINES.find(
                        (item) => item.id === id,
                      )!;
                      const name = engineDisplayName(engine, language);
                      return (
                        <li
                          key={id}
                          data-engine-id={id}
                          className="flex items-center justify-between gap-3 px-4 py-2.5"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <SearchEngineIcon
                              engineId={id}
                              className="size-4 shrink-0 text-muted-foreground"
                            />
                            <span className="truncate type-label" title={name}>
                              {name}
                            </span>
                          </div>
                          <Switch
                            aria-label={t('search.settings.enable', {
                              name: name,
                            })}
                            checked={false}
                            onCheckedChange={(checked) =>
                              toggleEngine(id, checked)
                            }
                          />
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>
      <div>
        <div className="settings-section-head">
          <h2 className="type-section-title">
            {t('search.settings.behaviorTitle')}
          </h2>
        </div>
        <div className="settings-group">
          <section
            aria-label={t('search.settings.openModeAria')}
            className="settings-group-row space-y-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0 space-y-0.5">
                <h3 className="type-label">
                  {t('search.settings.openModeTitle')}
                </h3>
                <p className="type-meta text-muted-foreground">
                  {t('search.settings.openModeDescription')}
                </p>
              </div>
              <div className="w-full max-w-[14rem] shrink-0">
                <ToggleGroup
                  type="single"
                  value={preferences.searchOpenMode ?? 'current'}
                  aria-label={t('search.settings.openModeAria')}
                  className="appearance-segments"
                  onValueChange={(value) => {
                    if (value === 'current' || value === 'new-tab')
                      update({ searchOpenMode: value });
                  }}
                >
                  <ToggleGroupItem value="current">
                    {t('search.settings.currentTab')}
                  </ToggleGroupItem>
                  <ToggleGroupItem value="new-tab">
                    {t('search.settings.newTab')}
                  </ToggleGroupItem>
                </ToggleGroup>
              </div>
            </div>
            {preferences.searchOpenMode === 'new-tab' && (
              <p className="type-meta text-muted-foreground">
                {t('search.settings.newTabHint')}
              </p>
            )}
          </section>
          <section
            className="settings-group-row flex items-center justify-between gap-6"
            aria-label={t('search.settings.onlineAria')}
          >
            <div className="space-y-0.5">
              <Label htmlFor="online-suggestions">
                {t('search.settings.online')}
              </Label>
              <p
                id="online-suggestions-description"
                className="type-meta text-muted-foreground"
              >
                {t('search.settings.onlineDescription')}
              </p>
            </div>
            <Switch
              id="online-suggestions"
              aria-describedby="online-suggestions-description"
              checked={preferences.onlineSuggestions}
              onCheckedChange={(onlineSuggestions) =>
                update({ onlineSuggestions })
              }
            />
          </section>
        </div>
      </div>
    </div>
  );
}

function EnabledEngineOrder({
  ids: sourceIds,
  defaultEngine,
  onOrder,
  onToggle,
}: {
  ids: SearchEngineId[];
  defaultEngine: SearchEngineId;
  onOrder: (ids: SearchEngineId[]) => void;
  onToggle: (id: SearchEngineId, checked: boolean) => void;
}) {
  const { t } = useI18n();
  const listRef = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<SearchEngineId[] | null>(null);
  const pending = useRef<SearchEngineId[] | null>(null);
  const ids = [
    ...new Set([
      ...(draft ?? []).filter((id) => sourceIds.includes(id)),
      ...sourceIds,
    ]),
  ];
  const cancel = useCallback(() => {
    pending.current = null;
    setDraft(null);
  }, []);
  const finish = () => {
    const next = pending.current;
    cancel();
    if (next && !listRef.current?.closest('[inert]')) onOrder(next);
  };
  return (
    <div ref={listRef}>
      <Reorder.Group
        as="ol"
        axis="y"
        values={ids}
        aria-label={t('search.settings.enabledAria')}
        onReorder={(next) => {
          pending.current = next;
          setDraft(next);
        }}
        className="divide-y divide-border"
      >
        {ids.map((id, index) => (
          <EnabledEngineRow
            key={id}
            id={id}
            index={index}
            list={listRef}
            selected={defaultEngine === id}
            onEnd={finish}
            onCancel={cancel}
            onMove={(direction) => {
              const to = index + direction;
              if (to < 0 || to >= ids.length) return;
              const next = [...ids];
              [next[index], next[to]] = [next[to]!, next[index]!];
              onOrder(next);
            }}
            onToggle={onToggle}
          />
        ))}
      </Reorder.Group>
    </div>
  );
}

function EnabledEngineRow({
  id,
  index,
  list,
  selected,
  onEnd,
  onCancel,
  onMove,
  onToggle,
}: {
  id: SearchEngineId;
  index: number;
  list: RefObject<HTMLDivElement | null>;
  selected: boolean;
  onEnd: () => void;
  onCancel: () => void;
  onMove: (direction: number) => void;
  onToggle: (id: SearchEngineId, checked: boolean) => void;
}) {
  const { t, language } = useI18n();
  const engine = SEARCH_ENGINES.find((item) => item.id === id)!;
  const name = engineDisplayName(engine, language);
  const drag = useDragControls();
  const reduce = useReducedMotion();
  const dragging = useRef(false);
  const handle = useRef<HTMLButtonElement>(null);
  const keyboardMove = useRef(false);
  const cancelDrag = useCallback(() => {
    dragging.current = false;
    onCancel();
    drag.cancel();
  }, [drag, onCancel]);
  useLayoutEffect(() => cancelDrag, [cancelDrag]);
  useLayoutEffect(() => {
    if (!keyboardMove.current) return;
    handle.current?.focus({ preventScroll: true });
    handle.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (reduce) keyboardMove.current = false;
  }, [index, reduce]);

  return (
    <Reorder.Item
      value={id}
      layout="position"
      initial={false}
      dragListener={false}
      dragControls={drag}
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
      data-engine-id={id}
      className="flex items-center gap-2.5 bg-transparent px-3 py-2.5"
    >
      <Button
        ref={handle}
        type="button"
        variant="ghost"
        size="icon-sm"
        className="shrink-0 touch-none cursor-grab active:cursor-grabbing"
        aria-label={t('search.settings.reorder', { name: name })}
        aria-describedby="engine-help"
        onPointerDown={(event) => {
          if (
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
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <SearchEngineIcon
          engineId={id}
          className="size-4 shrink-0 text-muted-foreground"
        />
        <span className="truncate type-label" title={name}>
          {name}
        </span>
      </div>
      <div className="pr-1">
        <Tooltip>
          <TooltipTrigger asChild>
            <span
              tabIndex={selected ? 0 : undefined}
              role={selected ? 'group' : undefined}
              aria-label={
                selected
                  ? t('search.settings.defaultKeepsEnabled', {
                      name: name,
                    })
                  : undefined
              }
              className="inline-flex rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              <Switch
                aria-label={t('search.settings.enable', { name: name })}
                className={selected ? 'disabled:opacity-100' : undefined}
                checked
                disabled={selected}
                onCheckedChange={(checked) => onToggle(id, checked)}
              />
            </span>
          </TooltipTrigger>
          {selected && (
            <TooltipContent side="top" sideOffset={8}>
              {t('search.settings.switchDefaultFirst')}
            </TooltipContent>
          )}
        </Tooltip>
      </div>
    </Reorder.Item>
  );
}
