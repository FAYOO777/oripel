import { writeFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { mockSuggestions } from './suggestion-fixture';
import { compactNavigation, useNavigationFixture } from './navigation-fixture';
import { waitForSettings } from './settings-helpers';

// Observe the real CSS/WAAPI handoff. A bounded, synchronous preparation cost
// makes premature CSS activation reproducible without asserting machine FPS.
async function recordStartup(
  page: Page,
  expanded: boolean,
  preparation: number,
) {
  if (expanded && page.viewportSize()!.width < 768)
    await page.getByRole('button', { name: '打开资源导航' }).click();
  return page.evaluate(
    async ({ expanded, preparation }) => {
      const shell = document.querySelector<HTMLElement>('.primary-island')!;
      const nav = document.querySelector<HTMLElement>(
        expanded ? '.navigation-settings' : '.navigation-home',
      );
      const root = document.querySelector<HTMLElement>(
        '#search-canvas > .search-stage',
      )!;
      const now = () => performance.now() - triggered;
      const events: {
        kind: string;
        at: number;
        detail?: string;
        timeline?: number | null;
      }[] = [];
      const animations: Animation[] = [];
      const frames: {
        at: number;
        height: number;
        width: number;
        time: number | null;
        navTime: number | null;
        start: number | null;
        navStart: number | null;
      }[] = [];
      let prepared = false;
      let cssDuringPreparation = false;
      const rect = shell.getBoundingClientRect;
      const offsetHeight = Object.getOwnPropertyDescriptor(
        HTMLElement.prototype,
        'offsetHeight',
      )!.get!;
      const nativeAnimate = Element.prototype.animate;
      const setAttribute = root.setAttribute;
      shell.getBoundingClientRect = function () {
        if (!prepared) {
          prepared = true;
          events.push({ kind: 'prepare-start', at: now() });
          cssDuringPreparation = [
            shell,
            nav,
            ...root.querySelectorAll(
              '.primary-home, .primary-settings, .primary-island-surface, .search-greeting, .search-island',
            ),
          ].some((node) =>
            node?.getAnimations().some((a) => a instanceof CSSTransition),
          );
          const bounds = rect.call(this);
          const start = performance.now();
          while (performance.now() - start < preparation) {
            // Test-only layout preparation load; never shipped to the app.
          }
          events.push({ kind: 'measurement-end', at: now() });
          return bounds;
        }
        return rect.call(this);
      };
      Object.defineProperty(shell, 'offsetHeight', {
        configurable: true,
        get() {
          const height = offsetHeight.call(this) as number;
          events.push({ kind: 'prepare-end', at: now() });
          return height;
        },
      });
      root.setAttribute = function (name, value) {
        if (name === 'data-island-view')
          events.push({
            kind: 'play',
            at: now(),
            detail: value,
            timeline: Number(document.timeline.currentTime),
          });
        return setAttribute.call(this, name, value);
      };
      Element.prototype.animate = function (...args) {
        const animation = nativeAnimate.apply(this, args);
        if (this === shell) {
          events.push({ kind: 'waapi-create', at: now() });
          animations.push(animation);
          void animation.ready.then(() => {
            events.push({ kind: 'waapi-ready', at: now() });
          });
        }
        return animation;
      };
      const transition = (event: TransitionEvent) => {
        if (event.target === nav && event.propertyName === 'transform')
          events.push({ kind: event.type, at: now() });
      };
      nav?.addEventListener('transitionrun', transition);
      nav?.addEventListener('transitionstart', transition);
      const triggered = performance.now();
      events.push({ kind: 'trigger', at: 0 });
      try {
        const toggle = expanded
          ? document.querySelector<HTMLButtonElement>(
              '[data-slot=sidebar-footer] button[aria-label="设置"]',
            )
          : shell.querySelector<HTMLButtonElement>(
              '.settings-page[data-active=true] .settings-page-header button:last-child',
            );
        if (!toggle) throw new Error('Missing settings toggle');
        toggle.click();
        do {
          await new Promise(requestAnimationFrame);
          const bounds = rect.call(shell);
          const animation = animations[0];
          const navigation = nav
            ?.getAnimations()
            .find(
              (a) =>
                a instanceof CSSTransition &&
                a.transitionProperty === 'transform',
            );
          const time = (value: CSSNumberish | null | undefined) =>
            typeof value === 'number' ? value : null;
          frames.push({
            at: now(),
            height: bounds.height,
            width: bounds.width,
            time: time(animation?.currentTime),
            navTime: time(navigation?.currentTime),
            start: time(animation?.startTime),
            navStart: time(navigation?.startTime),
          });
        } while (now() < 1200 && shell.dataset.morphing === 'true');
        return {
          expanded,
          triggered,
          preparation,
          hasNavigation: Boolean(nav),
          cssDuringPreparation,
          events,
          frames,
        };
      } finally {
        shell.getBoundingClientRect = rect;
        Reflect.deleteProperty(shell, 'offsetHeight');
        root.setAttribute = setAttribute;
        Element.prototype.animate = nativeAnimate;
        nav?.removeEventListener('transitionrun', transition);
        nav?.removeEventListener('transitionstart', transition);
      }
    },
    { expanded, preparation },
  );
}

test('reversing during preparation cancels stale playback without losing home input', async ({
  page,
}) => {
  await useNavigationFixture(page, compactNavigation);
  await mockSuggestions(page);
  await page.goto('/');
  await page.locator('input[name=q]').fill('保留的搜索文字');
  const home = await page.getByTestId('primary-island').boundingBox();
  const waiting = await page.evaluate(async () => {
    const shell = document.querySelector<HTMLElement>('.primary-island')!;
    const settings = document.querySelector<HTMLButtonElement>(
      '[data-slot=sidebar-footer] button[aria-label="设置"]',
    )!;
    const home = document.querySelector<HTMLButtonElement>(
      '[data-slot=sidebar-footer] button[aria-label="搜索"]',
    )!;
    const height = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      'offsetHeight',
    )!.get!;
    let preparing = false;
    const reversed = new Promise<void>((resolve) => {
      Object.defineProperty(shell, 'offsetHeight', {
        configurable: true,
        get() {
          const value = height.call(this) as number;
          Reflect.deleteProperty(shell, 'offsetHeight');
          preparing =
            shell.dataset.morphing === 'true' &&
            !shell.getAnimations().some((a) => !(a instanceof CSSTransition));
          // Reverse after preparation but before any scheduled playback tick.
          queueMicrotask(() => {
            home.click();
            resolve();
          });
          return value;
        },
      });
    });
    settings.click();
    await reversed;
    for (const button of [settings, home, settings, home, settings, home]) {
      await new Promise(requestAnimationFrame);
      button.click();
    }
    return preparing;
  });
  expect(waiting).toBe(true);
  await waitForSettings(page, false);
  await expect(page.locator('input[name=q]')).toHaveValue('保留的搜索文字');
  await expect(page.locator('input[name=q]')).toBeFocused();
  const restored = await page.getByTestId('primary-island').boundingBox();
  for (const key of ['x', 'y', 'width'] as const)
    expect(restored![key]).toBeCloseTo(home![key], 0);
  await expect(page.locator('#search-canvas > .search-stage')).toHaveAttribute(
    'data-island-view',
    'home',
  );
  expect(
    await page.getByTestId('primary-island').evaluate((node) => ({
      playing: node.hasAttribute('data-playing'),
      height: (node as HTMLElement).style.getPropertyValue(
        '--settings-viewport-height',
      ),
      width: (node as HTMLElement).style.getPropertyValue(
        '--settings-viewport-width',
      ),
    })),
  ).toEqual({ playing: false, height: '', width: '' });
});

