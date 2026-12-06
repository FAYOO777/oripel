import { expect, test, type Page } from './app-test';
import { writeFile } from 'node:fs/promises';
import {
  DEFAULT_PREFERENCES,
  PREFERENCES_KEY,
} from '../packages/core/src/preferences';
import { overflowNavigation, useNavigationFixture } from './navigation-fixture';
import { enterSettings } from './settings-helpers';

const names = {
  appearance: '主题与布局',
  greeting: '欢迎语',
  sites: '网站与分类',
  bookmarks: '书签',
  general: '通用',
} as const;
type Id = keyof typeof names;
const group = (id: Id) =>
  id === 'appearance' || id === 'greeting'
    ? 'personalization'
    : id === 'sites' || id === 'bookmarks'
      ? 'management'
      : null;
const root = (page: Page) => page.locator('.settings-content');
const nav = (page: Page, id: Id) =>
  page
    .getByRole('navigation', { name: '设置导航', exact: true })
    .getByRole('button', { name: names[id], exact: true });
async function settle(page: Page, id: Id) {
  await expect(root(page)).toHaveAttribute('data-content-phase', 'idle');
  await expect(page.locator(`[data-settings-page=${id}]`)).toHaveAttribute(
    'data-active',
    'true',
  );
}
async function fixture(page: Page) {
  await useNavigationFixture(page, overflowNavigation);
  await page.addInitScript(
    ({ key, preferences }) =>
      localStorage.setItem(key, JSON.stringify(preferences)),
    {
      key: PREFERENCES_KEY,
      preferences: {
        ...DEFAULT_PREFERENCES,
        onlineSuggestions: false,
        navigation: {
          ...DEFAULT_PREFERENCES.navigation,
          openFolderIds: ['workspace'],
        },
      },
    },
  );
  await page.goto('/');
  await enterSettings(page);
  await page.evaluate(() => document.fonts.ready);
}

// Sample visual opacity through every ancestor, plus geometry and live emphasis.
// This deliberately does not pause or replace application animations.
async function record(page: Page, action: () => Promise<unknown>) {
  const recording = page.evaluate(async () => {
    const frames = [];
    let started = false;
    const begin = performance.now();
    const effective = (node: Element) => {
      let opacity = 1;
      for (let n: Element | null = node; n; n = n.parentElement) {
        const s = getComputedStyle(n);
        if (s.display === 'none' || s.visibility === 'hidden') return 0;
        opacity *= Number(s.opacity);
      }
      return opacity;
    };
    do {
      await new Promise(requestAnimationFrame);
      const root = document.querySelector<HTMLElement>('.settings-content')!;
      const phase = root.dataset.contentPhase;
      const panel = root.querySelector<HTMLElement>(
        '.settings-page[data-active=true]',
      )!;
      const divider = root.querySelector<HTMLElement>(
        '.settings-header-divider',
      )!;
      const rect = divider.getBoundingClientRect();
      const dividerStyle = getComputedStyle(divider);
      const boundary = {
        opacity: effective(divider),
        rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
        color: dividerStyle.borderBottomColor,
        style: dividerStyle.borderBottomStyle,
        border: dividerStyle.borderBottomWidth,
      };
      const titleOpacity = effective(panel.querySelector('h1')!);
      const bodyOpacity = effective(
        panel.querySelector('.settings-page-body')!,
      );
      const surfaces = ['personalization', 'management'].map((group) => {
        const wrapper = root.querySelector<HTMLElement>(
          `.settings-${group}-preview`,
        )!;
        const child = wrapper.firstElementChild;
        const box = child?.getBoundingClientRect();
        return {
          group,
          opacity: child ? effective(child) : 0,
          inert: wrapper.inert,
          rect: box ? [box.x, box.y, box.width, box.height] : null,
          muted: [
            ...wrapper.querySelectorAll('[data-slot=resizable-panel]'),
          ].map((n) => n.hasAttribute('data-preview-muted')),
        };
      });
      started ||= phase !== 'idle';
      frames.push({
        phase,
        boundary,
        titleOpacity,
        bodyOpacity,
        id: panel.dataset.settingsPage,
        panelOpacity: effective(panel),
        surfaces,
      });
      if (started && phase === 'idle') return frames;
    } while (performance.now() - begin < 5000);
    throw Error('Content transition did not complete');
  });
  const [, frames] = await Promise.all([action(), recording]);
  return frames;
}

