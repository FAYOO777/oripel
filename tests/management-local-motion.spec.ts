import { expect, test, type Page } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import {
  DEFAULT_PREFERENCES,
  PREFERENCES_KEY,
} from '../packages/core/src/preferences';
import { compactNavigation, useNavigationFixture } from './navigation-fixture';
import { enterSettings } from './settings-helpers';
import { parseMotionDuration } from '../packages/ui/src/lib/motion';
import { observeContentMotion } from './content-motion-helpers';

type Area = 'sites' | 'bookmarks';
const descriptions = {
  sites: '可切换分类 · 其他入口仅展示',
  bookmarks: '可切换分类、展开文件夹 · 其他入口仅展示',
};
const localSelector =
  '[data-management-caption], .management-navigation-island';
const root = (page: Page) => page.locator('.settings-content');
async function activate(page: Page, area: Area) {
  const nav = page.getByRole('navigation', { name: '设置导航', exact: true });
  if (!(await nav.isVisible()))
    await page
      .getByRole('button', { name: '打开设置导航', exact: true })
      .click();
  await nav
    .getByRole('button', {
      name: area === 'sites' ? '网站与分类' : '书签',
      exact: true,
    })
    .click();
}
async function settle(page: Page, area: Area) {
  await expect(root(page)).toHaveAttribute('data-content-phase', 'idle');
  await expect(page.locator(`[data-settings-page=${area}]`)).toHaveAttribute(
    'data-active',
    'true',
  );
}
interface Snapshot {
  at: number;
  weightAnimationId: string | null;
  weightDuration: number;
  phase: string | undefined;
  displayed: string | undefined;
  caption: string | null;
  captionOpacity: number;
  panelOpacity: number;
  islandOpacity: number;
  weight: number;
  rect: number[];
  captionRect: number[];
  colors: number[][];
  contrast: { text: string | null; ratio: number }[];
}
declare global {
  interface Window {
    localPreviewSample: () => Snapshot;
    localPreviewAnimations: number;
    localPreviewPhaseClock?: { primary: Animation; weightOffset: number };
  }
}
async function fixture(
  page: Page,
  theme: 'dark' | 'light' | 'system' = 'dark',
) {
  await useNavigationFixture(page, compactNavigation);
  await page.addInitScript(
    ({ key, value }) => localStorage.setItem(key, JSON.stringify(value)),
    {
      key: PREFERENCES_KEY,
      value: {
        ...DEFAULT_PREFERENCES,
        onlineSuggestions: false,
        themeMode: theme,
        navigation: {
          ...DEFAULT_PREFERENCES.navigation,
          openFolderIds: ['workspace'],
        },
      },
    },
  );
  await page.addInitScript(() => {
    window.localPreviewAnimations = 0;
    const original = Element.prototype.animate;
    Element.prototype.animate = function (...args) {
      if (
        this.matches('[data-management-caption], .management-navigation-island')
      )
        window.localPreviewAnimations++;
      const animation = original.apply(this, args);
      if (
        this.matches('[data-management-caption], .management-navigation-island')
      )
        animation.id = `local-${window.localPreviewAnimations}`;
      return animation;
    };
  });
  await page.goto('/');
  await enterSettings(page);
  await activate(page, 'sites');
  await settle(page, 'sites');
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => {
    window.localPreviewSample = () => {
      const root = document.querySelector<HTMLElement>('.settings-content')!;
      const island = root.querySelector<HTMLElement>(
        '.management-navigation-island',
      )!;
      const caption = root.querySelector<HTMLElement>(
        '[data-management-caption]',
      )!;
      const panel = root.querySelector<HTMLElement>(
        '.settings-page[data-active=true]',
      )!;
      const effective = (node: Element) => {
        let value = 1;
        for (let n: Element | null = node; n; n = n.parentElement) {
          const style = getComputedStyle(n);
          if (style.display === 'none' || style.visibility === 'hidden')
            return 0;
          value *= Number(style.opacity);
        }
        return value;
      };
      const box = (node: Element) => {
        const r = node.getBoundingClientRect();
        return [r.x, r.y, r.width, r.height];
      };
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      const rgb = (color: string) => {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 1, 1);
        const data = ctx.getImageData(0, 0, 1, 1).data;
        return [data[0]!, data[1]!, data[2]!, data[3]! / 255];
      };
      const luminance = (rgb: number[]) =>
        rgb
          .slice(0, 3)
          .map((c) => {
            const s = c / 255;
            return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
          })
          .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i]!, 0);
      const background = rgb(getComputedStyle(island).backgroundColor).slice(
        0,
        3,
      );
      const color = (node: Element) => rgb(getComputedStyle(node).color);
      const contrast = (node: Element) => {
        const layers: Element[] = [];
        for (
          let n: Element | null = node;
          n && n !== island;
          n = n.parentElement
        )
          layers.unshift(n);
        let backing = background;
        for (const layer of layers) {
          const fill = rgb(getComputedStyle(layer).backgroundColor);
          backing = backing.map(
            (c, i) => fill[3]! * fill[i]! + (1 - fill[3]!) * c,
          );
        }
        const foreground = color(node),
          alpha = foreground[3]! * effective(node);
        const composed = backing.map(
          (c, i) => alpha * foreground[i]! + (1 - alpha) * c,
        );
        const a = luminance(composed),
          b = luminance(backing);
        return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      };
      const areas = [...island.querySelectorAll('[data-preview-area]')];
      const textNodes = areas.flatMap((area) =>
        [...area.querySelectorAll('*')].filter(
          (n) =>
            n.getClientRects().length &&
            [...n.childNodes].some(
              (child) =>
                child.nodeType === Node.TEXT_NODE && child.textContent?.trim(),
            ),
        ),
      );
      const weightAnimation = island.getAnimations()[0];
      return {
        at: Number(document.timeline.currentTime),
        weightAnimationId: weightAnimation?.id ?? null,
        weightDuration: weightAnimation
          ? Number(weightAnimation.effect!.getTiming().duration)
          : 0,
        phase: root.dataset.contentPhase,
        displayed: panel.dataset.settingsPage,
        caption: caption.textContent,
        captionOpacity: effective(caption),
        panelOpacity: effective(panel),
        islandOpacity: effective(island),
        weight: Number(
          getComputedStyle(island).getPropertyValue(
            '--preview-bookmarks-weight',
          ),
        ),
        rect: box(island),
        captionRect: box(caption.parentElement!),
        colors: areas.flatMap((area) =>
          [
            area.querySelector('[data-sidebar=menu-button] span'),
            area.querySelector('svg'),
          ]
            .filter((n): n is Element => n !== null)
            .map(color),
        ),
        contrast: textNodes.map((n) => ({
          text: n.textContent,
          ratio: contrast(n),
        })),
      };
    };
  });
  expect(await page.evaluate(() => window.localPreviewAnimations)).toBe(0);
}
async function sample(page: Page) {
  return page.evaluate(() => window.localPreviewSample());
}
async function record(page: Page, to: Area) {
  const recording = page.evaluate(async () => {
    const frames: Snapshot[] = [];
    let started = false;
    const begin = performance.now();
    do {
      await new Promise(requestAnimationFrame);
      const frame = window.localPreviewSample();
      frames.push(frame);
      started ||= frame.phase !== 'idle';
      if (started && frame.phase === 'idle') return frames;
    } while (performance.now() - begin < 5000);
    throw Error('No completed local content handoff');
  });
  const [, frames] = await Promise.all([activate(page, to), recording]);
  return frames;
}
for (const theme of ['dark', 'light'] as const) {
  test(`local handoff samples real caption and foreground midpoints with a stable island (${theme})`, async ({
    page,
  }, info) => {
    await fixture(page, theme);
    const island = page.locator('.management-navigation-island');
    const original = await island.elementHandle();
    const initial = await sample(page);
    for (const to of ['bookmarks', 'sites'] as const) {
      const frames = await record(page, to);
      await writeFile(
        info.outputPath(`${to}-frames.json`),
        JSON.stringify(frames, null, 2),
      );
      for (const frame of frames) {
        expect(frame.islandOpacity).toBe(1);
        expect(frame.rect).toEqual(initial.rect);
        expect(frame.captionRect).toEqual(initial.captionRect);
        expect(frame.caption).toBe(descriptions[frame.displayed as Area]);
        if (frame.phase !== 'idle')
          expect(
            Math.abs(frame.captionOpacity - frame.panelOpacity),
          ).toBeLessThan(0.04);
        for (const text of frame.contrast)
          expect(text.ratio, text.text ?? '').toBeGreaterThanOrEqual(4.5);
      }
      for (const phase of ['exiting', 'entering']) {
        const middle = frames.filter(
          (f) =>
            f.phase === phase &&
            f.captionOpacity > 0.1 &&
            f.captionOpacity < 0.9,
        );
        expect(middle.length, phase).toBeGreaterThan(0);
      }
      // Emphasis is now a single full-span curve, not one fade per phase.
      expect(frames.some((f) => f.weight > 0.01 && f.weight < 0.99)).toBe(true);
      expect(frames.at(-1)!.weight).toBe(to === 'bookmarks' ? 1 : 0);
      const duration = parseMotionDuration(
        await root(page).evaluate((n) =>
          getComputedStyle(n).getPropertyValue('--motion-content'),
        ),
      );
      const active = frames.filter((f) => f.weightAnimationId !== null);
      expect(new Set(active.map((f) => f.weightAnimationId)).size).toBe(1);
      for (const f of active) expect(f.weightDuration).toBe(duration);
      // A full-span curve must keep moving through the content handoff,
      // faster than its mean speed in the central 35–65% range.
      const centralSteps = frames
        .slice(1)
        .map((f, i) => ({ from: frames[i]!, to: f }))
        .filter(({ from, to }) =>
          [from.weight, to.weight].every((w) => w > 0.35 && w < 0.65),
        );
      expect(centralSteps.length).toBeGreaterThan(1);
      for (const { from, to } of centralSteps)
        expect(
          Math.abs(to.weight - from.weight) / (to.at - from.at),
        ).toBeGreaterThan(1 / duration);
      const colorValues = new Set(frames.map((f) => JSON.stringify(f.colors)));
      expect(colorValues.size).toBeGreaterThan(4);
      expect(await island.evaluate((n, old) => n === old, original)).toBe(true);
      await expect(
        page.getByRole('complementary', { name: '导航岛预览', exact: true }),
      ).toHaveAccessibleDescription(descriptions[to]);
      await page
        .locator('.management-preview')
        .screenshot({ path: info.outputPath(`${to}-${theme}.png`) });
    }
  });
}