for (const viewport of [
  { width: 2560, height: 1440 },
  { width: 1200, height: 800 },
  { width: 390, height: 844 },
]) {
  for (const preparation of [0, 55]) {
    test(`island startup prepares before playing at ${viewport.width}, preparation ${preparation}ms`, async ({
      page,
    }, info) => {
      await page.setViewportSize(viewport);
      await useNavigationFixture(page, compactNavigation);
      await mockSuggestions(page);
      await page.goto('/');
      const records = [];
      for (const expanded of [true, false]) {
        records.push(await recordStartup(page, expanded, preparation));
        await waitForSettings(page, expanded);
      }
      const path = info.outputPath('startup-frames.json');
      await writeFile(path, JSON.stringify(records, null, 2));
      await info.attach('startup frames', {
        path,
        contentType: 'application/json',
      });
      for (const record of records) {
        expect(record.cssDuringPreparation).toBe(false);
        const measured = record.events.find(
          (e) => e.kind === 'measurement-end',
        )!;
        const play = record.events.find((e) => e.kind === 'play')!;
        const prepared = record.events.find((e) => e.kind === 'prepare-end')!;
        const created = record.events.find((e) => e.kind === 'waapi-create')!;
        expect(play).toBeDefined();
        expect(play.at).toBeGreaterThanOrEqual(measured.at);
        expect(play.at).toBeGreaterThanOrEqual(prepared.at);
        expect(created.at).toBeGreaterThanOrEqual(play.at);
        // Motion releases finished animations; currentTime may then be null.
        expect(record.frames.some((frame) => frame.time !== null)).toBe(true);
        const first = record.frames.find((frame) => frame.time! > 0)!;
        // Allow one refresh tick of timestamp quantization, but never include
        // the preparation interval in the animation's initial progress.
        expect(first.start! - record.triggered).toBeGreaterThanOrEqual(
          prepared.at - 20,
        );
        // Animation timelines must share a start, rather than spending the
        // preparation interval on an already-running navigation transition.
        const running = record.frames.find(
          (f) => f.start !== null && f.navStart !== null,
        );
        if (viewport.width >= 768) {
          expect(running).toBeDefined();
          expect(Math.abs(running!.start! - running!.navStart!)).toBeLessThan(
            20,
          );
        }
      }
      await expect(page.locator('input[name=q]')).toBeFocused();
    });
  }
}
