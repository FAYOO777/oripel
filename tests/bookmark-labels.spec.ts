import { test, expect, type Locator, type Page } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { mockBookmarkSource } from './navigation-fixture';
import type { BookmarkFolder } from '../packages/core/src/navigation';
import {
  DEFAULT_PREFERENCES,
  PREFERENCES_KEY,
} from '../packages/core/src/preferences';
import { enterSettings } from './settings-helpers';

const names = [
  'Firefox Nightly 资源与开发文档收藏夹',
  '用于验证超长中文文件夹名称保持完整单行的收藏资料',
  'VeryLongUnbrokenFolderNameForFirefoxNightlyBookmarks',
  ...Array.from(
    { length: 5 },
    (_, index) => `深层 ${index + 4} · Firefox Nightly 开发资源`,
  ),
];
const folders: BookmarkFolder[] = [];
for (let depth = names.length - 1; depth >= 0; depth--) {
  const child = folders.shift();
  folders.unshift({
    id: `label-depth-${depth}`,
    name: names[depth]!,
    links: [
      {
        name: `第 ${depth + 1} 层书签链接`,
        url: `https://example.org/${depth}`,
        mark: 'B',
        tone: 'neutral',
      },
    ],
    children: child ? [child] : [],
  });
}
const output = `.output/bookmark-labels/${process.env.BOOKMARK_BROWSER === 'firefox' ? 'firefox' : 'chromium'}`;
const folder = (scope: Locator, depth: number) =>
  scope.locator(`[data-folder="label-depth-${depth}"]`).first();
const button = (scope: Locator, depth: number) =>
  folder(scope, depth).locator(':scope > [data-sidebar="menu-button"]');
const home = (page: Page) =>
  page.getByRole('region', { name: '书签文件夹', exact: true });

async function geometry(scope: Locator, depth: number) {
  return button(scope, depth).evaluate((row) => {
    const label = row.querySelector<HTMLElement>(':scope > span')!;
    const range = document.createRange();
    range.selectNodeContents(label);
    const r = row.getBoundingClientRect(),
      l = label.getBoundingClientRect();
    const icons = [...row.querySelectorAll(':scope > svg')].map((icon) => {
      const rect = icon.getBoundingClientRect();
      return {
        left: rect.left - r.left,
        right: rect.right - r.left,
        width: rect.width,
        height: rect.height,
        top: rect.top - r.top,
        bottom: rect.bottom - r.top,
      };
    });
    return {
      left: r.left,
      width: r.width,
      height: r.height,
      labelHeight: l.height,
      lineHeight: parseFloat(getComputedStyle(label).lineHeight),
      whiteSpace: getComputedStyle(label).whiteSpace,
      lineTops: [
        ...new Set(
          [...range.getClientRects()].map((rect) => Math.round(rect.top)),
        ),
      ],
      textOverflow: getComputedStyle(label).textOverflow,
      clipped: label.scrollWidth > label.clientWidth,
      title: row.getAttribute('title'),
      name: label.textContent,
      icons,
    };
  });
}
async function settle(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    // Let font-driven layout and ResizeObserver work reach the paint boundary.
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    await Promise.all(
      document
        .getAnimations()
        .filter(
          (animation) =>
            animation.effect?.getComputedTiming().iterations !== Infinity,
        )
        .map((animation) => animation.finished.catch(() => {})),
    );
  });
}

test.beforeEach(async ({ page }) => {
  await mkdir(output, { recursive: true });
  // Explicit isolated extension-shaped Mock. Writer methods always throw; these
  // presentation checks cannot create, modify or delete browser bookmarks.
  const source = mockBookmarkSource(folders).replace(
    "kind:'mock'",
    "kind:'extension',writer:{create:async()=>{throw Error('Read-only test')},update:async()=>{throw Error('Read-only test')},remove:async()=>{throw Error('Read-only test')},removeTree:async()=>{throw Error('Read-only test')},move:async()=>{throw Error('Read-only test')}}",
  );
  await page.route('**/src/main.tsx*', async (route) => {
    const response = await route.fetch();
    const original = await response.text();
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
        navigation: {
          ...DEFAULT_PREFERENCES.navigation,
          favoritesPercent: 20,
          openFolderIds: names.map((_, depth) => `label-depth-${depth}`),
        },
      },
    },
  );
});

