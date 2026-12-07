import type { CSSProperties } from 'react';
import type { BackgroundPatternId } from '@oripel/core/background';
// The ESM entry lets the bundler retain only the five synchronous tiles.
import {
  circuitBoard,
  endlessClouds,
  overlappingCircles,
  topography,
  wiggle,
} from 'hero-patterns/dist/hero-patterns.es.js';

function svgTile(size: number, markup: string, tileSize = size): CSSProperties {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}">${markup}</svg>`;
  return {
    backgroundImage: `url("data:image/svg+xml,${encodeURIComponent(svg)}")`,
    backgroundSize: `${tileSize}px ${tileSize}px`,
  };
}

export function canvasPatternStyle(
  pattern: Exclude<BackgroundPatternId, 'none'>,
  ink: string,
): CSSProperties {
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
    case 'topography':
      return {
        backgroundImage: topography(ink, 1),
        backgroundSize: '600px 600px',
      };
    case 'circles':
      return {
        backgroundImage: overlappingCircles(ink, 1),
        backgroundSize: '80px 80px',
      };
    case 'circuit':
      return {
        backgroundImage: circuitBoard(ink, 1),
        backgroundSize: '304px 304px',
      };
    case 'wiggle':
      return {
        backgroundImage: wiggle(ink, 1),
        backgroundSize: '52px 26px',
      };
    case 'clouds':
      return {
        backgroundImage: endlessClouds(ink, 1),
        backgroundSize: '56px 28px',
      };
  }
}
