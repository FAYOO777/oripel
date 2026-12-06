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
const focused = { opacity: 1 };
export const boardWindowSync = 'oripel-board-window-sync';

type Point = Pick<DOMRect, 'left' | 'top'>;

function pose(node: HTMLElement) {
  const { opacity, transform } = getComputedStyle(node);
  return {
    opacity: Number(opacity),
    y: transform === 'none' ? 0 : new DOMMatrixReadOnly(transform).m42,
    scrollTop: node.scrollTop,
  };
}

function activeBoard(home: HTMLElement) {
  return (
    home.querySelector<HTMLElement>('[data-board-layer][data-active="true"]') ??
    undefined
  );
}

function activeNarrow(home: HTMLElement) {
  return (
    home.querySelector<HTMLElement>(`${narrowLayer}[data-active="true"]`) ??
    undefined
  );
}

function readPill(home: HTMLElement, expanded: boolean) {
  const layer = expanded ? activeBoard(home) : activeNarrow(home);
  const node = layer?.querySelector<HTMLElement>(
    `${pillSelector}, [data-category-indicator-exit]`,
  );
  if (!node) return;
  const rect = node.getBoundingClientRect();
  if (rect.width && rect.height) return { rect, opacity: pose(node).opacity };
}

function readSelectedColor(
  home: HTMLElement,
  selected: string,
  expanded: boolean,
) {
  if (!selected) return;
  const layer = expanded ? activeBoard(home) : activeNarrow(home);
  const node =
    home.querySelector<HTMLElement>(
      `[data-flying-title="${CSS.escape(selected)}"]`,
    ) ??
    layer?.querySelector<HTMLElement>(
      `[data-nav-title="${CSS.escape(selected)}"]`,
    );
  if (!node) return;
  return getComputedStyle(node).color;
}

const bookmarkGrid = '.navigation-bookmark-grid';

function captureBookmarks(home: HTMLElement) {
  const grid = home.querySelector<HTMLElement>(bookmarkGrid);
  const first = grid?.firstElementChild;
  if (!grid || !first) return;
  const bounds = grid.getBoundingClientRect();
  const items = Array.from(grid.children).filter(
    (item): item is HTMLElement => item instanceof HTMLElement,
  );
  const exits = items.filter((item) => item.hasAttribute('data-bookmark-exit'));
  const live = items.filter((item) => !item.hasAttribute('data-bookmark-exit'));
  return {
    left: bounds.left,
    firstWidth: first.getBoundingClientRect().width,
    exits: live.slice(1).flatMap((item, index) => {
      const outgoing = pose(item).opacity
        ? item
        : exits.find((node) => node.dataset.bookmarkExit === String(index));
      if (!outgoing) return [];
      const visual = pose(outgoing);
      if (!visual.opacity) return [];
      const rect = outgoing.getBoundingClientRect();
      const copy = outgoing.cloneNode(true) as HTMLElement;
      copy.inert = true;
      copy.setAttribute('aria-hidden', 'true');
      copy.dataset.bookmarkExit = String(index);
      for (const child of copy.querySelectorAll('[id]'))
        child.removeAttribute('id');
      Object.assign(copy.style, {
        position: 'absolute',
        left: `${rect.left - bounds.left}px`,
        top: `${rect.top - bounds.top}px`,
        width: `${rect.width}px`,
      });
      return [{ copy, visual }];
    }),
  };
}