test('same groups stay visually stable; cross groups and general follow actual panel opacity', async ({
  page,
}, info) => {
  await fixture(page);
  await expect(page.locator('.settings-header-divider')).toHaveCount(1);
  const boundary = await page.locator('.settings-header-divider').boundingBox();
  await expect(page.locator('.settings-page-header').first()).toHaveCSS(
    'border-bottom-width',
    '0px',
  );
  const home = await page.getByTestId('home-preview').elementHandle();
  const records = [];
  let from: Id = 'appearance';
  for (const to of [
    'greeting',
    'sites',
    'bookmarks',
    'sites',
    'general',
    'bookmarks',
    'appearance',
    'general',
    'greeting',
  ] as Id[]) {
    const frames = await record(page, () => nav(page, to).click());
    await settle(page, to);
    records.push({ from, to, frames });
    for (const frame of frames) {
      expect(frame.boundary.opacity).toBe(1);
      expect(frame.boundary.rect).toEqual(boundary);
      expect(frame.boundary.style).toBe('solid');
      expect(frame.boundary.color).toBe(frames[0]!.boundary.color);
      expect(frame.titleOpacity).toBeCloseTo(frame.panelOpacity, 6);
      expect(frame.bodyOpacity).toBeCloseTo(frame.panelOpacity, 6);
    }
    for (const phase of ['exiting', 'entering']) {
      const middle = frames.filter(
        (f) =>
          f.phase === phase && f.panelOpacity > 0.1 && f.panelOpacity < 0.9,
      );
      expect(
        middle.length,
        `${from} -> ${to}: actual ${phase} midpoints`,
      ).toBeGreaterThan(0);
    }
    const same = group(from) === group(to);
    const stableFrames = frames.filter((f) => f.phase !== 'idle');
    for (const frame of stableFrames) {
      const displayedGroup = group(frame.id as Id);
      for (const surface of frame.surfaces) {
        if (surface.group !== displayedGroup) expect(surface.opacity).toBe(0);
        else if (same) {
          expect(surface.opacity).toBe(1);
          expect(surface.rect).toEqual(
            stableFrames[0]!.surfaces.find((s) => s.group === displayedGroup)!
              .rect,
          );
        } else {
          expect(Math.abs(surface.opacity - frame.panelOpacity)).toBeLessThan(
            0.04,
          );
          if (frame.phase === 'exiting') expect(surface.inert).toBe(true);
        }
      }
      if (displayedGroup === 'management')
        expect(frame.surfaces[1]!.muted).toEqual(
          frame.id === 'sites' ? [false, true] : [true, false],
        );
    }
    from = to;
  }
  expect(
    await page
      .getByTestId('home-preview')
      .evaluate((n, old) => n === old, home),
  ).toBe(true);
  await writeFile(
    info.outputPath('handoff-frames.json'),
    JSON.stringify(records, null, 2),
  );
});

