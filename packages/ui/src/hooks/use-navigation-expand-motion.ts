import { useLayoutEffect, useRef, type RefObject } from 'react';
import type { NavigationSide } from '@oripel/core/preferences';
import { useReducedMotion } from '../lib/category-motion';
import { motionTiming } from '../lib/motion';

const boardScroll = '[data-board-scroll]';
const narrowLayer = '[data-narrow-layer]';
const titleSelector = '[data-nav-title]';
const pillSelector = '[data-category-indicator]';
const columnSelector = '[data-navigation-column]';
const listSelector = '[data-board-sites]';
const narrowList = '[data-state="active"].nav-scroll';
const strip = '.category-tabs';
const blur = 'blur(2px)';
const focused = { opacity: 1, filter: 'blur(0px)' };

type Point = Pick<DOMRect, 'left' | 'top'>;

function pose(node: HTMLElement) {
  const { opacity, filter, transform } = getComputedStyle(node);
  return {
    opacity: Number(opacity),
    filter,
    y: transform === 'none' ? 0 : new DOMMatrixReadOnly(transform).m42,
    scrollTop: node.scrollTop,
  };
}

function readPill(home: HTMLElement) {
  const node = home.querySelector<HTMLElement>(
    `${pillSelector}, [data-category-indicator-exit]`,
  );
  if (!node) return;
  const rect = node.getBoundingClientRect();
  if (rect.width && rect.height) return { rect, opacity: pose(node).opacity };
}

function capture(home: HTMLElement, expanded: boolean) {
  const board = home.querySelector<HTMLElement>(boardScroll);
  const narrow = home.querySelector<HTMLElement>(
    `${narrowLayer}, [data-narrow-exit]`,
  );
  const active = narrow?.querySelector<HTMLElement>(narrowList);
  const firstTitle = (expanded ? board : narrow)?.querySelector(titleSelector);
  return {
    firstTitle: firstTitle?.getBoundingClientRect(),
    books: Array.from(
      home.querySelectorAll('.navigation-bookmark-grid > li'),
      (item) => ({
        item,
        rect: item.getBoundingClientRect(),
      }),
    ),
    narrow: active ? pose(active) : undefined,
    activeScrollTop: expanded
      ? board?.querySelector('[data-board-selected="true"]')?.scrollTop
      : active?.scrollTop,
    pill: readPill(home),
    board: board && {
      scrollLeft: board.scrollLeft,
      lists: new Map(
        Array.from(
          board.querySelectorAll<HTMLElement>(listSelector),
          (node) => [node.dataset.boardSites!, pose(node)],
        ),
      ),
    },
    outgoing: (expanded ? board?.parentElement : narrow)?.cloneNode(true) as
      HTMLElement | undefined,
  };
}

export function navigationWidthTransition(root: HTMLElement) {
  return root
    .getAnimations()
    .find(
      (animation) =>
        animation instanceof CSSTransition &&
        animation.transitionProperty === '--navigation-width',
    );
}

