import {
  selectBackgroundMode,
  selectBackgroundPreset,
} from './settings-helpers';
import { expect, test, type Locator, type Page } from './app-test';
import { compactNavigation, useCatalogFixture } from './navigation-fixture';
import { mockSuggestions } from './suggestion-fixture';
import { PREFERENCES_KEY } from '../packages/core/src/preferences';
import {
  enterSettings,
  returnHome,
  waitForSettings,
  primaryIsland,
} from './settings-helpers';

const left = (page: Page) => page.locator('[data-slot=sidebar-inner]');
const input = (page: Page) => page.locator('input[name=q]');
const navigation = (page: Page) =>
  page.getByRole('navigation', { name: '设置导航' });

test.beforeEach(async ({ page }) => {
  await mockSuggestions(page);
  await useCatalogFixture(page, compactNavigation);
});

async function togglePaused(page: Page) {
  await page
    .locator('[data-slot=sidebar-footer]')
    .getByRole('button', { name: '设置', exact: true })
    .evaluate(async (n) => {
      const target =
        document.querySelector('.primary-island')?.getAttribute('data-mode') ===
        'settings'
          ? '搜索'
          : '设置';
      (
        n
          .closest('[data-mode-switch]')!
          .querySelector(`button[aria-label="${target}"]`) as HTMLButtonElement
      ).click();
      const shell = document.querySelector('[data-testid=primary-island]')!;
      // Preparation precedes the shared playback tick; do not assume the first
      // rAF callback registered by this test runs after the app's callback.
      let animations: Animation[];
      do {
        await new Promise(requestAnimationFrame);
        animations = shell.getAnimations();
      } while (!animations.some((a) => !(a instanceof CSSTransition)));
      for (const animation of animations) animation.pause();
      await Promise.all(animations.map((animation) => animation.ready));
      for (const animation of animations) animation.currentTime = 0;
    });
}
async function sample(page: Page, time: number) {
  await primaryIsland(page).evaluate(async (n, time) => {
    for (const animation of n.getAnimations()) animation.currentTime = time;
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
  }, time);
  return (await primaryIsland(page).boundingBox())!;
}
async function finish(page: Page, expanded: boolean) {
  await primaryIsland(page).evaluate((n) => {
    for (const animation of n.getAnimations()) animation.finish();
  });
  await waitForSettings(page, expanded);
}

async function expectIndicatorAligned(indicator: Locator, target: Locator) {
  await expect
    .poll(async () => {
      const pill = (await indicator.boundingBox())!;
      const button = (await target.boundingBox())!;
      return Math.max(
        Math.abs(pill.x - button.x),
        Math.abs(pill.y - button.y),
        Math.abs(pill.width - button.width),
        Math.abs(pill.height - button.height),
      );
    })
    .toBeLessThan(0.2);
}

async function sampleIndicatorSlide(indicator: Locator) {
  return indicator.evaluate(async (pill) => {
    const animation = pill.getAnimations()[0]!;
    animation.pause();
    await animation.ready;
    animation.currentTime = 0;
    const from = pill.getBoundingClientRect().toJSON();
    const duration = Number(animation.effect!.getTiming().duration);
    animation.currentTime = duration / 2;
    const middle = pill.getBoundingClientRect().toJSON();
    animation.finish();
    return { from, middle, duration };
  });
}

