import type { ComponentProps } from 'react';
import type { SearchEngineId } from '@oripel/core/search';
import { ArrowRight, ChevronDown } from 'lucide-react';
import { InputGroup, InputGroupButton } from './input-group';
import { SearchEngineIcon } from './search-engine-icon';
import { cn } from '../lib/utils';

// Shared, passive presentation; SearchBox retains all search/IME/event handling.
export function SearchSurface(props: ComponentProps<typeof InputGroup>) {
  return (
    <InputGroup
      {...props}
      className={cn(
        'search-island flex-col items-stretch overflow-clip has-[[data-slot=input-group-control]:focus-visible]:ring-0',
        props.className,
      )}
    />
  );
}

export function SearchInputRow(props: ComponentProps<'div'>) {
  return (
    <div
      {...props}
      className={cn(
        'search-input-row flex w-full shrink-0 items-center',
        props.className,
      )}
    />
  );
}

export function SearchEngineButton({
  engineId,
  ...props
}: ComponentProps<typeof InputGroupButton> & { engineId: SearchEngineId }) {
  return (
    <InputGroupButton
      size="sm"
      {...props}
      className={cn('h-10 gap-2 px-2.5 text-muted-foreground', props.className)}
    >
      <SearchEngineIcon engineId={engineId} className="size-4.5 shrink-0" />
      <ChevronDown className="size-3.5" />
    </InputGroupButton>
  );
}

export function SearchSubmitButton(
  props: ComponentProps<typeof InputGroupButton>,
) {
  return (
    <InputGroupButton
      type="submit"
      variant="ghost"
      size="icon-sm"
      {...props}
      className={cn('text-muted-foreground', props.className)}
    >
      <ArrowRight />
    </InputGroupButton>
  );
}
