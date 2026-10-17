import { useState } from 'react';
import type { SuggestionTransport } from '@fff/core/online-suggestions';
import { DEFAULT_GREETING } from '@fff/core/defaults';
import mistyLake from './assets/misty-lake.webp';
import { BackgroundPicker } from './components/background-picker';
import { SearchBox } from './components/search-box';
import { ResourceLayout } from './components/resource-sidebar';
import { SidebarTrigger } from './components/sidebar';
import { usePreferences } from './lib/use-preferences';
import { cn } from './lib/utils';

export function StartPage({
  className,
  suggestionTransport = 'direct',
}: {
  className?: string;
  suggestionTransport?: SuggestionTransport;
}) {
  const [preferences, updatePreferences] = usePreferences();
  const [hasQuery, setHasQuery] = useState(false);
  return (
    <div
      className={cn('start-page relative isolate min-h-svh', className)}
      style={{
        backgroundColor: `var(--canvas-${preferences.background === 'lake' ? 'ink' : preferences.background})`,
      }}
    >
      {preferences.background === 'lake' && (
        <div
          data-testid="canvas-background"
          className="fixed inset-0 -z-10 bg-cover bg-center"
          style={{
            backgroundImage: `linear-gradient(#0d14164d, #0d14164d), url(${mistyLake})`,
          }}
          aria-hidden="true"
        />
      )}
      <ResourceLayout
        footer={
          <BackgroundPicker
            background={preferences.background}
            onChange={(background) => updatePreferences({ background })}
          />
        }
      >
        <main
          id="search-canvas"
          data-type-to-search
          className="relative min-h-svh min-w-0 flex-1"
          tabIndex={-1}
        >
          <div className="absolute left-4 top-[max(1rem,env(safe-area-inset-top))] md:hidden">
            <SidebarTrigger
              aria-label="打开资源导航"
              className="size-9 border bg-sidebar shadow-sm"
            />
          </div>
          <div data-search-background className="search-stage space-y-6">
            <h1
              data-search-background
              data-hidden={hasQuery}
              aria-hidden={hasQuery}
              className="search-greeting text-center text-xl font-normal tracking-wide text-white sm:text-2xl"
            >
              {DEFAULT_GREETING}
            </h1>
            <SearchBox
              engineId={preferences.engine}
              onlineSuggestions={preferences.onlineSuggestions}
              suggestionTransport={suggestionTransport}
              enabledEngineIds={preferences.enabledEngineIds}
              onQueryChange={(query) => setHasQuery(Boolean(query.trim()))}
              onEngineChange={(engine) => updatePreferences({ engine })}
            />
          </div>
        </main>
      </ResourceLayout>
    </div>
  );
}