test('mode and settings capsules slide, stay aligned when scrolling or resizing, and respect reduced motion', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 380 });
  await page.goto('/');
  const sidebar = page.locator(
    '[data-slot=sidebar-container] > [data-slot=sidebar-inner]',
  );
  const modes = sidebar.locator(
    ':scope > [data-slot=sidebar-footer] [data-mode-switch]',
  );
  const modePill = modes.locator('[data-mode-indicator]');
  const home = modes.getByRole('button', { name: '搜索', exact: true });
  const settings = modes.getByRole('button', { name: '设置', exact: true });
  await expectIndicatorAligned(modePill, home);
  await settings.click();
  const horizontal = await sampleIndicatorSlide(modePill);
  expect(horizontal.duration).toBe(450);
  expect(horizontal.middle.x).toBeLessThan(horizontal.from.x);
  expect(horizontal.middle.x).toBeGreaterThan(
    (await settings.boundingBox())!.x,
  );
  await expectIndicatorAligned(modePill, settings);
  await waitForSettings(page, true);
  await settings.hover();
  await expect(settings).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');

  const nav = navigation(page);
  const navPill = nav.locator('[data-settings-nav-indicator]');
  const appearance = nav.getByRole('button', { name: '主题与布局' });
  const bookmarks = nav.getByRole('button', { name: '书签', exact: true });
  await expectIndicatorAligned(navPill, appearance);
  await bookmarks.click();
  const vertical = await sampleIndicatorSlide(navPill);
  expect(vertical.duration).toBe(450);
  expect(vertical.middle.y).toBeGreaterThan(vertical.from.y);
  expect(vertical.middle.y).toBeLessThan((await bookmarks.boundingBox())!.y);
  await expectIndicatorAligned(navPill, bookmarks);
  await expect(bookmarks).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  const scrolled = await nav.evaluate((node) => node.scrollTop);
  expect(scrolled).toBeGreaterThan(0);
  await nav.evaluate((node) => {
    node.scrollTop = 0;
  });
  await expectIndicatorAligned(navPill, bookmarks);

  await appearance.click();
  await page.getByRole('tab', { name: '布局', exact: true }).click();
  const previewModes = page
    .getByTestId('home-preview')
    .locator('[data-mode-switch]');
  const previewPill = previewModes.locator('[data-mode-indicator]');
  const previewActive = previewModes.locator('[data-active=true]');
  const before = (await modePill.boundingBox())!.width;
  await page
    .getByRole('radiogroup', { name: '导航岛宽度' })
    .getByRole('radio', { name: '宽敞' })
    .click();
  await expect(sidebar).toHaveCSS('width', '288px');
  expect((await modePill.boundingBox())!.width).toBeGreaterThan(before);
  await expectIndicatorAligned(modePill, settings);
  await expectIndicatorAligned(navPill, appearance);
  await expectIndicatorAligned(previewPill, previewActive);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await bookmarks.click();
  await expectIndicatorAligned(navPill, bookmarks);
  expect(await navPill.evaluate((node) => node.getAnimations().length)).toBe(0);
  await home.click();
  await expectIndicatorAligned(modePill, home);
  expect(await modePill.evaluate((node) => node.getAnimations().length)).toBe(
    0,
  );
});

test('one persistent island morphs in both directions while the left island and brand remain fixed', async ({
  page,
}) => {
  await page.setViewportSize({ width: 2560, height: 1440 });
  await page.goto('/');
  const shell = primaryIsland(page);
  const node = await shell.elementHandle();
  const home = (await shell.boundingBox())!;
  const frame = await left(page).boundingBox();
  const brand = await page
    .locator('.resource-layout [data-slot=sidebar-container] .brand-wordmark')
    .boundingBox();
  expect(await shell.evaluate((n) => n.getAnimations().length)).toBe(0);
  await togglePaused(page);
  const start = await sample(page, 0);
  for (const key of ['x', 'y', 'width', 'height'] as const)
    expect(start[key]).toBeCloseTo(home[key], 0);
  const middle = await sample(page, 160);
  expect(middle.x).toBeLessThan(home.x);
  expect(middle.x).toBeGreaterThan(frame!.x + frame!.width);
  expect(middle.y).toBeLessThan(home.y);
  expect(middle.y).toBeGreaterThan(8);
  expect(middle.width).toBeGreaterThan(home.width);
  expect(middle.height).toBeGreaterThan(home.height);
  expect(await left(page).boundingBox()).toEqual(frame);
  expect(
    await page
      .locator('.resource-layout [data-slot=sidebar-container] .brand-wordmark')
      .boundingBox(),
  ).toEqual(brand);
  await expect(input(page)).not.toBeFocused();
  await finish(page, true);
  const expanded = (await shell.boundingBox())!;
  expect(expanded.y).toBe(8);
  expect(expanded.height).toBe(1424);
  expect(expanded.x).toBeGreaterThan(frame!.x + frame!.width);
  expect(expanded.x + expanded.width).toBe(2552);
  expect(await shell.evaluate((n, original) => n === original, node)).toBe(
    true,
  );
  await togglePaused(page);
  const returning = await sample(page, 160);
  expect(returning.width).toBeLessThan(expanded.width);
  expect(returning.width).toBeGreaterThan(home.width);
  await finish(page, false);
  expect(await shell.boundingBox()).toEqual(home);
  expect(await left(page).boundingBox()).toEqual(frame);
  await expect(input(page)).toBeFocused();
});

