// CSS custom properties are the single source for CSS, WAAPI and Motion timings.
// Read during preparation, never between the coordinated CSS/WAAPI starts.
export function motionTiming(
  node: Element,
  kind: 'island' | 'content' | 'content-half' | 'background',
): KeyframeAnimationOptions {
  const style = getComputedStyle(node);
  return {
    duration: Number.parseFloat(style.getPropertyValue(`--motion-${kind}`)),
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
