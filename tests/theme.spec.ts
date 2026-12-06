import { test as base } from '@playwright/test';
import { expect, test, type Page } from './app-test';
import {
  parsePreferences,
  PREFERENCES_KEY,
  LEGACY_PREFERENCES_KEY,
} from '../packages/core/src/preferences';
import { createPreferencesStore } from '../packages/core/src/preferences-storage';
import { parseThemeMode } from '../packages/core/src/theme';
import { DEFAULT_GREETING_SETTINGS } from '../packages/core/src/greeting';
import { enterSettings, returnHome } from './settings-helpers';
import { compactNavigation, useNavigationFixture } from './navigation-fixture';
import { mockSuggestions } from './suggestion-fixture';

test.beforeEach(async ({ page }) => {
  await useNavigationFixture(page, compactNavigation);
  await mockSuggestions(page);
});

async function expectTheme(page: Page, mode: string, resolved: string) {
  await expect(page.locator('html')).toHaveAttribute('data-theme-mode', mode);
  await expect(page.locator('html')).toHaveAttribute('data-theme', resolved);
  await expect(page.locator('html')).toHaveCSS('color-scheme', resolved);
  await expect(page.locator('meta[name=color-scheme]')).toHaveAttribute(
    'content',
    resolved,
  );
  expect(await page.locator('meta[name=theme-color]').count()).toBe(1);
}

test.describe('theme border timing', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({
      colorScheme: 'dark',
      reducedMotion: 'no-preference',
    });
    await page.addInitScript((key) => {
      localStorage.setItem(
        key,
        JSON.stringify({
          schemaVersion: 2,
          themeMode: 'system',
          onlineSuggestions: false,
        }),
      );
    }, PREFERENCES_KEY);
  });

  async function openWithPausedClock(page: Page) {
    await page.goto('/');
    await expect(page.locator('input[name=q]')).toBeVisible();
    // Initial theme restoration must not start a transition or cleanup timer.
    await expect(page.locator('html')).not.toHaveAttribute(
      'data-theme-transition',
    );
    await page.clock.install();
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 100));
  }

  for (const unit of ['240ms', '.24s']) {
    test(`system changes keep the border transition for its full duration (${unit})`, async ({
      page,
    }) => {
      await openWithPausedClock(page);
      const root = page.locator('html');
      await root.evaluate((node, unit) => {
        node.style.setProperty('--motion-theme', unit);
      }, unit);

      await page.emulateMedia({ colorScheme: 'light' });
      await expectTheme(page, 'system', 'light');
      await expect(root).toHaveAttribute('data-theme-transition', '');
      await expect(root).not.toHaveAttribute('data-theme-reveal');
      await expect(page.locator('.primary-home .search-island')).toHaveCSS(
        'transition-duration',
        '0.24s',
      );
      await page.clock.runFor(200);
      await expect(root).toHaveAttribute('data-theme-transition', '');

      // A second system change must replace the old cleanup deadline.
      await page.emulateMedia({ colorScheme: 'dark' });
      await expectTheme(page, 'system', 'dark');
      await page.clock.runFor(90);
      await expect(root).toHaveAttribute('data-theme-transition', '');
      await page.clock.runFor(199);
      await expect(root).toHaveAttribute('data-theme-transition', '');
      await page.clock.runFor(1);
      await expect(root).not.toHaveAttribute('data-theme-transition');
      expect(
        await page.evaluate(
          (key) => JSON.parse(localStorage.getItem(key)!).themeMode,
          PREFERENCES_KEY,
        ),
      ).toBe('system');
    });
  }

  test('cross-tab changes use the same cleanup duration without a circle reveal', async ({
    page,
    context,
  }) => {
    await openWithPausedClock(page);
    const root = page.locator('html');
    await root.evaluate((node) =>
      node.style.setProperty('--motion-theme', '.24s'),
    );
    const other = await context.newPage();
    await other.goto('/');
    await other.evaluate((key) => {
      const preferences = JSON.parse(localStorage.getItem(key)!);
      localStorage.setItem(
        key,
        JSON.stringify({ ...preferences, themeMode: 'light' }),
      );
    }, PREFERENCES_KEY);
    await expectTheme(page, 'light', 'light');
    await expect(root).toHaveAttribute('data-theme-transition', '');
    await expect(root).not.toHaveAttribute('data-theme-reveal');
    await page.clock.runFor(289);
    await expect(root).toHaveAttribute('data-theme-transition', '');
    await page.clock.runFor(1);
    await expect(root).not.toHaveAttribute('data-theme-transition');
    await other.close();
  });

  test('reduced motion applies system changes without a transition or cleanup delay', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openWithPausedClock(page);
    const root = page.locator('html');
    expect(
      await root.evaluate((node) =>
        getComputedStyle(node).getPropertyValue('--motion-theme').trim(),
      ),
    ).toMatch(/^0(?:ms|s)$/);
    await page.emulateMedia({ colorScheme: 'light' });
    await expectTheme(page, 'system', 'light');
    await expect(root).not.toHaveAttribute('data-theme-transition');
    await expect(root).not.toHaveAttribute('data-theme-reveal');
    await page.clock.runFor(300);
    await expect(root).not.toHaveAttribute('data-theme-transition');
  });
});

