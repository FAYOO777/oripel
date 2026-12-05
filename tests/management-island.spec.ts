import { expect, test, type Page } from './app-test';
import { mkdir, writeFile } from 'node:fs/promises';
import {
  DEFAULT_PREFERENCES,
  PREFERENCES_KEY,
} from '../packages/core/src/preferences';
import {
  compactNavigation,
  mockBookmarkSource,
  overflowNavigation,
  useNavigationFixture,
} from './navigation-fixture';
import { enterSettings, returnHome, waitForSettings } from './settings-helpers';

const output =
  process.env.MANAGEMENT_ISLAND_OUT ?? '.output/management-island-unify/run';

type Theme = 'dark' | 'light';
type Area = 'sites' | 'bookmarks';

// Isolated preferences for a fresh browser context; the real collection is never touched.
async function seed(
  page: Page,
  {
    theme = 'dark',
    navigation = {},
    layout = {},
  }: {
    theme?: Theme;
    navigation?: Record<string, unknown>;
    layout?: Record<string, unknown>;
  } = {},
) {
  await page.addInitScript(
    ({ key, preferences }) => {
      if (!localStorage.getItem(key))
        localStorage.setItem(key, JSON.stringify(preferences));
    },
    {
      key: PREFERENCES_KEY,
      preferences: {
        ...DEFAULT_PREFERENCES,
        schemaVersion: 2,
        onlineSuggestions: false,
        themeMode: theme,
        layout: { ...DEFAULT_PREFERENCES.layout, ...layout },
        navigation: { ...DEFAULT_PREFERENCES.navigation, ...navigation },
      },
    },
  );
}

// Init scripts only seed a missing record, so later cases merge into the stored one.
async function patchPreferences(
  page: Page,
  patch: {
    navigation?: Record<string, unknown>;
    layout?: Record<string, unknown>;
  },
) {
  await page.evaluate(
    ({ key, patch }) => {
      const current = JSON.parse(localStorage.getItem(key)!);
      localStorage.setItem(
        key,
        JSON.stringify({
          ...current,
          layout: { ...current.layout, ...patch.layout },
          navigation: { ...current.navigation, ...patch.navigation },
        }),
      );
    },
    { key: PREFERENCES_KEY, patch },
  );
}

// `key` is the settings page id: appearance, sites, bookmarks, or data.
async function settled(page: Page, key: string) {
  const section = page.locator(`[data-settings-page="${key}"]`);
  await expect(section).toHaveAttribute('data-active', 'true');
  await expect(page.locator('.settings-content')).toHaveAttribute(
    'data-content-phase',
    'idle',
  );
  await expect(section).toHaveCSS('opacity', '1');
  await page.evaluate(() => document.fonts.ready);
}

async function openPage(page: Page, name: string, key: string) {
  const nav = page.getByRole('navigation', { name: '设置导航', exact: true });
  if (!(await nav.isVisible()))
    await page
      .getByRole('button', { name: '打开设置导航', exact: true })
      .click();
  await nav.getByRole('button', { name, exact: true }).click();
  await settled(page, key);
}

