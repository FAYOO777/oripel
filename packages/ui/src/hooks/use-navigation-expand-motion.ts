import { useLayoutEffect, useRef, type RefObject } from 'react';
import type { NavigationSide } from '@oripel/core/preferences';
import { useReducedMotion } from '../lib/category-motion';
import { motionTiming } from '../lib/motion';

type Point = Pick<DOMRect, 'left' | 'top'>;
const bookmarkItems = '.navigation-bookmark-grid > li';
const otherSites = '[data-board-selected="false"]';
const boardScroll = '[data-board-scroll]';
const strip = '.category-tabs';
const translate = (x: number, y: number) => `translate(${x}px, ${y}px)`;

function intersects(rect: DOMRect, clip: DOMRect) {
  return rect.width > 0 && rect.right > clip.left && rect.left < clip.right;
}

function activeSites(home: HTMLElement, expanded: boolean) {
  const scroll = home.querySelector<HTMLElement>(
    expanded
      ? '[data-board-selected="true"]'
      : '[data-narrow-layer] [data-state="active"].nav-scroll',
  );
  const content = scroll?.querySelector('[data-navigation-site-content]');
  if (!scroll || !content) return;
  return {
    scroll,
    content,
    target: expanded ? scroll : scroll.closest('[data-category-viewport]')!,
  };
}

function readPose(node: HTMLElement) {
  const { opacity, filter } = getComputedStyle(node);
  return { rect: node.getBoundingClientRect(), opacity, filter };
}

function captureSites(board: HTMLElement) {
  return Array.from(
    board.querySelectorAll<HTMLElement>(otherSites),
    (site) => ({
      id: site.dataset.boardSites!,
      scrollTop: site.scrollTop,
      ...readPose(site),
    }),
  );
}

function captureBoard(board: HTMLElement, exiting: boolean) {
  return {
    scrollLeft: board.scrollLeft,
    sites: captureSites(board),
    copy: exiting
      ? undefined
      : (board.parentElement!.cloneNode(true) as HTMLElement),
  };
}

