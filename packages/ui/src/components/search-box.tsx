import { useEffect, useRef, useState, type FormEvent } from 'react';
import * as Popover from '@radix-ui/react-popover';
import { ArrowRight, Check, ChevronDown } from 'lucide-react';
import {
  SEARCH_ENGINES,
  resolveDestination,
  type SearchEngineId,
} from '@fff/core/search';

interface SearchBoxProps {
  engineId: SearchEngineId;
  onEngineChange: (engine: SearchEngineId) => void;
}

export function SearchBox({ engineId, onEngineChange }: SearchBoxProps) {
  const [query, setQuery] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const returnToInput = useRef(false);
  const engine =
    SEARCH_ENGINES.find(({ id }) => id === engineId) ?? SEARCH_ENGINES[0];

  useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    }
    window.addEventListener('keydown', focusSearch);
    return () => window.removeEventListener('keydown', focusSearch);
  }, []);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const destination = resolveDestination(query, engineId);
    if (destination) window.location.assign(destination);
  }

  return (
    <form className="search-box" role="search" onSubmit={submit}>
      <Popover.Root open={menuOpen} onOpenChange={setMenuOpen}>
        <Popover.Trigger asChild>
          <button
            className="engine-trigger"
            type="button"
            aria-label={`切换搜索引擎，当前 ${engine.name}`}
          >
            <span
              className={`engine-mark engine-mark--${engine.id}`}
              aria-hidden="true"
            >
              {engine.mark}
            </span>
            <ChevronDown size={12} aria-hidden="true" />
          </button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            className="popover engine-popover"
            align="start"
            sideOffset={12}
            aria-label="搜索引擎"
            onCloseAutoFocus={(event) => {
              if (returnToInput.current) {
                event.preventDefault();
                inputRef.current?.focus();
                returnToInput.current = false;
              }
            }}
          >
            <p className="popover-heading">搜索引擎</p>
            {SEARCH_ENGINES.map((option) => (
              <button
                className="option-row"
                type="button"
                key={option.id}
                aria-pressed={option.id === engineId}
                onClick={() => {
                  onEngineChange(option.id);
                  returnToInput.current = true;
                  setMenuOpen(false);
                }}
              >
                <span
                  className={`engine-mark engine-mark--${option.id}`}
                  aria-hidden="true"
                >
                  {option.mark}
                </span>
                <span>{option.name}</span>
                {option.id === engineId && (
                  <Check
                    className="option-check"
                    size={15}
                    aria-hidden="true"
                  />
                )}
              </button>
            ))}
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      <span className="search-divider" aria-hidden="true" />
      <input
        ref={inputRef}
        className="search-input"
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
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (
            event.key === 'Enter' &&
            (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229)
          ) {
            event.preventDefault();
          }
        }}
      />
      {!query && (
        <kbd className="search-shortcut" aria-hidden="true">
          Ctrl K
        </kbd>
      )}
      <button
        className="search-submit"
        type="submit"
        aria-label="开始搜索或前往网址"
        disabled={!query.trim()}
      >
        <ArrowRight size={19} aria-hidden="true" />
      </button>
    </form>
  );
}
