// CSS custom properties are the single source for CSS, WAAPI and Motion timings.
// Read during preparation, never between the coordinated CSS/WAAPI starts.
export function parseMotionDuration(value: string): number {
  const duration = value.trim();
  // Production CSS can minify 225ms to .225s; JS timers and WAAPI use milliseconds.
  return Number.parseFloat(duration) * (duration.endsWith('ms') ? 1 : 1000);
}

export function motionTiming(
  node: Element,
  kind: 'island' | 'content' | 'content-half' | 'background' | 'popup',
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