test('theme parsing defaults old and invalid data to dark without dropping unknown fields', () => {
  for (const value of [undefined, null, '', 'auto', 1, {}, true])
    expect(parseThemeMode(value)).toBe('dark');
  for (const mode of ['dark', 'light', 'system'])
    expect(
      parsePreferences(JSON.stringify({ themeMode: mode })).themeMode,
    ).toBe(mode);
  expect(parsePreferences(null).themeMode).toBe('dark');
  expect(parsePreferences('{bad').themeMode).toBe('dark');
  expect(parsePreferences('{"future":{"preserve":true}}')).toMatchObject({
    themeMode: 'dark',
    future: { preserve: true },
  });
});

test('theme updates keep v2 collections, ordering and the original v1 backup intact', () => {
  const navigation = {
    categoryOrder: ['personal'],
    siteOrder: { personal: ['original'] },
    favoritesPercent: 48,
    openFolderIds: ['workspace'],
    catalog: {
      categories: [{ id: 'personal', name: '个人分类', order: 0 }],
      sites: [
        {
          id: 'original',
          name: '原网站',
          url: 'https://example.com:8443/docs?q=one#two',
          category: 'personal',
          order: 0,
          icon: 'GitHub',
          mark: '原',
          tone: 'neutral',
        },
      ],
    },
  };
  const original = {
    schemaVersion: 2,
    themeMode: 'dark',
    navigation,
    background: 'pine',
    engine: 'bing',
    enabledEngineIds: ['bing'],
    onlineSuggestions: false,
    future: { preserve: true },
  };
  const records = new Map([
    [PREFERENCES_KEY, JSON.stringify(original)],
    [LEGACY_PREFERENCES_KEY, 'legacy backup'],
  ]);
  const store = createPreferencesStore(() => ({
    getItem: (key) => records.get(key) ?? null,
    setItem: (key, value) => {
      records.set(key, value);
    },
  }));
  const before = store.getSnapshot();
  expect(store.update({ themeMode: 'light' })).toBe(true);
  expect(store.getSnapshot()).toEqual({ ...before, themeMode: 'light' });
  expect(JSON.parse(records.get(PREFERENCES_KEY)!)).toMatchObject({
    ...original,
    themeMode: 'light',
  });
  expect(records.get(LEGACY_PREFERENCES_KEY)).toBe('legacy backup');
});