test('rapid reversals resume current caption and color poses, then reduced motion settles immediately', async ({
  page,
}, info) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await fixture(page, 'system');
  const probe = await observeContentMotion(
    root(page),
    `.settings-page, .settings-shared-preview, ${localSelector}`,
  );
  const pose = async (progress: number) => {
    await page.evaluate(async (progress) => {
      const animations = window.contentMotionProbe!.animations.filter(
        (a) => a.playState !== 'idle' && a.playState !== 'finished',
      );
      await Promise.all(animations.map((a) => a.ready));
      const primary = animations.find((a) =>
        ((a.effect as KeyframeEffect).target as Element).matches(
          '.settings-page',
        ),
      )!;
      const weight = animations.find((a) =>
        ((a.effect as KeyframeEffect).target as Element).matches(
          '.management-navigation-island',
        ),
      );
      const clock = window.localPreviewPhaseClock;
      if (clock?.primary !== primary)
        window.localPreviewPhaseClock = {
          primary,
          weightOffset:
            Number(weight?.currentTime ?? 0) - Number(primary.currentTime ?? 0),
        };
      const time = Number(primary.effect!.getTiming().duration) * progress;
      for (const a of animations) {
        a.pause();
        a.currentTime =
          a === weight
            ? window.localPreviewPhaseClock!.weightOffset + time
            : time;
      }
      await new Promise(requestAnimationFrame);
    }, progress);
    return sample(page);
  };
  const finish = async () => {
    await pose(1);
    await page.evaluate(() => {
      // Complete the phase, not the full-span emphasis animation.
      const animations = window.contentMotionProbe!.animations.filter(
        (a) => a.playState !== 'idle',
      );
      for (const a of [...animations].reverse()) {
        const target = (a.effect as KeyframeEffect).target as Element;
        if (
          !target.matches('.management-navigation-island') &&
          a.playState !== 'finished'
        )
          a.finish();
      }
    });
  };
  const records = [];
  await activate(page, 'bookmarks');
  const before = await pose(0.5);
  const count = await page.evaluate(() => window.localPreviewAnimations);
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  const changedTheme = await sample(page);
  expect(changedTheme.weight).toBe(before.weight);
  expect(changedTheme.captionOpacity).toBe(before.captionOpacity);
  expect(changedTheme.colors).not.toEqual(before.colors);
  expect(await page.evaluate(() => window.localPreviewAnimations)).toBe(count);
  for (const text of changedTheme.contrast)
    expect(text.ratio).toBeGreaterThanOrEqual(4.5);
  await activate(page, 'sites');
  const reversed = await pose(0);
  expect(reversed.captionOpacity).toBeCloseTo(before.captionOpacity, 4);
  expect(reversed.weight).toBeCloseTo(before.weight, 4);
  expect(reversed.caption).toBe(descriptions.sites);
  records.push({ before, changedTheme, reversed });
  await finish();
  await settle(page, 'sites');
  await activate(page, 'bookmarks');
  const beforeLeaving = await pose(0.5);
  await page
    .getByRole('navigation', { name: '设置导航', exact: true })
    .getByRole('button', { name: '主题与布局', exact: true })
    .click();
  const leaving = await pose(0.5);
  expect(leaving.weight).toBeCloseTo(beforeLeaving.weight, 4);
  expect(leaving.captionOpacity).toBeCloseTo(
    beforeLeaving.captionOpacity * 0.5,
    4,
  );
  await activate(page, 'sites');
  const returning = await pose(0);
  expect(returning.captionOpacity).toBeCloseTo(leaving.captionOpacity, 4);
  expect(returning.weight).toBeCloseTo(leaving.weight, 4);
  records.push({ beforeLeaving, leaving, returning });
  await finish();
  await settle(page, 'sites');
  expect((await sample(page)).weight).toBe(0);
  expect((await sample(page)).captionOpacity).toBe(1);
  await activate(page, 'bookmarks');
  await pose(0.5);
  await finish();
  await expect(page.locator('[data-settings-page=bookmarks]')).toHaveAttribute(
    'data-active',
    'true',
  );
  const entering = await pose(0.5);
  await page
    .locator('[data-preview-area=bookmarks] [data-sidebar=menu-button]')
    .first()
    .hover();
  const hovered = await sample(page);
  for (const text of hovered.contrast)
    expect(text.ratio).toBeGreaterThanOrEqual(4.5);
  await activate(page, 'sites');
  const redirected = await pose(0);
  expect(redirected.captionOpacity).toBeCloseTo(entering.captionOpacity, 4);
  expect(redirected.weight).toBeCloseTo(entering.weight, 4);
  await activate(page, 'bookmarks');
  const finalEntry = await pose(0);
  expect(finalEntry.caption).toBe(descriptions.bookmarks);
  records.push({ entering, hovered, redirected, finalEntry });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await settle(page, 'bookmarks');
  expect((await sample(page)).weight).toBe(1);
  for (const area of ['sites', 'bookmarks'] as const) {
    await activate(page, area);
    await settle(page, area);
    const frame = await sample(page);
    expect(frame.captionOpacity).toBe(1);
    expect(frame.caption).toBe(descriptions[area]);
    expect(frame.weight).toBe(area === 'sites' ? 0 : 1);
  }
  await writeFile(
    info.outputPath('reversal-poses.json'),
    JSON.stringify(records, null, 2),
  );
  await probe.stop();
});

