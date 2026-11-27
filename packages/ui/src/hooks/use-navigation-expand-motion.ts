import { useLayoutEffect, useRef, type RefObject } from 'react';
import { useReducedMotion } from '../lib/category-motion';
import { motionBlur, motionTiming } from '../lib/motion';
import type { NavigationSide } from '@oripel/core/preferences';

type Point = { left: number; top: number };
type Title = { key: string; label: string; node: HTMLElement; bounds: DOMRect };
const compactTitles =
  '.navigation-category-strip [data-category] [data-nav-title]';
const boardTitles = '[data-navigation-column] h2 [data-nav-title]';
const boardSites = '[data-board-sites]';
const narrowSites = '[data-category-pane] .nav-scroll';
const bookmarkItems = '.navigation-bookmark-grid > li';
const transform = (x: number, y: number) => `translate(${x}px, ${y}px)`;

function titles(root: HTMLElement, selector: string): Title[] {
  return Array.from(root.querySelectorAll<HTMLElement>(selector), (node) => ({
    key: node.dataset.navTitle!,
    label: node.textContent ?? '',
    node,
    bounds: node.getBoundingClientRect(),
  }));
}

function visibleTitle(title: Title, root: HTMLElement) {
  const clip = (
    title.node.closest('.nav-scroll') ?? root
  ).getBoundingClientRect();
  const { left, right, top, bottom, width } = title.bounds;
  return (
    width > 0 &&
    right > clip.left + 1 &&
    left < clip.right - 1 &&
    bottom > clip.top &&
    top < clip.bottom
  );
}

function sitePose(node: HTMLElement): Keyframe {
  const { opacity, filter } = getComputedStyle(node);
  return { opacity, filter };
}

