import { expect, test, type Page } from '@playwright/test';
import {
  parsePreferences,
  PREFERENCES_KEY,
  DEFAULT_PREFERENCES,
} from '../packages/core/src/preferences';
import { validatePreferences } from '../packages/core/src/backup-format';
import { getSearchUrl, SEARCH_ENGINES } from '../packages/core/src/search';
import {
  fetchOnlineSuggestions,
  supportsOnlineSuggestions,
} from '../packages/core/src/online-suggestions';
import { enterSettings, returnHome } from './settings-helpers';
import { useBookmarkFixture } from './navigation-fixture';

const input = (page: Page) =>
  page.getByRole('combobox', { name: '搜索或输入网址' });
async function searchSettings(page: Page) {
  await enterSettings(page);
  await page.getByRole('button', { name: '搜索设置', exact: true }).click();
  await expect(page.locator('.settings-content')).toHaveAttribute(
    'data-content-phase',
    'idle',
  );
  await expect(
    page.getByRole('heading', { name: '搜索', exact: true }),
  ).toBeFocused();
}
async function seed(page: Page, patch: object) {
  await page.goto('/');
  await page.evaluate(
    ({ key, patch }) =>
      localStorage.setItem(
        key,
        JSON.stringify({
          schemaVersion: 2,
          onlineSuggestions: false,
          ...patch,
        }),
      ),
    { key: PREFERENCES_KEY, patch },
  );
  await page.reload();
}
async function read(page: Page) {
  return page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)!),
    PREFERENCES_KEY,
  );
}

test('legacy search preferences and future fields survive; backup validates optional new fields', () => {
  const parsed = parsePreferences(
    JSON.stringify({
      engine: 'bing',
      enabledEngineIds: ['duckduckgo', 'bing'],
      onlineSuggestions: false,
      future: { keep: true },
    }),
  );
  expect(parsed).toMatchObject({
    engine: 'bing',
    enabledEngineIds: ['duckduckgo', 'bing'],
    searchOpenMode: 'current',
    onlineSuggestions: false,
    future: { keep: true },
  });
  expect(parsed.engineOrder?.slice(0, 3)).toEqual([
    'duckduckgo',
    'bing',
    'google',
  ]);
  expect(parsed.engineOrder).toHaveLength(SEARCH_ENGINES.length);
  expect(
    parsePreferences(
      JSON.stringify({
        ...parsed,
        engineOrder: ['bing', 'bing', 'bad'],
        searchOpenMode: 'bad',
      }),
    ),
  ).toMatchObject({
    engineOrder: [
      'bing',
      'duckduckgo',
      'google',
      ...SEARCH_ENGINES.map((e) => e.id).filter(
        (id) => id !== 'bing' && id !== 'duckduckgo' && id !== 'google',
      ),
    ],
    enabledEngineIds: ['bing', 'duckduckgo'],
    searchOpenMode: 'current',
  });
  const { openFolderIds: _scope, ...navigation } =
    DEFAULT_PREFERENCES.navigation;
  void _scope;
  const portable = {
    ...parsed,
    schemaVersion: 2,
    layout: DEFAULT_PREFERENCES.layout,
    navigation: { ...navigation, catalog: { categories: [], sites: [] } },
  };
  expect(() =>
    validatePreferences(portable, new Set(), new Set()),
  ).not.toThrow();
  const { engineOrder: _order, searchOpenMode: _mode, ...legacy } = portable;
  void _order;
  void _mode;
  expect(() => validatePreferences(legacy, new Set(), new Set())).not.toThrow();
  expect(() =>
    validatePreferences(
      { ...portable, searchOpenMode: 'bad' },
      new Set(),
      new Set(),
    ),
  ).toThrow();
  expect(() =>
    validatePreferences(
      { ...portable, engineOrder: ['bing', 'bing', 'google'] },
      new Set(),
      new Set(),
    ),
  ).toThrow();
});

