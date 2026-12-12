import { WebsiteIconPermission } from './lib/website-favicon';
import type { AiUsageService } from '@oripel/core/ai-usage';
import { useTabIdentity } from './hooks/use-tab-identity';
import type { AiHistoryService } from '@oripel/core/ai-history';
import { useAiHistory } from './lib/use-ai-history';
import type { AiAssistantHandle } from './components/ai-assistant';
import type { AiService } from '@oripel/core/ai';
import { useAiConfiguration } from './lib/use-ai-configuration';
import type { BookmarkSource } from '@oripel/core/bookmarks';
import { BookmarkWorkspaceGuide } from './components/bookmark-workspace-dialog';
import { BookmarkProvider } from './lib/bookmark-provider';
import {
  lazy,
  Suspense,
  use,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type { SuggestionTransport } from '@oripel/core/online-suggestions';
import {
  THEME_ENVIRONMENT,
  type ThemeMode,
  type ThemePalette,
} from '@oripel/core/theme';
import type { GreetingSettings } from '@oripel/core/greeting';
import {
  parseLayoutPreferences,
  type LayoutPreferences,
} from '@oripel/core/preferences';
import { Button } from './components/button';
import { Onboarding } from './components/onboarding';
import { HomeCanvas, HomeGreeting } from './components/home-canvas';
import {
  SettingsContent,
  type SettingsPage,
  type AiSettingsFocusRequest,
} from './components/settings-content';
import { PrimaryIsland, type IslandMode } from './components/primary-island';
import { SearchBox } from './components/search-box';
import { PreferenceSaveNotice } from './components/preference-save-notice';
import { ResourceLayout } from './components/resource-sidebar';
import { SidebarTrigger } from './components/sidebar';
import { OripelLogo } from './components/navigation-presentation';
import { NavigationModeSwitch } from './components/navigation-mode-switch';
import {
  equalPreferenceValues,
  readPreferences,
  updatePreferences,
  usePreferencesSelector,
} from './lib/use-preferences';
import { cn } from './lib/utils';
import { isHeroPattern, loadHeroPatterns } from './lib/background-patterns';
import {
  backgroundSettings,
  legacyBackground,
  resolvedSolidColor,
  type BackgroundUpdate,
} from '@oripel/core/background';
import { useWallpaper } from './hooks/use-wallpaper';
import { useBackgroundTransition } from './hooks/use-background-transition';
import { useTheme } from './hooks/use-theme';
import { useThemeReveal } from './hooks/use-theme-reveal';
import { navigationWidthTransition } from './hooks/use-navigation-expand-motion';
import { useDailyGreeting } from './lib/use-daily-greeting';
import { useI18n } from './lib/use-i18n';
import { useReducedMotion } from './lib/category-motion';
import { cancelLayoutRead, queueLayoutRead } from './lib/frame-layout';
import {
  cancelFlip,
  playHorizontalFlip,
  prepareHorizontalFlip,
  recordFlipPositions,
} from './lib/motion';

const AiAssistant = lazy(() =>
  import('./components/ai-assistant').then(({ AiAssistant }) => ({
    default: AiAssistant,
  })),
);

// An invisible line-keeping character: with the greeting switched off the
// greeting slot still reserves its line height, so the search island never
// changes position because of the display toggle.
const ZERO_WIDTH_SPACE = '​';
const NAVIGATION_BOXES =
  ".resource-layout :is([data-slot='sidebar-gap'], [data-slot='sidebar-container'])";

export function StartPage({
  bookmarkSource,
  aiHistory,
  authorizeWebsiteIcon,
  ...props
}: {
  bookmarkSource?: BookmarkSource;
  aiService?: AiService | undefined;
  loadAiService?: () => Promise<AiService>;
  aiUsage?: AiUsageService | undefined;
  aiHistory?: AiHistoryService;
  authorizeWebsiteIcon?: (origin: URL) => Promise<boolean>;
  className?: string;
  suggestionTransport?: SuggestionTransport;
  openSearchTab?: (url: string) => Promise<void>;
}) {
  const history = useAiHistory(aiHistory);
  const content = (
    <BookmarkProvider {...(bookmarkSource ? { source: bookmarkSource } : {})}>
      <Suspense fallback={null}>
        <StartPageContent {...props} history={history} />
      </Suspense>
      <BookmarkWorkspaceGuide />
    </BookmarkProvider>
  );
  return authorizeWebsiteIcon ? (
    <WebsiteIconPermission.Provider value={authorizeWebsiteIcon}>
      {content}
    </WebsiteIconPermission.Provider>
  ) : (
    content
  );
}

function StartPageContent({
  className,
  suggestionTransport = 'direct',
  openSearchTab,
  aiService: suppliedAiService,
  loadAiService,
  aiUsage,
  history,
}: {
  className?: string;
  suggestionTransport?: SuggestionTransport;
  openSearchTab?: (url: string) => Promise<void>;
  aiService?: AiService | undefined;
  loadAiService?: () => Promise<AiService>;
  aiUsage?: AiUsageService | undefined;
  history: ReturnType<typeof useAiHistory>;
}) {
  const [startupPattern] = useState(() => {
    const { mode, pattern } = backgroundSettings(readPreferences());
    if (mode === 'solid' && pattern && isHeroPattern(pattern))
      return loadHeroPatterns();
  });
  // A saved rich pattern is available for the first rendered canvas.
  if (startupPattern) use(startupPattern);
  const { t } = useI18n();
  const preferences = usePreferencesSelector(
    ({
      identity,
      layout,
      themePalette,
      themeMode,
      background,
      backgroundSettings,
      greetingSettings,
      engine,
      onlineSuggestions,
      enabledEngineIds,
    }) => ({
      ...(identity === undefined ? {} : { identity }),
      ...(layout === undefined ? {} : { layout }),
      ...(themePalette === undefined ? {} : { themePalette }),
      themeMode,
      background,
      ...(backgroundSettings === undefined ? {} : { backgroundSettings }),
      ...(greetingSettings === undefined ? {} : { greetingSettings }),
      engine,
      onlineSuggestions,
      enabledEngineIds,
    }),
    equalPreferenceValues,
  );
  useTabIdentity(preferences.identity);
  const {
    navigationWidth,
    searchWidth,
    aiSize,
    cardRadius,
    navigationSide,
    mirrorRightLayout,
  } = parseLayoutPreferences(preferences.layout);
  const [navigationExpanded, setNavigationExpanded] = useState(false);
  const captureExpandMotion = useRef<(() => void) | null>(null);
  const mirrored = navigationSide === 'right' && mirrorRightLayout;
  const reduce = useReducedMotion();
  const previousLayout = useRef({ navigationWidth, searchWidth, aiSize });
  const previousNavigationSide = useRef(navigationSide);
  useLayoutEffect(() => {
    // Root scope also reaches the settings destination portal and the read-only
    // preview. Widths themselves remain defined only in the existing CSS tokens.
    const root = document.documentElement;
    const settledIsland = document.querySelector<HTMLElement>(
      '.primary-island[data-settings-settled]',
    );
    const homeMain = document.querySelector<HTMLElement>(
      ".primary-island[data-expanded='false']:not([data-morphing='true'])",
    )
      ? document.getElementById('search-canvas')
      : null;
    const sidebar = document.querySelector<HTMLElement>(
      ".resource-layout [data-slot='sidebar-container']",
    );
    const flipTargets = [sidebar, settledIsland ?? homeMain];
    const sideChanged = previousNavigationSide.current !== navigationSide;
    const snapshots = sideChanged ? prepareHorizontalFlip(flipTargets) : [];
    // Opt in only after an actual preference change. Restoring a saved preset
    // on first mount must not animate from the stylesheet's standard default.
    if (
      previousLayout.current.navigationWidth !== navigationWidth ||
      previousLayout.current.searchWidth !== searchWidth ||
      previousLayout.current.aiSize !== aiSize ||
      navigationExpanded
    )
      root.setAttribute('data-layout-motion', '');
    // Native CSS reversals otherwise shorten only the width transition. Reseed
    // it at the rendered width so the new structural FLIPs also get 600ms.
    const reversing =
      !reduce &&
      navigationExpanded !== (root.dataset.navigationExpanded === 'true') &&
      navigationWidthTransition(sidebar);
    const reseed = reversing
      ? Array.from(
          document.querySelectorAll<HTMLElement>(NAVIGATION_BOXES),
          (box) => ({
            box,
            width: getComputedStyle(box).width,
            transition: box.style.transitionProperty,
            inlineWidth: box.style.width,
          }),
        )
      : [];
    for (const { box, width } of reseed) {
      box.style.transitionProperty = 'left, right';
      box.style.width = width;
    }
    if (sidebar && reseed.length)
      getComputedStyle(sidebar).getPropertyValue('width');
    root.dataset.navigationWidth = navigationWidth;
    if (navigationExpanded) root.dataset.navigationExpanded = 'true';
    else delete root.dataset.navigationExpanded;
    for (const { box, transition, inlineWidth } of reseed) {
      box.style.transitionProperty = transition;
      box.style.width = inlineWidth;
    }
    root.dataset.searchWidth = searchWidth;
    root.dataset.aiSize = aiSize;
    root.dataset.navigationSide = navigationSide;
    if (mirrored) root.dataset.mirrorRight = 'true';
    else delete root.dataset.mirrorRight;
    root.style.setProperty('--radius', `${cardRadius}px`);
    previousLayout.current = { navigationWidth, searchWidth, aiSize };
    previousNavigationSide.current = navigationSide;
    if (sideChanged) {
      playHorizontalFlip(snapshots, 'island', reduce);
    } else {
      if (reduce) {
        for (const el of flipTargets) cancelFlip(el);
      }
      recordFlipPositions(flipTargets);
    }
  }, [
    navigationWidth,
    navigationExpanded,
    searchWidth,
    aiSize,
    cardRadius,
    navigationSide,
    mirrored,
    reduce,
  ]);
  useLayoutEffect(() => {
    const onResize = () => {
      // A viewport-dependent half-width is responsive, even when transitions
      // have been enabled for user actions.
      if (document.documentElement.dataset.navigationExpanded === 'true')
        for (const box of document.querySelectorAll(NAVIGATION_BOXES))
          navigationWidthTransition(box)?.cancel();
      const settledIsland = document.querySelector<HTMLElement>(
        '.primary-island[data-settings-settled]',
      );
      const homeMain = document.querySelector<HTMLElement>(
        ".primary-island[data-expanded='false']:not([data-morphing='true'])",
      )
        ? document.getElementById('search-canvas')
        : null;
      recordFlipPositions([
        document.querySelector<HTMLElement>("[data-slot='sidebar-container']"),
        settledIsland ?? homeMain,
      ]);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  useLayoutEffect(
    () => () => {
      const root = document.documentElement;
      delete root.dataset.navigationWidth;
      delete root.dataset.navigationExpanded;
      delete root.dataset.searchWidth;
      delete root.dataset.aiSize;
      delete root.dataset.layoutMotion;
      delete root.dataset.navigationSide;
      delete root.dataset.mirrorRight;
      root.style.removeProperty('--radius');
    },
    [],
  );
  useLayoutEffect(() => {
    const mobile = matchMedia('(width < 768px)');
    const collapseOnMobile = (event: MediaQueryListEvent) => {
      if (event.matches) setNavigationExpanded(false);
    };
    mobile.addEventListener('change', collapseOnMobile);
    return () => mobile.removeEventListener('change', collapseOnMobile);
  }, []);
  useLayoutEffect(() => {
    const root = document.documentElement;
    const onPointerDown = () => {
      root.dataset.pointerModality = 'true';
      delete root.dataset.keyboardModality;
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      const inEditable = Boolean(
        target?.closest('input, textarea, [contenteditable]'),
      );
      if (
        event.key === 'Tab' ||
        (!inEditable &&
          [
            'ArrowUp',
            'ArrowDown',
            'ArrowLeft',
            'ArrowRight',
            'Home',
            'End',
          ].includes(event.key))
      ) {
        delete root.dataset.pointerModality;
        if (event.isTrusted && !event.isComposing && event.keyCode !== 229)
          root.dataset.keyboardModality = 'true';
      }
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
      delete root.dataset.pointerModality;
      delete root.dataset.keyboardModality;
    };
  }, []);
  const themePalette = preferences.themePalette ?? 'default';
  const background = backgroundSettings(preferences);
  const resolvedTheme = useTheme(
    preferences.themeMode,
    themePalette,
    background.mode === 'solid'
      ? resolvedSolidColor(
          background,
          themePalette,
          preferences.themeMode === 'system'
            ? matchMedia(THEME_ENVIRONMENT.systemQuery).matches
              ? 'dark'
              : 'light'
            : preferences.themeMode,
        )
      : undefined,
  );
  const wallpaper = useWallpaper(background.wallpaperId);
  const backgroundScene = useBackgroundTransition(
    background,
    wallpaper,
    themePalette,
    resolvedTheme,
  );
  const revealTheme = useThemeReveal();
  const changeTheme = useCallback(
    (themeMode: ThemeMode, source?: HTMLElement) => {
      const nextResolved =
        themeMode === 'system'
          ? matchMedia(THEME_ENVIRONMENT.systemQuery).matches
            ? 'dark'
            : 'light'
          : themeMode;
      // A mode change can leave the visible theme unchanged (for example
      // dark -> system while the system is dark). Skip the reveal animation,
      // while still routing through revealTheme so any in-flight reveal is superseded.
      const skipAnimation =
        themeMode === preferences.themeMode ||
        nextResolved === document.documentElement.dataset.theme;
      const origin =
        source ??
        document.querySelector<HTMLElement>(
          `[data-theme-option="${themeMode}"]`,
        );
      revealTheme(origin, () => updatePreferences({ themeMode }), {
        skipAnimation,
      });
    },
    [preferences.themeMode, revealTheme],
  );
  const changePalette = useCallback(
    (themePalette: ThemePalette, source?: HTMLElement) => {
      const skipAnimation =
        themePalette === (preferences.themePalette ?? 'default');
      const origin =
        source ??
        document.querySelector<HTMLElement>(
          `[data-theme-palette-option="${themePalette}"]`,
        );
      revealTheme(origin, () => updatePreferences({ themePalette }), {
        skipAnimation,
      });
    },
    [preferences.themePalette, revealTheme],
  );
  useEffect(() => {
    const missingId = wallpaper.missingId;
    if (!missingId) return;
    // Repair only a confirmed absent record, never read/decode failures. The
    // shared updater retains unknown fields and reports any persistence failure.
    updatePreferences((current) => {
      const previous = backgroundSettings(current);
      if (previous.wallpaperId !== missingId) return {};
      const next = { ...previous, mode: 'solid' as const, wallpaperId: null };
      return { background: legacyBackground(next), backgroundSettings: next };
    });
  }, [wallpaper.missingId]);
  const [mode, setMode] = useState<IslandMode>('home');
  const showFloatingNavigation =
    mode === 'home' || (mode === 'ai' && aiSize !== 'max');
  const modeRef = useRef<IslandMode>('home');
  const ai = useRef<AiAssistantHandle>(null);
  const [aiVisited, setAiVisited] = useState(false);
  const [page, setPage] = useState<SettingsPage>('appearance');
  const [loadedAiService, setLoadedAiService] = useState<AiService>();
  const [aiLoadError, setAiLoadError] = useState<Error>();
  const aiService = suppliedAiService ?? loadedAiService;
  const waitingForAiService = Boolean(loadAiService && !aiService);
  const needsAiService = aiVisited || (mode === 'settings' && page === 'ai');
  useEffect(() => {
    if (!needsAiService || !loadAiService || aiService) return;
    let active = true;
    void loadAiService().then(
      (service) => {
        if (active) setLoadedAiService(service);
      },
      () => {
        if (active) setAiLoadError(new Error('Pel failed to load'));
      },
    );
    return () => {
      active = false;
    };
  }, [needsAiService, loadAiService, aiService]);
  const invalidateAiConfiguration = useCallback(
    () => ai.current?.invalidateConfiguration(),
    [],
  );
  const aiConfiguration = useAiConfiguration(
    aiService,
    invalidateAiConfiguration,
  );
  const searchSelection = useRef<{
    start: number | null;
    end: number | null;
    direction: 'forward' | 'backward' | 'none' | null;
  } | null>(null);
  const settings = mode === 'settings';
  const [hasQuery, setHasQuery] = useState(false);
  const [busy, setBusy] = useState(false);
  const [settingsDisplayed, setSettingsDisplayed] = useState(false);
  const [aiSettingsFocus, setAiSettingsFocus] =
    useState<AiSettingsFocusRequest | null>(null);
  const firstRun = usePreferencesSelector(
    ({ onboardingCompleted }) => onboardingCompleted === false,
  );
  const [replayOnboarding, setReplayOnboarding] = useState(false);
  const onboardingOpen =
    mode === 'home' && !busy && (firstRun || replayOnboarding);
  // Once-per-day accent quota may only be claimed by a real home page that
  // actually shows the greeting: home view, idle search, no typed query and
  // after the transition settles. Every claim entry re-checks the gate.
  const greeting = useDailyGreeting({
    settings: preferences.greetingSettings,
    consumeAccent: true,
    claimAllowed: mode === 'home' && !busy && !hasQuery,
  });
  const stage = useRef<HTMLDivElement>(null);
  const navigation = useRef<HTMLDivElement>(null);
  const presentedMode = useRef<IslandMode>('home');
  // Logical state prepares content/accessibility first. Only this playback
  // boundary changes the CSS targets, after PrimaryIsland finishes layout.
  const play = useCallback((view: IslandMode) => {
    presentedMode.current = view;
    navigation.current?.setAttribute('data-island-view', view);
    stage.current?.setAttribute('data-island-view', view);
  }, []);
  const bindNavigation = useCallback((node: HTMLDivElement | null) => {
    navigation.current = node;
    // The mobile Sheet can remount independently of an island transition.
    node?.setAttribute('data-island-view', presentedMode.current);
  }, []);
  const composing = useRef(false);
  const pendingMode = useRef<{
    mode: IslandMode;
    page?: SettingsPage;
    focus?: AiSettingsFocusRequest['section'];
  } | null>(null);
  const requestMode = useCallback(
    (
      next: IslandMode,
      destination?: SettingsPage,
      focus?: AiSettingsFocusRequest['section'],
    ) => {
      if (composing.current) {
        pendingMode.current = {
          mode: next,
          ...(focus ? { focus } : {}),
          ...(destination ? { page: destination } : {}),
        };
        return;
      }
      pendingMode.current = null;
      if (
        next !== modeRef.current &&
        modeRef.current === 'ai' &&
        ai.current?.prepareLeave() === false
      )
        return;
      if (destination) setPage(destination);
      if (focus)
        setAiSettingsFocus((request) => ({
          section: focus,
          revision: (request?.revision ?? 0) + 1,
        }));
      if (next === modeRef.current) return;
      if (next === 'ai') {
        setAiVisited(true);
        ai.current?.prepareEnter();
      }
      if (modeRef.current === 'home' && !searchSelection.current) {
        const input = document.querySelector<HTMLInputElement>('input[name=q]');
        if (input)
          searchSelection.current = {
            start: input.selectionStart,
            end: input.selectionEnd,
            direction: input.selectionDirection,
          };
      }
      if (next !== 'home') {
        if (document.documentElement.dataset.navigationExpanded === 'true')
          captureExpandMotion.current?.();
        setNavigationExpanded(false);
      }
      // Move focus out before React hides the old layer. The canvas stays
      // mounted even when the destination (lazy Pel or settings) isn't ready.
      if (
        document.activeElement?.closest(
          '.primary-home, .primary-settings, .primary-ai, .navigation-home, .navigation-settings',
        )
      )
        document
          .getElementById('search-canvas')
          ?.focus({ preventScroll: true });
      if (next === 'settings') setSettingsDisplayed(true);
      modeRef.current = next;
      setBusy(true);
      setMode(next);
    },
    [],
  );
  const toggleSettings = useCallback(() => {
    requestMode(
      (pendingMode.current?.mode ?? modeRef.current) === 'settings'
        ? 'home'
        : 'settings',
    );
  }, [requestMode]);
  const openOnboarding = useCallback(() => {
    setReplayOnboarding(true);
    requestMode('home');
  }, [requestMode]);
  const finishOnboarding = useCallback(() => {
    setReplayOnboarding(false);
    if (firstRun) updatePreferences({ onboardingCompleted: true });
  }, [firstRun]);
  const closeAi = useCallback(() => requestMode('home'), [requestMode]);
  const openAiSettings = useCallback(
    () => requestMode('settings', 'ai'),
    [requestMode],
  );
  const openAiHabits = useCallback(
    () => requestMode('settings', 'ai', 'habits'),
    [requestMode],
  );
  const openAiHistorySettings = useCallback(
    () => requestMode('settings', 'ai', 'history'),
    [requestMode],
  );
  const settled = useCallback((view: IslandMode) => {
    if (modeRef.current !== view) return;
    setBusy(false);
    // The settings layer may still be fading out after the target mode changes.
    if (view !== 'settings') setSettingsDisplayed(false);
  }, []);
  const measureSettledFlip = useCallback(() => {
    const settledIsland = document.querySelector<HTMLElement>(
      '.primary-island[data-settings-settled]',
    );
    const homeMain = document.querySelector<HTMLElement>(
      ".primary-island[data-expanded='false']:not([data-morphing='true'])",
    )
      ? document.getElementById('search-canvas')
      : null;
    recordFlipPositions([
      document.querySelector<HTMLElement>("[data-slot='sidebar-container']"),
      settledIsland ?? homeMain,
    ]);
  }, []);
  useLayoutEffect(() => {
    if (busy) return;
    queueLayoutRead(measureSettledFlip);
    return () => cancelLayoutRead(measureSettledFlip);
  }, [mode, busy, measureSettledFlip]);
  useLayoutEffect(() => {
    if (mode === 'home' && searchSelection.current) {
      const saved = searchSelection.current;
      searchSelection.current = null;
      const input = document.querySelector<HTMLInputElement>('input[name=q]');
      if (!onboardingOpen) input?.focus({ preventScroll: true });
      input?.setSelectionRange(
        saved.start,
        saved.end,
        saved.direction ?? undefined,
      );
    }
  }, [mode, onboardingOpen]);
  if (aiLoadError) throw aiLoadError;
  const aiLoading = (
    <p role="status" className="p-8 type-meta text-muted-foreground">
      {t('ai.loading')}
    </p>
  );
  return (
    <HomeCanvas
      background={preferences.background}
      settings={background}
      resolvedColor={resolvedSolidColor(
        background,
        themePalette,
        resolvedTheme,
      )}
      wallpaperUrl={wallpaper.url}
      scene={backgroundScene}
      wallpaperClassName="fixed"
      wallpaperTestId="canvas-background"
      className={cn('start-page relative isolate min-h-svh', className)}
      data-settings={settings}
    >
      {background.mode === 'wallpaper' && wallpaper.error && (
        <div className="background-load-notice" role="status">
          <span>{wallpaper.error}</span>
          <Button variant="ghost" size="sm" onClick={wallpaper.retry}>
            {t('wallpaper.retry')}
          </Button>
        </div>
      )}
      <ResourceLayout
        navigationRef={bindNavigation}
        side={navigationSide}
        expanded={navigationExpanded}
        captureExpandMotion={captureExpandMotion}
        onToggleExpanded={() => {
          captureExpandMotion.current?.();
          setNavigationExpanded((expanded) => !expanded);
        }}
        settings={settings}
        aiActive={mode === 'ai'}
        busy={busy}
        settingsPage={page}
        onSettingsPage={setPage}
        onManageSites={() => requestMode('settings', 'sites')}
        footer={
          <NavigationModeSwitch
            mode={mode}
            mirrored={mirrored}
            navigationSide={navigationSide}
            onModeChange={requestMode}
          />
        }
      >
        <main
          id="search-canvas"
          data-type-to-search={
            mode !== 'home' || busy || onboardingOpen ? undefined : ''
          }
          className="relative min-h-svh min-w-0 flex-1"
          tabIndex={-1}
        >
          {!settings && <PreferenceSaveNotice className="home-save-notice" />}
          <div
            aria-hidden={!showFloatingNavigation || undefined}
            inert={!showFloatingNavigation}
            className={cn(
              'mobile-navigation-launcher absolute z-30 md:hidden',
              navigationSide === 'right' ? 'right-4' : 'left-4',
              !showFloatingNavigation && 'invisible',
            )}
          >
            <SidebarTrigger
              aria-label={t('nav.open')}
              className="size-11 rounded-xl border border-sidebar-border bg-sidebar text-sidebar-foreground shadow-(--island-shadow) hover:bg-sidebar-accent"
            >
              <OripelLogo className="size-5" />
            </SidebarTrigger>
          </div>
          <div
            ref={stage}
            data-search-background
            className="search-stage space-y-6"
            onCompositionStartCapture={() => {
              composing.current = true;
            }}
            onCompositionEndCapture={() => {
              composing.current = false;
              const next = pendingMode.current;
              if (next !== null)
                queueMicrotask(() => {
                  if (pendingMode.current === next)
                    requestMode(next.mode, next.page, next.focus);
                });
            }}
          >
            {/* The greeting line is always present: closing the greeting
                  keeps the search island at its current layout baseline. A
                  zero-width space keeps the one-line box without any glyph. */}
            <HomeGreeting
              scene={backgroundScene}
              data-search-background
              data-hidden={hasQuery}
              data-greeting-off={greeting.enabled ? undefined : ''}
              aria-hidden={hasQuery || mode !== 'home' || !greeting.enabled}
            >
              {greeting.enabled ? greeting.text : ZERO_WIDTH_SPACE}
            </HomeGreeting>
            <PrimaryIsland
              mode={mode}
              navigationSide={navigationSide}
              busy={busy}
              onSettled={settled}
              onPlay={play}
              ai={
                aiVisited && (
                  <Suspense fallback={mode === 'ai' ? aiLoading : null}>
                    {waitingForAiService ? (
                      mode === 'ai' && aiLoading
                    ) : (
                      <AiAssistant
                        ref={ai}
                        service={aiService}
                        history={history}
                        active={mode === 'ai' && !busy}
                        showNavigationTrigger={aiSize === 'max'}
                        onRequestClose={closeAi}
                        configuration={aiConfiguration}
                        onRequestSettings={openAiSettings}
                        onRequestHabits={openAiHabits}
                        onRequestHistorySettings={openAiHistorySettings}
                        revealTheme={revealTheme}
                      />
                    )}
                  </Suspense>
                )
              }
              home={
                <div>
                  <SearchBox
                    active={mode === 'home' && !busy && !onboardingOpen}
                    {...(openSearchTab ? { openSearchTab } : {})}
                    engineId={preferences.engine}
                    onlineSuggestions={preferences.onlineSuggestions}
                    suggestionTransport={suggestionTransport}
                    enabledEngineIds={preferences.enabledEngineIds}
                    onQueryChange={(query) =>
                      setHasQuery(Boolean(query.trim()))
                    }
                    onEngineChange={(engine) =>
                      updatePreferences((current) =>
                        current.enabledEngineIds.includes(engine)
                          ? { engine }
                          : {},
                      )
                    }
                  />
                </div>
              }
              settings={
                <div className="settings-with-notice">
                  <SettingsContent
                    page={page}
                    aiService={aiService}
                    waitingForAiService={waitingForAiService}
                    aiHistory={history}
                    aiUsage={aiUsage}
                    aiConfiguration={aiConfiguration}
                    aiSettingsFocus={aiSettingsFocus}
                    active={settings && !busy}
                    visible={settings}
                    displayed={settingsDisplayed}
                    preferences={preferences}
                    mirrored={mirrored}
                    wallpaperUrl={wallpaper.url}
                    backgroundScene={backgroundScene}
                    onBackgroundChange={updateBackground}
                    onThemeChange={changeTheme}
                    onThemePaletteChange={changePalette}
                    onLayoutChange={updateLayout}
                    onGreetingChange={updateGreeting}
                    onReplayOnboarding={openOnboarding}
                    onReturn={toggleSettings}
                  />
                  {settings && <PreferenceSaveNotice />}
                </div>
              }
            />
          </div>
        </main>
        {onboardingOpen && (
          <Onboarding
            mode={preferences.themeMode}
            resolvedTheme={resolvedTheme}
            palette={themePalette}
            radius={cardRadius}
            onThemeChange={changeTheme}
            onPaletteChange={changePalette}
            onFinish={finishOnboarding}
          />
        )}
      </ResourceLayout>
    </HomeCanvas>
  );
}

function updateBackground(patch: BackgroundUpdate) {
  updatePreferences((current) => {
    const previous = backgroundSettings(current);
    const next = {
      ...previous,
      ...(typeof patch === 'function' ? patch(previous) : patch),
    };
    return { background: legacyBackground(next), backgroundSettings: next };
  });
}

function updateLayout(patch: Partial<LayoutPreferences>) {
  updatePreferences((current) => ({
    layout: { ...parseLayoutPreferences(current.layout), ...patch },
  }));
}

function updateGreeting(greetingSettings: GreetingSettings) {
  updatePreferences({ greetingSettings });
}
