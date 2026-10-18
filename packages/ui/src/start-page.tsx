import { useCallback, useRef, useState } from 'react';
import { ArrowLeft, Settings2 } from 'lucide-react';
import type { SuggestionTransport } from '@fff/core/online-suggestions';
import { DEFAULT_GREETING } from '@fff/core/defaults';
import mistyLake from './assets/misty-lake.webp';
import {
  SettingsContent,
  type SettingsPage,
} from './components/settings-content';
import { SettingsIsland } from './components/settings-island';
import { SearchBox } from './components/search-box';
import { PreferenceSaveNotice } from './components/preference-save-notice';
import { ResourceLayout } from './components/resource-sidebar';
import { SidebarMenuButton, SidebarTrigger } from './components/sidebar';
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
  const [settings, setSettings] = useState(false);
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState<SettingsPage>('appearance');
  const composing = useRef(false);
  const pendingSettings = useRef(false);
  const toggleSettings = useCallback(() => {
    if (composing.current) {
      pendingSettings.current = true;
      return;
    }
    setBusy(true);
    setSettings((value) => !value);
  }, []);
  const settled = useCallback(() => setBusy(false), []);
  return (
    <div
      className={cn('start-page relative isolate min-h-svh', className)}
      data-settings={settings}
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
        settings={settings}
        busy={busy}
        settingsPage={page}
        onSettingsPage={setPage}
        onManageSites={() => {
          setPage('sites');
          toggleSettings();
        }}
        footer={
          <SidebarMenuButton
            aria-label={settings ? '返回首页' : '设置'}
            onClick={toggleSettings}
          >
            {settings ? (
              <ArrowLeft className="text-muted-foreground" />
            ) : (
              <Settings2 className="text-muted-foreground" />
            )}
            <span>{settings ? '返回首页' : '设置'}</span>
          </SidebarMenuButton>
        }
      >
        <main
          id="search-canvas"
          data-type-to-search={settings || busy ? undefined : ''}
          className="relative min-h-svh min-w-0 flex-1"
          tabIndex={-1}
        >
          {!settings && <PreferenceSaveNotice className="home-save-notice" />}
          <div
            aria-hidden={settings || undefined}
            inert={settings}
            className={`absolute left-4 top-[max(1rem,env(safe-area-inset-top))] md:hidden ${settings ? 'invisible' : ''}`}
          >
            <SidebarTrigger
              aria-label="打开资源导航"
              className="size-9 border bg-sidebar shadow-sm"
            />
          </div>
          <div data-search-background className="search-stage space-y-6">
            <h1
              data-search-background
              data-hidden={hasQuery || settings}
              aria-hidden={hasQuery || settings}
              className="search-greeting text-center text-xl font-normal tracking-wide text-white sm:text-2xl"
            >
              {DEFAULT_GREETING}
            </h1>
            <SettingsIsland
              expanded={settings}
              busy={busy}
              onSettled={settled}
              home={
                <div
                  onCompositionStartCapture={() => {
                    composing.current = true;
                  }}
                  onCompositionEndCapture={() => {
                    composing.current = false;
                    if (pendingSettings.current) {
                      pendingSettings.current = false;
                      queueMicrotask(toggleSettings);
                    }
                  }}
                >
                  <SearchBox
                    active={!settings && !busy}
                    engineId={preferences.engine}
                    onlineSuggestions={preferences.onlineSuggestions}
                    suggestionTransport={suggestionTransport}
                    enabledEngineIds={preferences.enabledEngineIds}
                    onQueryChange={(query) =>
                      setHasQuery(Boolean(query.trim()))
                    }
                    onEngineChange={(engine) => updatePreferences({ engine })}
                  />
                </div>
              }
              settings={
                <div className="settings-with-notice">
                  <SettingsContent
                    page={page}
                    active={settings && !busy}
                    background={preferences.background}
                    onBackgroundChange={(background) =>
                      updatePreferences({ background })
                    }
                    onReturn={toggleSettings}
                  />
                  {settings && <PreferenceSaveNotice />}
                </div>
              }
            />
          </div>
        </main>
      </ResourceLayout>
    </div>
  );
}