test('management keeps the same island, category, folders and scroll without invoking the previous page', async ({
  page,
}) => {
  await fixture(page);
  await nav(page, 'sites').click();
  await settle(page, 'sites');
  const island = page.locator('.management-navigation-island');
  const original = await island.elementHandle();
  await island.getByRole('tab', { name: '工作', exact: true }).click();
  await expect(
    page
      .getByRole('tablist', { name: '管理分类', exact: true })
      .getByRole('tab', { name: '工作', exact: true }),
  ).toHaveAttribute('aria-selected', 'true');
  const sites = island.locator('[role=tabpanel][data-state=active]');
  const folders = island.locator('[aria-label="书签文件夹"]');
  await sites.evaluate((n) => {
    n.scrollTop = 100;
  });
  await folders.evaluate((n) => {
    n.scrollTop = 60;
  });
  const scroll = await Promise.all([
    sites.evaluate((n) => n.scrollTop),
    folders.evaluate((n) => n.scrollTop),
  ]);
  expect(scroll.every((n) => n > 0)).toBe(true);
  await page.getByRole('tab', { name: '分类管理', exact: true }).click();
  await expect(
    page.locator('.website-management .settings-panels-body'),
  ).toHaveAttribute('data-content-phase', 'idle');
  await nav(page, 'bookmarks').click();
  await settle(page, 'bookmarks');
  expect(await island.evaluate((n, old) => n === old, original)).toBe(true);
  expect(
    await Promise.all([
      sites.evaluate((n) => n.scrollTop),
      folders.evaluate((n) => n.scrollTop),
    ]),
  ).toEqual(scroll);
  await island.getByRole('tab', { name: '设计', exact: true }).click();
  await nav(page, 'sites').click();
  await settle(page, 'sites');
  await expect(
    page.getByRole('tab', { name: '分类管理', exact: true }),
  ).toHaveAttribute('data-state', 'active');
  await island.getByRole('tab', { name: '工作', exact: true }).click();
  await expect(
    page
      .getByRole('tablist', { name: '管理分类', exact: true })
      .getByRole('tab', { name: '工作', exact: true }),
  ).toHaveAttribute('aria-selected', 'true');
  await expect(
    island.locator('[data-bookmark-content=workspace]'),
  ).toHaveAttribute('data-open', 'true');
});

test('rapid reversals and retargeting settle at the final page; reduced motion cancels in-flight effects', async ({
  page,
}, info) => {
  await fixture(page);
  const boundary = await page.locator('.settings-header-divider').boundingBox();
  const records = [];
  for (const sequence of [
    ['sites', 'appearance'],
    ['sites', 'general', 'bookmarks'],
    ['sites', 'bookmarks', 'greeting', 'sites'],
  ] as Id[][]) {
    const frames = await record(page, async () => {
      for (const id of sequence) {
        await nav(page, id).click();
        await page.evaluate(() => new Promise(requestAnimationFrame));
      }
    });
    for (const frame of frames) {
      expect(frame.boundary.opacity).toBe(1);
      expect(frame.boundary.rect).toEqual(boundary);
    }
    const last = sequence.at(-1)!;
    await settle(page, last);
    records.push({ sequence, frames });
    const final = frames.at(-1)!;
    for (const surface of final.surfaces)
      expect(surface.opacity).toBe(surface.group === group(last) ? 1 : 0);
  }
  await nav(page, 'appearance').click();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await settle(page, 'appearance');
  for (const id of [
    'greeting',
    'sites',
    'bookmarks',
    'general',
    'sites',
    'appearance',
  ] as Id[]) {
    await nav(page, id).click();
    await settle(page, id);
    expect(
      await page.locator('.settings-header-divider').boundingBox(),
    ).toEqual(boundary);
    expect(
      await page.locator('.settings-header-divider').evaluate((node) => {
        let opacity = 1;
        for (let n: Element | null = node; n; n = n.parentElement)
          opacity *= Number(getComputedStyle(n).opacity);
        return opacity;
      }),
    ).toBe(1);
    expect(
      await root(page).evaluate(
        (n) =>
          n.getAnimations({ subtree: true }).filter((a) => {
            const target = (a.effect as KeyframeEffect | null)?.target;
            return (
              target instanceof Element &&
              target.matches('.settings-page,.settings-shared-preview') &&
              a.playState === 'running'
            );
          }).length,
      ),
    ).toBe(0);
  }
  await writeFile(
    info.outputPath('rapid-frames.json'),
    JSON.stringify(records, null, 2),
  );
});

