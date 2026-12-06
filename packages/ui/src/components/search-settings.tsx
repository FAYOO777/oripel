import { SettingsMarginRow } from './settings-margin-note';
import {
  useCallback,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { ChevronDown, GripVertical, Pencil, Plus, Trash2 } from 'lucide-react';
import { Reorder, useDragControls } from 'motion/react';
import {
  parseEngineOrder,
  parseSearchEnginePreferences,
} from '@oripel/core/preferences';
import {
  findSearchEngine,
  isSearchEngineName,
  isSearchUrlTemplate,
  MAX_CUSTOM_SEARCH_ENGINES,
  MAX_SEARCH_ENGINE_NAME_LENGTH,
  MAX_SEARCH_URL_TEMPLATE_LENGTH,
  type CustomSearchEngine,
  type SearchEngineId,
} from '@oripel/core/search';
import type { MessageKey } from '@oripel/core/i18n';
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './dialog';
import { Input } from './input';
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
      customSearchEngines,
      searchOpenMode,
      onlineSuggestions,
    }) => ({
      engine,
      engineOrder,
      enabledEngineIds,
      customSearchEngines,
      searchOpenMode,
      onlineSuggestions,
    }),
    equalPreferenceValues,
  );
  const [moreOpen, setMoreOpen] = useState(false);
  const [editor, setEditor] = useState<CustomSearchEngine | 'new' | null>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const atLimit =
    (preferences.customSearchEngines?.length ?? 0) >= MAX_CUSTOM_SEARCH_ENGINES;
  const order = parseEngineOrder(
    preferences.engineOrder,
    preferences.enabledEngineIds,
    preferences.customSearchEngines,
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
        current.customSearchEngines,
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
        current.customSearchEngines,
      );
      if (!keys.includes(id)) return {};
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

  function saveCustom(
    fields: Pick<CustomSearchEngine, 'name' | 'urlTemplate'>,
  ): MessageKey | undefined {
    let error: MessageKey | undefined;
    update((current) => {
      const engines = current.customSearchEngines ?? [];
      if (editor === 'new') {
        if (engines.length >= MAX_CUSTOM_SEARCH_ENGINES) {
          error = 'search.settings.customLimit';
          return {};
        }
        const random = Array.from(
          crypto.getRandomValues(new Uint8Array(16)),
          (byte) => byte.toString(16).padStart(2, '0'),
        ).join('');
        const engine: CustomSearchEngine = {
          ...fields,
          id: `custom:${random}`,
        };
        return parseSearchEnginePreferences({
          ...current,
          customSearchEngines: [...engines, engine],
          enabledEngineIds: [...current.enabledEngineIds, engine.id],
        });
      }
      if (!editor || !engines.some(({ id }) => id === editor.id)) {
        error = 'search.settings.customMissing';
        return {};
      }
      return {
        customSearchEngines: engines.map((engine) =>
          engine.id === editor.id ? { ...engine, ...fields } : engine,
        ),
      };
    });
    if (!error) setEditor(null);
    return error;
  }

  const actions: CustomEngineActions = {
    edit(engine, button) {
      opener.current = button;
      setEditor(engine);
    },
    remove(engine) {
      update((current) => {
        const enabled = current.enabledEngineIds.filter(
          (id) => id !== engine.id,
        );
        return parseSearchEnginePreferences({
          ...current,
          customSearchEngines: current.customSearchEngines?.filter(
            ({ id }) => id !== engine.id,
          ),
          enabledEngineIds: enabled.length ? enabled : ['google'],
        });
      });
      addButton.current?.focus({ preventScroll: true });
    },
  };

  const sections = {
    engines: (
      <section aria-label={t('search.settings.engineSection')}>
        <div className="settings-section-head">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="type-section-title">
              {t('search.settings.engineTitle')}
            </h2>
            <Button
              ref={addButton}
              type="button"
              variant="outline"
              size="sm"
              disabled={atLimit}
              title={atLimit ? t('search.settings.customLimit') : undefined}
              onClick={(event) => {
                opener.current = event.currentTarget;
                setEditor('new');
              }}
            >
              <Plus />
              {t('search.settings.customAdd')}
            </Button>
          </div>
        </div>
        <SettingsMarginRow note={<p>{t('search.settings.marginNote')}</p>}>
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
                        {engineDisplayName(
                          findSearchEngine(
                            id,
                            preferences.customSearchEngines,
                          )!,
                          language,
                        )}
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
                  <p
                    id="engine-help"
                    className="type-meta text-muted-foreground"
                  >
                    {t('search.settings.reorderHint')}
                  </p>
                </div>
                <EnabledEngineOrder
                  ids={enabledOrder}
                  customEngines={preferences.customSearchEngines ?? []}
                  defaultEngine={preferences.engine}
                  onOrder={commitEnabledOrder}
                  onToggle={toggleEngine}
                  actions={actions}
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
                        const engine = findSearchEngine(
                          id,
                          preferences.customSearchEngines,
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
                              <span
                                className="truncate type-label"
                                title={name}
                              >
                                {name}
                              </span>
                            </div>
                            <div className="flex shrink-0 items-center gap-1">
                              {'urlTemplate' in engine && (
                                <EngineActions
                                  engine={engine}
                                  actions={actions}
                                />
                              )}
                              <Switch
                                aria-label={t('search.settings.enable', {
                                  name,
                                })}
                                checked={false}
                                onCheckedChange={(checked) =>
                                  toggleEngine(id, checked)
                                }
                              />
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                </div>
              </div>
            )}
          </div>
        </SettingsMarginRow>
      </section>
    ),
    behavior: (
      <div>
        <div className="settings-section-head">
          <h2 className="type-section-title">
            {t('search.settings.behaviorTitle')}
          </h2>
        </div>
        <SettingsMarginRow
          note={<p>{t('search.settings.behaviorMarginNote')}</p>}
        >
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
        </SettingsMarginRow>
      </div>
    ),
  };
  return (
    <div
      className="settings-margin-layout space-y-7"
      data-search-settings-content=""
    >
      {sections.engines}
      {sections.behavior}
      {editor && (
        <CustomEngineDialog
          key={editor === 'new' ? 'new' : editor.id}
          engine={editor === 'new' ? undefined : editor}
          onSave={saveCustom}
          onClose={() => setEditor(null)}
          onRestoreFocus={() => {
            const target = opener.current;
            (target?.isConnected ? target : addButton.current)?.focus({
              preventScroll: true,
            });
          }}
        />
      )}
    </div>
  );
}

