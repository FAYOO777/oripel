import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import type { FavoriteCategory } from '@oripel/core/navigation';
import { useScrollEdges } from '../hooks/use-scroll-edges';
import { TabsList } from './tabs';
import { CategoryTab } from './navigation-presentation';
import { motionTiming } from '../lib/motion';
import { useReducedMotion } from '../lib/category-motion';

interface Drag {
  id: string;
  pointerId: number;
  startX: number;
  startY: number;
  x: number;
  offset: number;
  started: boolean;
}

function positionDraggedTab(list: HTMLDivElement, active: Drag) {
  const tab = [...list.querySelectorAll<HTMLElement>('[data-category]')].find(
    (tab) => tab.dataset.category === active.id,
  );
  if (!tab) return;
  const x = Math.max(
    0,
    Math.min(
      list.clientWidth - tab.offsetWidth,
      active.x - list.getBoundingClientRect().left - active.offset,
    ),
  );
  tab.style.transform = `translateX(${x + list.scrollLeft - tab.offsetLeft}px)`;
}

export function CategoryTabs({
  categories,
  value,
  onSelect,
  onReorder,
}: {
  categories: FavoriteCategory[];
  value: string;
  onSelect: (id: string) => void;
  onReorder?: ((ids: string[]) => void) | undefined;
}) {
  const ref = useScrollEdges<HTMLDivElement>('x');
  const drag = useRef<Drag | null>(null);
  const frame = useRef(0);
  const suppressClick = useRef(false);
  const [draft, setDraft] = useState<string[] | null>(null);
  const ids = draft ?? categories.map(({ id }) => id);
  const currentIds = useRef(ids);
  const positions = useRef(new Map<string, number>());
  const key = ids.join('\0');
  const indicator = useRef<HTMLSpanElement>(null);
  const indicatorAnimation = useRef<Animation | null>(null);
  const indicatorTarget = useRef<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const indicatorValue = useRef(value);
  const reduce = useReducedMotion();

  function alignIndicator(animate: boolean) {
    const list = ref.current;
    const pill = indicator.current;
    const tab = list?.querySelector<HTMLElement>(
      '[data-state="active"][data-category]',
    );
    if (!list || !pill || !tab) return;
    const bounds = tab.getBoundingClientRect();
    const parent = list.getBoundingClientRect();
    const target = {
      x: bounds.left - parent.left + list.scrollLeft,
      y: bounds.top - parent.top + list.scrollTop,
      width: bounds.width,
      height: bounds.height,
    };
    const previous = indicatorTarget.current;
    // CSSOM rounds fractional lengths when serializing inline styles. Compare
    // measured geometry instead, so observer notifications cannot cancel a slide.
    if (
      previous &&
      Math.abs(previous.x - target.x) < 0.01 &&
      Math.abs(previous.y - target.y) < 0.01 &&
      Math.abs(previous.width - target.width) < 0.01 &&
      Math.abs(previous.height - target.height) < 0.01 &&
      !reduce
    )
      return;
    const current = getComputedStyle(pill);
    const from = { transform: current.transform, width: current.width };
    const next = {
      transform: `translate(${target.x}px, ${target.y}px)`,
      width: `${target.width}px`,
    };
    indicatorAnimation.current?.cancel();
    indicatorAnimation.current = null;
    indicatorTarget.current = target;
    Object.assign(pill.style, next, { height: `${target.height}px` });
    if (animate && !reduce)
      indicatorAnimation.current = pill.animate(
        [from, next],
        motionTiming(pill, 'content'),
      );
  }

  // Animate displaced tabs only; the dragged tab follows the pointer directly.
  useLayoutEffect(() => {
    const list = ref.current;
    if (!list) return;
    currentIds.current = key ? key.split('\0') : [];
    for (const tab of list.querySelectorAll<HTMLElement>('[data-category]')) {
      const id = tab.dataset.category!;
      const previous = positions.current.get(id);
      const next = tab.offsetLeft;
      if (
        drag.current?.started &&
        id !== drag.current.id &&
        previous !== undefined &&
        previous !== next &&
        !matchMedia('(prefers-reduced-motion: reduce)').matches
      )
        tab.animate(
          [
            { transform: `translateX(${previous - next}px)` },
            { transform: 'translateX(0)' },
          ],
          { duration: 120, easing: 'ease-out' },
        );
      positions.current.set(id, next);
    }
    // Reordering changes offsetLeft; keep the dragged tab bounded in the same frame.
    if (drag.current?.started) positionDraggedTab(list, drag.current);
    if (!drag.current?.started) {
      const selected = [
        ...list.querySelectorAll<HTMLElement>('[data-category]'),
      ].find((tab) => tab.dataset.category === value);
      if (selected) {
        const inset = list.scrollWidth > list.clientWidth ? 12 : 0;
        if (selected.offsetLeft < list.scrollLeft + inset)
          list.scrollLeft = Math.max(0, selected.offsetLeft - inset);
        else if (
          selected.offsetLeft + selected.offsetWidth >
          list.scrollLeft + list.clientWidth - inset
        )
          list.scrollLeft =
            selected.offsetLeft +
            selected.offsetWidth -
            list.clientWidth +
            inset;
      }
    }
  }, [key, value, ref]);

  useLayoutEffect(() => () => cancelAnimationFrame(frame.current), []);

  useLayoutEffect(() => {
    alignIndicator(indicatorValue.current !== value && !drag.current?.started);
    indicatorValue.current = value;
    const resize = new ResizeObserver(() => alignIndicator(false));
    if (ref.current) {
      resize.observe(ref.current);
      for (const tab of ref.current.querySelectorAll('[data-category]'))
        resize.observe(tab);
    }
    return () => resize.disconnect();
  });
  useLayoutEffect(() => () => indicatorAnimation.current?.cancel(), []);

  function arrange() {
    const list = ref.current;
    const active = drag.current;
    if (!list || !active?.started) return;
    const left = list.getBoundingClientRect().left;
    const tabs = [...list.querySelectorAll<HTMLElement>('[data-category]')];
    positionDraggedTab(list, active);
    alignIndicator(false);
    const remaining = currentIds.current.filter((id) => id !== active.id);
    const index = remaining.filter((id) => {
      const tab = tabs.find((tab) => tab.dataset.category === id);
      return (
        tab &&
        left + tab.offsetLeft - list.scrollLeft + tab.offsetWidth / 2 < active.x
      );
    }).length;
    const next = [
      ...remaining.slice(0, index),
      active.id,
      ...remaining.slice(index),
    ];
    if (next.join('\0') !== currentIds.current.join('\0')) {
      currentIds.current = next;
      setDraft(next);
    }
  }

  function autoScroll() {
    const list = ref.current;
    const active = drag.current;
    if (!list || !active?.started) return;
    const bounds = list.getBoundingClientRect();
    const edge = 28;
    const delta =
      active.x < bounds.left + edge
        ? -Math.min(8, (bounds.left + edge - active.x) / 3)
        : active.x > bounds.right - edge
          ? Math.min(8, (active.x - bounds.right + edge) / 3)
          : 0;
    // Transforms must never create additional scroll range during a drag.
    const contentWidth = Math.max(
      0,
      ...[...list.querySelectorAll<HTMLElement>('[data-category]')].map(
        (tab) => tab.offsetLeft + tab.offsetWidth,
      ),
    );
    list.scrollLeft = Math.max(
      0,
      Math.min(contentWidth - list.clientWidth, list.scrollLeft + delta),
    );
    arrange();
    frame.current = requestAnimationFrame(autoScroll);
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const active = drag.current;
    const list = ref.current;
    if (!active || !list || event.pointerId !== active.pointerId) return;
    if (!event.buttons) {
      finish(true);
      return;
    }
    active.x = event.clientX;
    if (!active.started) {
      if (Math.abs(event.clientX - active.startX) < 8) return;
      if (
        Math.abs(event.clientY - active.startY) >
        Math.abs(event.clientX - active.startX)
      ) {
        drag.current = null;
        return;
      }
      active.started = true;
      list.dataset.reordering = 'true';
      const tab = [
        ...list.querySelectorAll<HTMLElement>('[data-category]'),
      ].find((tab) => tab.dataset.category === active.id);
      if (tab) tab.dataset.dragging = 'true';
      list.focus({ preventScroll: true });
      list.setPointerCapture(event.pointerId);
      frame.current = requestAnimationFrame(autoScroll);
    }
    event.preventDefault();
    arrange();
  }

  function finish(cancelled: boolean) {
    const active = drag.current;
    const list = ref.current;
    if (!active || !list) return;
    drag.current = null;
    cancelAnimationFrame(frame.current);
    delete list.dataset.reordering;
    for (const tab of list.querySelectorAll<HTMLElement>('[data-category]')) {
      tab.style.removeProperty('transform');
      delete tab.dataset.dragging;
      // Settle remaining reorder offsets before anchoring the shared background.
      for (const animation of tab.getAnimations()) {
        if (
          animation.effect instanceof KeyframeEffect &&
          animation.effect
            .getKeyframes()
            .some((frame) => frame.transform !== undefined)
        )
          animation.finish();
      }
    }
    if (list.hasPointerCapture(active.pointerId))
      list.releasePointerCapture(active.pointerId);
    if (active.started) {
      alignIndicator(false);
      suppressClick.current = true;
      setTimeout(() => {
        suppressClick.current = false;
      }, 0);
      if (!cancelled) onReorder?.(currentIds.current);
      setDraft(null);
    }
  }

  return (
    <TabsList
      ref={ref}
      className="nav-scroll category-tabs relative mx-3 max-w-[calc(100%-1.5rem)] shrink-0 justify-start gap-1 overflow-x-auto overflow-y-hidden rounded-lg bg-transparent p-0"
      data-axis="x"
      tabIndex={-1}
      aria-label="常用网站分类"
      onFocus={(event) => {
        // During a drag, keep focus on the strip instead of scrolling to the active tab.
        if (drag.current?.started && event.target === event.currentTarget)
          event.preventDefault();
      }}
      onPointerMove={move}
      onPointerUp={() => finish(false)}
      onPointerCancel={() => finish(true)}
      onPointerLeave={() => {
        if (!drag.current?.started) drag.current = null;
      }}
      onLostPointerCapture={() => {
        if (drag.current) finish(true);
      }}
      onClickCapture={(event) => {
        if (suppressClick.current) {
          event.preventDefault();
          event.stopPropagation();
          suppressClick.current = false;
        }
      }}
      onKeyDownCapture={(event) => {
        if (drag.current?.started && event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          finish(true);
        }
      }}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-0 size-0"
      >
        <span
          ref={indicator}
          data-category-indicator=""
          className="category-indicator absolute top-0 left-0 rounded-lg bg-sidebar-accent"
        />
      </span>
      {ids.map((id) => {
        const category = categories.find((category) => category.id === id);
        if (!category) return null;
        return (
          <CategoryTab
            key={id}
            value={id}
            data-category={id}
            onPointerDown={(event) => {
              if (
                !onReorder ||
                event.button ||
                event.ctrlKey ||
                event.altKey ||
                event.metaKey ||
                event.shiftKey
              )
                return;
              const bounds = event.currentTarget.getBoundingClientRect();
              drag.current = {
                id,
                pointerId: event.pointerId,
                startX: event.clientX,
                startY: event.clientY,
                x: event.clientX,
                offset: event.clientX - bounds.left,
                started: false,
              };
            }}
            onMouseDown={(event) => {
              if (event.button === 0) event.preventDefault();
            }}
            onClick={(event) => {
              event.currentTarget.focus({ preventScroll: true });
              onSelect(id);
            }}
          >
            {category.name}
          </CategoryTab>
        );
      })}
    </TabsList>
  );
}
