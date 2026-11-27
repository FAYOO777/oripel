import { useLayoutEffect, useRef, type ReactNode } from 'react';
import type { NavigationSide } from '@oripel/core/preferences';
import { animate } from 'motion/mini';
import { motionCurve, motionTiming } from '../lib/motion';
import { createPortal } from 'react-dom';
import { useReducedMotion } from '../lib/category-motion';

export type IslandMode = 'home' | 'settings' | 'ai';

// A single persistent shell avoids remounting the IME input or scaling its text.
export function PrimaryIsland({
  mode,
  navigationSide,
  busy,
  onSettled,
  onPlay,
  home,
  settings,
  ai,
}: {
  mode: IslandMode;
  navigationSide: NavigationSide;
  busy: boolean;
  onSettled: (mode: IslandMode) => void;
  onPlay: (mode: IslandMode) => void;
  home: ReactNode;
  settings: ReactNode;
  ai: ReactNode;
}) {
  const expanded = mode !== 'home';
  const slot = useRef<HTMLDivElement>(null);
  const shell = useRef<HTMLDivElement>(null);
  const destination = useRef<HTMLDivElement>(null);
  const aiDestination = useRef<HTMLDivElement>(null);
  const animation = useRef<ReturnType<typeof animate> | null>(null);
  const playbackFrame = useRef<number | null>(null);
  const sequence = useRef(0);
  const previous = useRef(mode);
  const previousSide = useRef(navigationSide);
  const reduce = useReducedMotion();

  useLayoutEffect(() => {
    const node = shell.current;
    const anchor = slot.current;
    const target = destination.current;
    const aiTarget = aiDestination.current;
    if (!node || !anchor || !target || !aiTarget) return;
    function move(instant = false) {
      if (!node || !anchor || !target || !aiTarget) return;
      const version = ++sequence.current;
      if (playbackFrame.current !== null)
        cancelAnimationFrame(playbackFrame.current);
      playbackFrame.current = null;
      const from = node.getBoundingClientRect();
      animation.current?.stop();
      animation.current = null;
      // Capture the settled viewport pose before releasing its CSS constraints.
      node.removeAttribute('data-settings-settled');
      node.removeAttribute('data-ai-settled');
      const homeBounds = anchor.getBoundingClientRect();
      const settingsBounds = target.getBoundingClientRect();
      const aiBounds = aiTarget.getBoundingClientRect();
      node.style.setProperty('--ai-viewport-height', `${aiBounds.height}px`);
      node.style.setProperty('--ai-viewport-width', `${aiBounds.width}px`);
      node.style.setProperty('--home-width', `${homeBounds.width}px`);
      // Lay out settings at their destination size throughout either direction.
      // The moving shell clips the unrevealed content instead of compressing it.
      node.style.setProperty(
        '--settings-viewport-width',
        `${settingsBounds.width}px`,
      );
      node.style.setProperty(
        '--settings-viewport-height',
        `${settingsBounds.height}px`,
      );
      const bounds =
        mode === 'settings'
          ? settingsBounds
          : mode === 'ai'
            ? aiBounds
            : homeBounds;
      const height = expanded
        ? bounds.height
        : Number.parseFloat(
            getComputedStyle(node.querySelector('.search-island')!).minHeight,
          );
      Object.assign(node.style, {
        position: 'fixed',
        left: `${from.x}px`,
        top: `${from.y}px`,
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
        onPlay(mode);
        const next = animate(
          node,
          {
            left: [from.x, bounds.x],
            top: [from.y, bounds.y],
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
            ...node.querySelectorAll(
              '.primary-home, .primary-settings, .primary-ai',
            ),
          ].flatMap((layer) => layer.getAnimations());
          await Promise.allSettled(content.map((effect) => effect.finished));
          if (sequence.current !== version || animation.current !== next)
            return;
          animation.current = null;
          // Stable settings share the destination's responsive viewport insets.
          // No pixel offset remains tied to the movable home/search anchor.
          if (expanded)
            node.setAttribute(
              mode === 'settings' ? 'data-settings-settled' : 'data-ai-settled',
              '',
            );
          for (const property of ['position', 'left', 'top', 'width', 'height'])
            node.style.removeProperty(property);
          if (!expanded) node.style.removeProperty('--home-width');
          onSettled(mode);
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
    let disposed = false;
    const updateTarget = () => {
      if (disposed) return;
      if (
        previous.current !== mode ||
        animation.current ||
        playbackFrame.current !== null
      )
        move();
      previous.current = mode;
      previousSide.current = navigationSide;
    };
    // A side change can move the destination without notifying ResizeObserver.
    // Let StartPage apply the new root insets before remeasuring an active morph.
    if (previousSide.current !== navigationSide) queueMicrotask(updateTarget);
    else updateTarget();
    const resized = () => {
      if (
        expanded &&
        (node.hasAttribute('data-settings-settled') ||
          node.hasAttribute('data-ai-settled'))
      ) {
        // Outer geometry follows CSS immediately; only the clipped content's
        // target height needs refreshing when the viewport itself resizes.
        node.style.setProperty(
          '--settings-viewport-height',
          `${target.getBoundingClientRect().height}px`,
        );
        node.style.setProperty(
          '--ai-viewport-height',
          `${aiTarget.getBoundingClientRect().height}px`,
        );
        node.style.setProperty(
          '--ai-viewport-width',
          `${aiTarget.getBoundingClientRect().width}px`,
        );
      } else if (
        expanded ||
        animation.current ||
        playbackFrame.current !== null
      )
        move(true);
    };
    // The responsive Sidebar may restore its canvas space after window.resize.
    const canvas = anchor.closest('main') ?? anchor;
    let width = canvas.clientWidth;
    let anchorWidth = anchor.clientWidth;
    const observer = new ResizeObserver(() => {
      const canvasChanged = canvas.clientWidth !== width;
      if (canvas.clientWidth === width && anchor.clientWidth === anchorWidth)
        return;
      width = canvas.clientWidth;
      anchorWidth = anchor.clientWidth;
      // Anchor changes can retarget an in-flight morph, but settled settings
      // never need a position correction when a search preset changes.
      if (
        !canvasChanged &&
        expanded &&
        !animation.current &&
        playbackFrame.current === null
      )
        return;
      resized();
    });
    observer.observe(canvas);
    observer.observe(anchor);
    window.addEventListener('resize', resized);
    return () => {
      disposed = true;
      observer.disconnect();
      window.removeEventListener('resize', resized);
    };
  }, [mode, expanded, navigationSide, reduce, onSettled, onPlay]);
  useLayoutEffect(() => {
    // Keep the height until React commits the latest settled home state too;
    // removing it in the animation promise briefly leaves a morphing layer at 0px.
    if (
      !expanded &&
      !busy &&
      !animation.current &&
      playbackFrame.current === null
    ) {
      shell.current?.style.removeProperty('--settings-viewport-height');
      // A hidden absolute AI layer must not extend the home canvas's overflow.
      shell.current?.style.removeProperty('--ai-viewport-height');
      shell.current?.style.removeProperty('--ai-viewport-width');
    }
    if (!busy && !animation.current && playbackFrame.current === null) {
      shell.current?.style.removeProperty('--settings-viewport-width');
      shell.current?.removeAttribute('data-playing');
    }
  }, [expanded, busy]);
  useLayoutEffect(() => {
    const node = shell.current;
    return () => {
      sequence.current += 1;
      if (playbackFrame.current !== null)
        cancelAnimationFrame(playbackFrame.current);
      playbackFrame.current = null;
      animation.current?.stop();
      animation.current = null;
      node?.style.removeProperty('--settings-viewport-width');
    };
  }, []);

  return (
    <>
      {createPortal(
        <>
          <div
            ref={destination}
            className="settings-destination"
            aria-hidden="true"
          />
          <div
            ref={aiDestination}
            className="ai-destination"
            aria-hidden="true"
          />
        </>,
        document.body,
      )}
      <div ref={slot} className="primary-island-slot">
        <div
          ref={shell}
          className="primary-island"
          data-mode={mode}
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
            data-active={mode === 'settings'}
            aria-hidden={mode !== 'settings' || undefined}
            inert={mode !== 'settings' || busy}
            role="region"
            aria-label="设置中心"
          >
            {settings}
          </div>
          <div
            className="primary-ai"
            data-active={mode === 'ai'}
            aria-hidden={mode !== 'ai' || undefined}
            inert={mode !== 'ai' || busy}
          >
            {ai}
          </div>
        </div>
      </div>
    </>
  );
}
