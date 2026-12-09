import { useCallback, useLayoutEffect, useRef, type RefObject } from 'react';
import { useReducedMotion } from '../lib/category-motion';
import { motionTiming } from '../lib/motion';
import { cancelLayoutRead, queueLayoutRead } from '../lib/frame-layout';

export function useSlidingIndicator(
  container: RefObject<HTMLElement | null>,
  value: string,
  items: string,
  active: string,
  options: {
    scaled?: boolean;
    drag?: RefObject<{ started: boolean } | null>;
    forceMove?: RefObject<boolean>;
    skipObserver?: RefObject<boolean>;
    itemsKey?: string;
    batchMovement?: boolean;
  } = {},
) {
  const pill = useRef<HTMLSpanElement>(null);
  const animation = useRef<Animation | null>(null);
  const target = useRef<readonly [number, number, number, number] | null>(null);
  const previous = useRef(value);
  const reduce = useReducedMotion();
  const { scaled, drag, forceMove, skipObserver, batchMovement } = options;
  const itemKey = options.itemsKey ?? items;
  const measure = useCallback(
    (move = false) => {
      const node = container.current;
      const indicator = pill.current;
      const item = node?.querySelector<HTMLElement>(active);
      if (!node || !indicator || !item) return;

      const bounds = node.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      const itemBounds = item.getBoundingClientRect();
      // The read-only preview scales the entire navigation in one transform.
      const scale = scaled
        ? bounds.width / Number.parseFloat(getComputedStyle(node).width)
        : 1;
      const geometry = [
        (itemBounds.left - bounds.left) / scale +
          node.scrollLeft -
          node.clientLeft,
        (itemBounds.top - bounds.top) / scale + node.scrollTop - node.clientTop,
        itemBounds.width / scale,
        itemBounds.height / scale,
      ] as const;
      // Ignore unchanged geometry, including the initial ResizeObserver callback.
      // CSSOM serialization can round fractional transforms and sizes.
      const previousTarget = target.current;
      if (
        previousTarget &&
        geometry.every(
          (value, index) => Math.abs(value - previousTarget[index]!) < 0.01,
        ) &&
        (!reduce || !animation.current)
      )
        return;

      const timing =
        move && !reduce ? motionTiming(indicator, 'content') : null;
      const current = timing ? getComputedStyle(indicator) : null;
      const from = current && {
        transform: current.transform,
        width: current.width,
        height: current.height,
      };
      const [x, y, width, height] = geometry;
      const to = {
        transform: `translate(${x}px, ${y}px)`,
        width: `${width}px`,
        height: `${height}px`,
      };
      return () => {
        animation.current?.cancel();
        animation.current = null;
        target.current = geometry;
        Object.assign(indicator.style, to);
        if (timing && from)
          animation.current = indicator.animate([from, to], timing);
      };
    },
    [active, container, reduce, scaled],
  );
  const align = useCallback((move = false) => measure(move)?.(), [measure]);

  const measureRef = useRef(measure);
  const pendingMove = useRef(false);
  const read = useCallback(() => {
    if (skipObserver?.current && !pendingMove.current) return;
    const move = pendingMove.current;
    pendingMove.current = false;
    return measureRef.current(move);
  }, [skipObserver]);
  useLayoutEffect(() => {
    measureRef.current = measure;
  }, [measure]);

  useLayoutEffect(() => {
    const move = previous.current !== value;
    if (move && batchMovement && !reduce && !forceMove?.current) {
      // Read following the island's synchronous FLIP preparation, before
      // the next paint. Keep the indicator's own 450ms animation.
      pendingMove.current = true;
      queueLayoutRead(read);
    } else if (move || reduce || !skipObserver?.current) {
      pendingMove.current = false;
      align(move && !drag?.current?.started);
    }
    previous.current = value;
  }, [
    align,
    value,
    reduce,
    drag,
    skipObserver,
    itemKey,
    batchMovement,
    forceMove,
    read,
  ]);

  // A parent may request a forced alignment by mutating a ref without changing
  // the value. Keep this cheap effect separate so ordinary renders do not read
  // geometry or rebuild the observer below.
  useLayoutEffect(() => {
    if (forceMove?.current) align(true);
  });

  useLayoutEffect(() => {
    const node = container.current;
    if (!node) return;
    const observer = new ResizeObserver(() => {
      if (!skipObserver?.current) queueLayoutRead(read);
    });
    observer.observe(node);
    for (const item of node.querySelectorAll(items)) observer.observe(item);
    return () => observer.disconnect();
  }, [container, items, itemKey, skipObserver, read]);
  useLayoutEffect(() => () => cancelLayoutRead(read), [read]);
  useLayoutEffect(() => () => animation.current?.cancel(), []);
  return { pill, align };
}
