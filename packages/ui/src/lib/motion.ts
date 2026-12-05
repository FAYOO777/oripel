// CSS custom properties are the single source for CSS, WAAPI and Motion timings.
// Read during preparation, never between the coordinated CSS/WAAPI starts.
export function parseMotionDuration(value: string): number {
  const duration = value.trim();
  // Production CSS can minify 225ms to .225s; JS timers and WAAPI use milliseconds.
  return Number.parseFloat(duration) * (duration.endsWith('ms') ? 1 : 1000);
}

export function motionTiming(
  node: Element,
  kind:
    'island' | 'content' | 'content-half' | 'background' | 'popup' | 'provider',
): KeyframeAnimationOptions {
  const style = getComputedStyle(node);
  return {
    duration: parseMotionDuration(style.getPropertyValue(`--motion-${kind}`)),
    easing: style.getPropertyValue('--motion-ease').trim(),
  };
}

export function motionCurve(easing: string): [number, number, number, number] {
  return easing.match(/[\d.]+/g)!.map(Number) as [
    number,
    number,
    number,
    number,
  ];
}

export function motionBlur(node: Element) {
  return Number.parseFloat(
    getComputedStyle(node).getPropertyValue('--motion-blur'),
  );
}

// Follow a content panel without replacing its completion callback or clock.
export function animateWithContent(
  node: Element,
  frames: Keyframe[],
  primary: Animation,
  durationScale: 1 | 2 = 1,
) {
  const timing = primary.effect!.getTiming();
  const follower = node.animate(frames, {
    ...timing,
    duration: Number(timing.duration) * durationScale,
  });
  Promise.all([primary.ready, follower.ready])
    .then(() => {
      if (
        primary.playState !== 'idle' &&
        follower.playState !== 'idle' &&
        primary.startTime !== null
      )
        follower.startTime = primary.startTime;
    })
    .catch(() => {
      /* A newer content transition cancelled this pair. */
    });
  return follower;
}

export type FlipSpace = 'viewport' | 'offset';

export interface FlipSnapshot {
  element: HTMLElement;
  left: number;
}

interface FlipState {
  left: number;
  scale: number;
}

const activeFlips = new WeakMap<Element, Animation>();
const lastFlipStates = new WeakMap<Element, FlipState>();

function readFlipState(
  element: HTMLElement,
  space: FlipSpace,
): FlipState | null {
  if (space === 'offset') {
    if (element.offsetWidth <= 0 || element.offsetHeight <= 0) return null;
    return { left: element.offsetLeft, scale: 1 };
  }
  const rect = element.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  // offsetWidth rounds fractional grid tracks, which skews even an unscaled
  // translation. Use the resolved border-box width where available.
  const style = getComputedStyle(element);
  const layoutWidth =
    style.boxSizing === 'border-box'
      ? Number.parseFloat(style.width)
      : element.offsetWidth;
  const scale = layoutWidth > 0 ? rect.width / layoutWidth : 1;
  return { left: rect.left, scale };
}

function currentTranslateX(element: Element): number {
  if (!activeFlips.has(element)) return 0;
  const transform = getComputedStyle(element).transform;
  if (!transform || transform === 'none') return 0;
  return new DOMMatrixReadOnly(transform).m41;
}

/** Record settled `left` positions for elements not currently mid-FLIP. */
export function recordFlipPositions(
  elements: Iterable<HTMLElement | null | undefined>,
  space: FlipSpace = 'viewport',
) {
  for (const element of elements) {
    if (!element || activeFlips.has(element)) continue;
    const state = readFlipState(element, space);
    if (!state) {
      lastFlipStates.delete(element);
      continue;
    }
    lastFlipStates.set(element, state);
  }
}

/**
 * Capture each element's pre-commit visual `left` from its last recorded
 * layout position plus any in-flight FLIP `translateX`, then cancel the
 * in-flight animation so subsequent layout reads see the true target geometry.
 */
export function prepareHorizontalFlip(
  elements: Iterable<HTMLElement | null | undefined>,
): FlipSnapshot[] {
  const snapshots: FlipSnapshot[] = [];
  for (const element of elements) {
    if (!element) continue;
    const prev = lastFlipStates.get(element);
    const tx = currentTranslateX(element);
    cancelFlip(element);
    if (!prev) continue;
    snapshots.push({ element, left: prev.left + tx * prev.scale });
  }
  return snapshots;
}

/** Capture live viewport geometry before an imperative layout change. */
export function captureHorizontalFlip(
  elements: Iterable<HTMLElement | null | undefined>,
): FlipSnapshot[] {
  const snapshots: FlipSnapshot[] = [];
  for (const element of elements) {
    if (!element) continue;
    const rect = element.getBoundingClientRect();
    if (rect.width && rect.height) snapshots.push({ element, left: rect.left });
  }
  for (const { element } of snapshots) cancelFlip(element);
  return snapshots;
}

/** Cancel any in-flight WAAPI horizontal FLIP animation on `element`. */
export function cancelFlip(element: Element | null | undefined) {
  if (!element) return;
  const existing = activeFlips.get(element);
  if (!existing) return;
  activeFlips.delete(element);
  existing.cancel();
}

/**
 * Play a WAAPI `translateX(dx) -> translateX(0)` FLIP transition from captured
 * visual `left` positions, clearing the effect cleanly on completion.
 */
export function playHorizontalFlip(
  snapshots: FlipSnapshot[],
  kind: 'island' | 'content',
  reduce: boolean,
  onFinish?: () => void,
  space: FlipSpace = 'viewport',
): Animation[] {
  const animations: Animation[] = [];
  let pending = 0;
  for (const { element, left: previousLeft } of snapshots) {
    cancelFlip(element);
    if (!element.isConnected) continue;
    const state = readFlipState(element, space);
    if (!state) {
      lastFlipStates.delete(element);
      continue;
    }
    lastFlipStates.set(element, state);
    if (reduce) continue;
    const dx = (previousLeft - state.left) / state.scale;
    if (Math.abs(dx) < 0.5) continue;
    const animation = element.animate(
      [{ transform: `translateX(${dx}px)` }, { transform: 'translateX(0px)' }],
      motionTiming(element, kind),
    );
    activeFlips.set(element, animation);
    animations.push(animation);
    pending += 1;
    const settle = () => {
      if (activeFlips.get(element) === animation) activeFlips.delete(element);
      pending -= 1;
      if (pending === 0) onFinish?.();
    };
    animation.addEventListener('finish', settle, { once: true });
    animation.addEventListener('cancel', settle, { once: true });
  }
  if (animations.length === 0) onFinish?.();
  return animations;
}