test('narrow wrapping reserves both captions without moving the island', async ({
  page,
}, info) => {
  await fixture(page);
  await page.setViewportSize({ width: 390, height: 844 });
  // Larger user text makes the long caption wrap at a supported narrow width.
  await page.addStyleTag({ content: 'html { font-size: 24px; }' });
  const frames = await record(page, 'bookmarks');
  await writeFile(
    info.outputPath('narrow-frames.json'),
    JSON.stringify(frames, null, 2),
  );
  const lineHeight = await page
    .locator('[data-management-caption]')
    .evaluate((n) => parseFloat(getComputedStyle(n).lineHeight));
  expect(frames[0]!.captionRect[3]).toBeGreaterThan(lineHeight);
  for (const frame of frames) {
    expect(frame.rect).toEqual(frames[0]!.rect);
    expect(frame.captionRect).toEqual(frames[0]!.captionRect);
    expect(frame.islandOpacity).toBe(1);
  }
});

test('system theme, saved dimensions, scrolling and folders never start local handoffs', async ({
  page,
  context,
}, info) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await fixture(page, 'system');
  await activate(page, 'bookmarks');
  await settle(page, 'bookmarks');
  const count = await page.evaluate(() => window.localPreviewAnimations);
  const records = [await sample(page)];
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  const other = await context.newPage();
  await other.goto('/');
  await other.evaluate((key) => {
    const prefs = JSON.parse(localStorage.getItem(key)!);
    prefs.layout.navigationWidth = 'compact';
    prefs.navigation.favoritesPercent = 42;
    localStorage.setItem(key, JSON.stringify(prefs));
  }, PREFERENCES_KEY);
  await expect(page.locator('html')).toHaveAttribute(
    'data-navigation-width',
    'compact',
  );
  await page
    .locator('.management-navigation-island')
    .getByRole('button', { name: '工作空间', exact: true })
    .click();
  await page
    .locator('.management-navigation-island [aria-label="书签文件夹"]')
    .evaluate((n) => {
      n.scrollTop = 20;
    });
  records.push(await sample(page));
  expect(await page.evaluate(() => window.localPreviewAnimations)).toBe(count);
  for (const frame of records) {
    expect(frame.captionOpacity).toBe(1);
    expect(frame.weight).toBe(1);
  }
  // Leaving and re-entering a preview group uses the outer handoff only.
  await page
    .getByRole('navigation', { name: '设置导航', exact: true })
    .getByRole('button', { name: '主题与布局', exact: true })
    .click();
  await expect(page.locator('#settings-title-appearance')).toBeFocused();
  await page
    .getByRole('navigation', { name: '设置导航', exact: true })
    .getByRole('button', { name: '欢迎语', exact: true })
    .click();
  await expect(page.locator('#settings-title-greeting')).toBeFocused();
  await activate(page, 'bookmarks');
  await settle(page, 'bookmarks');
  expect(await page.evaluate(() => window.localPreviewAnimations)).toBe(count);
  await writeFile(
    info.outputPath('unrelated-updates.json'),
    JSON.stringify(records, null, 2),
  );
  await other.close();
});

