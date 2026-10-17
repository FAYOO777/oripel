import { useLayoutEffect, useRef } from 'react';

// Native scrolling with a mask driven by actual overflow, not guessed content.
export function useScrollEdges<T extends HTMLElement>(axis: 'x' | 'y') {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    function update() {
      if (!element) return;
      const offset = axis === 'x' ? element.scrollLeft : element.scrollTop;
      const total = axis === 'x' ? element.scrollWidth : element.scrollHeight;
      const size = axis === 'x' ? element.clientWidth : element.clientHeight;
      element.dataset.before = String(offset > 1);
      element.dataset.after = String(total - size - offset > 1);
    }
    const resize = new ResizeObserver(update);
    function observe() {
      resize.disconnect();
      resize.observe(element!);
      for (const child of element!.children) resize.observe(child);
      update();
    }
    const mutations = new MutationObserver(observe);
    mutations.observe(element, { childList: true });
    function wheel(event: WheelEvent) {
      if (!element || event.ctrlKey || axis !== 'x') return;
      if (element.dataset.reordering === 'true') {
        event.preventDefault();
        return;
      }
      if (Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
      // A vertical wheel over a horizontal strip must not scroll it or its ancestors vertically.
      event.preventDefault();
      const unit =
        event.deltaMode === 1
          ? 16
          : event.deltaMode === 2
            ? element.clientWidth
            : 1;
      const next = Math.max(
        0,
        Math.min(
          element.scrollWidth - element.clientWidth,
          element.scrollLeft + event.deltaY * unit,
        ),
      );
      element.scrollLeft = next;
    }
    observe();
    element.addEventListener('scroll', update, { passive: true });
    if (axis === 'x')
      element.addEventListener('wheel', wheel, { passive: false });
    return () => {
      resize.disconnect();
      mutations.disconnect();
      element.removeEventListener('scroll', update);
      element.removeEventListener('wheel', wheel);
    };
  }, [axis]);
  return ref;
}