function captureHome(
  home: HTMLElement,
  overlay: HTMLElement,
  expanded: boolean,
) {
  const layer = home.querySelector<HTMLElement>(expanded ? boardScroll : strip);
  const layerClip = layer?.getBoundingClientRect();
  const labels = new Map<string, ReturnType<typeof readPose>>();
  for (const node of layer?.querySelectorAll<HTMLElement>('[data-nav-title]') ??
    []) {
    const pose = readPose(node);
    if (layerClip && intersects(pose.rect, layerClip))
      labels.set(node.dataset.navTitle!, pose);
  }
  for (const node of overlay.querySelectorAll<HTMLElement>(
    '[data-nav-flying-title]',
  )) {
    labels.set(node.dataset.navFlyingTitle!, readPose(node));
  }

  const selected = activeSites(home, expanded);
  const rect = selected?.target.getBoundingClientRect();
  const leaving = overlay.querySelector<HTMLElement>(boardScroll);
  const board = expanded ? layer : leaving;
  return {
    labels,
    books: Array.from(home.querySelectorAll(bookmarkItems), (item) => ({
      item,
      rect: item.getBoundingClientRect(),
    })),
    active:
      selected &&
      rect &&
      layerClip &&
      (!expanded || intersects(rect, layerClip))
        ? {
            rect: selected.content.getBoundingClientRect(),
            scrollTop: selected.scroll.scrollTop,
          }
        : undefined,
    board: board ? captureBoard(board, !expanded) : undefined,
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
  side: NavigationSide,
) {
  const reduce = useReducedMotion();
  const snapshot = useRef<ReturnType<typeof captureHome> | null>(null);
  const stripOffset = useRef<number | undefined>(undefined);

  useLayoutEffect(() => {
    if (!captureRef) return;
    captureRef.current = () => {
      const home = homeRef.current;
      const overlay = overlayRef.current;
      if (
        !home ||
        !overlay ||
        reduce ||
        !matchMedia('(min-width: 768px)').matches
      )
        return;
      if (!expanded)
        stripOffset.current = home.querySelector(strip)?.scrollLeft;
      snapshot.current = captureHome(home, overlay, expanded);
    };
    return () => {
      captureRef.current = null;
    };
  }, [captureRef, expanded, homeRef, overlayRef, reduce]);

  useLayoutEffect(() => {
    const home = homeRef.current;
    const overlay = overlayRef.current;
    const before = snapshot.current;
    snapshot.current = null;
    if (!home || !overlay || !before || reduce) return;

    const animations = new Set<Animation>();
    const structure = motionTiming(home, 'island');
    const content = motionTiming(home, 'content-half');
    const play = (
      node: Element,
      frames: Keyframe[],
      timing: KeyframeAnimationOptions,
    ) => {
      // Backwards fill holds delayed entries at zero; the base style is the settled pose.
      const animation = node.animate(frames, { fill: 'backwards', ...timing });
      animations.add(animation);
      return animation;
    };
    const move = (node: Element, first: Point, last: Point) => {
      const dx = first.left - last.left;
      const dy = first.top - last.top;
      if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5)
        play(
          node,
          [{ transform: translate(dx, dy) }, { transform: 'none' }],
          structure,
        );
    };

    const layer = home.querySelector<HTMLElement>(
      expanded ? boardScroll : strip,
    );
    const scrollLeft = expanded
      ? before.board?.scrollLeft
      : stripOffset.current;
    if (layer && scrollLeft !== undefined)
      layer.scrollTo({ left: scrollLeft, behavior: 'instant' });

    const selected = activeSites(home, expanded);
    if (selected && before.active) {
      selected.scroll.scrollTop = before.active.scrollTop;
      move(
        selected.target,
        before.active.rect,
        selected.content.getBoundingClientRect(),
      );
    }

    for (const { item, rect } of before.books)
      if (home.contains(item)) move(item, rect, item.getBoundingClientRect());

    const clip = layer?.getBoundingClientRect();
    const scope = overlay.getBoundingClientRect();
    const hiddenLabels = new Set<HTMLElement>();
    for (const label of layer?.querySelectorAll<HTMLElement>(
      '[data-nav-title]',
    ) ?? []) {
      const first = before.labels.get(label.dataset.navTitle!);
      const last = label.getBoundingClientRect();
      const visible = clip && intersects(last, clip);
      if (!first && !visible) continue;
      const dx = first ? first.rect.left - last.left : 0;
      const dy = first ? first.rect.top - last.top : 0;
      let target = label;
      if (
        !expanded &&
        first &&
        clip &&
        (!visible || !intersects(first.rect, clip))
      ) {
        // A title crossing the narrow strip's scroll mask must travel above it.
        target = document.createElement('span');
        target.className = 'navigation-flying-title type-label truncate';
        target.dataset.navFlyingTitle = label.dataset.navTitle;
        target.textContent = label.textContent;
        const color = getComputedStyle(label).color;
        Object.assign(target.style, {
          [side]: `${side === 'left' ? last.left - scope.left : scope.right - last.right}px`,
          top: `${last.top - scope.top}px`,
          width: `${last.width}px`,
          color,
        });
        overlay.append(target);
        label.dataset.navFlightHidden = '';
        hiddenLabels.add(label);
      }
      const animation = play(
        target,
        [
          { opacity: first?.opacity ?? 0, transform: translate(dx, dy) },
          { opacity: visible ? 1 : 0, transform: 'none' },
        ],
        target === label ? structure : { ...structure, fill: 'both' },
      );
      if (target !== label)
        animation.onfinish = () => {
          target.remove();
          animation.cancel();
          animations.delete(animation);
          delete label.dataset.navFlightHidden;
          hiddenLabels.delete(label);
        };
    }

    const exit = !expanded ? before.board?.copy : undefined;
    if (exit && before.board) {
      exit.removeAttribute('data-board-layer');
      exit.dataset.boardExit = '';
      for (const title of exit.querySelectorAll('h2')) title.replaceChildren();
      const active = exit.querySelector('[data-board-selected="true"]');
      active?.replaceChildren();
      overlay.prepend(exit);
      exit.querySelector<HTMLElement>(boardScroll)!.scrollLeft =
        before.board.scrollLeft;
    }

    const lists = (expanded ? layer : exit)?.querySelectorAll<HTMLElement>(
      otherSites,
    );
    const reveals = Array.from(lists ?? [], (site, index) => {
      const prior = before.board?.sites.find(
        ({ id }) => id === site.dataset.boardSites,
      );
      if (prior) site.scrollTop = prior.scrollTop;
      const last = site.getBoundingClientRect();
      const dx = prior ? prior.rect.left - last.left : 0;
      const dy = prior ? prior.rect.top - last.top : 8;
      return play(
        site,
        [
          {
            opacity: prior?.opacity ?? 0,
            filter: prior?.filter ?? 'blur(2px)',
            transform: translate(dx, dy),
          },
          expanded
            ? { opacity: 1, filter: 'blur(0px)', transform: 'none' }
            : { opacity: 0, filter: 'blur(2px)', transform: translate(0, 8) },
        ],
        expanded
          ? { ...content, delay: prior ? 0 : Math.min(375, 170 + index * 35) }
          : { ...content, duration: 200, fill: 'both' },
      );
    });
    if (exit) {
      // Keep the last zero-opacity keyframe until the cloned lists are removed.
      void Promise.allSettled(
        reveals.map((animation) => animation.finished),
      ).then(() => {
        exit.remove();
        for (const animation of reveals) {
          animation.cancel();
          animations.delete(animation);
        }
      });
    }

    const pill = !expanded && home.querySelector('[data-category-indicator]');
    if (pill)
      play(pill, [{ opacity: 0 }, { opacity: 1 }], {
        ...content,
        delay: 240,
        duration: 200,
      });

    // The parent layout effect commits the root width in this same render.
    // Share its start time even if the browser resolves CSS and WAAPI readiness separately.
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
          // A reversal or resize can cancel the previous width transition.
        });
    });

    const clear = () => {
      disposed = true;
      for (const animation of animations) animation.cancel();
      animations.clear();
      for (const label of hiddenLabels) delete label.dataset.navFlightHidden;
      overlay.replaceChildren();
    };
    window.addEventListener('resize', clear);
    return () => {
      window.removeEventListener('resize', clear);
      clear();
    };
  }, [expanded, homeRef, overlayRef, reduce, side]);
}