test('leaving management during exit or entry never brightens the old caption or resets emphasis', async ({
  page,
}, info) => {
  await fixture(page);
  const original = await page
    .locator('.management-navigation-island')
    .elementHandle();
  const cases = [
    {
      from: 'sites',
      to: 'bookmarks',
      phase: 'exiting',
      destination: 'appearance',
    },
    {
      from: 'bookmarks',
      to: 'sites',
      phase: 'exiting',
      destination: 'general',
    },
    {
      from: 'sites',
      to: 'bookmarks',
      phase: 'entering',
      destination: 'general',
    },
    {
      from: 'bookmarks',
      to: 'sites',
      phase: 'entering',
      destination: 'appearance',
    },
  ] as const;
  const records = [];
  for (const scenario of cases) {
    await activate(page, scenario.from);
    await settle(page, scenario.from);
    // Natural frame/contrast sampling is covered above. Here use the existing
    // real-animation probe to guarantee both caption and color are intermediate
    // before redirecting; a busy renderer may otherwise finish one first.
    const probe = await observeContentMotion(
      root(page),
      `.settings-page, .settings-shared-preview, ${localSelector}`,
    );
    const seek = async (progress: number, weightOffset = 0) => {
      const duration = await page.evaluate(
        async ({ progress, weightOffset }) => {
          const live = window.contentMotionProbe!.animations.filter(
            (a) => a.playState !== 'idle' && a.playState !== 'finished',
          );
          await Promise.all(live.map((a) => a.ready));
          const primary = live.find((a) =>
            ((a.effect as KeyframeEffect).target as Element).matches(
              '.settings-page',
            ),
          )!;
          const duration = Number(primary.effect!.getTiming().duration);
          for (const animation of live) {
            animation.pause();
            const weight = (
              (animation.effect as KeyframeEffect).target as Element
            ).matches('.management-navigation-island');
            animation.currentTime =
              duration * progress + (weight ? weightOffset : 0);
          }
          await new Promise(requestAnimationFrame);
          return duration;
        },
        { progress, weightOffset },
      );
      return { duration, snapshot: await sample(page) };
    };
    const finishPhase = () =>
      page.evaluate(() => {
        for (const a of [...window.contentMotionProbe!.animations].reverse()) {
          const target = (a.effect as KeyframeEffect).target as Element;
          if (
            !target.matches('.management-navigation-island') &&
            a.playState !== 'idle' &&
            a.playState !== 'finished'
          )
            a.finish();
        }
      });
    try {
      await activate(page, scenario.to);
      let weightOffset = 0;
      if (scenario.phase === 'entering') {
        weightOffset = (await seek(1)).duration;
        await finishPhase();
        await expect(root(page)).toHaveAttribute(
          'data-content-phase',
          'entering',
        );
      }
      const before = (
        await seek(scenario.phase === 'exiting' ? 0.8 : 0.2, weightOffset)
      ).snapshot;
      expect(before.phase).toBe(scenario.phase);
      expect(before.weight).toBeGreaterThan(0);
      expect(before.weight).toBeLessThan(1);
      expect(before.captionOpacity).toBeGreaterThan(0);
      expect(before.captionOpacity).toBeLessThan(1);
      await page
        .getByRole('navigation', { name: '设置导航' })
        .getByRole('button', {
          name:
            scenario.destination === 'appearance' ? '主题与布局' : '数据与备份',
          exact: true,
        })
        .click();
      const frames = [];
      let previous = before.captionOpacity;
      for (const progress of [0, 0.25, 0.5, 0.75, 0.95]) {
        const f = (await seek(progress)).snapshot;
        frames.push(f);
        expect(f.captionOpacity).toBeLessThanOrEqual(previous + 0.000001);
        expect(f.caption).toBe(before.caption);
        expect(f.rect).toEqual(before.rect);
        expect(f.weight).toBe(before.weight);
        previous = f.captionOpacity;
      }
      records.push({ scenario, before, frames });
      await writeFile(
        info.outputPath('cross-group-interruptions.json'),
        JSON.stringify(records, null, 2),
      );
      await finishPhase();
      await expect(root(page)).toHaveAttribute(
        'data-content-phase',
        'entering',
      );
      await seek(1);
      await finishPhase();
      await expect(root(page)).toHaveAttribute('data-content-phase', 'idle');
      await expect(
        page.locator(`[data-settings-page=${scenario.destination}]`),
      ).toHaveAttribute('data-active', 'true');
      expect(
        await page
          .locator('.management-navigation-island')
          .evaluate((n, old) => n === old, original),
      ).toBe(true);
    } finally {
      await probe.stop();
    }
  }
});
