import type { CSSProperties } from 'react';
import type { BackgroundPatternId } from '@oripel/core/background';
import {
  circuitBoard,
  endlessClouds,
  overlappingCircles,
  topography,
  wiggle,
} from 'hero-patterns';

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
        backgroundImage: topography(ink, 1),
        backgroundSize: preview ? '48px 48px' : '600px 600px',
      };
    case 'circles':
      return {
        backgroundImage: overlappingCircles(ink, 1),
        backgroundSize: preview ? '14px 14px' : '80px 80px',
      };
    case 'circuit':
      return {
        backgroundImage: circuitBoard(ink, 1),
        backgroundSize: preview ? '36px 36px' : '304px 304px',
      };
    case 'wiggle':
      return {
        backgroundImage: wiggle(ink, 1),
        backgroundSize: preview ? '16px 8px' : '52px 26px',
      };
    case 'clouds':
      return {
        backgroundImage: endlessClouds(ink, 1),
        backgroundSize: preview ? '18px 9px' : '56px 28px',
      };
  }
}