test('engine default, enabled constraints, disabled slots, home choice, refresh and cross-tab sync', async ({
  page,
  context,
}) => {
  await seed(page, {
    engine: 'bing',
    enabledEngineIds: ['duckduckgo', 'bing'],
    future: { keep: true },
  });
  await searchSettings(page);
  const enabledList = page.getByRole('list', { name: '已启用搜索引擎' });
  const enabledRows = enabledList.locator('[data-engine-id]');
  expect(
    await enabledRows.evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute('data-engine-id')),
    ),
  ).toEqual(['duckduckgo', 'bing']);
  await expect(
    page.getByRole('switch', { name: '启用 Bing', exact: true }),
  ).toBeDisabled();
  await page
    .getByRole('switch', { name: '启用 DuckDuckGo', exact: true })
    .click();
  await page
    .getByRole('combobox', { name: '默认搜索引擎', exact: true })
    .click();
  await expect(page.getByRole('option')).toHaveText(['Bing']);
  await page.keyboard.press('Escape');
  expect((await read(page)).enabledEngineIds).toEqual(['bing']);
  await page.getByRole('button', { name: /^更多搜索引擎/ }).click();
  await page
    .getByRole('switch', { name: '启用 DuckDuckGo', exact: true })
    .click();
  expect((await read(page)).enabledEngineIds).toEqual(['bing', 'duckduckgo']);
  const ddgHandle = page.getByRole('button', {
    name: '调整 DuckDuckGo 顺序',
    exact: true,
  });
  await ddgHandle.focus();
  await page.keyboard.press('ArrowUp');
  await expect(ddgHandle).toBeFocused();
  expect((await read(page)).enabledEngineIds).toEqual(['duckduckgo', 'bing']);
  await page.keyboard.press('ArrowDown');
  await expect(ddgHandle).toBeFocused();
  expect((await read(page)).enabledEngineIds).toEqual(['bing', 'duckduckgo']);
  await page
    .getByRole('combobox', { name: '默认搜索引擎', exact: true })
    .click();
  await page.getByRole('option', { name: 'DuckDuckGo', exact: true }).click();
  const other = await context.newPage();
  await other.goto('/');
  await expect(
    other.getByRole('button', { name: '切换搜索引擎，当前 DuckDuckGo' }),
  ).toBeVisible();
  await returnHome(page);
  await page.getByRole('button', { name: /^切换搜索引擎/ }).click();
  expect(
    await page
      .getByRole('listbox', { name: '搜索引擎' })
      .getByRole('option')
      .allTextContents(),
  ).toEqual(['Bing', 'DuckDuckGo']);
  await page.getByRole('option', { name: 'Bing', exact: true }).click();
  await expect(
    other.getByRole('button', { name: '切换搜索引擎，当前 Bing' }),
  ).toBeVisible();
  await page.reload();
  await searchSettings(page);
  await expect(
    page.getByRole('combobox', { name: '默认搜索引擎', exact: true }),
  ).toHaveText('Bing');
  expect((await read(page)).future).toEqual({ keep: true });
  await page.getByRole('button', { name: '数据与备份', exact: true }).click();
  await expect(page.getByRole('switch', { name: '在线搜索建议' })).toBeHidden();
});

for (const mode of ['current', 'new-tab'] as const) {
  for (const kind of [
    'query',
    'url',
    'online',
    'favorite',
    'bookmark',
  ] as const) {
    test(`${mode}: ${kind} mouse and keyboard activation uses one destination and keeps original new-tab input`, async ({
      page,
      context,
    }) => {
      await useBookmarkFixture(page);
      await context.route(/^https:\/\//, (route) =>
        route.fulfill({
          contentType: 'text/html',
          body: '<title>Destination</title>',
        }),
      );
      await page.route('**/__fff/suggestions/**', (route) =>
        route.fulfill({
          contentType: 'application/json',
          body: '["react",["react online"]]',
        }),
      );
      await seed(page, { searchOpenMode: mode, onlineSuggestions: true });
      for (const action of ['mouse', 'keyboard']) {
        if (mode === 'current' && action === 'keyboard') await page.goto('/');
        const query =
          kind === 'favorite'
            ? 'github'
            : kind === 'url'
              ? 'example.com/path?q=1'
              : 'react';
        await input(page).fill(query);
        const destination =
          kind === 'favorite'
            ? 'https://github.com/'
            : kind === 'bookmark'
              ? 'https://react.dev/'
              : kind === 'url'
                ? 'https://example.com/path?q=1'
                : `https://www.google.com/search?q=${kind === 'online' ? 'react+online' : 'react'}`;
        const newPage =
          mode === 'new-tab' ? context.waitForEvent('page') : undefined;
        if (kind === 'query' || kind === 'url') {
          if (action === 'mouse')
            await page
              .getByRole('button', { name: '开始搜索或前往网址' })
              .click();
          else await input(page).press('Enter');
        } else {
          const result = page.getByRole('option', {
            name:
              kind === 'favorite'
                ? /GitHub github.com/
                : kind === 'bookmark'
                  ? /React react.dev/
                  : /react online Google/,
          });
          await expect(result).toBeVisible();
          if (action === 'mouse') await result.click();
          else {
            await result.focus();
            await result.press('Enter');
          }
        }
        const target = newPage ? await newPage : page;
        await expect(target).toHaveURL(destination);
        if (mode === 'new-tab') {
          await expect(input(page)).toHaveValue(query);
          await expect(
            page.locator('[data-testid=primary-island]'),
          ).toHaveAttribute('data-expanded', 'false');
          expect(context.pages()).toHaveLength(2);
          await target.close();
        } else expect(context.pages()).toHaveLength(1);
      }
    });
  }
}

