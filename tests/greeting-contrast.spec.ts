import { test, expect, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { chooseGreetingColor } from '../packages/ui/src/lib/wallpaper-sampling';
import { compactNavigation } from './navigation-fixture';
import {
  enterSettings,
  openWallpaperSettings,
  returnHome,
  selectBackgroundMode,
} from './settings-helpers';
import {
  DEFAULT_PREFERENCES,
  PREFERENCES_KEY,
} from '../packages/core/src/preferences';

test('contrast uses a 15 percent switching margin around the black/white crossover', () => {
  expect(chooseGreetingColor(0)).toBe('#ffffff');
  expect(chooseGreetingColor(1)).toBe('#000000');
  expect(chooseGreetingColor(0.18)).toBe('#000000');
  expect(chooseGreetingColor(0.18, '#ffffff')).toBe('#ffffff');
  expect(chooseGreetingColor(0.18, '#000000')).toBe('#000000');
  expect(chooseGreetingColor(0.25, '#ffffff')).toBe('#000000');
  expect(chooseGreetingColor(0.15, '#000000')).toBe('#ffffff');
});

type Pattern = 'dark-local' | 'light-local' | 'stripe' | 'white';
const homeText = (page: Page) =>
  page.locator('[data-search-background] > [data-home-greeting]');
const previewText = (page: Page) =>
  page.locator('.home-preview-canvas [data-home-greeting]');
async function image(page: Page, pattern: Pattern) {
  const encoded = await page.evaluate((pattern) => {
    const canvas = document.createElement('canvas');
    canvas.width = 1600;
    canvas.height = 900;
    const context = canvas.getContext('2d')!;
    context.fillStyle =
      pattern === 'dark-local' || pattern === 'white' ? '#fff' : '#000';
    context.fillRect(0, 0, 1600, 900);
    context.fillStyle = pattern === 'dark-local' ? '#000' : '#fff';
    if (pattern === 'stripe') context.fillRect(875, 0, 125, 900);
    else if (pattern !== 'white') context.fillRect(850, 300, 200, 140);
    return canvas.toDataURL('image/png').split(',')[1]!;
  }, pattern);
  const previous = (await page.getByTestId('canvas-background').count())
    ? await page
        .getByTestId('canvas-background')
        .getAttribute('data-background-layer-id')
    : null;
  await page.getByLabel('上传壁纸文件', { exact: true }).setInputFiles({
    name: `${pattern}.png`,
    mimeType: 'image/png',
    buffer: Buffer.from(encoded, 'base64'),
  });
  await expect(
    page.getByRole('button', { name: '上传并保存壁纸', exact: true }),
  ).toBeEnabled();
  await expect(page.getByTestId('canvas-background')).not.toHaveAttribute(
    'data-background-layer-id',
    previous ?? '',
  );
  await expect(page.getByTestId('canvas-background')).toHaveCSS('opacity', '1');
  await expect(
    page.locator('.start-page > [data-background-layer]'),
  ).toHaveCount(1);
}

test('local wallpaper contrast follows cropping, effects and visible fades without redecoding or remounting', async ({
  page,
}) => {
  test.setTimeout(90000);
  await mkdir('.output/greeting-contrast', { recursive: true });
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.addInitScript(
    ({ key, defaults, catalog }) => {
      if (!localStorage.getItem(key))
        localStorage.setItem(
          key,
          JSON.stringify({
            ...defaults,
            schemaVersion: 2,
            themeMode: 'light',
            onlineSuggestions: false,
            navigation: { ...defaults.navigation, catalog },
          }),
        );
    },
    {
      key: PREFERENCES_KEY,
      defaults: DEFAULT_PREFERENCES,
      catalog: compactNavigation,
    },
  );
  await page.goto('/');
  await openWallpaperSettings(page);
  await image(page, 'dark-local');
  const overlay = page.getByRole('slider', { name: '遮罩强度', exact: true });
  const blur = page.getByRole('slider', { name: '模糊程度', exact: true });
  await overlay.focus();
  await page.keyboard.press('Home');
  for (const greeting of [homeText(page), previewText(page)])
    await expect(greeting).toHaveCSS('color', 'rgb(255, 255, 255)');
  await returnHome(page);
  await page.screenshot({
    path: '.output/greeting-contrast/light-theme-dark-local.png',
  });
  await enterSettings(page);
  const instance = await page.locator('.home-preview-canvas').elementHandle();
  await page.evaluate(() => {
    const stats = {
      urls: 0,
      decodes: 0,
      reads: 0,
      layers: 0,
      switches: [] as string[],
    };
    Object.assign(window, { greetingAudit: stats });
    const create = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (blob) => {
      stats.urls++;
      return create(blob);
    };
    const decode = HTMLImageElement.prototype.decode;
    HTMLImageElement.prototype.decode = function () {
      stats.decodes++;
      return decode.call(this);
    };
    const read = CanvasRenderingContext2D.prototype.getImageData;
    CanvasRenderingContext2D.prototype.getImageData = function (
      ...args: Parameters<typeof read>
    ) {
      stats.reads++;
      return read.apply(this, args);
    };
    const text = document.querySelector('.home-preview-canvas') as HTMLElement;
    const observer = new MutationObserver((records) => {
      for (const record of records)
        for (const node of record.addedNodes)
          if (
            node instanceof Element &&
            node.matches('[data-background-layer]')
          )
            stats.layers++;
      const color = getComputedStyle(
        text.querySelector('[data-home-greeting]')!,
      ).color;
      if (stats.switches.at(-1) !== color) stats.switches.push(color);
    });
    observer.observe(text, {
      attributes: true,
      attributeFilter: ['style'],
      childList: true,
      subtree: true,
    });
  });
  // Effects use the cached local image. Increasing the white overlay switches
  // white -> black once; blurred local sampling must still see the bright patch.
  for (const strength of [0, 50, 80]) {
    await overlay.focus();
    await page.keyboard.press(strength === 80 ? 'End' : 'Home');
    if (strength === 50)
      for (let index = 0; index < 5; index++)
        await page.keyboard.press('PageUp');
    await expect(previewText(page)).toHaveCSS(
      'color',
      strength === 0 ? 'rgb(255, 255, 255)' : 'rgb(0, 0, 0)',
    );
  }
  await blur.focus();
  await page.keyboard.press('End');
  await expect(previewText(page)).toHaveCSS('color', 'rgb(0, 0, 0)');
  const audit = await page.evaluate(
    () =>
      (
        window as unknown as {
          greetingAudit: {
            urls: number;
            decodes: number;
            reads: number;
            layers: number;
            switches: string[];
          };
        }
      ).greetingAudit,
  );
  expect(audit).toMatchObject({ urls: 0, decodes: 0, reads: 0, layers: 0 });
  expect(
    audit.switches.filter(
      (color, index) => index && color !== audit.switches[index - 1],
    ).length,
  ).toBeLessThanOrEqual(1);
  // System changes update the actual mask, not the preferred theme name.
  await page.getByRole('radio', { name: '跟随系统', exact: true }).click();
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(previewText(page)).toHaveCSS('color', 'rgb(255, 255, 255)');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(previewText(page)).toHaveCSS('color', 'rgb(0, 0, 0)');
  await page.getByRole('button', { name: '恢复原图', exact: true }).click();
  await page.getByRole('radio', { name: '深色', exact: true }).click();
  await image(page, 'light-local');
  for (const greeting of [homeText(page), previewText(page)])
    await expect(greeting).toHaveCSS('color', 'rgb(0, 0, 0)');
  await blur.focus();
  await page.keyboard.press('End');
  await expect(previewText(page)).toHaveCSS('color', 'rgb(0, 0, 0)');
  await returnHome(page);
  await page.screenshot({
    path: '.output/greeting-contrast/dark-theme-light-local.png',
  });
  await enterSettings(page);
  await page.getByRole('button', { name: '恢复原图', exact: true }).click();
  await image(page, 'stripe');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(homeText(page)).toHaveCSS('color', 'rgb(255, 255, 255)');
  await expect(previewText(page)).toHaveCSS('color', 'rgb(0, 0, 0)');
  expect(
    await instance!.evaluate(
      (node) => node === document.querySelector('.home-preview-canvas'),
    ),
  ).toBe(true);
  await page.setViewportSize({ width: 1440, height: 960 });
  // Sample the real cross-fade, rather than accepting only its final color.
  await page.evaluate(() => {
    const states: { opacity: number; color: string }[] = [];
    Object.assign(window, { greetingFade: states });
    let started = false;
    function frame() {
      const node = document.querySelector(
        '.home-preview-canvas [data-home-wallpaper]',
      );
      if (node) {
        states.push({
          opacity: Number(getComputedStyle(node).opacity),
          color: getComputedStyle(
            document.querySelector(
              '.home-preview-canvas [data-home-greeting]',
            )!,
          ).color,
        });
        const opacity = states.at(-1)!.opacity;
        if (opacity > 0 && opacity < 1) started = true;
        if (started && opacity === 1) return;
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  });
  await image(page, 'dark-local');
  const fade = await page.evaluate(
    () =>
      (
        window as unknown as {
          greetingFade: { opacity: number; color: string }[];
        }
      ).greetingFade,
  );
  expect(
    fade.some(
      (frame) =>
        frame.opacity > 0 &&
        frame.opacity < 0.4 &&
        frame.color === 'rgb(0, 0, 0)',
    ),
  ).toBe(true);
  expect(
    fade.some(
      (frame) => frame.opacity > 0.8 && frame.color === 'rgb(255, 255, 255)',
    ),
  ).toBe(true);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await selectBackgroundMode(page, '纯色');
  await page.getByRole('radio', { name: '使用云白背景', exact: true }).click();
  await expect(previewText(page)).toHaveCSS('color', 'rgb(0, 0, 0)');
  await page.getByRole('radio', { name: '使用墨黑背景', exact: true }).click();
  await expect(previewText(page)).toHaveCSS('color', 'rgb(255, 255, 255)');
  await expect(previewText(page)).toHaveCSS('text-shadow', 'none');
  await selectBackgroundMode(page, '壁纸');
  await expect(
    page.locator('.start-page > [data-background-layer]'),
  ).toHaveCount(1);
  await expect(previewText(page)).toHaveCSS('color', 'rgb(255, 255, 255)');
  // Failure is non-destructive, and the last valid contrast remains available.
  await page.evaluate(() => {
    CanvasRenderingContext2D.prototype.getImageData = function () {
      throw new DOMException('blocked sample', 'SecurityError');
    };
  });
  await image(page, 'white');
  await expect(previewText(page)).toHaveCSS('color', 'rgb(255, 255, 255)');
  await expect(page.locator('.background-load-notice')).toHaveCount(0);
  await page.getByRole('radio', { name: '浅色', exact: true }).click();
  await page.addInitScript(() => {
    CanvasRenderingContext2D.prototype.getImageData = function () {
      throw new DOMException('first sample unavailable', 'SecurityError');
    };
  });
  await page.reload();
  await expect(page.getByTestId('canvas-background')).toHaveCSS('opacity', '1');
  await expect(homeText(page)).toHaveCSS('color', 'rgb(21, 24, 25)');
  await expect(page.locator('.background-load-notice')).toHaveCount(0);
});
