import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { useReducedMotion } from '../lib/category-motion';
import { motionTiming } from '../lib/motion';

// Keep mounted settings pages and their scroll/preview state, but show one at a
// time. Like category lists, interrupted transitions continue from their pose.
export function useContentSwitch<T extends string>(target: T) {
  const reduce = useReducedMotion();
  const panels = useRef(new Map<T, HTMLElement>());
  const callbacks = useRef(new Map<T, (node: HTMLElement | null) => void>());
  // Radix Presence keeps its composed ref stable: changing a ref callback's
  // closure does not re-register the active node. Register every panel by ID
  // once, then resolve the displayed panel when the transition phase changes.
  const panelRef = useCallback((id: T) => {
    let callback = callbacks.current.get(id);
    if (!callback) {
      callback = (node) => {
        if (node) panels.current.set(id, node);
        else panels.current.delete(id);
      };
      callbacks.current.set(id, callback);
    }
    return callback;
  }, []);
  const animation = useRef<{ id: T; value: Animation } | null>(null);
  // Stable shared surfaces can follow this animation's timing and timeline
  // without owning a second transition state machine.
  const getAnimation = useCallback(() => animation.current?.value ?? null, []);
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
    const node = panels.current.get(state.active);
    const from =
      node && animation.current?.id === state.active
        ? Number(getComputedStyle(node).opacity)
        : undefined;
    animation.current?.value.cancel();
    animation.current = null;
    if (!node || reduce || state.phase === 'idle') return;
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
  return {
    panelRef,
    displayed: state.active,
    phase: state.phase,
    getAnimation,
  };
}
