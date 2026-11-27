import { expect, test } from '@playwright/test';
import { enterSettings } from './settings-helpers';
import { PREFERENCES_KEY } from '../packages/core/src/preferences';

test('shared appearance scrollbar keeps native input and stable geometry across themes and overflow states', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.addInitScript((key) => {
    if (!localStorage.getItem(key))
      localStorage.setItem(
        key,
        JSON.stringify({ schemaVersion: 2, onlineSuggestions: false }),
      );
  }, PREFERENCES_KEY);
  await page.goto('/');
  await enterSettings(page);
  const root = page
    .locator('#settings-page-appearance .settings-controls-scroll')
    .first();
  const view = root.locator('[data-slot=scroll-area-viewport]');
  const bar = root.locator('[data-slot=scroll-area-scrollbar]');
  const thumb = root.locator('[data-slot=scroll-area-thumb]');
  const preview = page.locator('.home-preview-viewport');
  await preview.evaluate((node) => node.setAttribute('data-retained', 'yes'));
  const island = page.getByTestId('primary-island');
  const geometry = await island.boundingBox();
  const contentWidth = await view
    .locator('.appearance-segments')
    .first()
    .evaluate((node) => node.clientWidth);
  await expect(bar).toBeHidden();
  await expect(view).toHaveCSS('scrollbar-width', 'none');

  await view.hover({ position: { x: 16, y: 100 } });
  await page.mouse.wheel(0, 180);
  await expect
    .poll(() => view.evaluate((node) => node.scrollTop))
    .toBeGreaterThan(0);
  await expect(bar).toBeVisible();
  await expect(bar).toHaveCSS('width', '10px');
  await expect(thumb).toHaveCSS('width', '6px');
  await expect(bar.locator('button')).toHaveCount(0);
  const darkThumb = await thumb.evaluate(
    (node) => getComputedStyle(node).backgroundColor,
  );
  // Idle scrollbar fades out after scrollHideDelay (350ms).
  await expect(bar).toBeHidden();
  await page.getByRole('tab', { name: '主题', exact: true }).focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(view).toBeFocused();
  await page.keyboard.press('Home');
  await expect.poll(() => view.evaluate((node) => node.scrollTop)).toBe(0);
  await page.keyboard.press('PageDown');
  await expect
    .poll(() => view.evaluate((node) => node.scrollTop))
    .toBeGreaterThan(0);

  await page.keyboard.press('Home');
  await expect.poll(() => view.evaluate((node) => node.scrollTop)).toBe(0);
  await expect(bar).toBeVisible();
  await thumb.hover();
  const hoverThumb = await thumb.evaluate(
    (node) => getComputedStyle(node).backgroundColor,
  );
  expect(hoverThumb).not.toBe(darkThumb);
  const bounds = (await thumb.boundingBox())!;
  await page.mouse.move(
    bounds.x + bounds.width / 2,
    bounds.y + bounds.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(
    bounds.x + bounds.width / 2,
    bounds.y + bounds.height / 2 + 40,
    { steps: 5 },
  );
  await page.mouse.up();
  await expect
    .poll(() => view.evaluate((node) => node.scrollTop))
    .toBeGreaterThan(0);
  const draggedScrollTop = await view.evaluate((node) => node.scrollTop);
  expect(await island.boundingBox()).toEqual(geometry);
  expect(
    await view
      .locator('.appearance-segments')
      .first()
      .evaluate((node) => node.clientWidth),
  ).toBe(contentWidth);
  await page.screenshot({
    path: `.output/scroll-area/${info.project.name}-dark.png`,
  });

  await page.getByRole('radio', { name: '浅色', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.locator('html')).not.toHaveAttribute('data-theme-reveal');
  await view.hover({ position: { x: 16, y: 100 } });
  await page.mouse.wheel(0, -40);
  await expect(bar).toBeVisible();
  const lightThumb = await thumb.evaluate(
    (node) => getComputedStyle(node).backgroundColor,
  );
  expect(lightThumb).not.toBe(darkThumb);
  await expect(preview).toHaveAttribute('data-retained', 'yes');
  expect(await island.boundingBox()).toEqual(geometry);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollHeight <= innerHeight,
    ),
  ).toBe(true);

  await page.setViewportSize({ width: 2560, height: 1440 });
  await expect
    .poll(() => view.evaluate((node) => node.scrollHeight <= node.clientHeight))
    .toBe(true);
  await expect(bar).toBeHidden();
  await expect(preview).toHaveAttribute('data-retained', 'yes');
  await info.attach('scroll-area-summary', {
    body: JSON.stringify({
      contentWidth,
      draggedScrollTop,
      darkThumb,
      hoverThumb,
      lightThumb,
      geometry,
      noOverflowHidden: true,
    }),
    contentType: 'application/json',
  });

  // Verify .nav-scroll stays scrollbar-width: none while non-nav-scroll keeps native fallback.
  const navScrollWidth = await page
    .locator('.nav-scroll')
    .first()
    .evaluate((el) => getComputedStyle(el).scrollbarWidth);
  expect(navScrollWidth).toBe('none');
});
