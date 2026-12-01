import {
  type GreetingSettings,
  type GreetingState,
  isoDateString,
  parseGreetingState,
  resolveGreeting,
} from '@oripel/core/greeting';
import type { AppLanguage } from '@oripel/core/i18n';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from './use-i18n';

const DAILY_KEY = 'oripel:greeting:daily';
const SESSION_KEY = 'oripel:greeting:page';

export interface UseDailyGreetingOptions {
  settings: GreetingSettings | undefined;
  /**
   * The real home page opts in to the once-per-day accent quota; the settings
   * preview always passes false and never reads this page's session resume.
   */
  consumeAccent: boolean;
  /**
   * Whether the greeting is actually displayed right now (home view, idle
   * search, no query). Every claim entry re-checks this inside the lock.
   */
  claimAllowed: boolean;
  now?: () => Date;
}

export interface DailyGreetingResult {
  text: string;
  enabled: boolean;
}

declare global {
  interface Window {
    __fff_greeting_now?: Date;
  }
}

function getNow(optionsNow?: () => Date): Date {
  if (
    typeof window !== 'undefined' &&
    window.__fff_greeting_now instanceof Date
  )
    return new Date(window.__fff_greeting_now);
  if (optionsNow) return optionsNow();
  return new Date();
}

// ---------------------------------------------------------------------------
// Runtime state (shared across tabs) and the per-page session resume. Both are
// separate from preferences on purpose: editing, preview rendering and other
// consumers read the same preference channels without touching greeting run
// state, exactly like the existing protection channels keep historical data
// untouched.
// ---------------------------------------------------------------------------

function readState(): GreetingState | null {
  try {
    const raw = localStorage.getItem(DAILY_KEY);
    if (!raw) return null;
    return parseGreetingState(JSON.parse(raw));
  } catch {
    return null;
  }
}

/** Returns false when the shared runtime state could not be persisted. */
function writeState(state: GreetingState): boolean {
  try {
    localStorage.setItem(DAILY_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

interface PageSession {
  date: string;
  key: string;
  text: string;
}

function readSession(date: string): PageSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object' || Array.isArray(value))
      return null;
    const record = value as Record<string, unknown>;
    if (
      record.date !== date ||
      typeof record.key !== 'string' ||
      typeof record.text !== 'string' ||
      record.text.length === 0 ||
      record.text.length > 500
    )
      return null;
    return value as unknown as PageSession;
  } catch {
    return null;
  }
}

function writeSession(session: PageSession): boolean {
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    return true;
  } catch {
    return false;
  }
}

function clearSession(date: string) {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return;
    const value: unknown = JSON.parse(raw);
    if (
      value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      (value as Record<string, unknown>).date === date
    )
      sessionStorage.removeItem(SESSION_KEY);
  } catch {
    try {
      sessionStorage.removeItem(SESSION_KEY);
    } catch {
      // ignore
    }
  }
}

/**
 * Which settings actually shape the rendered text. A page keeps its own
 * displayed text only while these stay unchanged: once the user (or another
 * tab) edits mode, custom text, nickname or accent toggles, the page
 * recomputes from the current settings instead of replaying stale text.
 */
function displayFingerprint(
  settings: GreetingSettings,
  language: AppLanguage,
): string {
  return JSON.stringify([
    language,
    settings.enabled,
    settings.mode,
    settings.customText,
    settings.nickname,
    // Retain the legacy session fingerprint slot so an upgraded page can
    // resume its same-day accent. This field has no presentation effect.
    settings.showDate,
    settings.timeOfDayEnabled,
    settings.birthday,
    settings.newYearEnabled,
  ]);
}

let warnedRuntimeFailure = false;
function warnRuntimeWriteFailure() {
  if (warnedRuntimeFailure) return;
  warnedRuntimeFailure = true;
  // Conservative degradation notice: the daily/accent runtime state cannot be
  // persisted, so this page only shows the plain daily text and never marks
  // the accent quota as a consumed success it cannot back up.
  console.warn(
    '欢迎语运行状态保存失败，本次仅显示日常文案，且不会记录点缀额度。',
  );
}

