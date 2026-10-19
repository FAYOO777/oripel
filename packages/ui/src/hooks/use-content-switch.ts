import { useLayoutEffect, useRef, useState } from 'react';
import { useReducedMotion } from '../lib/category-motion';
import { motionTiming } from '../lib/motion';

// Keep mounted settings pages and their scroll/preview state, but show one at a
// time. Like category lists, interrupted transitions continue from their pose.
export function useContentSwitch<T extends string>(target: T) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLElement>(null);
  const animation = useRef<{ id: T; value: Animation } | null>(null);
  const [state, setState] = useState({
    active: target,
    target,
    phase: 'idle' as 'idle' | 'exiting' | 'entering',
  });
  if (reduce && (state.active !== target || state.phase !== 'idle')) {
    setState({ active: target, target, phase: 'idle' });
  } else if (state.target !== target) {
    setState({
      ...state,
      target,
      phase: target === state.active ? 'entering' : 'exiting',
    });
  }
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const from =
      animation.current?.id === state.active
        ? Number(getComputedStyle(node).opacity)
        : undefined;
    animation.current?.value.cancel();
    animation.current = null;
    if (reduce || state.phase === 'idle') return;
    const exiting = state.phase === 'exiting';
    const next = node.animate(
      [{ opacity: from ?? (exiting ? 1 : 0) }, { opacity: exiting ? 0 : 1 }],
      { ...motionTiming(node, 'content-half'), fill: 'both' },
    );
    animation.current = { id: state.active, value: next };
    next.onfinish = () => {
      if (animation.current?.value !== next) return;
      setState((current) =>
        exiting
          ? { ...current, active: current.target, phase: 'entering' }
          : { ...current, phase: 'idle' },
      );
    };
  }, [state, reduce]);
  useLayoutEffect(() => () => animation.current?.value.cancel(), []);
  return { ref, displayed: state.active, phase: state.phase };
}
