import { expect, test, type Page } from '@playwright/test';
import { THEME_PALETTES } from '../packages/core/src/theme';
import { PREFERENCES_KEY } from '../packages/core/src/preferences';
import { enterSettings, waitForSettings } from './settings-helpers';

const search = (page: Page) =>
  page.getByRole('combobox', { name: '搜索或输入网址' });
const welcome = (page: Page) => page.locator('[data-onboarding="welcome"]');
const spotlight = (page: Page) => page.locator('[data-onboarding="spotlight"]');
const hole = (page: Page) => page.locator('[data-onboarding-hole]');
const startTour = async (page: Page) => {
  await welcome(page).getByRole('button', { name: '继续' }).click();
  await welcome(page).getByRole('button', { name: '开始 30 秒导览' }).click();
};
const persisted = (page: Page) =>
  page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)!),
    PREFERENCES_KEY,
  );

const legacy = {
  schemaVersion: 2,
  themeMode: 'dark',
  futureOption: { preserve: true },
};

async function seed(page: Page, record: Record<string, unknown>) {
  await page.addInitScript(
    ({ key, value }) => {
      if (localStorage.getItem(key) === null)
        localStorage.setItem(key, JSON.stringify(value));
    },
    { key: PREFERENCES_KEY, value: record },
  );
}

test('empty storage shows welcome; Direct Start commits immediately and restores search focus', async ({
  page,
}) => {
  await page.goto('/');
  await expect(welcome(page)).toBeVisible();
  await expect(welcome(page).getByRole('heading')).toBeFocused();
  expect((await persisted(page)).onboardingCompleted).toBe(false);
  await welcome(page).getByRole('button', { name: '继续' }).click();
  await welcome(page).getByRole('button', { name: '直接开始' }).click();
  expect((await persisted(page)).onboardingCompleted).toBe(true);
  await expect(search(page)).toBeFocused();
  const categories = page.getByRole('tablist', { name: '常用网站分类' });
  await expect(categories.getByRole('tab')).toHaveText(['工作']);
  const siteLinks = page
    .getByRole('tabpanel', { name: '工作' })
    .getByRole('link');
  const sites = siteLinks.locator('> span:last-child');
  await expect(sites).toHaveText(['GitHub', 'Notion', 'YouTube']);
  expect(
    await siteLinks.evaluateAll((links) =>
      links.map((link) => link.getAttribute('href')),
    ),
  ).toEqual([
    'https://github.com/',
    'https://www.notion.so/',
    'https://www.youtube.com/',
  ]);
  await page.reload();
  await expect(search(page)).toBeFocused();
  await expect(welcome(page)).toHaveCount(0);
});

test('welcome step 1 combines a loaded icon and Bruno Ace text in both themes', async ({
  page,
}) => {
  const lockup = welcome(page).locator('[data-onboarding-lockup]');
  const wordmark = lockup.locator('span');
  const iconLoaded = () =>
    lockup
      .locator('img')
      .evaluate(
        (image: HTMLImageElement) =>
          image.complete &&
          image.naturalWidth === 192 &&
          image.naturalHeight === 192,
      );
  await seed(page, {
    schemaVersion: 2,
    onboardingCompleted: false,
    themeMode: 'light',
  });
  await page.goto('/');
  await expect(wordmark).toHaveText('Oripel');
  await expect(wordmark).toHaveCSS('font-family', '"Bruno Ace", sans-serif');
  await expect(wordmark).toHaveCSS('font-weight', '400');
  await expect(wordmark).toHaveCSS('color', 'oklch(0.145 0 0)');
  await expect(welcome(page).getByRole('heading')).toHaveAccessibleName(
    '欢迎使用 Oripel',
  );
  await expect.poll(iconLoaded).toBe(true);
  expect(
    await page.evaluate(async () => {
      const faces = await document.fonts.load('400 46px "Bruno Ace"', 'Oripel');
      return faces.some((font) => font.status === 'loaded');
    }),
  ).toBe(true);
  await page.evaluate((key) => {
    const record = JSON.parse(localStorage.getItem(key)!);
    localStorage.setItem(key, JSON.stringify({ ...record, themeMode: 'dark' }));
  }, PREFERENCES_KEY);
  await page.reload();
  await expect(wordmark).toHaveCSS('color', 'oklch(0.985 0 0)');
  await expect.poll(iconLoaded).toBe(true);
});

test('a v2 record without onboarding stays quiet and retains unknown fields and original bytes', async ({
  page,
}) => {
  await seed(page, legacy);
  await page.goto('/');
  await expect(search(page)).toBeFocused();
  await expect(welcome(page)).toHaveCount(0);
  expect(await persisted(page)).toEqual(legacy);
});

