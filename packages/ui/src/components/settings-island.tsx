import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { animate } from 'motion/mini';
import { createPortal } from 'react-dom';
import { useReducedMotion } from '../lib/category-motion';

// A single persistent shell avoids remounting the IME input or scaling its text.
export function SettingsIsland({
  expanded,
  busy,
  onSettled,
  home,
  settings,
}: {
  expanded: boolean;
  busy: boolean;
  onSettled: (expanded: boolean) => void;
  home: ReactNode;
  settings: ReactNode;
}) {
  const slot = useRef<HTMLDivElement>(null);
  const shell = useRef<HTMLDivElement>(null);
  const destination = useRef<HTMLDivElement>(null);
  const animation = useRef<ReturnType<typeof animate> | null>(null);
  const previous = useRef(expanded);
  const reduce = useReducedMotion();

  useLayoutEffect(() => {
    const node = shell.current;
    const anchor = slot.current;
    const target = destination.current;
    if (!node || !anchor || !target) return;
    function move(instant = false) {
      if (!node || !anchor || !target) return;
      const from = node.getBoundingClientRect();
      animation.current?.stop();
      const homeBounds = anchor.getBoundingClientRect();
      const settingsBounds = target.getBoundingClientRect();
      node.style.setProperty('--home-width', `${homeBounds.width}px`);
      // Lay out settings at their destination height throughout either direction.
      // The moving shell clips the unrevealed content instead of compressing it.
      node.style.setProperty(
        '--settings-viewport-height',
        `${settingsBounds.height}px`,
      );
      const bounds = expanded ? settingsBounds : homeBounds;
      const height = expanded
        ? bounds.height
        : Number.parseFloat(
            getComputedStyle(node.querySelector('.search-island')!).minHeight,
          );
      Object.assign(node.style, {
        position: 'absolute',
        left: `${from.x - homeBounds.x}px`,
        top: `${from.y - homeBounds.y}px`,
        width: `${from.width}px`,
        height: `${from.height}px`,
      });
      const next = animate(
        node,
        {
          left: [from.x - homeBounds.x, bounds.x - homeBounds.x],
          top: [from.y - homeBounds.y, bounds.y - homeBounds.y],
          width: [from.width, bounds.width],
          height: [from.height, height],
        },
        { duration: reduce || instant ? 0 : 0.4, ease: [0.22, 0.9, 0.3, 1] },
      );
      animation.current = next;
      void next.then(() => {
        if (animation.current !== next) return;
        animation.current = null;
        if (!expanded) {
          for (const property of [
            'position',
            'left',
            'top',
            'width',
            'height',
            '--home-width',
          ])
            node.style.removeProperty(property);
        }
        onSettled(expanded);
      });
    }
    if (previous.current !== expanded || animation.current) move();
    previous.current = expanded;
    const resized = () => {
      if (expanded || animation.current) move(true);
    };
    // The responsive Sidebar may restore its canvas space after window.resize.
    const canvas = anchor.closest('main') ?? anchor;
    let width = canvas.clientWidth;
    const observer = new ResizeObserver(() => {
      if (canvas.clientWidth === width) return;
      width = canvas.clientWidth;
      resized();
    });
    observer.observe(canvas);
    window.addEventListener('resize', resized);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', resized);
    };
  }, [expanded, reduce, onSettled]);
  useLayoutEffect(() => {
    // Keep the height until React commits the latest settled home state too;
    // removing it in the animation promise briefly leaves a morphing layer at 0px.
    if (!expanded && !busy && !animation.current)
      shell.current?.style.removeProperty('--settings-viewport-height');
  }, [expanded, busy]);
  useLayoutEffect(
    () => () => {
      animation.current?.stop();
      animation.current = null;
    },
    [],
  );

  return (
    <>
      {createPortal(
        <div
          ref={destination}
          className="settings-destination"
          aria-hidden="true"
        />,
        document.body,
      )}
      <div ref={slot} className="primary-island-slot">
        <div
          ref={shell}
          className="primary-island"
          data-expanded={expanded}
          data-morphing={busy}
          data-testid="primary-island"
        >
          <div className="primary-island-surface" aria-hidden="true" />
          <div
            className="primary-home"
            data-active={!expanded}
            aria-hidden={expanded || undefined}
            inert={expanded || busy}
          >
            {home}
          </div>
          <div
            className="primary-settings"
            data-active={expanded}
            aria-hidden={!expanded || undefined}
            inert={!expanded || busy}
            role="region"
            aria-label="设置中心"
          >
            {settings}
          </div>
        </div>
      </div>
    </>
  );
}
