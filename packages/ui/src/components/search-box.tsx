import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowRight, ChevronDown } from 'lucide-react';
import {
  SEARCH_ENGINES,
  resolveDestination,
  type SearchEngineId,
} from '@fff/core/search';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from './dropdown-menu';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from './input-group';
import { Kbd } from './kbd';

export function SearchBox({
  engineId,
  onEngineChange,
}: {
  engineId: SearchEngineId;
  onEngineChange: (engine: SearchEngineId) => void;
}) {
  const [query, setQuery] = useState('');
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
    <form role="search" onSubmit={submit}>
      <InputGroup className="search-island has-[[data-slot=input-group-control]:focus-visible]:ring-0">
        <InputGroupInput
          ref={inputRef}
          autoFocus
          className="h-full text-base md:text-base"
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
              (event.nativeEvent.isComposing ||
                event.nativeEvent.keyCode === 229)
            )
              event.preventDefault();
          }}
        />
        <InputGroupAddon>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <InputGroupButton
                size="sm"
                className="text-muted-foreground"
                aria-label={`切换搜索引擎，当前 ${engine.name}`}
              >
                {engine.name}
                <ChevronDown />
              </InputGroupButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="start"
              onCloseAutoFocus={(event) => {
                if (returnToInput.current) {
                  event.preventDefault();
                  inputRef.current?.focus();
                  returnToInput.current = false;
                }
              }}
            >
              <DropdownMenuLabel>搜索引擎</DropdownMenuLabel>
              <DropdownMenuRadioGroup
                value={engineId}
                onValueChange={(value) => {
                  onEngineChange(value as SearchEngineId);
                  returnToInput.current = true;
                }}
              >
                {SEARCH_ENGINES.map((option) => (
                  <DropdownMenuRadioItem value={option.id} key={option.id}>
                    {option.name}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </InputGroupAddon>
        <InputGroupAddon align="inline-end">
          {!query && (
            <Kbd className="hidden sm:inline-flex" aria-hidden="true">
              Ctrl K
            </Kbd>
          )}
          <InputGroupButton
            type="submit"
            variant="default"
            size="icon-sm"
            aria-label="开始搜索或前往网址"
            disabled={!query.trim()}
          >
            <ArrowRight />
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
    </form>
  );
}
