import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { animate } from 'motion/mini';
import { motionCurve, motionTiming } from '../lib/motion';
import { createPortal } from 'react-dom';
import { useReducedMotion } from '../lib/category-motion';

// A single persistent shell avoids remounting the IME input or scaling its text.
export function SettingsIsland({
  expanded,
  busy,
  onSettled,
  onPlay,
  home,
  settings,
}: {
  expanded: boolean;
  busy: boolean;
  onSettled: (expanded: boolean) => void;
  onPlay: (expanded: boolean) => void;
  home: ReactNode;
  settings: ReactNode;
}) {
  const slot = useRef<HTMLDivElement>(null);
  const shell = useRef<HTMLDivElement>(null);
  const destination = useRef<HTMLDivElement>(null);
  const animation = useRef<ReturnType<typeof animate> | null>(null);
  const playbackFrame = useRef<number | null>(null);
  const sequence = useRef(0);
  const previous = useRef(expanded);
  const reduce = useReducedMotion();

  useLayoutEffect(() => {
    const node = shell.current;
    const anchor = slot.current;
    const target = destination.current;
    if (!node || !anchor || !target) return;
    function move(instant = false) {
      if (!node || !anchor || !target) return;
      const version = ++sequence.current;
      if (playbackFrame.current !== null)
        cancelAnimationFrame(playbackFrame.current);
      playbackFrame.current = null;
      const from = node.getBoundingClientRect();
      animation.current?.stop();
      animation.current = null;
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
      // Finish layout while both CSS layers still have their previous targets.
      // In Gecko, starting a CSS transition before these reads can backdate the
      // later WAAPI start and skip the beginning on its first visible frame.
      const timing = motionTiming(node, 'island');
      void node.offsetHeight;
      const play = () => {
        if (sequence.current !== version) return;
        playbackFrame.current = null;
        // No layout reads or React commit between the CSS and WAAPI starts.
        node.setAttribute('data-playing', 'true');
        onPlay(expanded);
        const next = animate(
          node,
          {
            left: [from.x - homeBounds.x, bounds.x - homeBounds.x],
            top: [from.y - homeBounds.y, bounds.y - homeBounds.y],
            width: [from.width, bounds.width],
            height: [from.height, height],
          },
          {
            duration: reduce || instant ? 0 : Number(timing.duration) / 1000,
            ease: motionCurve(timing.easing!),
          },
        );
        animation.current = next;
        void next.then(async () => {
          // A resize (or an interrupted shell) may finish geometry before its
          // delayed incoming content. Don't restore focus or release layout
          // while that content is still invisible. Reversals cancel these
          // promises, and the sequence guard leaves the newer playback intact.
          const content = [
            ...node.querySelectorAll('.primary-home, .primary-settings'),
          ].flatMap((layer) => layer.getAnimations());
          await Promise.allSettled(content.map((effect) => effect.finished));
          if (sequence.current !== version || animation.current !== next)
            return;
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
      };
      // Start against a fresh rendering tick, rather than a timeline sampled
      // before the synchronous preparation. Keep the current pose until then.
      if (reduce || instant) play();
      else {
        const preparedAt = performance.now();
        const start = (timestamp: number) => {
          if (sequence.current !== version) return;
          // Gecko can deliver an already-sampled tick after a long commit.
          // Wait for a tick newer than preparation, not a fixed timeout.
          if (timestamp < preparedAt)
            playbackFrame.current = requestAnimationFrame(start);
          else play();
        };
        playbackFrame.current = requestAnimationFrame(start);
      }
    }
    if (
      previous.current !== expanded ||
      animation.current ||
      playbackFrame.current !== null
    )
      move();
    previous.current = expanded;
    const resized = () => {
      if (expanded || animation.current || playbackFrame.current !== null)
        move(true);
    };
    // The responsive Sidebar may restore its canvas space after window.resize.
    const canvas = anchor.closest('main') ?? anchor;
    let width = canvas.clientWidth;
    let anchorWidth = anchor.clientWidth;
    const observer = new ResizeObserver(() => {
      if (canvas.clientWidth === width && anchor.clientWidth === anchorWidth)
        return;
      width = canvas.clientWidth;
      anchorWidth = anchor.clientWidth;
      // Search presets move the centered home anchor without resizing main.
      // Rebase the expanded shell against the same settings destination so its
      // viewport geometry stays independent of the homepage search width.
      resized();
    });
    observer.observe(canvas);
    observer.observe(anchor);
    window.addEventListener('resize', resized);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', resized);
    };
  }, [expanded, reduce, onSettled, onPlay]);
  useLayoutEffect(() => {
    // Keep the height until React commits the latest settled home state too;
    // removing it in the animation promise briefly leaves a morphing layer at 0px.
    if (
      !expanded &&
      !busy &&
      !animation.current &&
      playbackFrame.current === null
    )
      shell.current?.style.removeProperty('--settings-viewport-height');
    if (!busy && !animation.current && playbackFrame.current === null)
      shell.current?.removeAttribute('data-playing');
  }, [expanded, busy]);
  useLayoutEffect(
    () => () => {
      sequence.current++;
      if (playbackFrame.current !== null)
        cancelAnimationFrame(playbackFrame.current);
      playbackFrame.current = null;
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