function capture(home: HTMLElement, expanded: boolean, selected: string) {
  const boardLayer = expanded ? activeBoard(home) : undefined;
  const narrow = expanded ? undefined : activeNarrow(home);
  const board = boardLayer?.querySelector<HTMLElement>(boardScroll);
  const active = narrow?.querySelector<HTMLElement>(narrowList);
  const firstTitle = (expanded ? board : narrow)?.querySelector(titleSelector);
  const source = expanded ? board : narrow?.querySelector(strip);
  const titles = new Map<string, DOMRect>();
  if (source) {
    const clip = source.getBoundingClientRect();
    const shell = home.getBoundingClientRect();
    for (const label of source.querySelectorAll<HTMLElement>(titleSelector)) {
      const rect = label.getBoundingClientRect();
      if (
        rect.right > Math.max(clip.left, shell.left) &&
        rect.left < Math.min(clip.right, shell.right)
      )
        titles.set(label.dataset.navTitle!, rect);
    }
  }
  // Reversal starts at the text currently on screen, including a label in flight.
  for (const label of home.querySelectorAll<HTMLElement>('[data-flying-title]'))
    titles.set(label.dataset.flyingTitle!, label.getBoundingClientRect());
  return {
    titles,
    firstTitle: firstTitle?.getBoundingClientRect(),
    books: captureBookmarks(home),
    narrow: active ? pose(active) : undefined,
    activeScrollTop: expanded
      ? board?.querySelector('[data-board-selected="true"]')?.scrollTop
      : active?.scrollTop,
    pill: readPill(home, expanded),
    selectedColor: readSelectedColor(home, selected, expanded),
    board: board && {
      scrollLeft: board.scrollLeft,
      lists: new Map(
        Array.from(
          board.querySelectorAll<HTMLElement>(listSelector),
          (node) => [node.dataset.boardSites!, pose(node)],
        ),
      ),
    },
    outgoing: (expanded ? boardLayer : narrow)?.cloneNode(true) as
      HTMLElement | undefined,
  };
}

export function navigationWidthTransition(sidebar: Element | null) {
  return sidebar
    ?.getAnimations()
    .find(
      (animation) =>
        animation instanceof CSSTransition &&
        animation.transitionProperty === 'width',
    );
}

