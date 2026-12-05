import { test, expect, type Locator, type Page } from './app-test';
import { mkdir, writeFile } from 'node:fs/promises';
import {
  compactNavigation,
  mockBookmarkSource,
  useCatalogFixture,
} from './navigation-fixture';
import {
  DEFAULT_PREFERENCES,
  PREFERENCES_KEY,
} from '../packages/core/src/preferences';
import { waitForSettings } from './settings-helpers';

const captions = {
  appearance: '设置实时同步 · 不可操作',
  sites: '可切换分类 · 其他入口仅展示',
  bookmarks: '可切换分类、展开文件夹 · 其他入口仅展示',
};
async function settle(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    await Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => {})),
    );
  });
}
async function selectPage(page: Page, name: string) {
  const nav = page.getByRole('navigation', { name: '设置导航', exact: true });
  if (!(await nav.isVisible()))
    await page
      .getByRole('button', { name: '打开设置导航', exact: true })
      .click();
  await nav.getByRole('button', { name, exact: true }).click();
  await settle(page);
}
async function metadata(scope: Locator) {
  return scope.evaluate((node) => {
    const title = node.querySelector('.preview-title')!,
      description = node.querySelector('.preview-description')!;
    const frame = node.querySelector(
      '.home-preview-frame, .management-navigation-island',
    )!;
    const style = (element: Element) => {
      const css = getComputedStyle(element);
      return {
        size: css.fontSize,
        weight: css.fontWeight,
        color: css.color,
        lineHeight: css.lineHeight,
        align: css.textAlign,
      };
    };
    const box = (element: Element) => {
      const r = element.getBoundingClientRect();
      return {
        top: r.top,
        bottom: r.bottom,
        left: r.left,
        right: r.right,
        width: r.width,
        height: r.height,
      };
    };
    const footer = frame.querySelector('[data-sidebar="footer"]');
    return {
      title: style(title),
      description: style(description),
      titleTag: title.tagName,
      name: title.textContent,
      text: description.textContent,
      headingId: title.id,
      captionId: description.id,
      labelledby: node.getAttribute('aria-labelledby'),
      describedby: node.getAttribute('aria-describedby'),
      heading: box(title),
      caption: box(description),
      frame: box(frame),
      region: box(node),
      footer: footer ? box(footer) : null,
    };
  });
}
async function check(scope: Locator, title: string, caption: string) {
  await expect(scope).toBeVisible();
  await expect(
    scope.getByRole('heading', { name: title, exact: true, level: 2 }),
  ).toBeVisible();
  await expect(scope.locator('.preview-description')).toHaveText(caption);
  const info = await metadata(scope);
  expect(info.labelledby).toBe(info.headingId);
  expect(info.describedby).toBe(info.captionId);
  expect(info.titleTag).toBe('H2');
  expect(info.title.weight).toBe('600');
  expect(info.description.weight).toBe('400');
  expect(info.title.size).toBe('14px');
  expect(info.description.size).toBe('12px');
  expect(info.frame.top - info.heading.bottom).toBeCloseTo(12, 1);
  expect(info.caption.top - info.frame.bottom).toBeCloseTo(12, 1);
  expect(info.caption.left).toBeGreaterThanOrEqual(info.region.left);
  expect(info.caption.right).toBeLessThanOrEqual(info.region.right);
  expect(info.caption.bottom).toBeLessThanOrEqual(info.region.bottom);
  if (info.footer) {
    expect(info.footer.bottom).toBeLessThanOrEqual(info.frame.bottom);
    expect(info.footer.top).toBeGreaterThan(info.frame.top);
  }
  return info;
}