test('default dark retains the existing palette and ignores the OS light default', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  await expectTheme(page, 'dark', 'dark');
  const search = page.locator('input[name=q]');
  await expect(search).toBeFocused();
  await page.keyboard.press('Tab');
  await search.focus();
  await expect(page.locator('.search-island')).toHaveCSS(
    'border-color',
    'oklch(0.556 0 0)',
  );
  await search.blur();
  const palette = await page.evaluate(() => {
    const style = (selector: string) =>
      getComputedStyle(document.querySelector(selector)!);
    return {
      body: style('body').backgroundColor,
      foreground: style('body').color,
      sidebar: style('[data-slot=sidebar-inner]').backgroundColor,
      search: style('.search-island').backgroundColor,
      border: style('.search-island').borderColor,
      brand: style('.brand-wordmark').color,
      greeting: style('.search-greeting').color,
    };
  });
  expect(palette).toEqual({
    body: 'oklch(0.145 0 0)',
    foreground: 'oklch(0.985 0 0)',
    sidebar: 'oklch(0.205 0 0)',
    search: 'oklch(0.205 0 0)',
    border: 'oklch(1 0 0 / 0.15)',
    brand: 'oklch(0.985 0 0)',
    greeting: 'rgb(255, 255, 255)',
  });
  await enterSettings(page);
  await expect(
    page.getByRole('radio', { name: '深色', exact: true }),
  ).toBeChecked();
});

test('three modes react immediately, persist only the selected mode and follow live OS changes', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  await enterSettings(page);
  for (const [label, mode, resolved] of [
    ['浅色', 'light', 'light'],
    ['跟随系统', 'system', 'light'],
    ['深色', 'dark', 'dark'],
  ] as const) {
    await page.getByRole('radio', { name: label, exact: true }).click();
    await expectTheme(page, mode!, resolved!);
    await expect(
      page.getByRole('radio', { name: label, exact: true }),
    ).toBeChecked();
  }
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.getByRole('radio', { name: '浅色', exact: true }).click();
  await expectTheme(page, 'light', 'light');
  await page.getByRole('radio', { name: '跟随系统', exact: true }).click();
  await expectTheme(page, 'system', 'dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await expectTheme(page, 'system', 'light');
  expect(
    await page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key)!).themeMode,
      PREFERENCES_KEY,
    ),
  ).toBe('system');
});

test('reload, new tabs and cross-tab updates retain the mode without resetting home state', async ({
  page,
  context,
}) => {
  const greetingSettings = {
    ...DEFAULT_GREETING_SETTINGS,
    mode: 'custom',
    customText: '保留这句问候',
  };
  await page.addInitScript(
    ({ key, greetingSettings }) => {
      if (!localStorage.getItem(key))
        localStorage.setItem(
          key,
          JSON.stringify({ schemaVersion: 2, greetingSettings }),
        );
    },
    { key: PREFERENCES_KEY, greetingSettings },
  );
  await page.goto('/');
  await page.getByRole('tab', { name: '设计', exact: true }).click();
  await page.locator('[data-category-viewport][data-phase=idle]').waitFor();
  await page.locator('input[name=q]').fill('kept query');
  await enterSettings(page);
  const before = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)!),
    PREFERENCES_KEY,
  );
  expect(before.greetingSettings).toEqual(greetingSettings);
  await page.getByRole('radio', { name: '浅色', exact: true }).click();
  const after = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)!),
    PREFERENCES_KEY,
  );
  expect(parsePreferences(JSON.stringify(after))).toEqual({
    ...parsePreferences(JSON.stringify(before)),
    themeMode: 'light',
  });
  await returnHome(page);
  await expect(page.locator('input[name=q]')).toHaveValue('kept query');
  await expect(
    page.getByRole('tab', { name: '设计', exact: true }),
  ).toHaveAttribute('aria-selected', 'true');
  await page.reload();
  await expectTheme(page, 'light', 'light');
  const other = await context.newPage();
  await other.goto('/');
  await expectTheme(other, 'light', 'light');
  await enterSettings(other);
  await other.getByRole('radio', { name: '深色', exact: true }).click();
  await expectTheme(page, 'dark', 'dark');
  await other.close();
});

