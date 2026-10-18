import { useSyncExternalStore } from 'react';

// Based on Motion Smooth Tabs' public demo, tuned to 10px travel and 0.15s entry.
export const CATEGORY_TRANSITION: KeyframeAnimationOptions = {
  duration: 300,
  easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
};
export const CATEGORY_ENTER: KeyframeAnimationOptions = {
  ...CATEGORY_TRANSITION,
  duration: 150,
};
export const CATEGORY_EXIT: KeyframeAnimationOptions = {
  duration: 150,
  easing: 'ease-out',
};
export const CATEGORY_SLIDE = 10;
export const CATEGORY_BLUR = 4;

const query = '(prefers-reduced-motion: reduce)';
function subscribe(listener: () => void) {
  const media = matchMedia(query);
  media.addEventListener('change', listener);
  return () => media.removeEventListener('change', listener);
}
export function useReducedMotion() {
  return useSyncExternalStore(
    subscribe,
    () => matchMedia(query).matches,
    () => true,
  );
}
