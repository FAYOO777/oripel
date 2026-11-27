import type { CSSProperties } from 'react';
import type { BackgroundPatternId } from '@oripel/core/background';

function svgUrl(svg: string): string {
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

function topographySvg(ink: string): string {
  const svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120" fill="none">',
    `<g stroke="${ink}" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round">`,
    '<path d="M-15 24c22-14 44-10 62 4s38 18 58 2 22-16 30-10"/>',
    '<path d="M-15 58c24 14 44 6 62-8s42-14 58 2 20 14 30 6"/>',
    '<path d="M-15 92c18-10 42-6 58 8s40 14 60 0 22-12 32-4"/>',
    '<path d="M26 16c14-10 34-4 38 12s-8 30-26 28-26-26-12-40z"/>',
    '<path d="M74 68c16-12 32-4 34 12s-12 26-28 24-22-24-6-36z"/>',
    '</g>',
    '</svg>',
  ].join('');
  return svgUrl(svg);
}

function circlesSvg(ink: string): string {
  const svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80" viewBox="0 0 80 80" fill="none">',
    `<g stroke="${ink}" stroke-width="1.1">`,
    '<circle cx="0" cy="0" r="40"/>',
    '<circle cx="80" cy="0" r="40"/>',
    '<circle cx="0" cy="80" r="40"/>',
    '<circle cx="80" cy="80" r="40"/>',
    '<circle cx="40" cy="40" r="40"/>',
    '</g>',
    '</svg>',
  ].join('');
  return svgUrl(svg);
}

function leopardSvg(ink: string): string {
  // Edge-wrapped rosettes and spots across a 120x120 tile ensure zero seams.
  const core = [
    // Center rosettes
    `<g stroke="${ink}" stroke-width="2.4" stroke-linecap="round" fill="none">`,
    '<path d="M32 24c5-4 12-2 14 4"/>',
    '<path d="M44 34c-3 5-10 6-14 1"/>',
    '<path d="M27 31c-1-3 0-5 2-6"/>',
    '<path d="M78 20c6-3 13 0 14 6"/>',
    '<path d="M90 31c-4 5-12 5-15-1"/>',
    '<path d="M52 60c6-4 14-1 15 6"/>',
    '<path d="M64 72c-4 5-12 4-15-2"/>',
    '<path d="M47 68c0-3 1-5 3-7"/>',
    '<path d="M20 76c6-3 12 0 13 6"/>',
    '<path d="M31 87c-4 4-11 4-14-1"/>',
    '<path d="M84 74c6-4 13-1 14 5"/>',
    '<path d="M95 85c-4 5-11 4-14-1"/>',
    // Boundary-crossing rosettes (wrapped cleanly at x=0/120 and y=0/120)
    '<path d="M-6 48c5-4 12-1 13 5"/>',
    '<path d="M5 59c-4 4-10 4-13-1"/>',
    '<path d="M114 48c5-4 12-1 13 5"/>',
    '<path d="M125 59c-4 4-10 4-13-1"/>',
    '<path d="M54 -5c5-4 12-1 13 5"/>',
    '<path d="M65 6c-4 4-10 4-13-1"/>',
    '<path d="M54 115c5-4 12-1 13 5"/>',
    '<path d="M65 126c-4 4-10 4-13-1"/>',
    '</g>',
    // Organic inner & filler spots
    `<g fill="${ink}">`,
    '<circle cx="36" cy="30" r="2.2"/>',
    '<circle cx="83" cy="26" r="2"/>',
    '<circle cx="56" cy="66" r="2.4"/>',
    '<circle cx="24" cy="82" r="2"/>',
    '<circle cx="88" cy="80" r="2.2"/>',
    '<circle cx="14" cy="14" r="2.2"/>',
    '<circle cx="64" cy="38" r="1.8"/>',
    '<circle cx="104" cy="46" r="2.1"/>',
    '<circle cx="16" cy="104" r="2.1"/>',
    '<circle cx="72" cy="104" r="1.9"/>',
    '<circle cx="106" cy="108" r="2.2"/>',
    '<circle cx="0" cy="54" r="1.9"/>',
    '<circle cx="120" cy="54" r="1.9"/>',
    '<circle cx="60" cy="0" r="1.9"/>',
    '<circle cx="60" cy="120" r="1.9"/>',
    '</g>',
  ].join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120">${core}</svg>`;
  return svgUrl(svg);
}

export function canvasPatternStyle(
  pattern: Exclude<BackgroundPatternId, 'none'>,
  ink: string,
  preview = false,
): CSSProperties {
  switch (pattern) {
    case 'dots':
      return {
        backgroundImage: `radial-gradient(${ink} ${preview ? '1.1px' : '1px'}, transparent ${preview ? '1.1px' : '1px'})`,
        backgroundSize: preview ? '6px 6px' : '18px 18px',
      };
    case 'grid':
      return {
        backgroundImage: `linear-gradient(to right, ${ink} 1px, transparent 1px), linear-gradient(to bottom, ${ink} 1px, transparent 1px)`,
        backgroundSize: preview ? '6px 6px' : '24px 24px',
      };
    case 'diagonal':
      return {
        backgroundImage: `repeating-linear-gradient(-45deg, ${ink} 0, ${ink} 1px, transparent 1px, transparent ${preview ? '4px' : '12px'})`,
      };
    case 'topography':
      return {
        backgroundImage: topographySvg(ink),
        backgroundSize: preview ? '20px 20px' : '120px 120px',
      };
    case 'circles':
      return {
        backgroundImage: circlesSvg(ink),
        backgroundSize: preview ? '14px 14px' : '80px 80px',
      };
    case 'leopard':
      return {
        backgroundImage: leopardSvg(ink),
        backgroundSize: preview ? '20px 20px' : '120px 120px',
      };
  }
}
