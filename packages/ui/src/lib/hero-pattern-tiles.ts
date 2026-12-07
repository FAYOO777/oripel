import type { CSSProperties } from 'react';
import type { HeroPatternId } from './background-patterns';
import {
  circuitBoard,
  endlessClouds,
  overlappingCircles,
  topography,
  wiggle,
} from 'hero-patterns/dist/hero-patterns.es.js';

export function heroPatternStyle(
  pattern: HeroPatternId,
  ink: string,
): CSSProperties {
  switch (pattern) {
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