test('long folder labels stay single-line and navigation indentation stops after two levels', async ({
  page,
}) => {
  await page.goto('/');
  await expect(button(home(page), 0)).toBeVisible();
  const records = [];
  for (const [preset, width] of [
    ['compact', 224],
    ['standard', 256],
    ['spacious', 288],
  ] as const) {
    await page.evaluate(
      ({ key, preset }) => {
        const preferences = JSON.parse(localStorage.getItem(key)!);
        preferences.layout.navigationWidth = preset;
        localStorage.setItem(key, JSON.stringify(preferences));
      },
      { key: PREFERENCES_KEY, preset },
    );
    await page.reload();
    await expect(button(home(page), 0)).toBeVisible();
    await settle(page);
    const poses = [];
    for (let depth = 0; depth < names.length; depth++)
      poses.push(await geometry(home(page), depth));
    records.push({ preset, width, poses });
    await writeFile(
      `${output}/geometry-${process.env.BOOKMARK_LABEL_BASELINE ? 'before' : 'after'}.json`,
      JSON.stringify(records, null, 2),
    );
    await home(page).screenshot({
      path: `${output}/${process.env.BOOKMARK_LABEL_BASELINE ? 'before' : 'after'}-${preset}.png`,
    });
    for (const pose of poses) {
      expect(pose.height).toBeCloseTo(32, 1);
      expect(pose.whiteSpace).toBe('nowrap');
      expect(pose.textOverflow).toBe('ellipsis');
      expect(pose.labelHeight).toBeCloseTo(pose.lineHeight, 1);
      expect(pose.lineTops.length).toBe(1);
      expect(pose.title).toBe(pose.name);
      for (const icon of pose.icons) {
        expect(icon.width).toBeCloseTo(16, 1);
        expect(icon.height).toBeCloseTo(16, 1);
        expect(icon.left).toBeGreaterThanOrEqual(0);
        expect(icon.right).toBeLessThanOrEqual(pose.width);
        expect(icon.top).toBeGreaterThanOrEqual(0);
        expect(icon.bottom).toBeLessThanOrEqual(pose.height);
      }
    }
    expect(poses[1]!.left).toBeGreaterThan(poses[0]!.left);
    expect(poses[2]!.left).toBeGreaterThan(poses[1]!.left);
    for (const pose of poses.slice(3)) {
      expect(pose.left).toBeCloseTo(poses[2]!.left, 1);
      expect(pose.width).toBeCloseTo(poses[2]!.width, 1);
    }
    expect(
      await home(page).evaluate(
        (node) => node.scrollWidth <= node.clientWidth + 1,
      ),
    ).toBe(true);
  }
});

test('shared previews, manager controls and keyboard disclosure keep their behavior', async ({
  page,
}) => {
  await page.goto('/');
  await expect(button(home(page), 0)).toBeVisible();
  await settle(page);
  const root = button(home(page), 0);
  await root.focus();
  await root.press('Enter');
  await expect(root).toHaveAttribute('aria-expanded', 'false');
  await settle(page);
  await expect(
    folder(home(page), 0)
      .locator('[data-bookmark-content="label-depth-0"]')
      .first(),
  ).toHaveCSS('grid-template-rows', '0px');
  await root.press('Space');
  await expect(root).toHaveAttribute('aria-expanded', 'true');
  await settle(page);
  const base = await geometry(home(page), 7);
  await enterSettings(page);
  await settle(page);
  const appearance = page.getByTestId('home-preview');
  await expect(appearance).toBeVisible();
  const readonly = await geometry(appearance, 7);
  expect(readonly.whiteSpace).toBe('nowrap');
  expect(readonly.title).toBe(names[7]);
  expect(readonly.height / readonly.icons[0]!.height).toBeCloseTo(2, 1);
  const instance = await appearance.elementHandle();
  await page
    .getByRole('navigation', { name: '设置导航' })
    .getByRole('button', { name: '书签', exact: true })
    .click();
  const manager = page.getByRole('region', {
    name: '书签管理内容',
    exact: true,
  });
  await expect(manager).toBeVisible();
  const preview = page
    .locator('[data-settings-page="bookmarks"]')
    .getByRole('complementary', { name: '导航岛预览', exact: true });
  await expect(preview).toBeVisible();
  await settle(page);
  const managedPreview = await geometry(preview, 7);
  expect(managedPreview.width).toBeCloseTo(base.width, 1);
  expect(managedPreview.height).toBe(32);
  expect(managedPreview.whiteSpace).toBe('nowrap');
  const tree = manager.getByRole('list', { name: '书签管理树', exact: true });
  const before = await tree
    .locator(
      '[data-folder="label-depth-1"] > [data-slot="collapsible-content"] [data-slot="sidebar-menu-sub"]',
    )
    .first()
    .evaluate((node) => getComputedStyle(node).paddingInlineStart);
  expect(before).toBe('12px');
  const actions = tree
    .locator('[data-folder="label-depth-1"] [data-bookmark-actions]')
    .first();
  await expect(actions).toBeVisible();
  await expect(actions).toBeEnabled();
  await actions.click();
  await expect(page.getByRole('menu')).toBeVisible();
  await page.keyboard.press('Escape');
  expect(
    await manager.evaluate((node) => node.scrollWidth <= node.clientWidth + 1),
  ).toBe(true);
  expect(await instance!.evaluate((node) => node.isConnected)).toBe(true);
  await page.screenshot({ path: `${output}/management-preview.png` });
});
