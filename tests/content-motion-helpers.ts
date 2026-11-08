import { expect, type Locator } from '@playwright/test';

declare global {
  interface Window {
    contentMotionProbe?: {
      original: Element['animate'];
      animations: Animation[];
    };
  }
}

// Pause real application animations on creation, then seek them deterministically.
// Unlike screenshots of the final state, this catches animations on hidden panels.
export async function observeContentMotion(root: Locator, panels: string) {
  await root.evaluate((root, panels) => {
    const original = Element.prototype.animate;
    const probe = { original, animations: [] as Animation[] };
    window.contentMotionProbe = probe;
    Element.prototype.animate = function (...args) {
      const animation = original.apply(this, args);
      if (root.contains(this) && this.matches(panels)) {
        animation.pause();
        probe.animations.push(animation);
      }
      return animation;
    };
  }, panels);
  return {
    async sample(index: number, progress: number) {
      await expect
        .poll(() =>
          root.evaluate(() => window.contentMotionProbe!.animations.length),
        )
        .toBeGreaterThan(index);
      return root.evaluate(
        async (root, { panels, index, progress }) => {
          const animation = window.contentMotionProbe!.animations[index]!;
          await animation.ready;
          const duration = Number(animation.effect!.getTiming().duration);
          animation.currentTime = duration * progress;
          await new Promise(requestAnimationFrame);
          const target = (animation.effect as KeyframeEffect).target!;
          return {
            phase: (root as HTMLElement).dataset.contentPhase,
            owner: (target as HTMLElement).dataset.contentId,
            duration,
            easing: animation.effect!.getTiming().easing,
            panels: [...root.querySelectorAll<HTMLElement>(panels)].map(
              (panel) => ({
                id: panel.dataset.contentId,
                active: panel.dataset.active === 'true',
                opacity: Number(getComputedStyle(panel).opacity),
                visible: getComputedStyle(panel).visibility === 'visible',
                inert: panel.inert,
              }),
            ),
          };
        },
        { panels, index, progress },
      );
    },
    async finish(index: number) {
      await root.evaluate((_, index) => {
        window.contentMotionProbe!.animations[index]!.finish();
      }, index);
    },
    async stop() {
      await root.evaluate(() => {
        const probe = window.contentMotionProbe;
        if (!probe) return;
        Element.prototype.animate = probe.original;
        for (const animation of probe.animations) animation.cancel();
        delete window.contentMotionProbe;
      });
    },
  };
}

// Complement deterministic seeking with natural rAF sampling. No pause, finish,
// animation wrapper or fixed sleep is used; return after a real exit/entry cycle.
export async function recordContentHandoff(
  root: Locator,
  panels: string,
  activate: () => Promise<void>,
  companion?: string,
) {
  const recording = root.evaluate(
    async (root, { panels, companion }) => {
      const frames = [];
      const begin = performance.now();
      let started = false;
      do {
        await new Promise(requestAnimationFrame);
        const phase = (root as HTMLElement).dataset.contentPhase;
        const active = root.querySelector<HTMLElement>(
          `${panels}[data-active=true]`,
        );
        const nodes = [...root.querySelectorAll<HTMLElement>(panels)];
        const shared = companion
          ? root.querySelector<HTMLElement>(companion)
          : null;
        const sharedStyle = shared ? getComputedStyle(shared) : null;
        started ||= phase !== 'idle';
        frames.push({
          at: performance.now() - begin,
          phase,
          active: active?.dataset.contentId,
          opacity: active ? Number(getComputedStyle(active).opacity) : 0,
          companionOpacity: sharedStyle ? Number(sharedStyle.opacity) : null,
          companionVisible: sharedStyle
            ? sharedStyle.display !== 'none' &&
              sharedStyle.visibility !== 'hidden'
            : false,
          visible: nodes.filter(
            (node) =>
              getComputedStyle(node).visibility === 'visible' &&
              Number(getComputedStyle(node).opacity) > 0.001,
          ).length,
          overflow:
            document.documentElement.scrollWidth > innerWidth ||
            document.documentElement.scrollHeight > innerHeight,
        });
        if (started && phase === 'idle') return frames;
      } while (performance.now() - begin < 5000);
      throw new Error(
        'No complete content transition observed after activation',
      );
    },
    { panels, companion },
  );
  const [, frames] = await Promise.all([activate(), recording]);
  return frames;
}

// Shared contract for every settings page and secondary tab, including future
// theme/layout controls: fade the displayed panel out, then the target panel in.
export async function expectContentHandoff({
  root,
  panels,
  trigger,
  from,
  to,
}: {
  root: Locator;
  panels: string;
  trigger: Locator;
  from: string;
  to: string;
}) {
  const probe = await observeContentMotion(root, panels);
  try {
    // Use real pointer activation: HTMLElement.click() does not exercise the
    // mousedown handler used by Radix TabsTrigger.
    await trigger.click();
    const exiting = await probe.sample(0, 0.5);
    await probe.finish(0);
    const entering = await probe.sample(1, 0.5);
    await probe.finish(1);
    await expect(root).toHaveAttribute('data-content-phase', 'idle');
    for (const [sample, id, phase] of [
      [exiting, from, 'exiting'],
      [entering, to, 'entering'],
    ] as const) {
      expect(
        sample.owner,
        'animate the displayed panel, not a hidden sibling',
      ).toBe(id);
      expect(sample.phase).toBe(phase);
      expect(sample.duration).toBe(225);
      expect(sample.easing).toBe('cubic-bezier(0.45, 0, 0.55, 1)');
      const active = sample.panels.filter((panel) => panel.active);
      expect(active).toHaveLength(1);
      expect(active[0]!.id).toBe(id);
      expect(active[0]!.opacity).toBeCloseTo(0.5, 2);
      expect(active[0]!.visible).toBe(true);
      expect(active[0]!.inert).toBe(phase === 'exiting');
      expect(
        sample.panels.filter((panel) => panel.visible && panel.opacity > 0.001),
      ).toHaveLength(1);
      expect(
        sample.panels
          .filter((panel) => !panel.active)
          .every((panel) => panel.inert),
      ).toBe(true);
    }
    await expect(root.locator(`${panels}[data-active=true]`)).toHaveAttribute(
      'data-content-id',
      to,
    );
    await expect(root.locator(`${panels}[data-active=true]`)).toHaveCSS(
      'opacity',
      '1',
    );
    expect(
      await root
        .locator(panels)
        .evaluateAll(
          (nodes) => nodes.flatMap((node) => node.getAnimations()).length,
        ),
    ).toBe(0);
    return { exiting, entering };
  } finally {
    await probe.stop();
  }
}