test('preview inherits the actual theme without remounts, geometry changes, state resets or requests', async ({
  page,
}) => {
  await page.setViewportSize({ width: 2560, height: 1440 });
  await page.goto('/');
  await page.getByRole('tab', { name: '设计', exact: true }).click();
  await enterSettings(page);
  await page.evaluate(() => document.fonts.ready);
  const preview = page.getByTestId('home-preview');
  const original = await preview.elementHandle();
  const frame = await preview.locator('.home-preview-frame').boundingBox();
  const island = await page.getByTestId('primary-island').boundingBox();
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  for (const [label, mode] of [
    ['浅色', 'light'],
    ['深色', 'dark'],
  ] as const) {
    await page.getByRole('radio', { name: label, exact: true }).click();
    await expectTheme(page, mode!, mode!);
    expect(
      await preview.evaluate((node, original) => node === original, original),
    ).toBe(true);
    expect(await preview.locator('.home-preview-frame').boundingBox()).toEqual(
      frame,
    );
    expect(await page.getByTestId('primary-island').boundingBox()).toEqual(
      island,
    );
    const colors = await preview.evaluate((node) => ({
      sidebar: getComputedStyle(
        node.querySelector('[data-slot=sidebar-inner]') ??
          node.querySelector('.home-preview-navigation')!,
      ).backgroundColor,
      search: getComputedStyle(node.querySelector('.search-island')!)
        .backgroundColor,
    }));
    expect(colors.search).toBe(
      mode === 'light' ? 'oklch(1 0 0)' : 'oklch(0.205 0 0)',
    );
    await expect(
      preview.getByRole('tab', {
        name: '设计',
        exact: true,
        includeHidden: true,
      }),
    ).toHaveAttribute('aria-selected', 'true');
  }
  expect(requests).toEqual([]);
});