export function useNavigationExpandMotion(
  root: RefObject<HTMLDivElement | null>,
  expanded: boolean,
  selected: string,
  side: NavigationSide,
) {
  const reduce = useReducedMotion();
  const animations = useRef<Animation[]>([]);
  const snapshot = useRef<{
    titles: Map<string, { bounds: DOMRect; opacity: string }>;
    bookmarks: Map<Element, Point>;
    sites: Map<string, { bounds: DOMRect; frame: Keyframe }>;
    active: { bounds: DOMRect; scrollTop: number; reveal: boolean } | null;
  } | null>(null);

  function capture() {
    const node = root.current;
    if (!node || reduce) return;
    const flight = node.dataset.titlesMoving === 'true';
    const labels = titles(
      node,
      flight
        ? '[data-nav-flight] [data-nav-title]'
        : expanded
          ? boardTitles
          : compactTitles,
    );
    const active = expanded
      ? node.querySelector<HTMLElement>('[data-board-selected=true]')
      : node.querySelector<HTMLElement>(narrowSites);
    const bounds = active?.getBoundingClientRect();
    const board = active
      ?.closest('[data-board-scroll]')
      ?.getBoundingClientRect();
    const boardVisible = expanded || node.dataset.boardExiting === 'true';
    snapshot.current = {
      titles: new Map(
        labels
          .filter((label) => visibleTitle(label, node))
          .map(({ key, bounds, node }) => [
            key,
            { bounds, opacity: getComputedStyle(node).opacity },
          ]),
      ),
      bookmarks: new Map(
        Array.from(node.querySelectorAll(bookmarkItems), (item) => [
          item,
          item.getBoundingClientRect(),
        ]),
      ),
      sites: new Map(
        boardVisible
          ? Array.from(
              node.querySelectorAll<HTMLElement>(boardSites),
              (site) => [
                site.dataset.boardSites!,
                { bounds: site.getBoundingClientRect(), frame: sitePose(site) },
              ],
            )
          : [],
      ),
      active:
        active && bounds
          ? {
              bounds,
              scrollTop: active.scrollTop,
              reveal:
                !board ||
                (bounds.right > board.left + 1 &&
                  bounds.left < board.right - 1),
            }
          : null,
    };
  }

  useLayoutEffect(() => {
    const node = root.current;
    if (!node) return;
    const overlay = node.querySelector<HTMLElement>('[data-nav-flight]');
    if (!overlay) return;
    const before = snapshot.current;
    snapshot.current = null;
    const clear = () => {
      for (const animation of animations.current) animation.cancel();
      animations.current = [];
      overlay.replaceChildren();
      delete node.dataset.titlesMoving;
      delete node.dataset.boardExiting;
    };
    clear();
    if (!before || reduce) return;

    const timing = motionTiming(node, 'island');
    const duration = Number(timing.duration);
    const listTiming = motionTiming(node, 'content-half');
    const listDuration = Number(listTiming.duration);
    const blur = motionBlur(node);
    const disappear = { opacity: 0, filter: `blur(${blur}px)` };
    const shown = { opacity: 1, filter: 'blur(0px)', transform: 'none' };
    const play = (
      element: Element,
      frames: Keyframe[],
      options: KeyframeAnimationOptions,
    ) => {
      const animation = element.animate(frames, { ...options, fill: 'both' });
      animations.current.push(animation);
      return animation;
    };
    const move = (element: Element, first: Point, last: Point) => {
      const x = first.left - last.left;
      const y = first.top - last.top;
      if (Math.abs(x) > 0.5 || Math.abs(y) > 0.5)
        play(
          element,
          [{ transform: transform(x, y) }, { transform: transform(0, 0) }],
          timing,
        );
    };

    const board = node.querySelector<HTMLElement>('[data-board-scroll]');
    const active = expanded
      ? node.querySelector<HTMLElement>('[data-board-selected=true]')
      : node.querySelector<HTMLElement>(narrowSites);
    if (expanded && board && active) {
      const column = active.closest<HTMLElement>('[data-navigation-column]')!;
      const x = column.offsetLeft - board.clientLeft;
      if (
        x < board.scrollLeft ||
        x + column.offsetWidth > board.scrollLeft + board.clientWidth
      )
        board.scrollLeft = x - 12;
    }
    if (active && before.active) {
      active.scrollTop = before.active.scrollTop;
      const layer = expanded
        ? active
        : node.querySelector('[data-narrow-layer]');
      if (layer && before.active.reveal)
        move(layer, before.active.bounds, active.getBoundingClientRect());
    }

    for (const [item, first] of before.bookmarks)
      if (node.contains(item)) move(item, first, item.getBoundingClientRect());

    const scope = overlay.getBoundingClientRect();
    const visibleFrom = scope[side];
    // The endpoint widths are locked while the outer shell interpolates.
    // Use the target strip/board to determine which labels will be visible.
    const targetTitles = titles(node, expanded ? boardTitles : compactTitles);
    if (targetTitles.length) {
      node.dataset.titlesMoving = 'true';
      for (const title of targetTitles) {
        const { bounds, key, label } = title;
        const first = before.titles.get(key);
        const visibleTo = visibleTitle(title, node);
        if (!first && !visibleTo) continue;
        const floating = document.createElement('h2');
        floating.className =
          'navigation-flying-title type-label text-muted-foreground';
        floating.dataset.navTitle = key;
        floating.textContent = label;
        floating.style[side] =
          `${side === 'left' ? bounds.left - visibleFrom : visibleFrom - bounds.right}px`;
        floating.style.top = `${bounds.top - scope.top}px`;
        floating.style.width = `${bounds.width}px`;
        overlay.append(floating);
        play(
          floating,
          [
            {
              transform: first
                ? transform(
                    first.bounds.left - bounds.left,
                    first.bounds.top - bounds.top,
                  )
                : 'translateY(4px)',
              opacity: first?.opacity ?? 0,
            },
            { transform: transform(0, 0), opacity: visibleTo ? 1 : 0 },
          ],
          timing,
        );
      }
    }

    const others = Array.from(
      node.querySelectorAll<HTMLElement>(boardSites),
    ).filter((site) => site.dataset.boardSites !== selected);
    if (!expanded && others.length) node.dataset.boardExiting = 'true';
    others.forEach((site, index) => {
      const prior = before.sites.get(site.dataset.boardSites!);
      const bounds = site.getBoundingClientRect();
      const start = prior && {
        ...prior.frame,
        transform: transform(
          prior.bounds.left - bounds.left,
          prior.bounds.top - bounds.top,
        ),
      };
      if (expanded) {
        const delay = start
          ? 0
          : Math.min(duration - listDuration, 180 + index * 35);
        play(
          site,
          [start ?? { ...disappear, transform: 'translateY(8px)' }, shown],
          { ...listTiming, delay },
        );
      } else {
        play(
          site,
          [
            start ?? shown,
            { ...disappear, transform: start?.transform ?? 'none' },
          ],
          {
            ...listTiming,
            duration: 180,
          },
        );
      }
    });
    const running = animations.current;
    const exitingLists = !expanded
      ? running.filter((animation) =>
          (animation.effect as KeyframeEffect).target?.matches(boardSites),
        )
      : [];
    if (exitingLists.length)
      void Promise.allSettled(
        exitingLists.map((animation) => animation.finished),
      ).then(() => {
        if (animations.current === running) delete node.dataset.boardExiting;
      });
    void Promise.allSettled(
      running.map((animation) => animation.finished),
    ).then(() => {
      if (animations.current === running) clear();
    });
    window.addEventListener('resize', clear);
    return () => {
      window.removeEventListener('resize', clear);
      // The click handler samples the live pose before React runs this cleanup.
      clear();
    };
  }, [root, expanded, reduce, selected, side]);

  return capture;
}
