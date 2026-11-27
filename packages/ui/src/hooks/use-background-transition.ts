import { useLayoutEffect, useRef, useState } from 'react';
import { cubicBezier } from 'motion';
import {
  resolvedSolidColor,
  solidForeground,
  type BackgroundSettings,
} from '@oripel/core/background';
import type { ThemePalette } from '@oripel/core/theme';
import { useReducedMotion } from '../lib/category-motion';
import { motionCurve, motionTiming } from '../lib/motion';
import type { RetainWallpaper } from './use-wallpaper';
import { GreetingContrast } from '../lib/greeting-contrast';

type Tween = { from: number; started: number };
type ColorTween = { from: string; to: string; started: number };
type Surface = { mode: 'wallpaper' | 'solid'; url: string; color: string };
type Layer = Surface & {
  id: number;
  opacity: number;
  fade: Tween | null;
  tint: ColorTween | null;
  release: () => void;
  retired: boolean;
  nodes: Set<HTMLElement>;
};

function mix(from: string, to: string, progress: number) {
  return `#${[1, 3, 5]
    .map((start) => {
      const a = parseInt(from.slice(start, start + 2), 16);
      const b = parseInt(to.slice(start, start + 2), 16);
      return Math.round(a + (b - a) * progress)
        .toString(16)
        .padStart(2, '0');
    })
    .join('')}`;
}

// One local scene and animation clock for the real background and its preview.
// React observes layer topology only; per-frame colors/opacity update these
// background nodes directly, without rerendering navigation or search content.
export class BackgroundTransition {
  private layers: Layer[];
  private nextId = 0;
  private listeners = new Set<() => void>();
  private canvases = new Map<HTMLElement, GreetingContrast>();
  private frame: number | null = null;
  private duration = 600;
  private ease = cubicBezier(0.45, 0, 0.55, 1);

  constructor(initial: Surface) {
    this.layers = [this.layer(initial, () => {})];
  }
  private layer(surface: Surface, release: () => void): Layer {
    return {
      ...surface,
      color: surface.mode === 'wallpaper' ? '#151819' : surface.color,
      id: this.nextId++,
      opacity: 1,
      fade: null,
      tint: null,
      release,
      retired: false,
      nodes: new Set(),
    };
  }
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  getSnapshot = () => this.layers;
  private changed() {
    this.layers = [...this.layers];
    for (const listener of this.listeners) listener();
  }
  private retired(layer: Layer) {
    layer.retired = true;
    if (!layer.nodes.size) layer.release();
  }
  attachLayer(layer: Layer, node: HTMLElement) {
    layer.nodes.add(node);
    this.paintLayer(layer, node);
    return () => {
      layer.nodes.delete(node);
      if (layer.retired && !layer.nodes.size) layer.release();
    };
  }
  attachCanvas(node: HTMLElement) {
    const contrast = new GreetingContrast(node, this.requestPaint);
    this.canvases.set(node, contrast);
    this.paint();
    return () => {
      contrast.dispose();
      this.canvases.delete(node);
    };
  }
  refreshContrast() {
    for (const contrast of this.canvases.values()) contrast.invalidateStyles();
    this.paint();
  }
  private requestPaint = (immediate = false) => {
    if (immediate) this.paint();
    else if (this.frame === null) this.frame = requestAnimationFrame(this.run);
  };
  private paintLayer(layer: Layer, node: HTMLElement) {
    node.style.setProperty('--background-layer-opacity', `${layer.opacity}`);
    node.style.setProperty('--background-layer-color', layer.color);
  }
  private paint() {
    // Batch geometry/style reads before any background or greeting writes.
    for (const contrast of this.canvases.values()) contrast.measure();
    let color = '#151819';
    let wallpaper = 0;
    let custom = false;
    for (const layer of this.layers) {
      color = mix(
        color,
        layer.mode === 'solid' ? layer.color : '#151819',
        layer.opacity,
      );
      wallpaper =
        wallpaper * (1 - layer.opacity) +
        (layer.mode === 'wallpaper' ? layer.opacity : 0);
      if (layer.mode === 'wallpaper') custom = true;
      for (const node of layer.nodes) this.paintLayer(layer, node);
    }
    for (const [canvas, contrast] of this.canvases) {
      canvas.style.setProperty('--background-scene-color', color);
      contrast.paint(
        this.layers,
        solidForeground(color),
        wallpaper > 0 && custom,
      );
    }
  }
  private progress(started: number, now: number) {
    return this.ease(Math.min(1, Math.max(0, (now - started) / this.duration)));
  }
  private advance(now: number, instant = false) {
    for (const layer of this.layers) {
      if (layer.fade) {
        const p = instant ? 1 : this.progress(layer.fade.started, now);
        layer.opacity = layer.fade.from + (1 - layer.fade.from) * p;
        if (p === 1) layer.fade = null;
      }
      if (layer.tint) {
        const p = instant ? 1 : this.progress(layer.tint.started, now);
        layer.color = mix(layer.tint.from, layer.tint.to, p);
        if (p === 1) layer.tint = null;
      }
    }
    // An opaque incoming layer covers everything below it. Earlier fades may
    // finish while a newer one runs: discard only their covered predecessors.
    let opaque = 0;
    this.layers.forEach((layer, index) => {
      if (layer.opacity === 1) opaque = index;
    });
    if (opaque > 0) {
      const previous = this.layers.slice(0, opaque);
      this.layers = this.layers.slice(opaque);
      for (const layer of previous) this.retired(layer);
      this.changed();
    }
    this.paint();
  }
  private run = (now: number) => {
    this.frame = null;
    this.advance(now);
    if (
      this.layers.some((layer) => layer.fade || layer.tint) ||
      [...this.canvases.values()].some((contrast) => contrast.moving)
    )
      this.frame = requestAnimationFrame(this.run);
  };
  update(surface: Surface, instant: boolean, retain: RetainWallpaper) {
    const now = performance.now();
    const timing = motionTiming(document.documentElement, 'background');
    this.duration = Number(timing.duration);
    this.ease = cubicBezier(...motionCurve(timing.easing!));
    this.advance(now);
    const last = this.layers.at(-1)!;
    if (surface.mode === 'solid' && last.mode === 'solid') {
      if (surface.color !== (last.tint?.to ?? last.color))
        last.tint = { from: last.color, to: surface.color, started: now };
    } else if (surface.mode !== last.mode || surface.url !== last.url) {
      const layer = this.layer(
        surface,
        surface.mode === 'wallpaper' ? retain(surface.url) : () => {},
      );
      layer.opacity = instant ? 1 : 0;
      if (!instant) layer.fade = { from: 0, started: now };
      this.layers = [...this.layers, layer];
      this.changed();
    }
    if (instant) this.advance(now, true);
    if (this.frame !== null) cancelAnimationFrame(this.frame);
    this.frame = null;
    this.paint();
    if (
      this.layers.some((layer) => layer.fade || layer.tint) ||
      [...this.canvases.values()].some((contrast) => contrast.moving)
    )
      this.frame = requestAnimationFrame(this.run);
  }
  dispose() {
    if (this.frame !== null) cancelAnimationFrame(this.frame);
    this.frame = null;
    for (const layer of this.layers) this.retired(layer);
    for (const contrast of this.canvases.values()) contrast.dispose();
    this.canvases.clear();
  }
  finish() {
    if (this.frame !== null) cancelAnimationFrame(this.frame);
    this.frame = null;
    this.advance(performance.now(), true);
  }
}