test('light mode covers native input, suggestions, Select portals and dialogs with readable semantic tokens', async ({
  page,
}) => {
  await page.goto('/');
  await enterSettings(page);
  await page.getByRole('radio', { name: '浅色', exact: true }).click();
  await page.getByRole('button', { name: '网站与分类', exact: true }).click();
  await page.getByRole('button', { name: '新增分类', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toHaveCSS('background-color', 'oklch(1 0 0)');
  await expect(dialog).toHaveCSS('color', 'oklch(0.145 0 0)');
  await expect(dialog.locator('input')).toHaveCSS(
    'border-color',
    'oklab(0.145 0 0 / 0.4)',
  );
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await page.getByRole('tab', { name: '网站管理', exact: true }).click();
  await page.getByRole('button', { name: '新增网站', exact: true }).click();
  await page.getByRole('combobox', { name: '所属分类', exact: true }).click();
  const select = page.locator('[data-slot=select-content]');
  await expect(select).toHaveCSS('background-color', 'oklch(1 0 0)');
  await expect(select).toHaveCSS('color', 'oklch(0.145 0 0)');
  await page.keyboard.press('Escape');
  await expect(select).toBeHidden();
  await page.keyboard.press('Escape');
  await returnHome(page);
  await page.locator('input[name=q]').fill('react');
  await expect(page.locator('.search-suggestions')).toHaveCSS('opacity', '1');
  await expect(page.locator('.primary-home .search-island')).toHaveCSS(
    'background-color',
    'oklch(1 0 0)',
  );
  await expect(page.locator('input[name=q]')).toHaveCSS(
    'color',
    'oklch(0.145 0 0)',
  );
  await expect(page.locator('.brand-wordmark').first()).toHaveCSS(
    'color',
    'oklch(0.145 0 0)',
  );
});

for (const scenario of [
  {
    name: 'saved light',
    raw: '{"schemaVersion":2,"themeMode":"light"}',
    mode: 'light',
    resolved: 'light',
    system: 'dark',
    legacy: false,
  },
  {
    name: 'system light',
    raw: '{"schemaVersion":2,"themeMode":"system"}',
    mode: 'system',
    resolved: 'light',
    system: 'light',
    legacy: false,
  },
  {
    name: 'legacy light',
    raw: '{"themeMode":"light","future":"keep"}',
    mode: 'light',
    resolved: 'light',
    system: 'dark',
    legacy: true,
  },
  {
    name: 'old data',
    raw: '{"schemaVersion":2,"background":"pine"}',
    mode: 'dark',
    resolved: 'dark',
    system: 'light',
    legacy: false,
  },
  {
    name: 'invalid JSON',
    raw: '{broken',
    mode: 'dark',
    resolved: 'dark',
    system: 'light',
    legacy: false,
  },
  {
    name: 'blocked storage',
    raw: '',
    mode: 'dark',
    resolved: 'dark',
    system: 'light',
    legacy: false,
    blocked: true,
  },
] as const) {
  base(`read-only bootstrap for ${scenario.name}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scenario.system });
    const blocked = 'blocked' in scenario && scenario.blocked;
    if (blocked)
      await page.addInitScript(() => {
        Object.defineProperty(window, 'localStorage', {
          get() {
            throw new DOMException(
              'Theme test storage blocked',
              'SecurityError',
            );
          },
        });
      });
    else
      await page.addInitScript(
        ({ key, raw }) => localStorage.setItem(key, raw),
        {
          key: scenario.legacy ? LEGACY_PREFERENCES_KEY : PREFERENCES_KEY,
          raw: scenario.raw,
        },
      );
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route('**/src/main.tsx', async (route) => {
      await gate;
      await route.continue();
    });
    try {
      await page.goto('/', { waitUntil: 'commit' });
      await expectTheme(page, scenario.mode, scenario.resolved);
      await expect(page.locator('#root')).toBeEmpty();
      if (!blocked) {
        const persisted = await page.evaluate(
          ({ v1, v2 }) => [localStorage.getItem(v1), localStorage.getItem(v2)],
          { v1: LEGACY_PREFERENCES_KEY, v2: PREFERENCES_KEY },
        );
        expect(persisted).toEqual(
          scenario.legacy ? [scenario.raw, null] : [null, scenario.raw],
        );
      }
      const script = page.locator('head > script[src*="theme-init-"]');
      await expect(script).toHaveCount(1);
      expect(await script.getAttribute('type')).toBeNull();
      expect(await script.getAttribute('defer')).toBeNull();
      expect(await script.getAttribute('async')).toBeNull();
    } finally {
      release();
      await page.waitForLoadState('load');
    }
  });
}

for (const viewport of [
  { width: 2560, height: 1440 },
  { width: 1200, height: 800 },
  { width: 390, height: 844 },
]) {
  test(`theme changes preserve island and preview geometry at ${viewport.width}x${viewport.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto('/');
    if (viewport.width < 768)
      await page
        .getByRole('button', { name: '打开资源导航', exact: true })
        .click();
    await enterSettings(page);
    await page.evaluate(() => document.fonts.ready);
    const frame = page.locator('.home-preview-frame');
    const island = page.getByTestId('primary-island');
    const before = await frame.boundingBox();
    const bounds = await island.boundingBox();
    for (const name of ['浅色', '深色', '浅色']) {
      await page.getByRole('radio', { name, exact: true }).click();
      expect(await island.boundingBox()).toEqual(bounds);
      expect(await frame.boundingBox()).toEqual(before);
    }
    expect(before!.width / before!.height).toBeCloseTo(16 / 9, 2);
    expect(
      await page.evaluate(() => ({
        width: document.documentElement.scrollWidth,
        height: document.documentElement.scrollHeight,
      })),
    ).toEqual(viewport);
    await expectTheme(page, 'light', 'light');
  });
}

test('failed theme saves use the shared unsaved notice and recover without discarding the selected mode', async ({
  page,
}) => {
  await page.goto('/');
  await enterSettings(page);
  await page.evaluate((key) => {
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (name === key)
        throw new DOMException('Theme test quota', 'QuotaExceededError');
      return setItem.call(this, name, value);
    };
    Reflect.set(window, 'restoreThemeStorage', () => {
      Storage.prototype.setItem = setItem;
    });
  }, PREFERENCES_KEY);
  await page.getByRole('radio', { name: '浅色', exact: true }).click();
  await expectTheme(page, 'light', 'light');
  await expect(
    page.getByText('部分修改尚未保存，刷新页面后可能丢失。', { exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key)!).themeMode,
      PREFERENCES_KEY,
    ),
  ).not.toBe('light');
  await page.evaluate(() => Reflect.get(window, 'restoreThemeStorage')());
  await page.getByRole('button', { name: '重试保存', exact: true }).click();
  await expect(
    page.getByText('部分修改尚未保存，刷新页面后可能丢失。', { exact: true }),
  ).toBeHidden();
  expect(
    await page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key)!).themeMode,
      PREFERENCES_KEY,
    ),
  ).toBe('light');
});

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test(`rapid theme/tab/page changes retain the latest mode and preview (${reducedMotion})`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion, colorScheme: 'light' });
    await page.goto('/');
    await enterSettings(page);
    const original = await page.getByTestId('home-preview').elementHandle();
    for (const name of ['浅色', '跟随系统', '深色', '浅色'])
      await page.getByRole('radio', { name, exact: true }).click();
    await page.getByRole('tab', { name: '布局', exact: true }).click();
    await expect(
      page.getByRole('region', { name: '布局设置内容', exact: true }),
    ).toBeVisible();
    await page.getByRole('tab', { name: '主题', exact: true }).click();
    for (const name of ['画布背景', '界面主题'])
      await page
        .getByRole('region', { name, exact: true })
        .scrollIntoViewIfNeeded();
    for (const name of ['数据与备份', '主题与布局'])
      await page
        .getByRole('navigation', { name: '设置导航' })
        .getByRole('button', { name, exact: true })
        .click();
    await expect(page.locator('.settings-content')).toHaveAttribute(
      'data-content-phase',
      'idle',
    );
    await expect(
      page.getByRole('region', { name: '主题与布局', exact: true }),
    ).toBeVisible();
    await expectTheme(page, 'light', 'light');
    await expect(
      page.getByRole('radio', { name: '浅色', exact: true }),
    ).toBeChecked();
    expect(
      await page
        .getByTestId('home-preview')
        .evaluate((node, original) => node === original, original),
    ).toBe(true);
    expect(
      await page
        .locator('.settings-page[data-active=true]')
        .first()
        .evaluate((node) => node.getAnimations().length),
    ).toBe(0);
    await returnHome(page);
    await expect(page.locator('input[name=q]')).toBeFocused();
  });
}