async function measure(page: Page, area: Area) {
  await expect(page.locator(`[data-settings-page="${area}"]`)).toHaveAttribute(
    'data-active',
    'true',
  );
  const island = page.locator(
    '.settings-management-preview .management-navigation-island',
  );
  await expect(island).toBeVisible();
  return island.evaluate((node) => {
    const box = (el: Element | null | undefined) => {
      if (!el) throw new Error('Missing preview part');
      const b = el.getBoundingClientRect();
      return {
        top: b.top,
        bottom: b.bottom,
        left: b.left,
        right: b.right,
        width: b.width,
        height: b.height,
      };
    };
    const css = (el: Element | null | undefined, props: string[]) => {
      if (!el) throw new Error('Missing preview style target');
      const style = getComputedStyle(el);
      return Object.fromEntries(
        props.map((prop) => [prop, style.getPropertyValue(prop)]),
      );
    };
    const aside = node.closest<HTMLElement>('.management-preview')!;
    const panels = [
      ...node.querySelectorAll<HTMLElement>('[data-slot=resizable-panel]'),
    ];
    const title = aside.querySelector('.preview-title');
    const caption = aside.querySelector('.preview-description');
    const tabs = node.querySelector('[role=tablist]');
    const footer = node.querySelector('[data-sidebar=footer]');
    // Management column start: secondary tabs on sites, the header on bookmarks.
    const column = aside
      .closest('.settings-content')!
      .querySelector<HTMLElement>(
        '[data-settings-page][data-active=true] :is(.settings-subnav, .management-controls-header)',
      );
    return {
      island: box(node),
      aside: box(aside),
      column: box(column),
      title: box(title),
      caption: box(caption),
      tabs: box(tabs),
      footer: box(footer),
      sites: box(panels[0]),
      bookmarks: box(panels[1]),
      muted: panels.map((panel) => panel.hasAttribute('data-preview-muted')),
      styles: {
        island: css(node, [
          'border-top-color',
          'border-top-width',
          'border-radius',
          'box-shadow',
          'background-color',
          'color',
        ]),
        title: css(title, ['font-size', 'font-weight', 'line-height', 'color']),
        caption: css(caption, [
          'font-size',
          'font-weight',
          'line-height',
          'color',
        ]),
        tabs: css(tabs, ['font-size', 'font-weight', 'line-height']),
      },
    };
  });
}

type Measured = Awaited<ReturnType<typeof measure>>;
const ratio = (snapshot: Measured) =>
  snapshot.sites.height / (snapshot.sites.height + snapshot.bookmarks.height);