export function useNavigationExpandMotion(
  homeRef: RefObject<HTMLDivElement | null>,
  overlayRef: RefObject<HTMLDivElement | null>,
  captureRef: RefObject<(() => void) | null> | undefined,
  expanded: boolean,
  selectedFirst: boolean,
  side: NavigationSide,
) {
  const reduce = useReducedMotion();
  const snapshot = useRef<ReturnType<typeof capture> | null>(null);
  const stripOffset = useRef(0);

  useLayoutEffect(() => {
    if (!captureRef) return;
    captureRef.current = () => {
      const home = homeRef.current;
      if (!home || reduce || !matchMedia('(min-width: 768px)').matches) return;
      if (!expanded)
        stripOffset.current = home.querySelector(strip)?.scrollLeft ?? 0;
      snapshot.current = capture(home, expanded);
    };
    return () => {
      captureRef.current = null;
    };
  }, [captureRef, expanded, homeRef, reduce]);

  useLayoutEffect(() => {
    const home = homeRef.current;
    const overlay = overlayRef.current;
    const before = snapshot.current;
    snapshot.current = null;
    if (!home || !overlay || !before || reduce) return;

    const animations = new Set<Animation>();
    const structure = motionTiming(home, 'island');
    const content = motionTiming(home, 'content-half');
    const play = (node: Element, frames: Keyframe[], timing = content) => {
      const animation = node.animate(frames, { fill: 'backwards', ...timing });
      animations.add(animation);
      return animation;
    };
    const removeAfter = (node: Element, effects: Animation[]) => {
      void Promise.allSettled(
        effects.map((animation) => animation.finished),
      ).then(() => {
        node.remove();
        for (const animation of effects) {
          animation.cancel();
          animations.delete(animation);
        }
      });
    };

    const board = home.querySelector<HTMLElement>(boardScroll);
    const narrow = home.querySelector<HTMLElement>(narrowLayer);
    if (board && before.board) board.scrollLeft = before.board.scrollLeft;
    narrow
      ?.querySelector(strip)
      ?.scrollTo({ left: stripOffset.current, behavior: 'instant' });
    const active = home.querySelector<HTMLElement>(
      expanded
        ? '[data-board-selected="true"]'
        : `${narrowLayer} ${narrowList}`,
    );
    if (active && before.activeScrollTop !== undefined)
      active.scrollTop = before.activeScrollTop;

    const keepFirst =
      selectedFirst && !stripOffset.current && !before.board?.scrollLeft;
    if (keepFirst && before.firstTitle) {
      // First column stays at the same inset as the shell grows from either edge.
      // On the right, the whole board travels with the shell edge, preserving column spacing.
      const target = expanded ? board : narrow;
      const title = target?.querySelector(titleSelector);
      if (target && title) {
        const last = title.getBoundingClientRect();
        const { left, top }: Point = before.firstTitle;
        play(
          target,
          [
            {
              transform: `translate(${left - last.left}px, ${top - last.top}px)`,
            },
            { transform: 'none' },
          ],
          structure,
        );
      }
    }

    for (const { item, rect } of before.books)
      if (home.contains(item)) {
        const last = item.getBoundingClientRect();
        const x = rect.left - last.left;
        const y = rect.top - last.top;
        if (Math.abs(x) > 0.5 || Math.abs(y) > 0.5)
          play(
            item,
            [{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }],
            structure,
          );
      }

    if (expanded) {
      if (before.outgoing && !keepFirst && before.narrow?.opacity) {
        const exit = before.outgoing;
        exit.removeAttribute('data-narrow-layer');
        exit.dataset.narrowExit = '';
        const tabs = exit.querySelector<HTMLElement>(strip);
        const title = tabs?.querySelector('[role="tab"][aria-selected="true"]');
        // Keep the selected label over its own list as the narrow view leaves.
        for (const tab of tabs?.querySelectorAll<HTMLElement>('[role="tab"]') ??
          [])
          if (tab !== title) tab.style.visibility = 'hidden';
        tabs?.querySelector(pillSelector)?.remove();
        for (const node of exit.querySelectorAll('[id]'))
          node.removeAttribute('id');
        overlay.append(exit);
        if (tabs) tabs.scrollLeft = stripOffset.current;
        const list = exit.querySelector<HTMLElement>(narrowList)!;
        list.scrollTop = before.narrow.scrollTop;
        const frames = [
          { opacity: before.narrow.opacity, filter: before.narrow.filter },
          { opacity: 0, filter: blur },
        ];
        const exitTiming: KeyframeAnimationOptions = {
          ...content,
          duration: 160,
          fill: 'both',
        };
        const effects = [play(list, frames, exitTiming)];
        if (title) effects.push(play(title, frames, exitTiming));
        removeAfter(exit, effects);
      }

      const columns = Array.from(board?.querySelectorAll(columnSelector) ?? []);
      columns.slice(keepFirst ? 1 : 0).forEach((column, index) => {
        const list = column.querySelector<HTMLElement>(listSelector)!;
        const prior = before.board?.lists.get(list.dataset.boardSites!);
        if (prior) list.scrollTop = prior.scrollTop;
        const start = {
          opacity: prior?.opacity ?? 0,
          filter: prior?.filter ?? blur,
        };
        const timing = {
          ...content,
          delay: prior?.opacity ? 0 : Math.min(375, 180 + index * 35),
        };
        play(column.querySelector('h2')!, [start, focused], timing);
        play(
          list,
          [
            { ...start, transform: `translateY(${prior?.y ?? 6}px)` },
            { ...focused, transform: 'none' },
          ],
          timing,
        );
      });

      if (before.pill?.opacity) {
        const { rect, opacity } = before.pill;
        const scope = overlay.getBoundingClientRect();
        const pill = document.createElement('span');
        pill.className = 'absolute rounded-lg bg-sidebar-accent';
        pill.dataset.categoryIndicatorExit = '';
        Object.assign(pill.style, {
          [side]: `${side === 'left' ? rect.left - scope.left : scope.right - rect.right}px`,
          top: `${rect.top - scope.top}px`,
          width: `${rect.width}px`,
          height: `${rect.height}px`,
        });
        overlay.prepend(pill);
        removeAfter(pill, [
          play(pill, [{ opacity }, { opacity: 0 }], {
            ...content,
            duration: 180,
            fill: 'both',
          }),
        ]);
      }
    } else {
      const exit = before.outgoing;
      if (exit && before.board) {
        exit.removeAttribute('data-board-layer');
        exit.dataset.boardExit = '';
        overlay.prepend(exit);
        exit.querySelector<HTMLElement>(boardScroll)!.scrollLeft =
          before.board.scrollLeft;
        const columns = Array.from(exit.querySelectorAll(columnSelector));
        if (keepFirst) {
          exit.dataset.followSidebar = '';
          columns[0]?.replaceChildren();
        }
        const effects = columns.slice(keepFirst ? 1 : 0).flatMap((column) => {
          const list = column.querySelector<HTMLElement>(listSelector)!;
          const prior = before.board?.lists.get(list.dataset.boardSites!);
          if (!prior) return [];
          list.scrollTop = prior.scrollTop;
          const start = { opacity: prior.opacity, filter: prior.filter };
          const end = { opacity: 0, filter: blur };
          const timing: KeyframeAnimationOptions = {
            ...content,
            duration: 180,
            fill: 'both',
          };
          return [
            play(column.querySelector('h2')!, [start, end], timing),
            play(
              list,
              [
                { ...start, transform: `translateY(${prior.y}px)` },
                { ...end, transform: 'translateY(6px)' },
              ],
              timing,
            ),
          ];
        });
        removeAfter(exit, effects);
      }

      const enterNarrow = { ...content, delay: 320, duration: 220 };
      const labels = Array.from(narrow?.querySelectorAll(titleSelector) ?? []);
      for (const label of labels.slice(keepFirst ? 1 : 0))
        play(label, [{ opacity: 0 }, { opacity: 1 }], enterNarrow);
      if (active && !keepFirst)
        play(
          active,
          [
            {
              opacity: before.narrow?.opacity ?? 0,
              filter: before.narrow?.filter ?? blur,
            },
            focused,
          ],
          before.narrow?.opacity ? { ...enterNarrow, delay: 0 } : enterNarrow,
        );
      const pill = narrow?.querySelector(pillSelector);
      if (pill)
        play(pill, [{ opacity: before.pill?.opacity ?? 0 }, { opacity: 1 }], {
          ...content,
          delay: 360,
          duration: 180,
        });
    }

    // The parent commits the CSS width in this render. Match its native start time.
    let disposed = false;
    queueMicrotask(() => {
      if (disposed) return;
      const width = navigationWidthTransition(document.documentElement);
      if (!width) return;
      void Promise.all([
        width.ready,
        ...Array.from(animations, (animation) => animation.ready),
      ])
        .then(() => {
          if (disposed || width.startTime === null) return;
          for (const animation of animations)
            if (
              animation.playState === 'running' &&
              animation.playbackRate === width.playbackRate
            )
              animation.startTime = width.startTime;
        })
        .catch(() => {
          // Reversal or resize can cancel the old group.
        });
    });
    const clear = () => {
      disposed = true;
      for (const animation of animations) animation.cancel();
      animations.clear();
      overlay.replaceChildren();
    };
    window.addEventListener('resize', clear);
    return () => {
      window.removeEventListener('resize', clear);
      clear();
    };
  }, [expanded, homeRef, overlayRef, reduce, selectedFirst, side]);
}