type CustomEngineActions = {
  edit: (engine: CustomSearchEngine, button: HTMLButtonElement) => void;
  remove: (engine: CustomSearchEngine) => void;
};

function EngineActions({
  engine,
  actions,
}: {
  engine: CustomSearchEngine;
  actions: CustomEngineActions;
}) {
  const { t } = useI18n();
  const edit = t('search.settings.customEditNamed', { name: engine.name });
  const remove = t('search.settings.customDeleteNamed', { name: engine.name });
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={edit}
        title={edit}
        onClick={(event) => actions.edit(engine, event.currentTarget)}
      >
        <Pencil />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={remove}
        title={remove}
        onClick={() => actions.remove(engine)}
      >
        <Trash2 />
      </Button>
    </>
  );
}

function CustomEngineDialog({
  engine,
  onSave,
  onClose,
  onRestoreFocus,
}: {
  engine: CustomSearchEngine | undefined;
  onSave: (
    fields: Pick<CustomSearchEngine, 'name' | 'urlTemplate'>,
  ) => MessageKey | undefined;
  onClose: () => void;
  onRestoreFocus: () => void;
}) {
  const { t } = useI18n();
  const id = useId();
  const [name, setName] = useState(engine?.name ?? '');
  const [urlTemplate, setUrlTemplate] = useState(engine?.urlTemplate ?? '');
  const [nameTouched, setNameTouched] = useState(false);
  const [urlTouched, setUrlTouched] = useState(false);
  const [saveError, setSaveError] = useState<MessageKey>();
  const nameValid = isSearchEngineName(name.trim());
  const urlValid = isSearchUrlTemplate(urlTemplate.trim());
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        showCloseButton={false}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          onRestoreFocus();
        }}
      >
        <DialogHeader>
          <DialogTitle>
            {t(
              engine
                ? 'search.settings.customEdit'
                : 'search.settings.customAdd',
            )}
          </DialogTitle>
          <DialogDescription>
            {t('search.settings.customDescription')}
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            setNameTouched(true);
            setUrlTouched(true);
            if (!nameValid || !urlValid) {
              event.currentTarget
                .querySelector<HTMLInputElement>(
                  nameValid ? '[name="urlTemplate"]' : '[name="name"]',
                )
                ?.focus();
              return;
            }
            setSaveError(
              onSave({ name: name.trim(), urlTemplate: urlTemplate.trim() }),
            );
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-name`}>
              {t('search.settings.customName')}
            </Label>
            <Input
              id={`${id}-name`}
              name="name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              onBlur={() => setNameTouched(true)}
              aria-invalid={(nameTouched && !nameValid) || undefined}
              aria-describedby={
                nameTouched && !nameValid ? `${id}-name-error` : undefined
              }
              placeholder={t('search.settings.customNameExample')}
            />
            {nameTouched && !nameValid && (
              <p id={`${id}-name-error`} className="type-meta text-destructive">
                {t('search.settings.customNameInvalid', {
                  count: MAX_SEARCH_ENGINE_NAME_LENGTH,
                })}
              </p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-url`}>
              {t('search.settings.customUrl')}
            </Label>
            <Input
              id={`${id}-url`}
              name="urlTemplate"
              type="text"
              inputMode="url"
              dir="ltr"
              spellCheck={false}
              value={urlTemplate}
              onChange={(event) => setUrlTemplate(event.target.value)}
              onBlur={() => setUrlTouched(true)}
              aria-invalid={(urlTouched && !urlValid) || undefined}
              aria-describedby={
                urlTouched && !urlValid ? `${id}-url-error` : undefined
              }
              placeholder="https://example.com/search?q=%s"
            />
            {urlTouched && !urlValid && (
              <p id={`${id}-url-error`} className="type-meta text-destructive">
                {t('search.settings.customUrlInvalid', {
                  count: MAX_SEARCH_URL_TEMPLATE_LENGTH,
                })}
              </p>
            )}
          </div>
          {saveError && (
            <p role="alert" className="type-meta text-destructive">
              {t(saveError)}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button type="submit">{t('common.save')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function EnabledEngineOrder({
  ids: sourceIds,
  customEngines,
  defaultEngine,
  onOrder,
  onToggle,
  actions,
}: {
  ids: SearchEngineId[];
  customEngines: readonly CustomSearchEngine[];
  defaultEngine: SearchEngineId;
  onOrder: (ids: SearchEngineId[]) => void;
  onToggle: (id: SearchEngineId, checked: boolean) => void;
  actions: CustomEngineActions;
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
            engine={findSearchEngine(id, customEngines)!}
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
            actions={actions}
          />
        ))}
      </Reorder.Group>
    </div>
  );
}

function EnabledEngineRow({
  engine,
  index,
  list,
  selected,
  onEnd,
  onCancel,
  onMove,
  onToggle,
  actions,
}: {
  engine: NonNullable<ReturnType<typeof findSearchEngine>>;
  index: number;
  list: RefObject<HTMLDivElement | null>;
  selected: boolean;
  onEnd: () => void;
  onCancel: () => void;
  onMove: (direction: number) => void;
  onToggle: (id: SearchEngineId, checked: boolean) => void;
  actions: CustomEngineActions;
}) {
  const { t, language } = useI18n();
  const { id } = engine;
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
      <div className="flex shrink-0 items-center gap-1 pr-1">
        {'urlTemplate' in engine && (
          <EngineActions engine={engine} actions={actions} />
        )}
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