for (const width of [1440, 390]) {
  test(`search settings focus, scrolling, switches and reduced motion at ${width}px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 720 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await seed(page, {});
    if (width === 390)
      await page.getByRole('button', { name: '打开资源导航' }).click();
    await enterSettings(page);
    if (width === 390) {
      await expect(
        page.getByRole('dialog', { name: 'Oripel', exact: true }),
      ).toBeHidden();
      await page.getByRole('button', { name: '打开设置导航' }).click();
      await expect(
        page.getByRole('dialog', { name: 'Oripel', exact: true }),
      ).toBeVisible();
    }
    await page.getByRole('button', { name: '搜索设置', exact: true }).click();
    if (width === 390) await expect(page.getByRole('dialog')).toBeHidden();
    await expect(
      page.getByRole('heading', { name: '搜索', exact: true }),
    ).toBeFocused();
    await page.getByRole('radio', { name: '新标签页' }).click();
    expect((await read(page)).searchOpenMode).toBe('new-tab');
    await page.getByRole('switch', { name: '在线搜索建议' }).focus();
    await page.keyboard.press('Space');
    await expect(
      page.getByRole('switch', { name: '在线搜索建议' }),
    ).toBeChecked();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: `.output/search-settings/${info.project.name}-${width}.png`,
    });
  });
}

test('new-tab failure reports an error and retains query; modified result actions bypass application opening', async ({
  page,
}) => {
  await seed(page, { searchOpenMode: 'new-tab' });
  await page.evaluate(() => {
    window.open = () => null;
  });
  await input(page).fill('github');
  await input(page).press('Enter');
  await expect(page.getByRole('alert')).toContainText('无法打开搜索结果');
  await expect(input(page)).toHaveValue('github');
  const result = page.getByRole('option', { name: /GitHub github.com/ });
  await expect(result).toBeVisible();
  for (const modifier of ['ctrlKey', 'metaKey', 'shiftKey', 'altKey']) {
    expect(
      await result.evaluate((node, modifier) => {
        let prevented = true;
        document.addEventListener(
          'click',
          (event) => {
            prevented = event.defaultPrevented;
            event.preventDefault();
          },
          { once: true },
        );
        node.dispatchEvent(
          new MouseEvent('click', {
            bubbles: true,
            cancelable: true,
            [modifier]: true,
          }),
        );
        return prevented;
      }, modifier),
    ).toBe(false);
  }
});

for (const mode of ['current', 'new-tab'] as const) {
  test(`${mode}: native Ctrl, Shift and middle click, modified submit and navigation island stay independent`, async ({
    page,
    context,
  }) => {
    await context.route(/^https:\/\//, (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: '<title>Native destination</title>',
      }),
    );
    await seed(page, { searchOpenMode: mode });
    for (const action of ['control', 'middle', 'shift', 'submit']) {
      await input(page).fill('github');
      const result = page.getByRole('option', { name: /GitHub github.com/ });
      await expect(result).toBeVisible();
      const created = context.waitForEvent('page');
      if (action === 'submit') await input(page).press('ControlOrMeta+Enter');
      else
        await result.click(
          action === 'middle'
            ? { button: 'middle' }
            : { modifiers: [action === 'shift' ? 'Shift' : 'ControlOrMeta'] },
        );
      const target = await created;
      await expect(target).toHaveURL(
        action === 'submit'
          ? 'https://www.google.com/search?q=github'
          : 'https://github.com/',
      );
      await expect(input(page)).toHaveValue('github');
      expect(context.pages()).toHaveLength(2);
      await target.close();
    }
    await input(page).press('Escape');
    const navigationLink = page
      .locator('a[href="https://github.com/"]')
      .filter({ visible: true });
    await expect(navigationLink).toHaveCount(1);
    await navigationLink.click();
    await expect(page).toHaveURL('https://github.com/');
    expect(context.pages()).toHaveLength(1);
  });
}

test('search saves report quota failure, retain pending choices and synchronize after retry', async ({
  page,
  context,
}) => {
  await seed(page, {});
  const other = await context.newPage();
  await other.goto('/');
  await searchSettings(page);
  await searchSettings(other);
  await page.evaluate(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'oripel:preferences:v2')
        throw new DOMException('Isolated quota failure', 'QuotaExceededError');
      return set.call(this, key, value);
    };
    Reflect.set(window, 'restoreSearchStorage', () => {
      Storage.prototype.setItem = set;
    });
  });
  await page.getByRole('radio', { name: '新标签页', exact: true }).click();
  await page.getByRole('switch', { name: '在线搜索建议' }).click();
  const notice = page.getByTestId('preference-save-notice');
  await expect(notice).toHaveAttribute('data-save-state', 'unsaved');
  await expect(notice).toContainText('浏览器存储空间不足');
  expect((await read(page)).searchOpenMode).toBeUndefined();
  await expect(
    other.getByRole('radio', { name: '当前标签页', exact: true }),
  ).toBeChecked();
  await page.evaluate(() => Reflect.get(window, 'restoreSearchStorage')());
  await notice.getByRole('button', { name: '重试保存' }).click();
  await expect(notice).toBeHidden();
  await expect(
    other.getByRole('radio', { name: '新标签页', exact: true }),
  ).toBeChecked();
  await expect(
    other.getByRole('switch', { name: '在线搜索建议' }),
  ).toBeChecked();
});

test('stale home engine list cannot select an engine just disabled by another tab', async ({
  page,
}) => {
  await seed(page, {});
  await page.getByRole('button', { name: /^切换搜索引擎/ }).click();
  const bing = page.getByRole('option', { name: 'Bing', exact: true });
  await expect(bing).toBeVisible();
  // Commit a peer change and activate the old row in the same JS turn, before
  // React can repaint the list. The preference update must re-read storage.
  await bing.evaluate((node) => {
    const key = 'oripel:preferences:v2';
    const next = JSON.parse(localStorage.getItem(key)!);
    localStorage.setItem(
      key,
      JSON.stringify({
        ...next,
        engine: 'google',
        enabledEngineIds: ['google'],
      }),
    );
    (node as HTMLElement).click();
  });
  expect((await read(page)).engine).toBe('google');
  expect((await read(page)).enabledEngineIds).toEqual(['google']);
});

for (const width of [1440, 390]) {
  test(`compact search settings keep columns stable and default hint accessible at ${width}px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 900 });
    if (width === 390) await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const themeMode of ['dark', 'light']) {
      await seed(page, { themeMode });
      if (width === 390)
        await page.getByRole('button', { name: '打开资源导航' }).click();
      await enterSettings(page);
      if (width === 390) {
        await expect(
          page.getByRole('dialog', { name: 'Oripel', exact: true }),
        ).toBeHidden();
        await page.getByRole('button', { name: '打开设置导航' }).click();
      }
      await page.getByRole('button', { name: '搜索设置', exact: true }).click();
      await expect(
        page.getByRole('heading', { name: '搜索', exact: true }),
      ).toBeFocused();
      const content = page.locator('[data-search-settings-content]');
      const box = (await content.boundingBox())!;
      expect(box.width).toBeLessThanOrEqual(800);
      if (width === 1440) {
        expect(box.width).toBe(800);
        expect(
          (await page.locator('#settings-page-search header').boundingBox())!
            .width,
        ).toBeGreaterThan(box.width);
      }
      const rows = page.locator('[data-engine-id]');
      const geometry = () =>
        rows.evaluateAll((nodes) =>
          nodes.map((node) =>
            [...node.querySelectorAll('td')].map((cell) => ({
              x: cell.getBoundingClientRect().x,
              width: cell.getBoundingClientRect().width,
            })),
          ),
        );
      const before = await geometry();
      const defaultEngine = page.getByRole('combobox', {
        name: '默认搜索引擎',
        exact: true,
      });
      await expect(defaultEngine).toHaveText('Google');
      await defaultEngine.focus();
      await page.keyboard.press('Enter');
      await expect(
        page.getByRole('option', { name: 'Google', exact: true }),
      ).toBeFocused();
      await page.keyboard.press('ArrowDown');
      await expect(
        page.getByRole('option', { name: 'Bing', exact: true }),
      ).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(defaultEngine).toHaveText('Bing');
      await expect(defaultEngine).toBeFocused();
      expect(await geometry()).toEqual(before);
      await expect(
        rows.first().getByRole('button', { name: /^调整 .+ 顺序$/ }),
      ).toBeVisible();
      await expect(
        rows.first().getByRole('switch', { name: /^启用 / }),
      ).toBeVisible();
      await expect(page.getByRole('button', { name: /^默认使用/ })).toHaveCount(
        0,
      );
      const selected = page.getByRole('switch', {
        name: '启用 Bing',
        exact: true,
      });
      await expect(selected).toBeChecked();
      await expect(selected).toBeDisabled();
      await expect(selected).toHaveCSS('opacity', '1');
      expect(
        await selected.evaluate(
          (node) => getComputedStyle(node).backgroundColor,
        ),
      ).toBe(
        await page
          .getByRole('switch', { name: '启用 Google', exact: true })
          .evaluate((node) => getComputedStyle(node).backgroundColor),
      );
      const hint = page.getByRole('group', {
        name: 'Bing 默认引擎保持启用',
        exact: true,
      });
      await hint.focus();
      await expect(page.getByRole('tooltip')).toHaveText(
        '请先选择其他默认引擎，再关闭此项。',
      );
      await page.keyboard.press('Space');
      await expect(selected).toBeChecked();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('tooltip')).toBeHidden();
      await hint.hover();
      await expect(page.getByRole('tooltip')).toHaveText(
        '请先选择其他默认引擎，再关闭此项。',
      );
      await page.getByRole('heading', { name: '搜索', exact: true }).hover();
      await page.getByRole('radio', { name: '新标签页', exact: true }).click();
      await expect(
        page.getByText('在新标签页打开，保留当前起始页。', { exact: true }),
      ).toBeVisible();
      const segments = (await page
        .getByRole('radiogroup', { name: '搜索打开方式', exact: true })
        .boundingBox())!;
      expect(segments.width).toBeLessThanOrEqual(288);
      expect(segments.width).toBeLessThan(box.width);
      await page
        .getByRole('radio', { name: '当前标签页', exact: true })
        .click();
      await expect(
        page.getByText('在新标签页打开，保留当前起始页。', { exact: true }),
      ).toBeHidden();
      await expect(
        page.getByText('仅对搜索框生效。', {
          exact: true,
        }),
      ).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await page.getByRole('radio', { name: '新标签页', exact: true }).click();
      await page.getByRole('heading', { name: '搜索', exact: true }).focus();
      await page.screenshot({
        path: `.output/settings-organization/${info.project.name}-${width}-${themeMode}.png`,
      });
    }
  });
}

