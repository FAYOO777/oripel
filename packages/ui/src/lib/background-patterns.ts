import type { CSSProperties } from 'react';
import type { BackgroundPatternId } from '@oripel/core/background';
import { useEffect, useState } from 'react';

export type HeroPatternId = Exclude<
  BackgroundPatternId,
  'none' | 'dots' | 'grid' | 'diagonal'
>;

type HeroPatterns = typeof import('./hero-pattern-tiles');
let heroPatterns: HeroPatterns | null = null;
let pending: Promise<HeroPatterns | null> | undefined;

export function isHeroPattern(
  pattern: BackgroundPatternId,
): pattern is HeroPatternId {
  return (
    pattern !== 'none' &&
    pattern !== 'dots' &&
    pattern !== 'grid' &&
    pattern !== 'diagonal'
  );
}

export function loadHeroPatterns() {
  return (pending ??= import('./hero-pattern-tiles').then(
    (tiles) => (heroPatterns = tiles),
    () => null,
  ));
}

export function useCanvasPattern(pattern: BackgroundPatternId, ink: string) {
  const [tiles, setTiles] = useState(() => heroPatterns);
  const [displayed, setDisplayed] = useState<BackgroundPatternId>('none');
  const waiting = isHeroPattern(pattern) && !tiles;
  useEffect(() => {
    if (!waiting) return;
    let active = true;
    void loadHeroPatterns().then((next) => {
      if (active) setTiles(next);
    });
    return () => {
      active = false;
    };
  }, [waiting]);

  // Keep the previous tile visible while the first rich pattern loads.
  if (!waiting && displayed !== pattern) setDisplayed(pattern);
  const id = waiting ? displayed : pattern;
  const style = isHeroPattern(id)
    ? tiles?.heroPatternStyle(id, ink)
    : canvasPatternStyle(id, ink);
  return { id, style };
}

function svgTile(size: number, markup: string, tileSize = size): CSSProperties {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}">${markup}</svg>`;
  return {
    backgroundImage: `url("data:image/svg+xml,${encodeURIComponent(svg)}")`,
    backgroundSize: `${tileSize}px ${tileSize}px`,
  };
}

function canvasPatternStyle(
  pattern: Exclude<BackgroundPatternId, HeroPatternId>,
  ink: string,
): CSSProperties | undefined {
  switch (pattern) {
    case 'dots':
      return svgTile(18, `<circle cx="9" cy="9" r="1" fill="${ink}"/>`);
    case 'grid':
      return svgTile(
        24,
        `<path d="M.5 24V0M0 .5H24" fill="none" stroke="${ink}"/>`,
      );
    case 'diagonal':
      // Keep 12px perpendicular spacing between the 45° strokes.
      return svgTile(
        12,
        `<path d="M-1 1 1 -1M-1 13 13 -1M11 13 13 11" fill="none" stroke="${ink}" stroke-width="${Math.SQRT1_2}"/>`,
        12 * Math.SQRT2,
      );
    case 'none':
      return undefined;
  }
}
