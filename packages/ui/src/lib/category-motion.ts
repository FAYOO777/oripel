import { useSyncExternalStore } from 'react';

// Fieldbook's directional panel rhythm, without its blur or scale effects.
export const CATEGORY_TRANSITION: KeyframeAnimationOptions = {
  duration: 420,
  easing: 'cubic-bezier(0.22, 0.9, 0.3, 1)',
};
export const CATEGORY_SLIDE = 34;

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