test('theme palette selection persists, applies before mount on reload, and syncs across tabs', async ({
  context,
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute(
    'data-theme-palette',
    'default',
  );

  await enterSettings(page);
  await page.getByRole('radio', { name: /松玫/ }).click();
  await expect(page.locator('html')).toHaveAttribute(
    'data-theme-palette',
    'rose-pine',
  );
  await expect
    .poll(() =>
      page.evaluate(
        (key) => JSON.parse(localStorage.getItem(key)!).themePalette,
        PREFERENCES_KEY,
      ),
    )
    .toBe('rose-pine');

  const secondPage = await context.newPage();
  await secondPage.emulateMedia({
    colorScheme: 'dark',
    reducedMotion: 'reduce',
  });
  await useNavigationFixture(secondPage, compactNavigation);
  await mockSuggestions(secondPage);
  await secondPage.goto('/');
  await expect(secondPage.locator('html')).toHaveAttribute(
    'data-theme-palette',
    'rose-pine',
  );

  // Switch back to nord in the first tab and verify cross-tab storage sync
  await page.getByRole('radio', { name: /极北/ }).click();
  await expect(page.locator('html')).toHaveAttribute(
    'data-theme-palette',
    'nord',
  );
  await expect(secondPage.locator('html')).toHaveAttribute(
    'data-theme-palette',
    'nord',
  );

  // Verify parser-blocking bootstrap applies data-theme-palette before React mounts
  await page.route('**/*entry*', (route) => route.abort());
  await page.reload({ waitUntil: 'domcontentloaded' }).catch(() => {});
  await expect(page.locator('html')).toHaveAttribute(
    'data-theme-palette',
    'nord',
  );
  await secondPage.close();
});

test('legacy preferences without themePalette fall back to default and preserve unknown fields', () => {
  const parsed = parsePreferences(
    JSON.stringify({
      schemaVersion: 2,
      themeMode: 'light',
      futureField: { keep: 42 },
    }),
  );
  expect(parsed.themeMode).toBe('light');
  expect(parsed.themePalette).toBe('default');
  expect(parsed).toMatchObject({ futureField: { keep: 42 } });
});

test('synchronous rapid reversion of palette and mode retains the final choice (P0-01)', async ({
  page,
}) => {
  await page.emulateMedia({
    colorScheme: 'dark',
    reducedMotion: 'no-preference',
  });
  await page.goto('/');
  await enterSettings(page);

  await page.evaluate(() => {
    const flexoki = document.querySelector<HTMLElement>(
      '[data-theme-palette-option="flexoki"]',
    );
    const def = document.querySelector<HTMLElement>(
      '[data-theme-palette-option="default"]',
    );
    flexoki?.click();
    def?.click();
  });
  await expect(page.locator('html')).toHaveAttribute(
    'data-theme-palette',
    'default',
  );
  await expect(page.getByRole('radio', { name: /默认/ })).toBeChecked();
  await expect
    .poll(() =>
      page.evaluate(
        (key) => JSON.parse(localStorage.getItem(key)!).themePalette,
        PREFERENCES_KEY,
      ),
    )
    .toBe('default');

  await page.getByRole('radio', { name: '浅色', exact: true }).click();
  await page.getByRole('radio', { name: '深色', exact: true }).click();
  await expectTheme(page, 'dark', 'dark');
  await expect(
    page.getByRole('radio', { name: '深色', exact: true }),
  ).toBeChecked();
  await expect
    .poll(() =>
      page.evaluate(
        (key) => JSON.parse(localStorage.getItem(key)!).themeMode,
        PREFERENCES_KEY,
      ),
    )
    .toBe('dark');
});

test('system mode live color-scheme changes update palette preview swatches immediately (P0-05)', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await page.goto('/');
  await enterSettings(page);
  await page.getByRole('radio', { name: '跟随系统', exact: true }).click();
  const catppuccinCard = page.getByRole('radio', { name: /拿铁/ });
  const firstDot = catppuccinCard
    .locator('span[aria-hidden="true"] > span')
    .first();
  await expect(firstDot).toHaveCSS('background-color', 'rgb(36, 36, 56)');

  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(firstDot).toHaveCSS('background-color', 'rgb(247, 248, 250)');
});