test('settings navigation only crossfades inner pages and remembers the current page for this tab', async ({
  page,
}) => {
  await page.goto('/');
  await enterSettings(page);
  await expect(
    page.getByRole('heading', { name: '主题与布局', exact: true }),
  ).toBeVisible();
  const bounds = await primaryIsland(page).boundingBox();
  for (const name of ['网站与分类', '书签', '数据与备份', '主题与布局']) {
    await navigation(page).getByRole('button', { name, exact: true }).click();
    await expect(
      navigation(page).getByRole('button', { name, exact: true }),
    ).toHaveAttribute('aria-current', 'page');
    await expect(
      page.getByRole('heading', { name, exact: true }),
    ).toBeVisible();
    expect(await primaryIsland(page).boundingBox()).toEqual(bounds);
    expect(
      await primaryIsland(page).evaluate((n) => n.getAnimations().length),
    ).toBe(0);
  }
  await navigation(page)
    .getByRole('button', { name: '书签', exact: true })
    .click();
  await returnHome(page);
  await enterSettings(page);
  await expect(
    page.getByRole('heading', { name: '书签', exact: true }),
  ).toBeVisible();
  await page.reload();
  await enterSettings(page);
  await expect(
    page.getByRole('heading', { name: '主题与布局', exact: true }),
  ).toBeVisible();
  expect(await page.getByRole('checkbox').count()).toBe(0);
});

test('rapid interruptions reverse from current geometry and resolve to the latest mode', async ({
  page,
}) => {
  await page.goto('/');
  const home = await primaryIsland(page).boundingBox();
  await togglePaused(page);
  let current = await sample(page, 120);
  for (let i = 0; i < 5; i++) {
    await togglePaused(page);
    const next = await sample(page, 0);
    for (const key of ['x', 'y', 'width', 'height'] as const)
      expect(next[key]).toBeCloseTo(current[key], 0);
    current = await sample(page, 110);
  }
  await finish(page, false);
  expect(await primaryIsland(page).boundingBox()).toEqual(home);
  await expect(
    page.getByRole('region', { name: '设置中心', exact: true }),
  ).toBeHidden();
  await expect(input(page)).toBeFocused();
  await page
    .locator('[data-slot=sidebar-footer]')
    .getByRole('button', { name: '设置', exact: true })
    .evaluate(async (n) => {
      for (let i = 0; i < 7; i++) {
        const target =
          document
            .querySelector('.primary-island')
            ?.getAttribute('data-mode') === 'settings'
            ? '搜索'
            : '设置';
        (
          n
            .closest('[data-mode-switch]')!
            .querySelector(
              `button[aria-label="${target}"]`,
            ) as HTMLButtonElement
        ).click();
        await new Promise((resolve) => setTimeout(resolve, 65));
      }
    });
  await waitForSettings(page, true);
  expect(await page.locator('[data-testid=primary-island]').count()).toBe(1);
  await returnHome(page);
});

test('home query, temporary category, bookmark state, scrolling and panel ratio survive settings', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 600 });
  await page.goto('/');
  await input(page).fill('react');
  await page.getByRole('tab', { name: '设计', exact: true }).click();
  await page.getByRole('button', { name: '设计灵感', exact: true }).click();
  const divider = page.getByRole('separator', {
    name: '调整网站与书签区域高度',
  });
  await divider.focus();
  await divider.press('ArrowUp');
  const y = (await divider.boundingBox())!.y;
  const prefs = await page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k)!),
    PREFERENCES_KEY,
  );
  const bookmarks = page.getByRole('region', { name: '书签文件夹' });
  await bookmarks.evaluate((n) => {
    n.scrollTop = 70;
  });
  const scroll = await bookmarks.evaluate((n) => n.scrollTop);
  await enterSettings(page);
  await expect(
    page.getByRole('tab', { name: '设计', exact: true }),
  ).toHaveCount(0);
  await expect(input(page)).toHaveValue('react');
  expect(await input(page).evaluate((n) => Boolean(n.closest('[inert]')))).toBe(
    true,
  );
  const shortcuts = await page.evaluate(() => {
    const event = new KeyboardEvent('keydown', {
      key: 'k',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    document.body.dispatchEvent(event);
    return event.defaultPrevented;
  });
  expect(shortcuts).toBe(false);
  await returnHome(page);
  await expect(input(page)).toHaveValue('react');
  await expect(
    page.getByRole('tab', { name: '设计', exact: true }),
  ).toHaveAttribute('aria-selected', 'true');
  await expect(
    page.getByRole('button', { name: '设计灵感', exact: true }),
  ).toHaveAttribute('aria-expanded', 'true');
  expect((await divider.boundingBox())!.y).toBeCloseTo(y, 0);
  expect(await bookmarks.evaluate((n) => n.scrollTop)).toBe(scroll);
  expect(
    await page.evaluate(
      (k) => JSON.parse(localStorage.getItem(k)!).navigation,
      PREFERENCES_KEY,
    ),
  ).toEqual(prefs.navigation);
});