test('welcome changes the real home theme and Escape persists the choice and completion', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await page.goto('/');
  const root = page.locator('html');
  const dialog = welcome(page);
  await dialog.getByRole('button', { name: '继续' }).click();
  const originalColor = await page
    .locator('#search-canvas .search-island')
    .evaluate((node) => getComputedStyle(node).backgroundColor);
  await dialog.getByRole('radio', { name: '浅色', exact: true }).click();
  await expect(root).toHaveAttribute('data-theme', 'light');
  expect(
    await page
      .locator('#search-canvas .search-island')
      .evaluate((node) => getComputedStyle(node).backgroundColor),
  ).not.toBe(originalColor);
  await dialog.getByRole('radio', { name: '深色', exact: true }).click();
  await expect(root).toHaveAttribute('data-theme', 'dark');
  await dialog.getByRole('radio', { name: '跟随系统', exact: true }).click();
  await expect(root).toHaveAttribute('data-theme', 'light');
  await dialog.getByRole('radio', { name: '松玫', exact: true }).click();
  await expect(root).toHaveAttribute('data-theme-palette', 'rose-pine');
  await expect(dialog.getByRole('radio', { name: '松玫' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await page.keyboard.press('Escape');
  expect(await persisted(page)).toMatchObject({
    onboardingCompleted: true,
    themeMode: 'system',
    themePalette: 'rose-pine',
  });
  await page.reload();
  await expect(search(page)).toBeFocused();
  await expect(welcome(page)).toHaveCount(0);
  await expect(root).toHaveAttribute('data-theme-palette', 'rose-pine');
});

const sidebar = ".resource-layout [data-slot='sidebar-container']";
const targets = [
  '#search-canvas .search-island',
  `${sidebar} [data-slot='sidebar-inner']`,
  `${sidebar} [data-navigation-mode='settings'] button`,
  `${sidebar} [data-navigation-mode='ai'] button`,
];

async function verifyStep(page: Page, step: number, name: string) {
  await expect(spotlight(page)).toHaveAttribute(
    'data-onboarding-step',
    String(step),
  );
  await expect(spotlight(page).getByRole('heading', { name })).toBeFocused();
  await expect(spotlight(page)).toContainText(`${step} / 4`);
  await expect(hole(page)).toHaveAttribute('fill-rule', 'evenodd');
  await expect
    .poll(() =>
      hole(page).evaluate(
        (node: SVGGeometryElement, selector) => {
          const anchor = document
            .querySelector(selector)
            ?.getBoundingClientRect();
          const card = document
            .querySelector('[data-onboarding="spotlight"]')
            ?.getBoundingClientRect();
          if (!anchor || !card) return null;
          const points = [
            [anchor.left + anchor.width / 2, anchor.top + anchor.height / 2],
            [anchor.left + 2, anchor.top + anchor.height / 2],
            [anchor.right - 2, anchor.top + anchor.height / 2],
            [anchor.left + anchor.width / 2, anchor.top + 2],
            [anchor.left + anchor.width / 2, anchor.bottom - 2],
          ];
          return {
            visible: points.every(
              ([x, y]) => !node.isPointInFill(new DOMPoint(x, y)),
            ),
            inViewport:
              card.left >= 0 &&
              card.top >= 0 &&
              card.right <= innerWidth + 1 &&
              card.bottom <= innerHeight + 1,
            separate:
              card.right <= anchor.left - 5 ||
              card.left >= anchor.right + 5 ||
              card.bottom <= anchor.top - 5 ||
              card.top >= anchor.bottom + 5,
            shadeOutside: node.isPointInFill(new DOMPoint(innerWidth / 2, 0)),
          };
        },
        targets[step - 1]!,
      ),
    )
    .toEqual({
      visible: true,
      inViewport: true,
      separate: true,
      shadeOutside: true,
    });
}

for (const side of ['left', 'right'] as const) {
  test(`four desktop steps, keyboard and back button on the ${side}`, async ({
    page,
  }) => {
    await seed(page, {
      ...legacy,
      onboardingCompleted: false,
      layout: { navigationSide: side, mirrorRightLayout: true, cardRadius: 16 },
    });
    await page.goto('/');
    await startTour(page);
    await verifyStep(page, 1, '搜索岛');
    await expect(
      spotlight(page).getByRole('button', { name: '上一步' }),
    ).toBeDisabled();
    await page.keyboard.press('ArrowRight');
    await verifyStep(page, 2, '导航岛与展开看板');
    const board = await page.locator(targets[1]!).boundingBox();
    const bubble = await spotlight(page).boundingBox();
    expect(board).not.toBeNull();
    expect(bubble).not.toBeNull();
    if (side === 'left')
      expect(bubble!.x).toBeGreaterThan(board!.x + board!.width);
    else expect(bubble!.x + bubble!.width).toBeLessThan(board!.x);
    const path = await hole(page).getAttribute('d');
    await page.setViewportSize({ width: 1110, height: 790 });
    await expect(hole(page)).not.toHaveAttribute('d', path!);
    await verifyStep(page, 2, '导航岛与展开看板');
    await page.keyboard.press('ArrowLeft');
    await verifyStep(page, 1, '搜索岛');
    await spotlight(page).getByRole('button', { name: '下一步' }).click();
    await spotlight(page).getByRole('button', { name: '下一步' }).click();
    await verifyStep(page, 3, '外观与设置');
    await spotlight(page).getByRole('button', { name: '上一步' }).click();
    await verifyStep(page, 2, '导航岛与展开看板');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await verifyStep(page, 4, 'Pel 助手');
    await expect(spotlight(page)).toContainText('完全可选');
    await expect(spotlight(page)).toContainText('所选服务商的 API Key');
    await spotlight(page).getByRole('button', { name: '开始使用' }).click();
    await expect(search(page)).toBeFocused();
    expect((await persisted(page)).onboardingCompleted).toBe(true);
    await page.reload();
    await expect(search(page)).toBeFocused();
    await expect(welcome(page)).toHaveCount(0);
  });
}

test('motion-reduced narrow view and hidden anchors use a centered card; Escape skips the tour', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await startTour(page);
  await verifyStep(page, 1, '搜索岛');
  await expect(spotlight(page).locator('[data-onboarding-copy]')).toHaveCSS(
    'animation-name',
    'none',
  );
  await page.locator(targets[1]!).evaluate((element) => {
    element.style.visibility = 'hidden';
  });
  await page.keyboard.press('ArrowRight');
  await expect(hole(page)).toHaveCount(0);
  await page.locator(targets[1]!).evaluate((element) => {
    element.style.visibility = '';
  });
  await page.setViewportSize({ width: 650, height: 740 });
  await page.keyboard.press('ArrowRight');
  await expect(
    spotlight(page).getByRole('heading', { name: '外观与设置' }),
  ).toBeFocused();
  await expect(hole(page)).toHaveCount(0);
  const card = (await spotlight(page).boundingBox())!;
  expect(card.x + card.width / 2).toBeCloseTo(325, 0);
  expect(card.y + card.height / 2).toBeCloseTo(370, 0);
  await page.setViewportSize({ width: 1120, height: 790 });
  await verifyStep(page, 3, '外观与设置');
  await page.keyboard.press('Escape');
  await expect(search(page)).toBeFocused();
  expect((await persisted(page)).onboardingCompleted).toBe(true);
  await page.reload();
  await expect(welcome(page)).toHaveCount(0);
});

test('Skip closes the tour in both open new tabs by synchronizing preferences', async ({
  page,
  context,
}) => {
  await page.goto('/');
  await startTour(page);
  const other = await context.newPage();
  await other.goto('/');
  await expect(welcome(other)).toBeVisible();
  await spotlight(page).getByRole('button', { name: '跳过' }).click();
  await expect(search(page)).toBeFocused();
  await expect(search(other)).toBeFocused();
  await expect(welcome(other)).toHaveCount(0);
  expect((await persisted(other)).onboardingCompleted).toBe(true);
});

test('general settings replays onboarding after returning home and preserves the completed preference', async ({
  page,
}) => {
  const record = { ...legacy, onboardingCompleted: true };
  await seed(page, record);
  await page.goto('/');
  await enterSettings(page);
  await page.getByRole('button', { name: '通用', exact: true }).click();
  await page.getByRole('button', { name: '重新查看引导', exact: true }).click();
  await waitForSettings(page, false);
  await expect(welcome(page)).toBeVisible();
  expect(await persisted(page)).toEqual(record);
  await startTour(page);
  await verifyStep(page, 1, '搜索岛');
  await spotlight(page).getByRole('button', { name: '跳过' }).click();
  await expect(search(page)).toBeFocused();
  expect(await persisted(page)).toEqual(record);
});

test('all twelve palettes in light and dark share the live spotlight surface and theme radius', async ({
  page,
  context,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await startTour(page);
  const peer = await context.newPage();
  await peer.route('**/__onboarding_peer__', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<title>Onboarding test peer</title>',
    }),
  );
  await peer.goto('/__onboarding_peer__');
  for (const themePalette of THEME_PALETTES) {
    for (const themeMode of ['light', 'dark'] as const) {
      const cardRadius = themeMode === 'light' ? 0 : 16;
      await peer.evaluate(
        ({ key, themeMode, themePalette, cardRadius }) => {
          const current = JSON.parse(localStorage.getItem(key)!);
          localStorage.setItem(
            key,
            JSON.stringify({
              ...current,
              themeMode,
              themePalette,
              layout: { cardRadius },
            }),
          );
        },
        { key: PREFERENCES_KEY, themeMode, themePalette, cardRadius },
      );
      await expect(page.locator('html')).toHaveAttribute(
        'data-theme-palette',
        themePalette,
      );
      await expect(page.locator('html')).toHaveAttribute(
        'data-theme',
        themeMode,
      );
      await expect(spotlight(page)).toHaveCSS(
        'border-top-left-radius',
        `${cardRadius}px`,
      );
      const sharesCardTokens = await spotlight(page).evaluate((card) => {
        const style = getComputedStyle(card);
        const control = document.createElement('span');
        control.style.cssText =
          'background-color: var(--card); color: var(--card-foreground);';
        card.append(control);
        const controlStyle = getComputedStyle(control);
        const matches =
          style.backgroundColor === controlStyle.backgroundColor &&
          style.color === controlStyle.color;
        control.remove();
        return matches;
      });
      expect(sharesCardTokens).toBe(true);
    }
  }
  await peer.close();
});
