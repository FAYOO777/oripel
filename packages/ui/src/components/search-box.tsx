import {
  hasSearchModifier,
  openModifiedSearch,
  openSearchDestination,
  type SearchModifiers,
} from '../lib/search-navigation';
import { useBookmarks } from '../lib/bookmark-context';
import {
  useEffect,
  useCallback,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ComponentProps,
} from 'react';
import { Bookmark, Check, Search, X } from 'lucide-react';
import {
  SEARCH_ENGINES,
  findSearchEngine,
  getSearchSuggestions,
  getSearchUrl,
  resolveDestination,
  type SearchEngineId,
  type SearchSuggestion,
  type SearchSuggestionGroup,
} from '@oripel/core/search';
import type { SuggestionTransport } from '@oripel/core/online-suggestions';
import { favoriteCatalog } from '@oripel/core/favorite-catalog';
import {
  usePreferencesSelector,
  equalPreferenceValues,
} from '../lib/use-preferences';
import { useOnlineSuggestions } from '../hooks/use-online-suggestions';
import { useI18n } from '../lib/use-i18n';
import { engineDisplayName } from '../lib/engine-display';
import { WebsiteIcon } from './website-icon';
import { SearchEngineIcon } from './search-engine-icon';
import { Tooltip, TooltipContent, TooltipTrigger } from './tooltip';
import { Command, CommandGroup, CommandItem, CommandList } from './command';
import {
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from './input-group';
import {
  SearchSurface,
  SearchInputRow,
  SearchEngineButton,
  SearchSubmitButton,
} from './search-input-row';

// A component child lets cmdk compose its list sizer with our controlled ARIA IDs.
function SearchResultsSurface(props: ComponentProps<'div'>) {
  return <div {...props} />;
}

export function SearchBox({
  engineId,
  onEngineChange,
  enabledEngineIds,
  onQueryChange,
  onlineSuggestions,
  suggestionTransport,
  active = true,
  openSearchTab,
}: {
  engineId: SearchEngineId;
  onEngineChange: (engine: SearchEngineId) => void;
  enabledEngineIds: SearchEngineId[];
  onQueryChange: (query: string) => void;
  onlineSuggestions: boolean;
  suggestionTransport: SuggestionTransport;
  active?: boolean;
  openSearchTab?: (url: string) => Promise<void>;
}) {
  const { t, language } = useI18n();
  const bookmarks = useBookmarks();
  const { sites, searchOpenMode, customSearchEngines } = usePreferencesSelector(
    ({ navigation, searchOpenMode, customSearchEngines }) => ({
      sites: favoriteCatalog(navigation).sites,
      searchOpenMode,
      customSearchEngines,
    }),
    equalPreferenceValues,
  );
  const [query, setQuery] = useState('');
  const [openError, setOpenError] = useState(false);
  // Retain the last result set while closing, so clearing does not remove it mid-transition.
  const [suggestionQuery, setSuggestionQuery] = useState('');
  const [composing, setComposing] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [selectedId, setSelectedId] = useState('');
  const [focusedResultId, setFocusedResultId] = useState('');
  const [panel, setPanel] = useState<'suggestions' | 'engines'>('suggestions');
  const formRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const optionId = (id: string) => `${listId}-${id}`;
  const wantsOpen =
    active && (panel === 'engines' || Boolean(query.trim())) && !dismissed;
  const online = useOnlineSuggestions(
    suggestionQuery,
    engineId,
    onlineSuggestions,
    wantsOpen && panel === 'suggestions' && Boolean(query.trim()) && !composing,
    suggestionTransport,
  );
  const groups = useMemo<SearchSuggestionGroup[]>(() => {
    const local = getSearchSuggestions(suggestionQuery, {
      favorites: sites,
      bookmarks: bookmarks.nodes,
    });
    if (!online.length) return local;
    return [
      {
        id: 'online',
        label: t('search.group.online'),
        items: online.map((value) => ({
          id: `online-${engineId}-${value}`,
          label: value,
          value,
          detail: '',
          kind: 'search',
        })),
      },
      ...local,
    ];
  }, [suggestionQuery, online, engineId, sites, bookmarks.nodes, t]);
  const showEmpty =
    wantsOpen &&
    panel === 'suggestions' &&
    Boolean(query.trim()) &&
    groups.length === 0 &&
    !composing;
  const open =
    wantsOpen && (panel === 'engines' || groups.length > 0 || showEmpty);
  const groupLabel = (id: SearchSuggestionGroup['id']) =>
    id === 'online'
      ? t('search.group.online')
      : id === 'favorites'
        ? t('search.group.favorites')
        : t('search.group.bookmarks');
  const enabledEngines = enabledEngineIds.flatMap(
    (id) => findSearchEngine(id, customSearchEngines) ?? [],
  );
  const engine =
    findSearchEngine(engineId, customSearchEngines) ?? SEARCH_ENGINES[0];
  const engineName = engineDisplayName(engine, language);

  useEffect(() => {
    if (!active) return;
    function focusSearch(event: globalThis.KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    }
    window.addEventListener('keydown', focusSearch);
    return () => window.removeEventListener('keydown', focusSearch);
  }, [active]);

  useEffect(() => {
    if (active) inputRef.current?.focus({ preventScroll: true });
  }, [active]);

  const changeQuery = useCallback(
    (value: string) => {
      setQuery(value);
      setOpenError(false);
      onQueryChange(value);
      setPanel('suggestions');
      if (value.trim()) {
        setSuggestionQuery(value);
        if (listRef.current) listRef.current.scrollTop = 0;
      }
      setSelectedId('');
      setDismissed(false);
    },
    [onQueryChange],
  );

  useEffect(() => {
    function dismissOutside(event: PointerEvent) {
      if (!formRef.current?.contains(event.target as Node)) {
        const input = inputRef.current;
        const canvas = input?.closest<HTMLElement>('[data-type-to-search]');
        const target = event.target;
        if (
          !event.defaultPrevented &&
          event.pointerType === 'mouse' &&
          event.button === 0 &&
          !event.ctrlKey &&
          !event.altKey &&
          !event.metaKey &&
          !event.shiftKey &&
          target instanceof HTMLElement &&
          canvas?.contains(target) &&
          (target === canvas ||
            target.hasAttribute('data-search-background')) &&
          !canvas.closest('[hidden], [inert], [aria-hidden="true"]') &&
          !document.querySelector(
            'dialog[open], [role="dialog"], [role="alertdialog"], [role="menu"], [data-slot="popover-content"][data-state="open"]',
          )
        ) {
          // Keep a native text-input target before the OS starts composition.
          // Only blank desktop canvas clicks opt in; controls and touch keep
          // their default focus behavior. Focus first, then dismiss the panel.
          event.preventDefault();
          if (document.activeElement !== input)
            input?.focus({ preventScroll: true });
        }
        setDismissed(true);
        setSelectedId('');
      }
    }
    document.addEventListener('pointerdown', dismissOutside);
    return () => document.removeEventListener('pointerdown', dismissOutside);
  }, []);

  useLayoutEffect(() => {
    const list = listRef.current;
    const content = list?.querySelector<HTMLElement>('[cmdk-list-sizer]');
    if (!list || !content) return;
    function measure() {
      if (!list || !content) return;
      const height = content.offsetHeight;
      const maximum = Number.parseFloat(getComputedStyle(list).maxHeight);
      // Measure before paint; cmdk's observer otherwise updates on a later frame.
      list.style.setProperty('--cmdk-list-height', `${height.toFixed(1)}px`);
      // A temporarily clipped short list must not scroll to its selected item.
      list.dataset.scrollable = String(height > maximum);
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(content);
    observer.observe(list);
    return () => observer.disconnect();
  }, [groups, panel, enabledEngineIds]);

  useLayoutEffect(() => {
    // Reset after clipping is lifted; a clipped element ignores scrollTop writes.
    if (wantsOpen && listRef.current) listRef.current.scrollTop = 0;
  }, [suggestionQuery, panel, wantsOpen]);

  useLayoutEffect(() => {
    if (open && selectedId) {
      // An async group inserted above must not change the selected local item.
      const item = document.getElementById(`${listId}-${selectedId}`);
      if (item && listRef.current?.contains(item))
        item.scrollIntoView({ block: 'nearest' });
    }
  }, [open, selectedId, online, listId]);

  useLayoutEffect(() => {
    // A removed link leaves focus on the document. Never redirect focus from
    // another control, or from an inactive/explicitly dismissed search.
    if (
      active &&
      !dismissed &&
      panel === 'suggestions' &&
      focusedResultId &&
      !groups.some((group) =>
        group.items.some((item) => item.id === focusedResultId),
      ) &&
      document.activeElement === document.body
    )
      inputRef.current?.focus({ preventScroll: true });
  }, [active, dismissed, panel, groups, focusedResultId]);

  function reopenSuggestions() {
    if (query.trim() && !(panel === 'engines' && open)) {
      setPanel('suggestions');
      setDismissed(false);
      setSelectedId('');
    }
  }

  function chooseEngine(id: SearchEngineId) {
    onEngineChange(id);
    setSelectedId('');
    if (query.trim()) {
      setPanel('suggestions');
      setDismissed(false);
    } else setDismissed(true);
    inputRef.current?.focus();
  }

  function showEngines() {
    inputRef.current?.focus();
    if (panel === 'engines' && open) {
      setDismissed(true);
      setSelectedId('');
    } else {
      setPanel('engines');
      setDismissed(false);
      setSelectedId(`engine-${engineId}`);
      if (listRef.current) listRef.current.scrollTop = 0;
    }
  }

  function resultHref(item: SearchSuggestion) {
    return item.kind === 'search'
      ? getSearchUrl(item.value, engineId, customSearchEngines)
      : item.value;
  }

  function navigate(url: string, modifiers?: SearchModifiers) {
    setOpenError(false);
    if (modifiers && hasSearchModifier(modifiers)) {
      openModifiedSearch(url, modifiers);
      return;
    }
    void openSearchDestination(
      url,
      searchOpenMode ?? 'current',
      openSearchTab,
    ).catch(() => setOpenError(true));
  }

  function activate(item: SearchSuggestion, modifiers?: SearchModifiers) {
    if (open) navigate(resultHref(item), modifiers);
  }

  function submitInput(
    event?: FormEvent<HTMLFormElement>,
    modifiers?: SearchModifiers,
  ) {
    event?.preventDefault();
    const destination = resolveDestination(
      query,
      engineId,
      customSearchEngines,
    );
    if (destination) navigate(destination, modifiers);
  }

  function clearQuery() {
    inputRef.current?.focus();
    changeQuery('');
    setDismissed(true);
  }

  function submitSelection(modifiers?: SearchModifiers) {
    if (open && panel === 'engines') {
      const engine = enabledEngines.find(
        ({ id }) => `engine-${id}` === selectedId,
      );
      if (engine) chooseEngine(engine.id);
      return;
    }
    const selected = open
      ? groups
          .flatMap((group) => group.items)
          .find((item) => item.id === selectedId)
      : undefined;
    if (selected) activate(selected, modifiers);
    else submitInput(undefined, modifiers);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.target !== inputRef.current) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      submitSelection({
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        shiftKey: event.shiftKey,
        altKey: event.altKey,
      });
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (query.trim() || panel === 'engines') setDismissed(false);
      else event.preventDefault();
    }
  }

  function handleResultKeyDown(event: KeyboardEvent<HTMLAnchorElement>) {
    if (!['Enter', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key))
      return;
    // Enter keeps the anchor's default action. Modified keys also keep their
    // native behavior, without letting cmdk select a different execution target.
    event.stopPropagation();
    if (
      event.key === 'Enter' ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      event.shiftKey ||
      composing ||
      event.nativeEvent.isComposing ||
      event.nativeEvent.keyCode === 229 ||
      !open
    )
      return;
    const items = groups.flatMap((group) => group.items);
    const index = items.findIndex(
      (item) => item.id === event.currentTarget.dataset.searchResultId,
    );
    if (index < 0) return;
    event.preventDefault();
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? items.length - 1
          : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) %
            items.length;
    document
      .getElementById(optionId(items[next]!.id))
      ?.focus({ preventScroll: true });
  }

  return (
    <form
      ref={formRef}
      role="search"
      onSubmit={submitInput}
      onKeyDownCapture={(event) => {
        if (
          event.key !== 'Escape' ||
          !open ||
          composing ||
          event.nativeEvent.isComposing ||
          event.nativeEvent.keyCode === 229 ||
          event.ctrlKey ||
          event.metaKey ||
          event.altKey ||
          event.shiftKey
        )
          return;
        // The engine Tooltip may already consume Escape; close its containing
        // search panel as well, without touching overlays outside this form.
        event.preventDefault();
        event.stopPropagation();
        // Focusing can reopen suggestions; dismiss after that focus event.
        inputRef.current?.focus({ preventScroll: true });
        setDismissed(true);
        setSelectedId('');
      }}
      onFocusCapture={(event) => {
        const id = (event.target as HTMLElement).dataset.searchResultId ?? '';
        setFocusedResultId(id);
        if (id || focusedResultId) setSelectedId(id);
      }}
      onBlur={(event) => {
        // Removing a focused node can emit blur in Gecko. The layout effect
        // restores the input after the new result set has committed.
        if (!event.target.isConnected) return;
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setFocusedResultId('');
          setDismissed(true);
          setSelectedId('');
        }
      }}
    >
      <Command
        label={t('search.suggestions')}
        shouldFilter={false}
        loop
        vimBindings={false}
        disablePointerSelection={Boolean(focusedResultId)}
        value={selectedId}
        onValueChange={setSelectedId}
        onKeyDown={handleKeyDown}
        className="h-auto overflow-visible rounded-none bg-transparent"
      >
        <SearchSurface>
          <SearchInputRow
            onKeyDown={(event) => {
              // Buttons retain native keyboard behavior instead of submitting a Command item.
              if (event.target !== inputRef.current) event.stopPropagation();
            }}
          >
            <InputGroupInput
              ref={inputRef}
              onFocus={reopenSuggestions}
              onClick={reopenSuggestions}
              onCompositionStart={() => setComposing(true)}
              onCompositionEnd={() => setComposing(false)}
              autoFocus
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={open}
              aria-controls={listId}
              aria-activedescendant={
                open && selectedId ? optionId(selectedId) : undefined
              }
              className="h-full pr-2 pl-2"
              type="text"
              name="q"
              aria-label={t('search.aria')}
              placeholder={t('search.placeholder')}
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="go"
              value={query}
              onChange={(event) => changeQuery(event.target.value)}
              onKeyDown={(event) => {
                if (
                  composing ||
                  event.nativeEvent.isComposing ||
                  event.nativeEvent.keyCode === 229
                ) {
                  // Candidate navigation/confirmation belongs to the IME.
                  // Stop before cmdk without cancelling the native key action.
                  event.stopPropagation();
                  return;
                }
                if (event.key === 'Home' || event.key === 'End')
                  event.stopPropagation();
              }}
            />
            <InputGroupAddon>
              <Tooltip>
                <TooltipTrigger asChild>
                  <SearchEngineButton
                    engineId={engineId}
                    aria-label={t('search.switchEngineAria', {
                      name: engine.name,
                    })}
                    aria-haspopup="listbox"
                    aria-expanded={open && panel === 'engines'}
                    aria-controls={listId}
                    onClick={showEngines}
                    onKeyDown={(event) => {
                      if (
                        event.key === 'ArrowDown' ||
                        event.key === 'ArrowUp'
                      ) {
                        event.preventDefault();
                        showEngines();
                      }
                    }}
                  />
                </TooltipTrigger>
                <TooltipContent side="top" sideOffset={8}>
                  {t('search.switchEngineTooltip', { name: engineName })}
                </TooltipContent>
              </Tooltip>
            </InputGroupAddon>
            <InputGroupAddon align="inline-end">
              <InputGroupButton
                variant="ghost"
                size="icon-sm"
                className={`text-muted-foreground ${query ? '' : 'invisible pointer-events-none'}`}
                aria-label={t('search.clear')}
                aria-hidden={!query}
                disabled={!query}
                tabIndex={query ? 0 : -1}
                onClick={clearQuery}
              >
                <X />
              </InputGroupButton>
              <SearchSubmitButton
                onClick={(event) => {
                  if (hasSearchModifier(event)) {
                    event.preventDefault();
                    submitInput(undefined, {
                      ctrlKey: event.ctrlKey,
                      metaKey: event.metaKey,
                      shiftKey: event.shiftKey,
                      altKey: event.altKey,
                    });
                  }
                }}
                aria-label={t('search.submit')}
                disabled={!query.trim()}
              />
            </InputGroupAddon>
          </SearchInputRow>
          <CommandList
            ref={listRef}
            asChild
            className="search-suggestions"
            label={
              panel === 'engines' ? t('search.engines') : t('search.results')
            }
          >
            <SearchResultsSurface
              id={listId}
              data-open={open}
              aria-hidden={!open}
              inert={!open}
              aria-activedescendant={
                open && selectedId ? optionId(selectedId) : undefined
              }
            >
              {(panel === 'engines' || groups.length > 0 || showEmpty) && (
                <div className="border-t border-border" />
              )}
              {panel === 'engines' ? (
                <CommandGroup
                  forceMount
                  heading={t('search.engines')}
                  className="p-2 [&_[cmdk-group-heading]]:px-1"
                >
                  {enabledEngines.map((option) => (
                    <CommandItem
                      key={option.id}
                      value={`engine-${option.id}`}
                      asChild
                      onSelect={() => chooseEngine(option.id)}
                      className="gap-3 rounded-md px-3 py-2.5"
                    >
                      <div
                        id={optionId(`engine-${option.id}`)}
                        aria-label={engineDisplayName(option, language)}
                        aria-description={
                          option.id === engineId
                            ? t('search.currentEngine')
                            : undefined
                        }
                      >
                        <SearchEngineIcon
                          engineId={option.id}
                          className="size-5 shrink-0 text-muted-foreground"
                        />
                        <span className="min-w-0 flex-1 truncate">
                          {engineDisplayName(option, language)}
                        </span>
                        {option.id === engineId && (
                          <Check
                            className="text-muted-foreground"
                            aria-hidden="true"
                          />
                        )}
                      </div>
                    </CommandItem>
                  ))}
                </CommandGroup>
              ) : (
                <>
                  {groups.map((group) => (
                    // Filtering belongs to core; forceMount also avoids cmdk's implicit first selection.
                    <CommandGroup
                      key={group.id}
                      value={group.id}
                      forceMount
                      heading={groupLabel(group.id)}
                      className="p-2 [&_[cmdk-group-heading]]:px-1"
                    >
                      {group.items.map((item) => {
                        const site =
                          item.kind === 'favorite'
                            ? sites.find(
                                (site) =>
                                  site.url === item.value &&
                                  site.name === item.label,
                              )
                            : undefined;
                        return (
                          <CommandItem
                            key={item.id}
                            value={item.id}
                            asChild
                            className="gap-3 rounded-md px-3 py-2 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                          >
                            <a
                              id={optionId(item.id)}
                              data-search-result-id={item.id}
                              href={resultHref(item)}
                              rel="noopener noreferrer"
                              onClick={(event) => {
                                if (
                                  event.button !== 0 ||
                                  hasSearchModifier(event) ||
                                  searchOpenMode !== 'new-tab'
                                )
                                  return;
                                event.preventDefault();
                                activate(item);
                              }}
                              onKeyDown={handleResultKeyDown}
                            >
                              {item.kind === 'favorite' ? (
                                <WebsiteIcon
                                  site={site ?? { name: item.label }}
                                />
                              ) : item.kind === 'bookmark' ? (
                                <Bookmark aria-hidden="true" />
                              ) : (
                                <Search aria-hidden="true" />
                              )}
                              <span className="min-w-0 flex-1">
                                <span className="block truncate">
                                  {item.label}
                                </span>
                                {item.detail && (
                                  <span className="block truncate type-meta text-muted-foreground">
                                    {item.detail}
                                  </span>
                                )}
                              </span>
                              {item.kind === 'search' && (
                                <span className="type-meta text-muted-foreground">
                                  {engineName}
                                </span>
                              )}
                            </a>
                          </CommandItem>
                        );
                      })}
                    </CommandGroup>
                  ))}
                  {showEmpty && (
                    <div
                      role="presentation"
                      data-search-empty=""
                      className="space-y-1 px-4 py-5 text-center"
                    >
                      <p className="type-label">{t('search.emptyTitle')}</p>
                      <p className="type-meta text-muted-foreground">
                        {t('search.emptyHint', {
                          engine: engine.name,
                          query: query.trim(),
                        })}
                      </p>
                    </div>
                  )}
                </>
              )}
            </SearchResultsSurface>
          </CommandList>
        </SearchSurface>
      </Command>
      {openError && (
        <p role="alert" className="mt-2 type-body text-destructive">
          {t('search.openError')}
        </p>
      )}
    </form>
  );
}