async function emphasis(page: Page, area: Area) {
  await expect(page.locator(`[data-settings-page="${area}"]`)).toHaveAttribute(
    'data-active',
    'true',
  );
  return page
    .locator('.settings-management-preview .management-navigation-island')
    .evaluate((node) => {
      const opacity = (el: Element | null | undefined) =>
        el ? Number(getComputedStyle(el).opacity) : null;
      const panels = [
        ...node.querySelectorAll<HTMLElement>('[data-slot=resizable-panel]'),
      ];
      // Text is composited through every ancestor opacity, then compared with the island.
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      const rgb = (css: string) => {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = css;
        ctx.fillRect(0, 0, 1, 1);
        const d = ctx.getImageData(0, 0, 1, 1).data;
        return [d[0]!, d[1]!, d[2]!, d[3]! / 255];
      };
      const luminance = (c: number[]) => {
        const [r, g, b] = c.map((v) => {
          const s = v / 255;
          return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
      };
      const contrast = (a: number[], b: number[]) => {
        const x = luminance(a),
          y = luminance(b);
        return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
      };
      const background = rgb(getComputedStyle(node).backgroundColor);
      const effective = (el: Element) => {
        let value = 1;
        for (
          let n: Element | null = el;
          n && node.contains(n);
          n = n.parentElement
        )
          value *= Number(getComputedStyle(n).opacity);
        return value;
      };
      const ratio = (el: Element | null | undefined) => {
        if (!el) return null;
        const layers: Element[] = [];
        for (let n: Element | null = el; n && n !== node; n = n.parentElement)
          layers.unshift(n);
        let backing = background.slice(0, 3);
        for (const layer of layers) {
          const fill = rgb(getComputedStyle(layer).backgroundColor);
          backing = backing.map(
            (c, i) => fill[3]! * fill[i]! + (1 - fill[3]!) * c,
          );
        }
        const color = rgb(getComputedStyle(el).color);
        const alpha = effective(el) * color[3]!;
        const text = backing.map((c, i) => alpha * color[i]! + (1 - alpha) * c);
        return contrast(text, backing);
      };
      // First leaf text in each panel: a site name on sites, a folder name on bookmarks.
      const leaf = (panel: Element | undefined) =>
        panel
          ? [...panel.querySelectorAll('span')].find(
              (span) =>
                span.childElementCount === 0 && span.textContent?.trim(),
            )
          : undefined;
      return {
        island: opacity(node),
        brand: opacity(node.querySelector('.brand-wordmark')),
        tabs: opacity(node.querySelector('[role=tablist]')),
        handle: opacity(node.querySelector('[data-slot=resizable-handle]')),
        footer: opacity(node.querySelector('[data-sidebar=footer]')),
        sites: opacity(panels[0]),
        bookmarks: opacity(panels[1]),
        muted: panels.map((panel) => panel.hasAttribute('data-preview-muted')),
        inert: panels.map((panel) => panel.inert),
        ariaHidden: panels.map((panel) => panel.getAttribute('aria-hidden')),
        pointerEvents: panels.map(
          (panel) => getComputedStyle(panel).pointerEvents,
        ),
        textContrasts: panels.flatMap((panel) =>
          [...panel.querySelectorAll('*')]
            .filter(
              (el) =>
                el.getClientRects().length > 0 &&
                [...el.childNodes].some(
                  (n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim(),
                ),
            )
            .map((el) => ({ text: el.textContent, ratio: ratio(el) })),
        ),
        contrast: {
          sitesText: ratio(leaf(panels[0])),
          bookmarksText: ratio(leaf(panels[1])),
          bookmarksLabel: ratio(
            node.querySelector('[data-slot=sidebar-group-label]'),
          ),
          bookmarksStatus: ratio(node.querySelector('[role=status]')),
        },
      };
    });
}

test.describe('management previews', () => {
  test.setTimeout(240_000);

  test('both pages share outer size, baseline, styling and the saved split at each width', async ({
    page,
  }) => {
    await mkdir(output, { recursive: true });
    await page.setViewportSize({ width: 1440, height: 960 });
    await useNavigationFixture(page, compactNavigation);
    const records: unknown[] = [];
    const cases = [
      { preset: 'compact', width: 240, percent: 42 },
      { preset: 'spacious', width: 304, percent: 73 },
    ] as const;
    await seed(page, {
      navigation: { favoritesPercent: cases[0].percent },
      layout: { navigationWidth: cases[0].preset },
    });
    for (const [index, { preset, width, percent }] of cases.entries()) {
      if (index)
        await patchPreferences(page, {
          navigation: { favoritesPercent: percent },
          layout: { navigationWidth: preset },
        });
      await page.goto('/');
      await enterSettings(page);
      await openPage(page, '网站与分类', 'sites');
      const sites = await measure(page, 'sites');
      await openPage(page, '书签', 'bookmarks');
      const bookmarks = await measure(page, 'bookmarks');
      records.push({ preset, width, percent, sites, bookmarks });

      expect(sites.island.width).toBeCloseTo(width - 16, 1);
      expect(bookmarks.island.width).toBeCloseTo(width - 16, 1);
      for (const part of [
        'top',
        'bottom',
        'left',
        'right',
        'width',
        'height',
      ] as const) {
        expect(sites.island[part]).toBeCloseTo(bookmarks.island[part], 1);
        expect(sites.aside[part]).toBeCloseTo(bookmarks.aside[part], 1);
      }
      expect(sites.column.top).toBeCloseTo(sites.aside.top, 1);
      expect(bookmarks.column.top).toBeCloseTo(bookmarks.aside.top, 1);
      for (const part of ['title', 'caption', 'tabs', 'footer'] as const) {
        expect(sites[part].top - sites.island.top).toBeCloseTo(
          bookmarks[part].top - bookmarks.island.top,
          1,
        );
      }
      expect(sites.styles).toEqual(bookmarks.styles);
      expect(sites.muted).toEqual([false, true]);
      expect(bookmarks.muted).toEqual([true, false]);
      expect(ratio(sites)).toBeCloseTo(percent / 100, 2);
      expect(ratio(bookmarks)).toBeCloseTo(percent / 100, 2);
      expect(
        sites.aside.width / (sites.column.width + sites.aside.width),
      ).toBeLessThanOrEqual(0.41);
      expect(sites.column.width).toBeGreaterThan(sites.aside.width);
    }
    await writeFile(
      `${output}/geometry-parity.json`,
      JSON.stringify(records, null, 2),
    );
  });

  test('a mounted preview follows a saved split and navigation width change', async ({
    page,
  }) => {
    await mkdir(output, { recursive: true });
    await useNavigationFixture(page, compactNavigation);
    await seed(page);
    await page.goto('/');
    await enterSettings(page);
    await openPage(page, '网站与分类', 'sites');
    const first = await measure(page, 'sites');
    expect(ratio(first)).toBeCloseTo(0.6, 2);
    expect(first.island.width).toBeCloseTo(256, 1);

    await returnHome(page);
    await page
      .getByRole('separator', { name: '调整网站与书签区域高度', exact: true })
      .focus();
    for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowUp');
    await expect
      .poll(() =>
        page.evaluate(
          (key) =>
            JSON.parse(localStorage.getItem(key)!).navigation.favoritesPercent,
          PREFERENCES_KEY,
        ),
      )
      .toBe(30);
    await enterSettings(page);
    await settled(page, 'sites');
    const second = await measure(page, 'sites');
    expect(ratio(second)).toBeCloseTo(0.3, 2);

    await openPage(page, '主题与布局', 'appearance');
    await page.getByRole('tab', { name: '布局', exact: true }).click();
    await page
      .getByRole('radiogroup', { name: '导航岛宽度', exact: true })
      .getByRole('radio', { name: '紧凑', exact: true })
      .click();
    await expect(page.locator('html')).toHaveAttribute(
      'data-navigation-width',
      'compact',
    );
    await openPage(page, '网站与分类', 'sites');
    const island = page.locator(
      '.settings-management-preview .management-navigation-island',
    );
    await expect
      .poll(() => island.evaluate((n) => n.getBoundingClientRect().width))
      .toBeCloseTo(224, 0);
    const third = await measure(page, 'sites');
    expect(ratio(third)).toBeCloseTo(0.3, 2);
    await writeFile(
      `${output}/post-mount-sync.json`,
      JSON.stringify({ first, second, third }, null, 2),
    );
  });
});

for (const theme of ['dark', 'light'] as const) {
  test(`the current management area stays readable while the other area is lightened (${theme})`, async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await mkdir(output, { recursive: true });
    await useNavigationFixture(page, compactNavigation);
    await seed(page, { theme });
    await page.goto('/');
    await enterSettings(page);
    await openPage(page, '网站与分类', 'sites');
    const sitesPage = await emphasis(page, 'sites');
    await page
      .locator('.settings-content')
      .screenshot({ path: `${output}/sites-${theme}.png` });
    await openPage(page, '书签', 'bookmarks');
    const bookmarksPage = await emphasis(page, 'bookmarks');
    await page
      .locator('.settings-content')
      .screenshot({ path: `${output}/bookmarks-${theme}.png` });

    for (const state of [sitesPage, bookmarksPage]) {
      expect(state.island).toBe(1);
      expect(state.brand).toBe(1);
      expect(state.tabs).toBe(1);
      expect(state.handle).toBe(1);
      expect(state.footer).toBe(1);
      expect(state.inert).toEqual([false, false]);
      expect(state.ariaHidden).toEqual([null, null]);
      expect(state.pointerEvents).toEqual(['auto', 'auto']);
    }
    expect(sitesPage.sites).toBe(1);
    expect(sitesPage.bookmarks).toBe(1);
    expect(sitesPage.muted).toEqual([false, true]);
    expect(bookmarksPage.sites).toBe(1);
    expect(bookmarksPage.bookmarks).toBe(1);
    expect(bookmarksPage.muted).toEqual([true, false]);
    // Both primary and secondary text follow the shared 4.5:1 target.
    for (const state of [sitesPage, bookmarksPage]) {
      for (const text of state.textContrasts)
        expect(text.ratio, text.text ?? '').toBeGreaterThanOrEqual(4.5);
      expect(state.contrast.sitesText).toBeGreaterThanOrEqual(4.5);
      expect(state.contrast.bookmarksText).toBeGreaterThanOrEqual(4.5);
      expect(state.contrast.bookmarksStatus).toBeGreaterThanOrEqual(4.5);
    }
    expect(sitesPage.contrast.bookmarksLabel).toBeGreaterThanOrEqual(4.5);
    expect(bookmarksPage.contrast.bookmarksLabel).toBeGreaterThanOrEqual(4.5);
    // Hover does not restore emphasis; measure actual hover backing colors as well.
    await page
      .locator(
        '.management-navigation-island [data-preview-muted] [data-sidebar=menu-button]',
      )
      .first()
      .hover();
    const hovered = await emphasis(page, 'bookmarks');
    for (const text of hovered.textContrasts)
      expect(text.ratio, text.text ?? '').toBeGreaterThanOrEqual(4.5);
    expect(
      bookmarksPage.contrast.sitesText! / sitesPage.contrast.sitesText!,
    ).toBeLessThan(0.5);
    expect(
      sitesPage.contrast.bookmarksText! / bookmarksPage.contrast.bookmarksText!,
    ).toBeLessThan(0.5);
    await writeFile(
      `${output}/emphasis-${theme}.json`,
      JSON.stringify({ sitesPage, bookmarksPage, hovered }, null, 2),
    );
  });
}

test('preview categories, folder linkage and partition scrolling keep working around the emphasis', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await mkdir(output, { recursive: true });
  await useNavigationFixture(page, overflowNavigation);
  // Folder linkage needs the writable-folder UI. This extension-shaped test source
  // keeps reads mocked and throws on every write, so no bookmark can change.
  const writable = mockBookmarkSource(overflowNavigation.folders).replace(
    "kind:'mock'",
    "kind:'extension',writer:{create:async()=>{throw Error('Read-only test')},update:async()=>{throw Error('Read-only test')},remove:async()=>{throw Error('Read-only test')},removeTree:async()=>{throw Error('Read-only test')},move:async()=>{throw Error('Read-only test')}}",
  );
  await page.route('**/src/main.tsx*', async (route) => {
    const response = await route.fetch();
    const source = await response.text();
    const marker = /suggestionTransport:\s*["']same-origin["']/u;
    if (!marker.test(source))
      throw new Error(
        'Web entry no longer exposes the test source injection marker.',
      );
    await route.fulfill({
      response,
      body: source.replace(
        marker,
        (match) => `${match}, bookmarkSource: ${writable}`,
      ),
    });
  });
  await seed(page);
  await page.goto('/');
  await enterSettings(page);
  await openPage(page, '网站与分类', 'sites');
  const sitesIsland = page.locator(
    '.settings-management-preview .management-navigation-island',
  );
  const frame = await sitesIsland.boundingBox();
  await sitesIsland.getByRole('tab', { name: '工作', exact: true }).click();
  await expect(
    page
      .getByRole('tablist', { name: '管理分类', exact: true })
      .getByRole('tab', { name: '工作', exact: true }),
  ).toHaveAttribute('aria-selected', 'true');
  const list = sitesIsland.locator(
    '[role=tabpanel][data-axis=y][data-state=active]',
  );
  await expect(list).toBeVisible();
  await list.hover();
  await page.mouse.wheel(0, 240);
  await expect
    .poll(() => list.evaluate((node) => node.scrollTop))
    .toBeGreaterThan(0);
  expect(await sitesIsland.boundingBox()).toEqual(frame);

  // The lightened bookmark area remains a real, hit-testable scroll region.
  const lightened = sitesIsland.locator('section[aria-label="书签文件夹"]');
  await lightened.hover();
  expect(
    await lightened.evaluate((node) => {
      const box = node.getBoundingClientRect();
      const hit = document.elementFromPoint(
        box.left + box.width / 2,
        box.top + box.height / 2,
      );
      return node.contains(hit);
    }),
  ).toBe(true);
  await page.mouse.wheel(0, 120);
  await expect
    .poll(() => lightened.evaluate((node) => node.scrollTop))
    .toBeGreaterThan(0);

  await openPage(page, '书签', 'bookmarks');
  const bookmarksIsland = page.locator(
    '.settings-management-preview .management-navigation-island',
  );
  await bookmarksIsland.getByRole('tab', { name: '工作', exact: true }).click();
  await bookmarksIsland
    .getByRole('button', { name: '设计灵感', exact: true })
    .click();
  await expect(
    page.getByRole('combobox', { name: '当前添加位置', exact: true }),
  ).toContainText('设计灵感');
  const folders = bookmarksIsland.locator('section[aria-label="书签文件夹"]');
  await folders.hover();
  await page.mouse.wheel(0, 200);
  await expect
    .poll(() => folders.evaluate((node) => node.scrollTop))
    .toBeGreaterThan(0);
  expect(await bookmarksIsland.boundingBox()).toEqual(frame);
});

test('secondary tabs leave the preview still, reduced motion removes its motion, and narrow screens stack preview first', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await mkdir(output, { recursive: true });
  await useNavigationFixture(page, compactNavigation);
  await seed(page);
  await page.goto('/');
  await enterSettings(page);
  await openPage(page, '网站与分类', 'sites');
  const section = page.locator('[data-settings-page="sites"]');
  const aside = page.locator(
    '.settings-management-preview .management-preview',
  );
  const start = await aside.boundingBox();
  await page.evaluate(() => {
    const node = document.querySelector<HTMLElement>(
      '.settings-management-preview .management-preview',
    )!;
    const frames: number[][] = [];
    let running = true;
    const sample = () => {
      if (!running) return;
      const r = node.getBoundingClientRect();
      frames.push([r.x, r.y, r.width, r.height]);
      requestAnimationFrame(sample);
    };
    sample();
    Object.assign(window, {
      stopPreviewSampling() {
        running = false;
        return frames;
      },
    });
  });
  await page.getByRole('tab', { name: '网站管理', exact: true }).click();
  await expect(
    section.locator('.settings-subpanel[data-active=true]'),
  ).toHaveAttribute('data-content-id', 'websites');
  await expect(section.locator('.settings-panels-body')).toHaveAttribute(
    'data-content-phase',
    'idle',
  );
  const frames = await page.evaluate(() =>
    (
      window as unknown as { stopPreviewSampling(): number[][] }
    ).stopPreviewSampling(),
  );
  expect(frames.length).toBeGreaterThan(5);
  for (const frame of frames) {
    expect(frame[0]).toBeCloseTo(start!.x, 1);
    expect(frame[1]).toBeCloseTo(start!.y, 1);
    expect(frame[2]).toBeCloseTo(start!.width, 1);
    expect(frame[3]).toBeCloseTo(start!.height, 1);
  }
  expect(
    await section.locator('.settings-panels-body .management-preview').count(),
  ).toBe(0);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByRole('tab', { name: '分类管理', exact: true }).click();
  await expect(
    section.locator('.settings-subpanel[data-active=true]'),
  ).toHaveAttribute('data-content-id', 'categories');
  expect(await aside.evaluate((node) => node.getAnimations().length)).toBe(0);
  expect(await aside.boundingBox()).toEqual(start);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await returnHome(page);

  for (const width of [1000, 390]) {
    await page.setViewportSize({ width, height: 844 });
    // Exercise live responsive layout without a second fixture-injected reload.
    if (width < 768) {
      await page
        .getByRole('button', { name: '打开资源导航', exact: true })
        .click();
      await page.getByRole('button', { name: '设置', exact: true }).click();
      await waitForSettings(page, true);
    } else {
      await enterSettings(page);
    }
    const islands = [];
    for (const [name, area] of [
      ['网站与分类', 'sites'],
      ['书签', 'bookmarks'],
    ] as const) {
      await openPage(page, name, area);
      const section = page.locator(`[data-settings-page="${area}"]`);
      const preview = (await page
        .locator('.settings-management-preview .management-preview')
        .boundingBox())!;
      const controls = (await section
        .locator('.settings-subnav, .settings-controls-scroll')
        .first()
        .boundingBox())!;
      expect(preview.y + preview.height).toBeLessThanOrEqual(controls.y + 1);
      expect(preview.height).toBeGreaterThanOrEqual(299);
      expect(preview.height).toBeLessThanOrEqual(421);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      islands.push(
        (await page
          .locator('.settings-management-preview .management-navigation-island')
          .boundingBox())!,
      );
    }
    for (const part of ['x', 'y', 'width', 'height'] as const)
      expect(islands[0]![part]).toBeCloseTo(islands[1]![part], 1);
    await writeFile(
      `${output}/narrow-${width}.json`,
      JSON.stringify(islands, null, 2),
    );
    await returnHome(page);
  }
});