test('narrow layouts keep both shared previews still through group switches', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1000, height: 844 });
  await fixture(page);
  const records = [];
  for (const [from, to] of [
    ['appearance', 'greeting'],
    ['sites', 'bookmarks'],
  ] as const) {
    if (from === 'sites') {
      await nav(page, from).click();
      await settle(page, from);
    }
    const frames = await record(page, () => nav(page, to).click());
    const index = from === 'sites' ? 1 : 0;
    const start = frames[0]!.surfaces[index]!;
    for (const frame of frames) {
      expect(frame.surfaces[index]!.opacity).toBe(1);
      expect(frame.surfaces[index]!.rect).toEqual(start.rect);
    }
    records.push({ from, to, frames });
  }
  await writeFile(
    info.outputPath('narrow-frames.json'),
    JSON.stringify(records, null, 2),
  );
});

test('shared header divider follows wrapped narrow titles and enlarged text', async ({
  page,
}, info) => {
  await fixture(page);
  await page.setViewportSize({ width: 390, height: 960 });
  await page.addStyleTag({ content: 'html { font-size: 24px; }' });
  await page.evaluate(() => document.fonts.ready);
  const measure = () =>
    root(page).evaluate((root) => {
      const box = (n: Element) => {
        const r = n.getBoundingClientRect();
        return { x: r.x, y: r.y, width: r.width, height: r.height };
      };
      const divider = root.querySelector<HTMLElement>(
        '.settings-header-divider',
      )!;
      const header = root.querySelector<HTMLElement>(
        '.settings-page[data-active=true] .settings-page-header',
      )!;
      const title = header.querySelector('h1')!;
      let opacity = 1;
      for (let n: Element | null = divider; n; n = n.parentElement)
        opacity *= Number(getComputedStyle(n).opacity);
      return {
        root: box(root),
        headers: [...root.querySelectorAll('.settings-page-header')].map(
          (n) => ({
            box: box(n),
            border: getComputedStyle(n).borderBottomWidth,
          }),
        ),
        body: box(
          root.querySelector(
            '[data-settings-page=appearance] .settings-page-body',
          )!,
        ),
        divider: box(divider),
        opacity,
        color: getComputedStyle(divider).borderBottomColor,
        header: box(header),
        title: box(title),
        lineHeight: parseFloat(getComputedStyle(title).lineHeight),
      };
    });
  const initial = await measure();
  await writeFile(
    info.outputPath('narrow-geometry.json'),
    JSON.stringify(initial, null, 2),
  );
  const nav = page.getByRole('navigation', { name: '设置导航', exact: true });
  await page.getByRole('button', { name: '打开设置导航', exact: true }).click();
  await nav.getByRole('button', { name: '网站与分类', exact: true }).click();
  await settle(page, 'sites');
  await expect(
    page.getByRole('dialog', { name: 'Oripel', exact: true }),
  ).toBeHidden();
  const wrapped = await measure();
  expect(wrapped.title.height).toBeGreaterThan(wrapped.lineHeight);
  expect(wrapped.divider).toEqual(initial.divider);
  for (const state of [initial, wrapped]) {
    expect(state.opacity).toBe(1);
    expect(state.divider.x).toBe(state.header.x);
    expect(state.divider.width).toBe(state.header.width);
    expect(state.divider.y + state.divider.height).toBe(
      state.header.y + state.header.height,
    );
    for (const header of state.headers) expect(header.border).toBe('0px');
  }
  await page
    .locator('.settings-page[data-active=true] .settings-page-header')
    .screenshot({ path: info.outputPath('wrapped-header.png') });
  await writeFile(
    info.outputPath('wrapped-geometry.json'),
    JSON.stringify(wrapped, null, 2),
  );
});
