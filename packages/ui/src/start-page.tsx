import { DEFAULT_GREETING } from '@fff/core/defaults';
import mistyLake from './assets/misty-lake.webp';
import { BackgroundPicker } from './components/background-picker';
import { SearchBox } from './components/search-box';
import { ResourceLayout } from './components/resource-sidebar';
import { SidebarTrigger } from './components/sidebar';
import { usePreferences } from './lib/use-preferences';
import { cn } from './lib/utils';

export function StartPage({ className }: { className?: string }) {
  const [preferences, updatePreferences] = usePreferences();
  return (
    <ResourceLayout
      mode={preferences.sidebarMode}
      onModeChange={(sidebarMode) => updatePreferences({ sidebarMode })}
    >
      <main
        id="search-canvas"
        className={cn(
          'relative isolate flex min-h-svh min-w-0 flex-1 items-center justify-center p-4 sm:p-6',
          className,
        )}
        style={{
          backgroundColor: `var(--canvas-${preferences.background === 'lake' ? 'ink' : preferences.background})`,
        }}
      >
        {preferences.background === 'lake' && (
          <div
            data-testid="canvas-background"
            className="absolute inset-0 -z-10 bg-cover bg-center"
            style={{
              backgroundImage: `linear-gradient(#0d14164d, #0d14164d), url(${mistyLake})`,
            }}
            aria-hidden="true"
          />
        )}
        <div className="absolute left-4 top-[max(1rem,env(safe-area-inset-top))] md:hidden">
          <SidebarTrigger aria-label="打开资源导航" />
        </div>
        <div className="w-full max-w-xl space-y-6">
          <h1 className="scroll-m-20 text-center text-2xl font-semibold tracking-tight sm:text-3xl">
            {DEFAULT_GREETING}
          </h1>
          <SearchBox
            engineId={preferences.engine}
            onEngineChange={(engine) => updatePreferences({ engine })}
          />
        </div>
        <div className="absolute right-4 bottom-[max(1rem,env(safe-area-inset-bottom))]">
          <BackgroundPicker
            background={preferences.background}
            onChange={(background) => updatePreferences({ background })}
          />
        </div>
      </main>
    </ResourceLayout>
  );
}
