import { useCallback, useEffect, useRef } from 'react';
import { flushSync } from 'react-dom';

const THEME_REVEAL_DURATION = 400;
const THEME_REVEAL_EASING = 'ease-in-out';
const CIRCLE_X = '--theme-circle-x';
const CIRCLE_Y = '--theme-circle-y';

interface ThemeViewTransition {
  ready: Promise<void>;
  finished: Promise<void>;
  updateCallbackDone: Promise<void>;
  skipTransition: () => void;
}

type ThemeViewTransitionDocument = Document & {
  startViewTransition?: (
    callback: () => void | Promise<void>,
  ) => ThemeViewTransition;
};

interface RevealRequest {
  origin: HTMLElement | null;
  apply: () => void;
}

interface ActiveReveal {
  transition: ThemeViewTransition;
  token: number;
  animation: Animation | null;
  cleanup: () => void;
}

function clearCircleState(token: number, currentToken: () => number) {
  if (token !== currentToken()) return;
  const root = document.documentElement;
  root.removeAttribute('data-theme-reveal');
  root.style.removeProperty(CIRCLE_X);
  root.style.removeProperty(CIRCLE_Y);
}

function getCircle(origin: HTMLElement | null) {
  const rect = origin?.getBoundingClientRect();
  const hasOrigin = rect !== undefined && rect.width > 0 && rect.height > 0;
  const x = hasOrigin ? rect.left + rect.width / 2 : window.innerWidth / 2;
  const y = hasOrigin ? rect.top + rect.height / 2 : window.innerHeight / 2;
  return {
    x,
    y,
    radius:
      Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y),
      ) + 1,
  };
}

/**
 * Runs one user-requested theme change inside a scoped View Transition.
 * Theme state itself stays owned by useTheme/preferences; this hook only
 * coordinates the old/new document snapshots and cleans up the reveal state.
 */
export function useThemeReveal() {
  const active = useRef<ActiveReveal | null>(null);
  const pending = useRef<RevealRequest | null>(null);
  const generation = useRef(0);
  const mounted = useRef(true);
  const startRef = useRef<(request: RevealRequest) => void>(() => {});

  const clear = useCallback((token: number) => {
    clearCircleState(token, () => generation.current);
  }, []);

  const finish = useCallback(
    (item: ActiveReveal) => {
      if (active.current !== item) return;
      active.current = null;
      item.animation?.cancel();
      clear(item.token);
      if (!mounted.current) {
        pending.current = null;
        return;
      }
      const next = pending.current;
      pending.current = null;
      if (next) startRef.current(next);
    },
    [clear],
  );

  const start = useCallback(
    (request: RevealRequest) => {
      const viewTransitionDocument = document as ThemeViewTransitionDocument;
      const transition = viewTransitionDocument.startViewTransition;
      if (!transition) {
        request.apply();
        return;
      }

      const token = ++generation.current;
      const root = document.documentElement;
      const circle = getCircle(request.origin);
      root.removeAttribute('data-theme-transition');
      root.setAttribute('data-theme-reveal', '');
      root.style.setProperty(CIRCLE_X, `${circle.x}px`);
      root.style.setProperty(CIRCLE_Y, `${circle.y}px`);

      let applied = false;
      let transitionInstance: ThemeViewTransition;
      try {
        transitionInstance = transition.call(viewTransitionDocument, () => {
          if (token !== generation.current) {
            applied = true;
            return;
          }
          flushSync(() => {
            request.apply();
            applied = true;
          });
        });
      } catch {
        clear(token);
        if (!applied) request.apply();
        return;
      }

      const item: ActiveReveal = {
        transition: transitionInstance,
        token,
        animation: null,
        cleanup: () => clear(token),
      };
      active.current = item;

      transitionInstance.ready
        .then(() => {
          if (active.current !== item) return;
          try {
            item.animation = document.documentElement.animate(
              [
                { clipPath: `circle(0px at ${circle.x}px ${circle.y}px)` },
                {
                  clipPath: `circle(${circle.radius}px at ${circle.x}px ${circle.y}px)`,
                },
              ],
              {
                duration: THEME_REVEAL_DURATION,
                easing: THEME_REVEAL_EASING,
                fill: 'both',
                pseudoElement: '::view-transition-new(root)',
              },
            );
          } catch {
            transitionInstance.skipTransition();
          }
        })
        .catch(() => {});
      transitionInstance.updateCallbackDone.catch(() => {});
      transitionInstance.finished.then(
        () => finish(item),
        () => finish(item),
      );
    },
    [clear, finish],
  );
  startRef.current = start;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      pending.current = null;
      const item = active.current;
      active.current = null;
      if (item) {
        item.animation?.cancel();
        try {
          item.transition.skipTransition();
        } catch {
          // The transition may already have completed or failed.
        }
        item.cleanup();
      } else {
        clear(generation.current);
      }
    };
  }, [clear]);

  return useCallback(
    (
      origin: HTMLElement | null,
      apply: () => void,
      options?: { skipAnimation?: boolean },
    ) => {
      if (
        options?.skipAnimation ||
        matchMedia('(prefers-reduced-motion: reduce)').matches ||
        typeof (document as ThemeViewTransitionDocument).startViewTransition !==
          'function'
      ) {
        ++generation.current;
        pending.current = null;
        const item = active.current;
        active.current = null;
        if (item) {
          item.animation?.cancel();
          try {
            item.transition.skipTransition();
          } catch {
            // The transition may already have completed or failed.
          }
          item.cleanup();
        }
        apply();
        return;
      }

      if (active.current) {
        ++generation.current;
        pending.current = { origin, apply };
        try {
          active.current.transition.skipTransition();
        } catch {
          const item = active.current;
          active.current = null;
          item.animation?.cancel();
          item.cleanup();
          pending.current = null;
          apply();
        }
        return;
      }

      start({ origin, apply });
    },
    [start],
  );
}