export function useDailyGreeting(
  options: UseDailyGreetingOptions,
): DailyGreetingResult {
  const { language } = useI18n();
  const { consumeAccent } = options;
  const optionsNow = options.now;
  const settings = useMemo<GreetingSettings>(
    () =>
      options.settings ?? {
        enabled: true,
        mode: 'daily',
        customText: '欢迎回来。',
        showDate: false,
        nickname: '',
        timeOfDayEnabled: true,
        birthday: null,
        newYearEnabled: false,
      },
    [options.settings],
  );
  const fingerprint = useMemo(
    () => displayFingerprint(settings, language),
    [settings, language],
  );
  // One local date per page instance: cross-day text switches only happen on
  // a new page or a refresh, never by timer inside a long-lived page.
  const [now] = useState(() => getNow(optionsNow));
  const pageStateRef = useRef<GreetingState | null>(null);
  const claimedRef = useRef(false);
  const claimPhaseRef = useRef<'idle' | 'pending' | 'done'>('idle');
  // StrictMode remounts the same logical page, so unmount must not cancel a
  // queued lock. The sentinel only stops a granted callback from touching a
  // page that is really gone.
  const unmountedRef = useRef(false);
  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
    };
  }, []);

  const [result, setResult] = useState<DailyGreetingResult>(() => {
    const today = isoDateString(now);
    if (consumeAccent) {
      const session = readSession(today);
      if (session && session.key === fingerprint) {
        return {
          text: session.text,
          enabled: settings.enabled,
        };
      }
    }
    const { greeting, state } = resolveGreeting(settings, now, {
      existingState: readState(),
      language,
    });
    pageStateRef.current = state;
    return {
      text: greeting.text,
      enabled: settings.enabled,
    };
  });

  const showText = useCallback(
    (text: string) => {
      // Bail out when nothing visibly changed so repeated syncs stay cheap.
      setResult((previous) => {
        if (previous.text === text && previous.enabled === settings.enabled)
          return previous;
        return {
          text,
          enabled: settings.enabled,
        };
      });
    },
    [settings],
  );

  /**
   * Rendering never writes shared state. A stale page uses its own state
   * after another tab advances the day. All shared writes, including the
   * ordinary daily sentence, belong to the claim lock below.
   */
  const renderResolved = useCallback(
    (consume: boolean) => {
      const stored = readState();
      const today = isoDateString(now);
      const { greeting, state, consumedAccent } = resolveGreeting(
        settings,
        now,
        {
          consumeAccent: consume,
          existingState:
            stored && stored.date <= today ? stored : pageStateRef.current,
          language,
        },
      );
      pageStateRef.current = state;
      showText(greeting.text);
      return { greeting, state, consumedAccent };
    },
    [settings, now, showText, language],
  );

  /** Settings/date/cross-tab entry: no quota consumption happens here. */
  const sync = useCallback(() => {
    const today = isoDateString(now);
    if (consumeAccent) {
      const session = readSession(today);
      if (session && session.key === fingerprint) {
        // Same settings: this page keeps the text it is currently showing.
        showText(session.text);
        return;
      }
      if (session) clearSession(today);
    }
    renderResolved(false);
  }, [consumeAccent, now, settings, fingerprint, showText, renderResolved]);

  // A granted lock callback must observe the newest settings and claim gate,
  // never the values captured while the request was still queued.
  const liveRef = useRef({
    settings,
    language,
    fingerprint,
    claimAllowed: options.claimAllowed,
    renderResolved,
    showText,
  });
  useEffect(() => {
    liveRef.current = {
      settings,
      language,
      fingerprint,
      claimAllowed: options.claimAllowed,
      renderResolved,
      showText,
    };
  });

  /**
   * The single accent claim channel. Every eligible entry goes through this
   * function; requests are always routed via navigator.locks and every
   * condition is rechecked inside the granted callback, so a queued lock
   * cannot be bypassed by a later visibility event while it waits.
   */
  const maybeClaim = useCallback(() => {
    if (!consumeAccent) return;
    if (claimPhaseRef.current !== 'idle') return;
    if (claimedRef.current) return;
    if (!settings.enabled || settings.mode !== 'daily') return;
    if (!options.claimAllowed) return;
    if (document.visibilityState !== 'visible') return;
    const today = isoDateString(now);
    claimPhaseRef.current = 'pending';
    const release = () => {
      if (claimPhaseRef.current === 'pending') claimPhaseRef.current = 'idle';
    };
    const run = () => {
      const live = liveRef.current;
      try {
        // Recheck every condition once the lock is actually granted. A page
        // that is really gone must not consume the shared quota either.
        if (unmountedRef.current) return;
        if (claimedRef.current) return;
        if (!live.settings.enabled || live.settings.mode !== 'daily') return;
        if (!live.claimAllowed) return;
        if (document.visibilityState !== 'visible') return;
        const stored = readState();
        if (
          (stored && stored.date > today) ||
          isoDateString(getNow(optionsNow)) !== today
        ) {
          live.renderResolved(false);
          return;
        }
        const session = readSession(today);
        if (session && session.key === live.fingerprint) {
          claimedRef.current = true;
          live.showText(session.text);
          return;
        }
        const { greeting, state, consumedAccent } = resolveGreeting(
          live.settings,
          now,
          {
            consumeAccent: true,
            existingState: stored,
            language: live.language,
          },
        );
        if (!consumedAccent) {
          // Nothing eligible right now: the quota must stay claimable for
          // later settings changes on this page. Only an already-used quota
          // stops further attempts.
          const usedToday = stored?.date === today && stored.accentShown;
          if (usedToday) claimedRef.current = true;
          if ((!stored || state.date > stored.date) && !writeState(state))
            warnRuntimeWriteFailure();
          live.renderResolved(false);
          return;
        }
        if (!writeState(state)) {
          // The consumed quota cannot be persisted. Never display the accent
          // in that case: other tabs could not know the quota was used.
          claimedRef.current = true;
          warnRuntimeWriteFailure();
          live.renderResolved(false);
          return;
        }
        claimedRef.current = true;
        pageStateRef.current = state;
        writeSession({
          date: today,
          key: live.fingerprint,
          text: greeting.text,
        });
        live.showText(greeting.text);
      } finally {
        release();
      }
    };
    if (typeof navigator.locks === 'undefined') {
      // No Web Locks support: claiming outside the coordination channel is
      // forbidden, so this page never consumes the accent quota.
      claimedRef.current = true;
      release();
      renderResolved(false);
      return;
    }
    navigator.locks
      .request(`oripel:greeting:accent:${today}`, run)
      .catch(() => {
        release();
      });
  }, [
    settings,
    now,
    optionsNow,
    options.claimAllowed,
    consumeAccent,
    renderResolved,
  ]);

  // Mount and follow-up entries (settings/claim-condition changes).
  useEffect(() => {
    sync();
    maybeClaim();
  }, [sync, maybeClaim]);

  // Cross-tab runtime updates and visibility entries share the same channel.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== DAILY_KEY) return;
      sync();
    };
    const onVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      sync();
      maybeClaim();
    };
    window.addEventListener('storage', onStorage);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('storage', onStorage);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [sync, maybeClaim]);

  return result;
}
