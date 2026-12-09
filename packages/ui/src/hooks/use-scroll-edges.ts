import { useLayoutEffect, useRef } from 'react';
import { cancelLayoutRead, queueLayoutRead } from '../lib/frame-layout';

// Masks follow actual overflow. Only vertical wheel input on the horizontal strip is animated.
export function useScrollEdges<T extends HTMLElement>(
  axis: 'x' | 'y',
  preferNestedVerticalScroll = false,
) {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    let target = element.scrollLeft;
    let position = target;
    let lastWritten = target;
    let previousTime = 0;
    function stop() {
      cancelAnimationFrame(frame);
      frame = 0;
      target = position = element!.scrollLeft;
    }
    function clamp(value: number) {
      return Math.max(
        0,
        Math.min(element!.scrollWidth - element!.clientWidth, value),
      );
    }
    function animate(time: number) {
      if (!element) return;
      // Selection, native gestures and other scroll writers take priority.
      if (Math.abs(element.scrollLeft - lastWritten) > 1) {
        stop();
        return;
      }
      target = clamp(target);
      const elapsed = Math.min(64, time - previousTime);
      previousTime = time;
      // Time-based easing keeps a short, decelerating tail at any refresh rate.
      position += (target - position) * (1 - Math.exp(-elapsed / 65));
      const finished = Math.abs(target - position) < 0.5;
      if (finished) position = target;
      element.scrollLeft = position;
      lastWritten = element.scrollLeft;
      frame = finished ? 0 : requestAnimationFrame(animate);
    }
    function measure() {
      if (!element) return;
      const offset = axis === 'x' ? element.scrollLeft : element.scrollTop;
      const total = axis === 'x' ? element.scrollWidth : element.scrollHeight;
      const size = axis === 'x' ? element.clientWidth : element.clientHeight;
      const remaining = total - size - offset;
      return () => {
        const before = String(offset > 1);
        const after = String(remaining > 1);
        if (element.dataset.before !== before) element.dataset.before = before;
        if (element.dataset.after !== after) element.dataset.after = after;
        if (axis === 'x') {
          // Fade strength follows the last 12px of travel.
          const opacity = (distance: number) =>
            String(1 - Math.min(1, Math.max(0, distance) / 12));
          element.style.setProperty(
            '--nav-fade-before-opacity',
            opacity(offset),
          );
          element.style.setProperty(
            '--nav-fade-after-opacity',
            opacity(remaining),
          );
        }
      };
    }
    function resized() {
      if (frame) stop();
      queueLayoutRead(measure);
    }
    const resize = new ResizeObserver(resized);
    function observe() {
      if (frame) stop();
      resize.disconnect();
      resize.observe(element!);
      for (const child of element!.children) resize.observe(child);
      queueLayoutRead(measure);
    }
    const mutations = new MutationObserver(observe);
    mutations.observe(element, { childList: true });
    function wheel(event: WheelEvent) {
      if (!element || axis !== 'x') return;
      if (event.ctrlKey || element.scrollWidth <= element.clientWidth) {
        stop();
        return;
      }
      if (element.dataset.reordering === 'true') {
        stop();
        event.preventDefault();
        return;
      }
      if (Math.abs(event.deltaX) >= Math.abs(event.deltaY)) {
        stop();
        return;
      }
      if (preferNestedVerticalScroll && event.target instanceof Element) {
        const column = event.target.closest<HTMLElement>('[data-axis="y"]');
        if (
          column &&
          (event.deltaY < 0
            ? column.scrollTop > 0
            : column.scrollHeight - column.clientHeight - column.scrollTop > 1)
        ) {
          stop();
          return;
        }
      }
      event.preventDefault();
      const unit =
        event.deltaMode === 1
          ? 16
          : event.deltaMode === 2
            ? element.clientWidth
            : 1;
      if (frame && Math.abs(element.scrollLeft - lastWritten) > 1) stop();
      // Hand the strip back to the wheel before the browser advances a smooth reveal.
      if (!frame)
        element.scrollTo({ left: element.scrollLeft, behavior: 'auto' });
      target = clamp(
        (frame ? target : element.scrollLeft) + event.deltaY * unit,
      );
      if (reducedMotion.matches) {
        element.scrollLeft = target;
        stop();
      } else if (!frame && Math.abs(target - element.scrollLeft) > 0.5) {
        position = lastWritten = element.scrollLeft;
        previousTime = performance.now();
        frame = requestAnimationFrame(animate);
      }
    }
    function scrolled() {
      if (frame && Math.abs(element!.scrollLeft - lastWritten) > 1) stop();
      queueLayoutRead(measure);
    }
    function motionChanged() {
      if (reducedMotion.matches && frame) element!.scrollLeft = target;
      stop();
    }
    observe();
    measure()?.();
    element.addEventListener('scroll', scrolled, { passive: true });
    if (axis === 'x') {
      element.addEventListener('wheel', wheel, { passive: false });
      element.addEventListener('pointerdown', stop, true);
      element.addEventListener('keydown', stop, true);
      element.addEventListener('focusin', stop);
      reducedMotion.addEventListener('change', motionChanged);
    }
    return () => {
      stop();
      cancelLayoutRead(measure);
      resize.disconnect();
      mutations.disconnect();
      element.removeEventListener('scroll', scrolled);
      element.removeEventListener('wheel', wheel);
      element.removeEventListener('pointerdown', stop, true);
      element.removeEventListener('keydown', stop, true);
      element.removeEventListener('focusin', stop);
      reducedMotion.removeEventListener('change', motionChanged);
    };
  }, [axis, preferNestedVerticalScroll]);
  return ref;
}
