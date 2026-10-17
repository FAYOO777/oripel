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
import {
  ArrowRight,
  Bookmark,
  Check,
  ChevronDown,
  Globe,
  Search,
  X,
} from 'lucide-react';
import {
  SEARCH_ENGINES,
  getSearchSuggestions,
  getSearchUrl,
  resolveDestination,
  type SearchEngineId,
  type SearchSuggestion,
  type SearchSuggestionGroup,
} from '@fff/core/search';
import type { SuggestionTransport } from '@fff/core/online-suggestions';
import { useOnlineSuggestions } from '../hooks/use-online-suggestions';
import { SearchEngineIcon } from './search-engine-icon';
import { Tooltip, TooltipContent, TooltipTrigger } from './tooltip';
import { Command, CommandGroup, CommandItem, CommandList } from './command';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from './input-group';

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
}: {
  engineId: SearchEngineId;
  onEngineChange: (engine: SearchEngineId) => void;
  enabledEngineIds: SearchEngineId[];
  onQueryChange: (query: string) => void;
  onlineSuggestions: boolean;
  suggestionTransport: SuggestionTransport;
}) {
  const [query, setQuery] = useState('');
  // Retain the last result set while closing, so clearing does not remove it mid-transition.
  const [suggestionQuery, setSuggestionQuery] = useState('');
  const [composing, setComposing] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [selectedId, setSelectedId] = useState('');
  const [panel, setPanel] = useState<'suggestions' | 'engines'>('suggestions');
  const formRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const optionId = (id: string) => `${listId}-${id}`;
  const wantsOpen =
    (panel === 'engines' || Boolean(query.trim())) && !dismissed;
  const online = useOnlineSuggestions(
    suggestionQuery,
    engineId,
    onlineSuggestions,
    wantsOpen && panel === 'suggestions' && Boolean(query.trim()) && !composing,
    suggestionTransport,
  );
  const groups = useMemo<SearchSuggestionGroup[]>(() => {
    const local = getSearchSuggestions(suggestionQuery);
    if (!online.length) return local;
    return [
      {
        id: 'online',
        label: '在线搜索建议',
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
  }, [suggestionQuery, online, engineId]);
  const open = wantsOpen && (panel === 'engines' || groups.length > 0);
  const enabledEngines = enabledEngineIds.flatMap((id) =>
    SEARCH_ENGINES.filter((engine) => engine.id === id),
  );
  const engine =
    SEARCH_ENGINES.find(({ id }) => id === engineId) ?? SEARCH_ENGINES[0];

  useEffect(() => {
    function focusSearch(event: globalThis.KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    }
    window.addEventListener('keydown', focusSearch);
    return () => window.removeEventListener('keydown', focusSearch);
  }, []);

  const changeQuery = useCallback(
    (value: string) => {
      setQuery(value);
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
    function canResumeTyping() {
      const input = inputRef.current;
      const canvas = input?.closest<HTMLElement>('[data-type-to-search]');
      const active = document.activeElement;
      return (
        input &&
        canvas &&
        canvas.getClientRects().length > 0 &&
        !canvas.closest('[hidden], [inert], [aria-hidden="true"]') &&
        !(panel === 'engines' && !dismissed) &&
        (active === document.body ||
          active === document.documentElement ||
          active === canvas) &&
        !document.querySelector(
          'dialog[open], [role="dialog"], [role="alertdialog"], [role="menu"], [data-slot="popover-content"][data-state="open"]',
        )
      );
    }
    function focusAtEnd() {
      const input = inputRef.current!;
      input.focus({ preventScroll: true });
      input.setSelectionRange(input.value.length, input.value.length);
      return input;
    }
    function typeFromCanvas(event: globalThis.KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.ctrlKey ||
        event.altKey ||
        event.metaKey ||
        !canResumeTyping()
      )
        return;
      if (
        event.isComposing ||
        event.keyCode === 229 ||
        event.key === 'Process' ||
        event.key === 'Dead'
      ) {
        // Focus before the IME starts; its native composition inserts the text.
        focusAtEnd();
      } else if (event.key.length === 1) {
        event.preventDefault();
        const input = focusAtEnd();
        changeQuery(input.value + event.key);
      }
    }
    function beginComposition() {
      if (canResumeTyping()) focusAtEnd();
    }
    window.addEventListener('keydown', typeFromCanvas);
    window.addEventListener('compositionstart', beginComposition);
    return () => {
      window.removeEventListener('keydown', typeFromCanvas);
      window.removeEventListener('compositionstart', beginComposition);
    };
  }, [changeQuery, panel, dismissed]);

  useEffect(() => {
    function dismissOutside(event: PointerEvent) {
      if (!formRef.current?.contains(event.target as Node)) {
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
      ? getSearchUrl(item.value, engineId)
      : item.value;
  }

  function activate(item: SearchSuggestion) {
    if (open) window.location.assign(resultHref(item));
  }

  function submitInput(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    const destination = resolveDestination(query, engineId);
    if (destination) window.location.assign(destination);
  }

  function clearQuery() {
    inputRef.current?.focus();
    changeQuery('');
    setDismissed(true);
  }

  function submitSelection() {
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
    if (selected) activate(selected);
    else submitInput();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.target !== inputRef.current) return;
    if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) {
      if (event.key === 'Enter') event.preventDefault();
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      submitSelection();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setDismissed(true);
      setSelectedId('');
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (query.trim() || panel === 'engines') setDismissed(false);
      else event.preventDefault();
    }
  }

  return (
    <form
      ref={formRef}
      role="search"
      onSubmit={submitInput}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setDismissed(true);
          setSelectedId('');
        }
      }}
    >
      <Command
        label="搜索建议"
        shouldFilter={false}
        loop
        vimBindings={false}
        value={selectedId}
        onValueChange={setSelectedId}
        onKeyDown={handleKeyDown}
        className="h-auto overflow-visible rounded-none bg-transparent"
      >
        <InputGroup className="search-island flex-col items-stretch overflow-clip has-[[data-slot=input-group-control]:focus-visible]:ring-0">
          <div
            className="search-input-row flex w-full shrink-0 items-center"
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
              className="h-full pr-2 pl-2 text-base md:text-base"
              type="text"
              name="q"
              aria-label="搜索或输入网址"
              placeholder="搜索，或输入网址"
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="go"
              value={query}
              onChange={(event) => changeQuery(event.target.value)}
              onKeyDown={(event) => {
                if (!open && (event.key === 'Home' || event.key === 'End'))
                  event.stopPropagation();
              }}
            />
            <InputGroupAddon>
              <Tooltip>
                <TooltipTrigger asChild>
                  <InputGroupButton
                    size="sm"
                    className="h-10 gap-2 px-2.5 text-muted-foreground"
                    aria-label={`切换搜索引擎，当前 ${engine.name}`}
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
                  >
                    <SearchEngineIcon
                      engineId={engineId}
                      className="size-4.5 shrink-0"
                    />
                    <ChevronDown className="size-3.5" />
                  </InputGroupButton>
                </TooltipTrigger>
                <TooltipContent side="top" sideOffset={8}>
                  切换搜索引擎 · {engine.name}
                </TooltipContent>
              </Tooltip>
            </InputGroupAddon>
            <InputGroupAddon align="inline-end">
              <InputGroupButton
                variant="ghost"
                size="icon-sm"
                className={`text-muted-foreground ${query ? '' : 'invisible pointer-events-none'}`}
                aria-label="清空搜索内容"
                aria-hidden={!query}
                disabled={!query}
                tabIndex={query ? 0 : -1}
                onClick={clearQuery}
              >
                <X />
              </InputGroupButton>
              <InputGroupButton
                type="submit"
                variant="ghost"
                className="text-muted-foreground"
                size="icon-sm"
                aria-label="开始搜索或前往网址"
                disabled={!query.trim()}
              >
                <ArrowRight />
              </InputGroupButton>
            </InputGroupAddon>
          </div>
          <CommandList
            ref={listRef}
            asChild
            className="search-suggestions"
            label={panel === 'engines' ? '搜索引擎' : '搜索结果'}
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
              {(panel === 'engines' || groups.length > 0) && (
                <div className="border-t border-border" />
              )}
              {panel === 'engines' ? (
                <CommandGroup
                  forceMount
                  heading="搜索引擎"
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
                        aria-label={option.name}
                        aria-description={
                          option.id === engineId ? '当前引擎' : undefined
                        }
                      >
                        <SearchEngineIcon
                          engineId={option.id}
                          className="size-5 shrink-0 text-muted-foreground"
                        />
                        <span className="flex-1">{option.name}</span>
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
                groups.map((group) => (
                  // Filtering belongs to core; forceMount also avoids cmdk's implicit first selection.
                  <CommandGroup
                    key={group.id}
                    value={group.id}
                    forceMount
                    heading={group.label}
                    className="p-2 [&_[cmdk-group-heading]]:px-1"
                  >
                    {group.items.map((item) => {
                      const Icon =
                        item.kind === 'search'
                          ? Search
                          : item.kind === 'favorite'
                            ? Globe
                            : Bookmark;
                      return (
                        <CommandItem
                          key={item.id}
                          value={item.id}
                          asChild
                          className="gap-3 rounded-md px-3 py-2"
                        >
                          <a
                            id={optionId(item.id)}
                            href={resultHref(item)}
                            onKeyDown={(event) => {
                              // A focused link's Enter belongs to the browser, not cmdk.
                              if (event.key === 'Enter')
                                event.stopPropagation();
                            }}
                          >
                            <Icon />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate">
                                {item.label}
                              </span>
                              {item.detail && (
                                <span className="block truncate text-xs text-muted-foreground">
                                  {item.detail}
                                </span>
                              )}
                            </span>
                            {item.kind === 'search' && (
                              <span className="text-xs text-muted-foreground">
                                {engine.name}
                              </span>
                            )}
                          </a>
                        </CommandItem>
                      );
                    })}
                  </CommandGroup>
                ))
              )}
            </SearchResultsSurface>
          </CommandList>
        </InputGroup>
      </Command>
    </form>
  );
}
