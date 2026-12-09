import type { CSSProperties } from 'react';
import type { BackgroundPatternId } from '@oripel/core/background';
import { useEffect, useState } from 'react';

const HERO_PATTERN_IDS = [
  'topography',
  'circles',
  'circuit',
  'clouds',
] as const satisfies readonly BackgroundPatternId[];
export type HeroPatternId = (typeof HERO_PATTERN_IDS)[number];

type HeroPatterns = typeof import('./hero-pattern-tiles');
let heroPatterns: HeroPatterns | null = null;
let pending: Promise<HeroPatterns | null> | undefined;

export function isHeroPattern(
  pattern: BackgroundPatternId,
): pattern is HeroPatternId {
  return HERO_PATTERN_IDS.some((id) => id === pattern);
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

function svgTile(
  width: number,
  markup: string,
  {
    height = width,
    backgroundSize,
  }: { height?: number; backgroundSize?: string } = {},
): CSSProperties {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${markup}</svg>`;
  return {
    backgroundImage: `url("data:image/svg+xml,${encodeURIComponent(svg)}")`,
    backgroundSize: backgroundSize ?? `${width}px ${height}px`,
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
        { backgroundSize: `${12 * Math.SQRT2}px ${12 * Math.SQRT2}px` },
      );
    case 'wiggle':
      return svgTile(
        120,
        `<path d="M0 22 Q30 10 60 22 T120 22" fill="none" stroke="${ink}" stroke-width="1.25" stroke-linecap="round"/>`,
        { height: 44 },
      );
    case 'cross':
      return svgTile(
        40,
        `<path d="M20 15.5v9M15.5 20h9" fill="none" stroke="${ink}" stroke-width="1.2" stroke-linecap="round"/>`,
      );
    case 'dashed-grid':
      return svgTile(
        48,
        `<path d="M48 0H0v48" fill="none" stroke="${ink}" stroke-width="1.1" stroke-dasharray="3 5"/>`,
      );
    case 'none':
      return undefined;
  }
}