test('composition defers the transition without replacing the native input (not a real IME test)', async ({
  page,
}) => {
  await page.goto('/');
  await input(page).fill('已有文字');
  const node = await input(page).elementHandle();
  await input(page).dispatchEvent('compositionstart', { data: 'zhong' });
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await expect(primaryIsland(page)).toHaveAttribute('data-expanded', 'false');
  await input(page).dispatchEvent('compositionend', { data: '中' });
  await waitForSettings(page, true);
  await returnHome(page);
  expect(
    await input(page).evaluate((n, original) => n === original, node),
  ).toBe(true);
  await expect(input(page)).toHaveValue('已有文字');
  await expect(input(page)).toBeFocused();
});

test('reduced motion skips morphing initially and completes a running transition immediately', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await enterSettings(page);
  expect(
    await primaryIsland(page).evaluate((n) => n.getAnimations().length),
  ).toBe(0);
  await returnHome(page);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await togglePaused(page);
  await sample(page, 100);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await waitForSettings(page, true);
  expect((await primaryIsland(page).boundingBox())!.y).toBe(8);
  expect(
    await primaryIsland(page).evaluate((n) => n.getAnimations().length),
  ).toBe(0);
  await returnHome(page);
});

test('wallpaper controls still work and only the inner control area scrolls', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 600 });
  await page.goto('/');
  await enterSettings(page);
  const frame = await primaryIsland(page).boundingBox();
  await selectBackgroundPreset(page, '云白');
  await expect(page.locator('.start-page')).toHaveCSS(
    'background-color',
    'rgb(238, 240, 242)',
  );
  expect(await primaryIsland(page).boundingBox()).toEqual(frame);
  // Solid controls now fit without overflow. Exercise real gallery content
  // rather than requiring a scrollbar for a short form.
  await selectBackgroundMode(page, '壁纸');
  const image = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 2;
    return canvas.toDataURL('image/png').split(',')[1]!;
  });
  for (let i = 0; i < 8; i++) {
    await page.getByLabel('上传壁纸文件').setInputFiles({
      name: `scroll-${i}.png`,
      mimeType: 'image/png',
      buffer: Buffer.from(image, 'base64'),
    });
    await expect(
      page.getByRole('radio', {
        name: `使用壁纸 scroll-${i}.png`,
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: '上传并保存壁纸', exact: true }),
    ).toBeEnabled();
  }
  await expect(page.locator('[data-wallpaper-id]')).toHaveCount(8);
  expect(await primaryIsland(page).boundingBox()).toEqual(frame);
  await page
    .locator('[data-settings-page=appearance] .settings-appearance-controls')
    .first()
    .evaluate((n) => {
      n.scrollTop = n.scrollHeight;
    });
  expect(
    await page
      .locator('[data-settings-page=appearance] .settings-appearance-controls')
      .first()
      .evaluate((n) => n.scrollTop),
  ).toBeGreaterThan(0);
  expect(await page.evaluate(() => document.scrollingElement!.scrollTop)).toBe(
    0,
  );
  await returnHome(page);
});

test('mobile drawer can navigate settings and return with the home category intact', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: '打开资源导航', exact: true }).click();
  await page.getByRole('tab', { name: '设计', exact: true }).click();
  await enterSettings(page);
  const frame = (await primaryIsland(page).boundingBox())!;
  expect(frame).toMatchObject({ x: 8, y: 8, width: 374, height: 828 });
  await page.getByRole('button', { name: '打开设置导航', exact: true }).click();
  await navigation(page)
    .getByRole('button', { name: '书签', exact: true })
    .click();
  await expect(
    page.getByRole('heading', { name: '书签', exact: true }),
  ).toBeVisible();
  await returnHome(page);
  await page.getByRole('button', { name: '打开资源导航', exact: true }).click();
  await expect(
    page.getByRole('tab', { name: '设计', exact: true }),
  ).toHaveAttribute('aria-selected', 'true');
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
});

test('settings stay aligned across responsive sidebar changes and a resize during return', async ({
  page,
}) => {
  await page.goto('/');
  await enterSettings(page);
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 1440, height: 960 },
    { width: 768, height: 800 },
    { width: 1200, height: 900 },
  ]) {
    await page.setViewportSize(viewport);
    const expected = await page.locator('.settings-destination').boundingBox();
    await expect
      .poll(() => primaryIsland(page).boundingBox())
      .toEqual(expected);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(viewport.width);
  }
  await togglePaused(page);
  await sample(page, 120);
  await page.setViewportSize({ width: 1024, height: 768 });
  await waitForSettings(page, false);
  const canvas = (await page.getByRole('main').boundingBox())!;
  const home = (await primaryIsland(page).boundingBox())!;
  expect(home.x + home.width / 2).toBeCloseTo(canvas.x + canvas.width / 2, 0);
  expect(home.height).toBe(60);
  await expect(input(page)).toBeFocused();
});