for (const viewport of [
  { width: 1920, height: 1080 },
  { width: 390, height: 844 },
]) {
  test(`consistent preview labels, layout and existing interactions at ${viewport.width}px`, async ({
    page,
    context,
  }) => {
    await mkdir('.output/preview-labels', { recursive: true });
    await page.setViewportSize(viewport);
    const source = mockBookmarkSource([
      {
        id: 'test-root',
        name: '测试书签容器',
        links: [
          {
            name: '示例网站',
            url: 'https://example.org/',
            mark: 'E',
            tone: 'neutral',
          },
        ],
        children: [
          {
            id: 'test-folder',
            name: '测试文件夹',
            links: [
              {
                name: '子书签',
                url: 'https://example.com/',
                mark: 'S',
                tone: 'neutral',
              },
            ],
          },
        ],
      },
    ]).replace(
      "kind:'mock'",
      "kind:'extension',writer:{create:async()=>{throw Error('Read-only fixture')},update:async()=>{throw Error('Read-only fixture')},remove:async()=>{throw Error('Read-only fixture')},removeTree:async()=>{throw Error('Read-only fixture')}}",
    );
    await page.route('**/src/main.tsx*', async (route) => {
      const response = await route.fetch(),
        original = await response.text();
      const marker = /suggestionTransport:\s*["']same-origin["']/u;
      expect(original).toMatch(marker);
      await route.fulfill({
        response,
        body: original.replace(
          marker,
          (match) => `${match},bookmarkSource:${source}`,
        ),
      });
    });
    await page.addInitScript(
      ({ key, preferences }) =>
        localStorage.setItem(key, JSON.stringify(preferences)),
      {
        key: PREFERENCES_KEY,
        preferences: {
          ...DEFAULT_PREFERENCES,
          schemaVersion: 2,
          onlineSuggestions: false,
          navigation: {
            ...DEFAULT_PREFERENCES.navigation,
            openFolderIds: ['test-root'],
          },
        },
      },
    );
    await useCatalogFixture(page, compactNavigation);
    await page.goto('/');
    if (viewport.width < 768)
      await page
        .getByRole('button', { name: '打开资源导航', exact: true })
        .click();
    await page.getByRole('button', { name: '设置', exact: true }).click();
    await waitForSettings(page, true);
    await settle(page);
    const home = page.getByRole('complementary', {
      name: '首页预览',
      exact: true,
    });
    const appearance = await check(home, '首页预览', captions.appearance);
    expect(
      Math.abs(appearance.frame.width - (appearance.frame.height * 16) / 9),
    ).toBeLessThan(2);
    await expect(
      home.getByRole('img', { name: '首页预览', exact: true }),
    ).toHaveAccessibleDescription(captions.appearance);
    await expect(home.locator('.home-preview-viewport')).toHaveAttribute(
      'inert',
      '',
    );
    expect(await home.locator('a[href]').count()).toBe(0);
    const homeInstance = await home.getByTestId('home-preview').elementHandle();
    await page.screenshot({
      path: `.output/preview-labels/appearance-${viewport.width}.png`,
    });
    await selectPage(page, '网站与分类');
    const sitePreview = page
      .locator('.settings-management-preview')
      .getByRole('complementary', { name: '导航岛预览', exact: true });
    const sites = await check(sitePreview, '导航岛预览', captions.sites);
    expect(sites.title).toEqual(appearance.title);
    expect(sites.description).toEqual(appearance.description);
    expect(sites.frame.width).toBeCloseTo(256, 1);
    const siteInstance = await sitePreview.elementHandle();
    await sitePreview.getByRole('tab', { name: '设计', exact: true }).click();
    await expect(
      page.getByRole('tab', { name: '网站管理', exact: true }),
    ).toHaveAttribute('data-state', 'active');
    await expect(
      page
        .getByRole('tablist', { name: '管理分类', exact: true })
        .getByRole('tab', { name: '设计', exact: true }),
    ).toHaveAttribute('aria-selected', 'true');
    expect(await sitePreview.locator('a[href]').count()).toBe(0);
    await sitePreview.getByText('示例网站', { exact: true }).click();
    expect(context.pages().length).toBe(1);
    expect(new URL(page.url()).hostname).toBe('127.0.0.1');
    await settle(page);
    await page.screenshot({
      path: `.output/preview-labels/sites-${viewport.width}.png`,
    });
    await selectPage(page, '书签');
    const bookPreview = page
      .locator('.settings-management-preview')
      .getByRole('complementary', { name: '导航岛预览', exact: true });
    const bookmarks = await check(
      bookPreview,
      '导航岛预览',
      captions.bookmarks,
    );
    expect(bookmarks.title).toEqual(appearance.title);
    expect(bookmarks.description).toEqual(appearance.description);
    expect(bookmarks.frame.width).toBeCloseTo(256, 1);
    const bookInstance = await bookPreview.elementHandle();
    const folder = bookPreview.getByRole('button', {
      name: '测试文件夹',
      exact: true,
    });
    await folder.click();
    await expect(folder).toHaveAttribute('aria-expanded', 'true');
    await expect(
      page.getByRole('combobox', { name: '当前添加位置', exact: true }),
    ).toContainText('测试文件夹');
    expect(await bookPreview.locator('a[href]').count()).toBe(0);
    await bookPreview.getByText('子书签', { exact: true }).click();
    expect(context.pages().length).toBe(1);
    await settle(page);
    await page.screenshot({
      path: `.output/preview-labels/bookmarks-${viewport.width}.png`,
    });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await selectPage(page, '主题与布局');
    expect(await homeInstance!.evaluate((node) => node.isConnected)).toBe(true);
    await selectPage(page, '网站与分类');
    expect(await siteInstance!.evaluate((node) => node.isConnected)).toBe(true);
    await selectPage(page, '书签');
    expect(await bookInstance!.evaluate((node) => node.isConnected)).toBe(true);
    await writeFile(
      `.output/preview-labels/geometry-${viewport.width}.json`,
      JSON.stringify({ appearance, sites, bookmarks }, null, 2),
    );
  });
}

test('Web environment wording distinguishes the application from the preview region', async ({
  page,
}) => {
  await page.goto('/');
  await expect(
    page.getByText('浏览器书签仅在扩展中可用，Web 版无法读取。', {
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.getByText(/Web 预览无法读取/)).toHaveCount(0);
});