test('default preferences enable only 3 engines; extra 11 engines stay collapsed until enabled and handle custom params', async ({
  page,
}) => {
  expect(DEFAULT_PREFERENCES.enabledEngineIds).toEqual([
    'google',
    'bing',
    'duckduckgo',
  ]);
  expect(getSearchUrl('测试', 'baidu')).toBe(
    'https://www.baidu.com/s?wd=%E6%B5%8B%E8%AF%95',
  );
  expect(getSearchUrl('hello', 'bilibili')).toBe(
    'https://search.bilibili.com/all?keyword=hello',
  );
  expect(getSearchUrl('hello', 'youtube')).toBe(
    'https://www.youtube.com/results?search_query=hello',
  );
  expect(supportsOnlineSuggestions('baidu')).toBe(false);
  expect(
    await fetchOnlineSuggestions(
      'baidu',
      'hello',
      new AbortController().signal,
    ),
  ).toEqual([]);

  await seed(page, {
    engine: 'google',
    enabledEngineIds: ['google', 'bing', 'duckduckgo'],
    engineOrder: ['google', 'bing', 'duckduckgo'],
  });
  await searchSettings(page);

  const moreBtn = page.getByRole('button', { name: '更多搜索引擎（11）' });
  await expect(moreBtn).toHaveAttribute('aria-expanded', 'false');
  await expect(
    page.getByRole('switch', { name: '启用 百度', exact: true }),
  ).toBeHidden();

  await moreBtn.click();
  await expect(moreBtn).toHaveAttribute('aria-expanded', 'true');
  await page.getByRole('switch', { name: '启用 百度', exact: true }).click();
  expect((await read(page)).enabledEngineIds).toEqual([
    'google',
    'bing',
    'duckduckgo',
    'baidu',
  ]);
  await expect(
    page.getByRole('button', { name: '更多搜索引擎（10）' }),
  ).toBeVisible();
});