export function useNavigationExpandMotion(
  homeRef: RefObject<HTMLDivElement | null>,
  overlayRef: RefObject<HTMLDivElement | null>,
  captureRef: RefObject<(() => void) | null> | undefined,
  expanded: boolean,
  selected: string,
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
        stripOffset.current =
          activeNarrow(home)?.querySelector(strip)?.scrollLeft ?? 0;
      snapshot.current = capture(home, expanded, selected);
    };
    return () => {
      captureRef.current = null;
    };
  }, [captureRef, expanded, homeRef, reduce, selected]);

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

    const boardLayer = activeBoard(home);
    const board = boardLayer?.querySelector<HTMLElement>(boardScroll);
    const narrow = activeNarrow(home);
    if (board && before.board) board.scrollLeft = before.board.scrollLeft;
    narrow
      ?.querySelector(strip)
      ?.scrollTo({ left: stripOffset.current, behavior: 'instant' });
    const active = expanded
      ? board?.querySelector<HTMLElement>('[data-board-selected="true"]')
      : narrow?.querySelector<HTMLElement>(narrowList);
    if (active && before.activeScrollTop !== undefined)
      active.scrollTop = before.activeScrollTop;
    if (board) {
      board.dispatchEvent(new Event(boardWindowSync));
      active?.dispatchEvent(new Event(boardWindowSync));
    }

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

    // Travel above both scroll masks. Coordinates are local to the moving shell
    // so right-hand navigation follows its left edge during the same width tween.
    const destination = expanded ? board : narrow;
    const listeners = new AbortController();
    if (destination) {
      const scope = overlay.getBoundingClientRect();
      const layer = destination.getBoundingClientRect();
      const scroller = expanded ? board : destination.querySelector(strip);
      const initialScroll = scroller?.scrollLeft;
      const flights: Animation[] = [];
      // If the user scrolls the strip itself, hand its labels back to live layout.
      scroller?.addEventListener(
        'scroll',
        () => {
          if (scroller.scrollLeft !== initialScroll)
            for (const flight of flights) flight.cancel();
        },
        { signal: listeners.signal },
      );
      const labels = destination.querySelectorAll<HTMLElement>(titleSelector);
      let selectedLabel: HTMLElement | undefined;
      let selectedCopy: HTMLElement | undefined;
      for (const [index, label] of labels.entries()) {
        const id = label.dataset.navTitle!;
        if (id === selected) selectedLabel = label;
        if (index === 0 && keepFirst) continue;
        const from = before.titles.get(id);
        if (!from) {
          play(label, [{ opacity: 0 }, { opacity: 1 }], {
            ...content,
            delay: expanded ? 260 : 320,
          });
          continue;
        }
        const rect = label.getBoundingClientRect();
        const x = rect.left - layer.left;
        const y = rect.top - scope.top;
        const copy = document.createElement('span');
        copy.textContent = label.textContent;
        copy.dataset.flyingTitle = id;
        if (id === selected) selectedCopy = copy;
        const style = getComputedStyle(label);
        Object.assign(copy.style, {
          position: 'absolute',
          left: `${x}px`,
          top: `${y}px`,
          width: `${rect.width}px`,
          font: style.font,
          color: style.color,
          letterSpacing: style.letterSpacing,
          lineHeight: style.lineHeight,
        });
        copy.className = 'z-10 truncate';
        overlay.append(copy);
        const flight = play(
          copy,
          [
            {
              transform: `translate(${from.left - scope.left - x}px, ${from.top - scope.top - y}px)`,
            },
            { transform: 'none' },
          ],
          structure,
        );
        const hidden = play(label, [{ opacity: 0 }, { opacity: 0 }], structure);
        flights.push(flight, hidden);
        removeAfter(copy, [flight, hidden]);
      }

      if (selectedLabel && before.selectedColor) {
        const toColor = getComputedStyle(selectedLabel).color;
        if (before.selectedColor !== toColor) {
          const colorTiming: KeyframeAnimationOptions = expanded
            ? { ...content, duration: 180, delay: 0, fill: 'backwards' }
            : { ...content, delay: 360, duration: 200, fill: 'backwards' };
          for (const target of [selectedLabel, selectedCopy]) {
            if (!target) continue;
            const colorAnim = play(
              target,
              [{ color: before.selectedColor }, { color: toColor }],
              colorTiming,
            );
            void colorAnim.finished
              .then(() => {
                if (!animations.has(colorAnim)) return;
                colorAnim.cancel();
                animations.delete(colorAnim);
              })
              .catch(() => {
                // Cancelled by reversal or resize.
              });
          }
        }
      }
    }

    const grid = home.querySelector<HTMLElement>(bookmarkGrid);
    const bookSnapshots: HTMLElement[] = [];
    if (grid && before.books) {
      const [first, ...remaining] = Array.from(grid.children);
      const offset = before.books.left - grid.getBoundingClientRect().left;
      if (Math.abs(offset) > 0.5)
        play(
          grid,
          [{ transform: `translateX(${offset}px)` }, { transform: 'none' }],
          structure,
        );

      const exitDuration = 160;
      const entranceDelay = expanded ? 260 : 320;
      const targetWidth = first?.getBoundingClientRect().width;
      if (first && targetWidth !== before.books.firstWidth) {
        const width = `${before.books.firstWidth}px`;
        // Hold the arrow at its original inset until the outgoing rows are gone.
        play(
          first,
          [
            { width, offset: 0 },
            {
              width,
              offset: exitDuration / entranceDelay,
              easing: content.easing ?? 'linear',
            },
            { width: `${targetWidth}px`, offset: 1 },
          ],
          { duration: entranceDelay },
        );
      }

      for (const { copy, visual } of before.books.exits) {
        grid.append(copy);
        bookSnapshots.push(copy);
        removeAfter(copy, [
          play(copy, [{ opacity: visual.opacity }, { opacity: 0 }], {
            ...content,
            duration: exitDuration,
            fill: 'both',
          }),
        ]);
      }
      for (const item of remaining)
        play(
          item,
          [
            { opacity: 0, transform: 'translateY(6px)' },
            { ...focused, transform: 'none' },
          ],
          { ...content, duration: 200, delay: entranceDelay },
        );
    }

    if (expanded) {
      if (before.outgoing && !keepFirst && before.narrow?.opacity) {
        const exit = before.outgoing;
        exit.removeAttribute('data-narrow-layer');
        exit.dataset.narrowExit = '';
        const tabs = exit.querySelector<HTMLElement>(strip);
        if (tabs) tabs.style.visibility = 'hidden';
        tabs?.querySelector(pillSelector)?.remove();
        for (const node of exit.querySelectorAll('[id]'))
          node.removeAttribute('id');
        overlay.append(exit);
        if (tabs) tabs.scrollLeft = stripOffset.current;
        const list = exit.querySelector<HTMLElement>(narrowList)!;
        list.scrollTop = before.narrow.scrollTop;
        const frames = [{ opacity: before.narrow.opacity }, { opacity: 0 }];
        const exitTiming: KeyframeAnimationOptions = {
          ...content,
          duration: 160,
          fill: 'both',
        };
        removeAfter(exit, [play(list, frames, exitTiming)]);
      }

      if (before.pill?.opacity) {
        const { rect, opacity } = before.pill;
        const scope = overlay.getBoundingClientRect();
        const pill = document.createElement('span');
        pill.className =
          'pointer-events-none absolute z-0 rounded-lg bg-sidebar-accent';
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
          const list = column.querySelector<HTMLElement>(listSelector);
          if (!list) return [];
          const prior = before.board?.lists.get(list.dataset.boardSites!);
          if (!prior) return [];
          list.scrollTop = prior.scrollTop;
          column.querySelector('h2')!.style.visibility = 'hidden';
          const start = { opacity: prior.opacity };
          const end = { opacity: 0 };
          const timing: KeyframeAnimationOptions = {
            ...content,
            duration: 160,
            fill: 'both',
          };
          return [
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
      if (active && !keepFirst)
        play(
          active,
          [{ opacity: before.narrow?.opacity ?? 0 }, focused],
          before.narrow?.opacity ? { ...enterNarrow, delay: 0 } : enterNarrow,
        );
      const pill = narrow?.querySelector(pillSelector);
      if (pill)
        play(pill, [{ opacity: before.pill?.opacity ?? 0 }, { opacity: 1 }], {
          ...content,
          delay: 360,
          duration: 200,
        });
    }

    // The parent commits the CSS width in this render. Match its native start time.
    let disposed = false;
    queueMicrotask(() => {
      if (disposed) return;
      if (expanded && board) {
        // Layout effects commit the first visible column and row windows before paint.
        const columns = Array.from(board.querySelectorAll(columnSelector));
        columns.slice(keepFirst ? 1 : 0).forEach((column, index) => {
          const list = column.querySelector<HTMLElement>(listSelector);
          if (!list) return;
          const prior = before.board?.lists.get(list.dataset.boardSites!);
          if (prior) {
            list.scrollTop = prior.scrollTop;
            list.dispatchEvent(new Event(boardWindowSync));
          }
          play(
            list,
            [
              {
                opacity: prior?.opacity ?? 0,
                transform: `translateY(${prior?.y ?? 6}px)`,
              },
              { ...focused, transform: 'none' },
            ],
            {
              ...content,
              delay: prior?.opacity ? 0 : Math.min(375, 260 + index * 28),
            },
          );
        });
      }
      const width = navigationWidthTransition(
        home.closest('[data-slot="sidebar-container"]'),
      );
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
      listeners.abort();
      for (const animation of animations) animation.cancel();
      animations.clear();
      overlay.replaceChildren();
      for (const copy of bookSnapshots) copy.remove();
    };
    window.addEventListener('resize', clear);
    return () => {
      window.removeEventListener('resize', clear);
      clear();
    };
  }, [expanded, homeRef, overlayRef, reduce, selected, selectedFirst, side]);
}
