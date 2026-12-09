import {
  sampleGreetingColor,
  type GreetingArea,
  type SamplingLayer,
} from './wallpaper-sampling';

// One small geometry cache per actual canvas. Resize/transition events request
// the existing background clock; no idle polling or independent animation loop.
export class GreetingContrast {
  private area: GreetingArea | null = null;
  private geometryDirty = true;
  private stylesDirty = true;
  private foreground: string | undefined;
  private sampled = false;
  private blur = 0;
  private overlay = 0;
  private light = false;
  private resize: ResizeObserver;
  private root: MutationObserver;
  private transitions = new Set<string>();
  private greeting: HTMLElement | null;
  private measured: {
    area: GreetingArea | null;
    overlay: number;
    blur: number;
    light: boolean;
  };
  private invalidate = () => {
    this.geometryDirty = true;
    if (!this.moving) this.request();
  };
  private transition = (event: TransitionEvent) => {
    const { target, propertyName } = event;
    const search =
      target === document.documentElement && propertyName === '--search-width';
    const navigation =
      propertyName === 'width' &&
      target instanceof Element &&
      target.matches('.resource-layout [data-slot="sidebar-container"]');
    if (!search && !navigation) return;
    if (event.type === 'transitionrun')
      this.transitions.add(event.propertyName);
    else this.transitions.delete(event.propertyName);
    this.invalidate();
  };

  constructor(
    private canvas: HTMLElement,
    private request: (immediate?: boolean) => void,
  ) {
    this.greeting = canvas.querySelector('[data-home-greeting]');
    this.measured = { area: null, overlay: 0, blur: 0, light: false };
    this.resize = new ResizeObserver(this.invalidate);
    this.resize.observe(canvas);
    if (this.greeting) this.resize.observe(this.greeting);
    this.root = new MutationObserver((records) => {
      this.stylesDirty = true;
      this.geometryDirty = true;
      // Resolve themed overlays before View Transitions capture the new view.
      this.request(
        records.some(
          ({ attributeName }) =>
            attributeName === 'class' || attributeName === 'data-theme',
        ),
      );
    });
    this.root.observe(document.documentElement, {
      attributes: true,
      attributeFilter: [
        'class',
        'data-theme',
        'data-navigation-width',
        'data-search-width',
      ],
    });
    window.addEventListener('resize', this.invalidate);
    document.fonts.addEventListener('loadingdone', this.invalidate);
    for (const type of ['transitionrun', 'transitionend', 'transitioncancel'])
      document.documentElement.addEventListener(
        type,
        this.transition as EventListener,
      );
  }
  get moving() {
    return this.transitions.size > 0;
  }
  invalidateStyles() {
    this.stylesDirty = true;
    this.geometryDirty = true;
  }

  // Called for all canvases before the scene writes any per-frame CSS values.
  measure() {
    if (this.stylesDirty) {
      const style = getComputedStyle(this.canvas);
      this.overlay =
        Math.max(
          0,
          Math.min(
            80,
            parseFloat(
              style.getPropertyValue('--wallpaper-overlay-strength'),
            ) || 0,
          ),
        ) / 100;
      this.blur = Math.max(
        0,
        Math.min(
          20,
          parseFloat(style.getPropertyValue('--wallpaper-blur')) || 0,
        ),
      );
      this.light = !document.documentElement.classList.contains('dark');
      this.stylesDirty = false;
    }
    // Width changes can resize the canvas on every frame. Retain the last
    // sampling area until the final width, even while wallpaper colors blend.
    if (this.geometryDirty && (!this.moving || !this.area)) {
      if (this.greeting) {
        const range = document.createRange();
        range.selectNodeContents(this.greeting);
        const text = range.getBoundingClientRect();
        const rect = this.canvas.getBoundingClientRect();
        const width = this.canvas.clientWidth,
          height = this.canvas.clientHeight;
        const scaleX = rect.width / width,
          scaleY = rect.height / height;
        this.area =
          width && height && text.width && text.height && scaleX && scaleY
            ? {
                width,
                height,
                x: (text.left - rect.left) / scaleX,
                y: (text.top - rect.top) / scaleY,
                textWidth: text.width / scaleX,
                textHeight: text.height / scaleY,
              }
            : null;
      }
      this.geometryDirty = false;
    }
    this.measured = {
      area: this.area,
      overlay: this.overlay,
      blur: this.blur,
      light: this.light,
    };
  }

  paint(layers: readonly SamplingLayer[], solid: string, wallpaper: boolean) {
    if (!wallpaper) {
      this.foreground = solid;
      this.canvas.style.setProperty('--background-scene-foreground', solid);
      this.canvas.style.setProperty('--background-scene-shadow', 'none');
      return;
    }
    const { area, overlay, blur, light } = this.measured;
    const sampled = area
      ? sampleGreetingColor(
          layers,
          area,
          overlay,
          blur,
          light,
          this.sampled ? this.foreground : undefined,
        )
      : null;
    if (sampled) {
      this.foreground = sampled;
      this.sampled = true;
    }
    const foreground = this.sampled ? this.foreground : undefined;
    this.canvas.style.setProperty(
      '--background-scene-foreground',
      foreground ?? 'var(--wallpaper-foreground)',
    );
    this.canvas.style.setProperty(
      '--background-scene-shadow',
      foreground
        ? foreground === '#ffffff'
          ? 'var(--greeting-light-text-shadow)'
          : 'var(--greeting-dark-text-shadow)'
        : 'var(--wallpaper-text-shadow)',
    );
  }

  dispose() {
    this.resize.disconnect();
    this.root.disconnect();
    window.removeEventListener('resize', this.invalidate);
    document.fonts.removeEventListener('loadingdone', this.invalidate);
    for (const type of ['transitionrun', 'transitionend', 'transitioncancel'])
      document.documentElement.removeEventListener(
        type,
        this.transition as EventListener,
      );
  }
}