export function useBackgroundTransition(
  settings: BackgroundSettings,
  wallpaper: { url: string; ready: boolean; retain: RetainWallpaper },
  palette: ThemePalette = 'default',
  resolvedTheme: 'light' | 'dark' = 'dark',
) {
  const reduced = useReducedMotion();
  const effectiveColor = resolvedSolidColor(settings, palette, resolvedTheme);
  const [scene] = useState(
    () =>
      new BackgroundTransition({
        ...settings,
        color: effectiveColor,
        mode:
          settings.mode === 'wallpaper' && wallpaper.url
            ? 'wallpaper'
            : 'solid',
        url: settings.mode === 'wallpaper' ? wallpaper.url : '',
      }),
  );
  const initial = useRef({
    pending: settings.mode === 'wallpaper' && !wallpaper.ready,
    selection: settings.wallpaperId,
  });
  const prevState = useRef({
    mode: settings.mode,
    followTheme: Boolean(settings.followTheme),
    palette,
    resolvedTheme,
  });
  const lifetime = useRef(0);
  useLayoutEffect(() => {
    const version = ++lifetime.current;
    // StrictMode reconnects synchronously. Release only on an actual unmount,
    // after both canvas ref cleanups have detached their background nodes.
    return () =>
      queueMicrotask(() => {
        if (lifetime.current === version) scene.dispose();
      });
  }, [scene]);
  const { mode, wallpaperId } = settings;
  const followTheme = Boolean(settings.followTheme);
  const { url, ready, retain } = wallpaper;
  useLayoutEffect(() => {
    if (initial.current.selection !== wallpaperId || mode !== 'wallpaper')
      initial.current.pending = false;
    if (mode === 'wallpaper' && !ready) {
      if (reduced) scene.finish();
      return;
    }
    const prev = prevState.current;
    const themeLinkedChange =
      mode === 'solid' &&
      followTheme &&
      prev.mode === 'solid' &&
      prev.followTheme &&
      (prev.palette !== palette || prev.resolvedTheme !== resolvedTheme);
    prevState.current = { mode, followTheme, palette, resolvedTheme };
    const restoring = initial.current.pending;
    initial.current.pending = false;
    scene.update(
      {
        mode: mode === 'wallpaper' && url ? 'wallpaper' : 'solid',
        color: effectiveColor,
        url: mode === 'wallpaper' ? url : '',
      },
      reduced || restoring || themeLinkedChange,
      retain,
    );
  }, [
    scene,
    mode,
    effectiveColor,
    followTheme,
    palette,
    resolvedTheme,
    wallpaperId,
    url,
    ready,
    reduced,
    retain,
  ]);
  return scene;
}