test('collapsible more palettes expands, links Oripel wordmark --brand, and auto-expands on reload', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await page.goto('/');
  await enterSettings(page);

  const toggle = page.getByRole('button', {
    name: '更多配色（6）',
    exact: true,
  });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');

  await page.getByRole('radio', { name: /神奈川/ }).click();
  await expect(page.locator('html')).toHaveAttribute(
    'data-theme-palette',
    'kanagawa',
  );
  await expect(page.locator('[data-slot="sidebar"] .brand-wordmark')).toHaveCSS(
    'color',
    'rgb(234, 113, 127)',
  );

  await page.getByRole('radio', { name: '浅色', exact: true }).click();
  await expect(page.locator('[data-slot="sidebar"] .brand-wordmark')).toHaveCSS(
    'color',
    'rgb(179, 52, 70)',
  );

  await page.reload();
  await enterSettings(page);
  await expect(
    page.getByRole('button', { name: '更多配色（6）', exact: true }),
  ).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('radio', { name: /神奈川/ })).toBeChecked();
});

test('followTheme canvas background tracks themePalette and themeMode, boots without flash, and respects manual solid colors', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await page.goto('/');

  // Default dark canvas is #151819
  await expect(page.locator('.start-page')).toHaveCSS(
    'background-color',
    'rgb(21, 24, 25)',
  );

  await enterSettings(page);
  await page.getByRole('radio', { name: /拿铁/ }).click();
  await expect(page.locator('.start-page')).toHaveCSS(
    'background-color',
    'rgb(24, 24, 37)',
  );

  await page.getByRole('radio', { name: '浅色', exact: true }).click();
  await expect(page.locator('.start-page')).toHaveCSS(
    'background-color',
    'rgb(228, 232, 240)',
  );

  // Blocking bootstrap applies the linked canvas color to <html> before React runs
  await page.route('**/*entry*', (route) => route.abort());
  await page.reload({ waitUntil: 'domcontentloaded' }).catch(() => {});
  await expect(page.locator('html')).toHaveCSS(
    'background-color',
    'rgb(228, 232, 240)',
  );

  await page.unroute('**/*entry*');
  await page.reload();
  await enterSettings(page);

  // The themed picker changes the actual canvas and the retained preview.
  await page.getByRole('button', { name: '选择背景颜色', exact: true }).click();
  const picker = page.getByRole('dialog', {
    name: '选择背景颜色',
    exact: true,
  });
  await expect(picker).toHaveCSS('animation-name', 'none');
  const board = picker.getByRole('button', { name: '饱和度与明度' });
  const hex = picker.getByRole('textbox', { name: 'HEX' });
  const initialHex = await hex.inputValue();
  const bounds = (await board.boundingBox())!;
  await page.mouse.move(
    bounds.x + bounds.width / 3,
    bounds.y + bounds.height / 3,
  );
  await page.mouse.down();
  await page.mouse.move(
    bounds.x + bounds.width * 0.75,
    bounds.y + bounds.height * 0.25,
    { steps: 4 },
  );
  await page.mouse.up();
  await expect(hex).not.toHaveValue(initialHex);
  const beforeKey = await hex.inputValue();
  await board.press('Shift+ArrowLeft');
  await expect(hex).not.toHaveValue(beforeKey);
  const hue = picker.getByRole('slider', { name: '色相' });
  const beforeHue = await hex.inputValue();
  const track = (await picker
    .locator('[data-slot=slider-track]')
    .boundingBox())!;
  await page.mouse.move(
    track.x + track.width * 0.3,
    track.y + track.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(
    track.x + track.width * 0.6,
    track.y + track.height / 2,
    { steps: 5 },
  );
  await page.mouse.up();
  await expect(hue).toHaveAttribute('aria-valuenow', /^(21[0-9]|22[0-5])$/);
  await expect(hex).not.toHaveValue(beforeHue);
  await hex.fill('3a9');
  await hex.press('Enter');
  await expect(hex).toHaveValue('#33AA99');
  await hex.fill('zzzzzz');
  await hex.press('Enter');
  await expect(hex).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('.home-preview-canvas')).toHaveCSS(
    'background-color',
    'rgb(51, 170, 153)',
  );
  await picker.getByRole('button', { name: '#92A6BC', exact: true }).click();
  await expect(hex).toHaveValue('#92A6BC');
  await expect(page.locator('.home-preview-canvas')).toHaveCSS(
    'background-color',
    'rgb(146, 166, 188)',
  );
  await expect(page.locator('.start-page')).toHaveCSS(
    'background-color',
    'rgb(146, 166, 188)',
  );
  await hex.press('Escape');
  await expect(picker).toBeHidden();
  await page.reload();
  await expect(page.locator('.start-page')).toHaveCSS(
    'background-color',
    'rgb(146, 166, 188)',
  );
  await enterSettings(page);

  // Switching to a manual solid color locks followTheme=false across palette changes
  await page.getByRole('radio', { name: '使用墨黑背景', exact: true }).click();
  await expect(page.locator('.start-page')).toHaveCSS(
    'background-color',
    'rgb(21, 24, 25)',
  );
  await page.getByRole('radio', { name: /极北/ }).click();
  await expect(page.locator('.start-page')).toHaveCSS(
    'background-color',
    'rgb(21, 24, 25)',
  );
});
