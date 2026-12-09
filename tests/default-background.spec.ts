import { expect, test } from './app-test';
import { mkdir, writeFile } from 'node:fs/promises';
import {
  backgroundSettings,
  parseBackgroundPattern,
} from '../packages/core/src/background';
import {
  parsePreferences,
  PREFERENCES_KEY,
} from '../packages/core/src/preferences';
import { enterSettings, selectBackgroundMode } from './settings-helpers';

test('solid defaults, personal uploads, safe fallbacks and legacy preferences share the real preview', async ({
  page,
}) => {
  test.setTimeout(90000);
  page.setDefaultTimeout(5000);
  for (const raw of [
    null,
    '{}',
    '{"background":"lake"}',
    '{"backgroundSettings":{"mode":"wallpaper","wallpaperId":null,"color":"#abc","future":true}}',
  ]) {
    expect(backgroundSettings(parsePreferences(raw))).toMatchObject({
      mode: 'solid',
      wallpaperId: null,
    });
  }
  expect(
    backgroundSettings(
      parsePreferences(
        '{"background":"lake","backgroundSettings":{"mode":"wallpaper","wallpaperId":"personal","color":"#abc","future":true}}',
      ),
    ),
  ).toMatchObject({
    mode: 'wallpaper',
    wallpaperId: 'personal',
    color: '#aabbcc',
    future: true,
  });
  await mkdir('.output/default-background', { recursive: true });
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.addInitScript((key) => {
    if (!localStorage.getItem(key))
      localStorage.setItem(
        key,
        JSON.stringify({
          schemaVersion: 2,
          onlineSuggestions: false,
          future: { preserve: true },
        }),
      );
    const open = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function (...args: Parameters<typeof open>) {
      if (localStorage.getItem('test:deny-db'))
        throw new DOMException('fixture', 'SecurityError');
      return open.apply(this, args);
    };
    const decode = HTMLImageElement.prototype.decode;
    HTMLImageElement.prototype.decode = function () {
      return localStorage.getItem('test:deny-decode') &&
        this.src.startsWith('blob:')
        ? Promise.reject(new Error('fixture decode failure'))
        : decode.call(this);
    };
  }, PREFERENCES_KEY);
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  await page.goto('/');
  const home = page.locator('.start-page');
  const preview = page.locator('.home-preview-canvas');
  const layers = home.locator(':scope > [data-background-layer]');
  const image = page.getByTestId('canvas-background');
  const saved = () =>
    page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key)!),
      PREFERENCES_KEY,
    );
  await expect(home).toHaveCSS('background-color', 'rgb(21, 24, 25)');
  await expect(image).toHaveCount(0);
  expect(
    requests.some((url) =>
      /misty-lake|unsplash|\.(webp|jpe?g)(\?|$)/.test(url),
    ),
  ).toBe(false);
  await page.screenshot({ path: '.output/default-background/home.png' });
  await enterSettings(page);
  await expect(preview).toHaveCSS('background-color', 'rgb(21, 24, 25)');
  await preview.evaluate((node) => node.setAttribute('data-retained', 'yes'));
  await page.getByRole('button', { name: '选择背景颜色' }).click();
  const pickerHex = page
    .getByRole('dialog', { name: '选择背景颜色' })
    .getByRole('textbox', { name: 'HEX' });
  await pickerHex.fill('#345678');
  await pickerHex.press('Enter');
  await pickerHex.press('Escape');
  await expect(preview).toHaveCSS('background-color', 'rgb(52, 86, 120)');
  await selectBackgroundMode(page, '壁纸');
  await expect(page.getByText('还没有添加壁纸', { exact: true })).toBeVisible();
  await expect(
    page.getByText('当前使用纯色背景，上传或选择壁纸后应用。'),
  ).toBeVisible();
  expect((await saved()).backgroundSettings).toMatchObject({
    mode: 'solid',
    wallpaperId: null,
    color: '#345678',
  });
  await page.screenshot({ path: '.output/default-background/empty.png' });
  const recorder = await page.evaluateHandle(() => {
    const home = document.querySelector('.start-page')!;
    const preview = document.querySelector('.home-preview-canvas')!;
    const island = document.querySelector('.primary-island')!;
    const read = (node: Element) =>
      [...node.querySelectorAll(':scope > [data-background-layer]')].map(
        (n) => [
          n.getAttribute('data-background-layer'),
          getComputedStyle(n).opacity,
        ],
      );
    const frames: {
      home: (string | null)[][];
      preview: (string | null)[][];
      geometry: number[];
    }[] = [];
    let running = true;
    const tick = () => {
      if (!running) return;
      const { left, top, width, height, right } =
        island.getBoundingClientRect();
      frames.push({
        home: read(home),
        preview: read(preview),
        geometry: [left, top, width, height, right],
      });
      requestAnimationFrame(tick);
    };
    tick();
    return {
      stop() {
        running = false;
        return frames;
      },
    };
  });
  // The empty-state button must invoke the real existing file chooser.
  await page.getByLabel('上传壁纸文件').setInputFiles({
    name: 'invalid.png',
    mimeType: 'image/png',
    buffer: Buffer.from('not an image'),
  });
  await expect(page.getByText('图片格式与内容不符，未保存。')).toBeVisible();
  expect((await saved()).backgroundSettings).toMatchObject({
    mode: 'solid',
    wallpaperId: null,
    color: '#345678',
  });
  const chooserPromise = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: '上传壁纸', exact: true }).click();
  const chooser = await chooserPromise;
  await chooser.setFiles({
    name: 'personal.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      await page.evaluate(() => {
        const canvas = document.createElement('canvas');
        canvas.width = 320;
        canvas.height = 180;
        const context = canvas.getContext('2d')!;
        context.fillStyle = '#438c77';
        context.fillRect(0, 0, 320, 180);
        return canvas.toDataURL().split(',')[1]!;
      }),
      'base64',
    ),
  });
  await expect(
    page.getByRole('radio', { name: '使用壁纸 personal.png', exact: true }),
  ).toBeChecked();
  await expect(image).toHaveCSS('background-image', /blob:/);
  await expect(image).toHaveCSS('opacity', '1');
  await expect(layers).toHaveCount(1);
  const selected = (await saved()).backgroundSettings.wallpaperId as string;
  expect(selected).toBeTruthy();
  await page.screenshot({ path: '.output/default-background/uploaded.png' });
  await selectBackgroundMode(page, '纯色');
  await expect(preview).toHaveCSS('background-color', 'rgb(52, 86, 120)');
  expect((await saved()).backgroundSettings.wallpaperId).toBe(selected);
  await selectBackgroundMode(page, '壁纸');
  await expect(image).toHaveCSS('opacity', '1');
  await expect(layers).toHaveCount(1);
  await expect(preview).toHaveAttribute('data-retained', 'yes');
  const frames = await recorder.evaluate((record) => record.stop());
  expect(
    frames.some((frame) =>
      frame.home.some(
        ([, opacity]) => Number(opacity) > 0 && Number(opacity) < 1,
      ),
    ),
  ).toBe(true);
  for (const frame of frames) {
    expect(frame.home).toEqual(frame.preview);
    expect(frame.geometry).toEqual(frames[0]!.geometry);
  }
  await writeFile(
    '.output/default-background/frames.json',
    JSON.stringify(frames),
  );
  await page.reload();
  await expect(image).toHaveCSS('background-image', /blob:/);
  await expect(layers).toHaveCount(1);
  expect((await saved()).backgroundSettings.wallpaperId).toBe(selected);

  // Temporary read/decode failures keep the image selection and offer retry.
  await page.evaluate(() => localStorage.setItem('test:deny-db', 'yes'));
  await page.reload();
  await expect(
    page.getByText('自定义壁纸存储暂不可用，已显示纯色背景。'),
  ).toBeVisible();
  await expect(home).toHaveCSS('background-color', 'rgb(52, 86, 120)');
  expect((await saved()).backgroundSettings).toMatchObject({
    mode: 'wallpaper',
    wallpaperId: selected,
  });
  await page.evaluate(() => {
    localStorage.removeItem('test:deny-db');
    localStorage.setItem('test:deny-decode', 'yes');
  });
  await page.reload();
  await expect(
    page.getByText('自定义壁纸无法解码，已显示纯色背景。'),
  ).toBeVisible();
  expect((await saved()).backgroundSettings.wallpaperId).toBe(selected);
  await page.evaluate(() => localStorage.removeItem('test:deny-decode'));
  await page.getByRole('button', { name: '重试读取壁纸', exact: true }).click();
  await expect(image).toHaveCSS('background-image', /blob:/);
  await expect(image).toHaveCSS('opacity', '1');
  await enterSettings(page);
  await expect(
    page.getByRole('radio', { name: '使用壁纸 personal.png', exact: true }),
  ).toBeChecked();
  await page
    .getByRole('button', { name: '删除壁纸 personal.png', exact: true })
    .click();
  await page.getByRole('button', { name: '确认删除', exact: true }).click();
  await expect(page.getByText('还没有添加壁纸', { exact: true })).toBeVisible();
  await expect(home).toHaveCSS('background-color', 'rgb(52, 86, 120)');
  await expect(preview).toHaveCSS('background-color', 'rgb(52, 86, 120)');
  await expect(image).toHaveCount(0);
  expect((await saved()).backgroundSettings).toMatchObject({
    mode: 'solid',
    wallpaperId: null,
    color: '#345678',
  });
  expect((await saved()).future).toEqual({ preserve: true });
  await page.reload();
  await expect(image).toHaveCount(0);
  await expect(home).toHaveCSS('background-color', 'rgb(52, 86, 120)');

  await page.evaluate((key) => {
    const p = JSON.parse(localStorage.getItem(key)!);
    p.backgroundSettings = {
      ...p.backgroundSettings,
      mode: 'wallpaper',
      wallpaperId: 'confirmed-missing',
    };
    localStorage.setItem(key, JSON.stringify(p));
  }, PREFERENCES_KEY);
  await page.reload();
  await expect
    .poll(async () => (await saved()).backgroundSettings.wallpaperId)
    .toBeNull();
  await expect(home).toHaveCSS('background-color', 'rgb(52, 86, 120)');
  await page.evaluate((key) => {
    const p = JSON.parse(localStorage.getItem(key)!);
    p.background = 'lake';
    p.backgroundSettings = {
      mode: 'wallpaper',
      wallpaperId: null,
      color: '#abc',
      future: true,
    };
    localStorage.setItem(key, JSON.stringify(p));
  }, PREFERENCES_KEY);
  await page.reload();
  await expect(home).toHaveCSS('background-color', 'rgb(170, 187, 204)');
  await expect(image).toHaveCount(0);
  expect((await saved()).future).toEqual({ preserve: true });
  expect((await saved()).backgroundSettings.future).toBe(true);
});

test('solid canvas patterns render seamlessly, auto-invert, adjust opacity without remounting, and survive wallpaper roundtrip', async ({
  page,
}, testInfo) => {
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1440, height: 900 });
  const heroModule = '**/packages/ui/src/lib/hero-pattern-tiles.ts*';
  let requestedHeroTiles = false;
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.endsWith('/hero-pattern-tiles.ts'))
      requestedHeroTiles = true;
  });
  await page.goto('/');
  await enterSettings(page);
  expect(requestedHeroTiles).toBe(false);

  const previewCanvas = page.locator('.home-preview-canvas');
  await previewCanvas.evaluate((node) =>
    node.setAttribute('data-pattern-test-retained', 'yes'),
  );

  // Initially 'none': no pattern layer, no opacity slider
  await expect(page.locator('[data-canvas-pattern]')).toHaveCount(0);
  await expect(page.getByRole('slider', { name: '底纹强度' })).toHaveCount(0);

  // Select '点阵' (dots) -> light ink on dark solid background
  await page.getByRole('radio', { name: '使用点阵底纹', exact: true }).click();
  const homePattern = page.locator(
    '.start-page > [data-canvas-pattern="dots"]',
  );
  const previewPattern = previewCanvas.locator('[data-canvas-pattern="dots"]');
  await expect(homePattern).toHaveCount(1);
  await expect(previewPattern).toHaveCount(1);
  await expect(homePattern).toHaveCSS('opacity', '0.12');
  expect(
    await homePattern.evaluate((el) => getComputedStyle(el).backgroundImage),
  ).toContain('%23ffffff');

  const frame = page.locator('.home-preview-frame');
  expect((await frame.boundingBox())!.width).toBeLessThan(
    await previewCanvas.evaluate((node) => node.clientWidth),
  );
  for (const [name, id, tile, path] of [
    ['网格', 'grid', '24px 24px', 'M.5 24V0M0 .5H24'],
    [
      '斜纹',
      'diagonal',
      '16.9706px 16.9706px',
      'M-1 1 1 -1M-1 13 13 -1M11 13 13 11',
    ],
    ['波浪', 'wiggle', '120px 44px', 'M0 22 Q30 10 60 22 T120 22'],
    ['十字刻度', 'cross', '40px 40px', 'M20 15.5v9M15.5 20h9'],
    ['虚线格', 'dashed-grid', '48px 48px', 'M48 0H0v48'],
  ] as const) {
    await page
      .getByRole('radio', { name: `使用${name}底纹`, exact: true })
      .click();
    const home = page.locator(`.start-page > [data-canvas-pattern="${id}"]`);
    const layer = previewCanvas.locator(`[data-canvas-pattern="${id}"]`);
    await expect(layer).toHaveCSS('background-size', tile);
    const backgroundImage = await layer.evaluate(async (node) => {
      const css = getComputedStyle(node).backgroundImage;
      const image = new Image();
      image.src = css.slice(5, -2);
      await image.decode();
      return css;
    });
    expect(backgroundImage).toContain('data:image/svg+xml,');
    expect(decodeURIComponent(backgroundImage)).toContain(`d="${path}"`);
    if (id === 'dashed-grid')
      expect(decodeURIComponent(backgroundImage)).toContain(
        'stroke-dasharray="3 5"',
      );
    await expect(home).toHaveCSS('background-image', backgroundImage);
    await frame.screenshot({
      path: testInfo.outputPath(`${id}-scaled-preview.png`),
    });
  }

  expect(requestedHeroTiles).toBe(false);

  for (const [name, id, tile] of [
    ['等高线', 'topography', '600px 600px'],
    ['叠圆', 'circles', '80px 80px'],
    ['云纹', 'clouds', '56px 28px'],
  ] as const) {
    await page
      .getByRole('radio', { name: `使用${name}底纹`, exact: true })
      .click();
    const home = page.locator(`.start-page > [data-canvas-pattern="${id}"]`);
    const preview = previewCanvas.locator(`[data-canvas-pattern="${id}"]`);
    await expect(preview).toHaveCSS('background-size', tile);
    const image = await preview.evaluate(async (node) => {
      const css = getComputedStyle(node).backgroundImage;
      const tile = new Image();
      tile.src = css.slice(5, -2);
      await tile.decode();
      return css;
    });
    await expect(home).toHaveCSS('background-image', image);
  }

  // Select '电路' (circuit) -> official hero-patterns SVG data URL, no remount
  await page.getByRole('radio', { name: '使用电路底纹', exact: true }).click();
  const circuitLayer = page.locator(
    '.start-page > [data-canvas-pattern="circuit"]',
  );
  await expect(circuitLayer).toHaveCSS('background-size', '360px 360px');
  expect(
    await circuitLayer.evaluate((el) => getComputedStyle(el).backgroundImage),
  ).toContain('data:image/svg+xml');
  await expect(previewCanvas).toHaveAttribute(
    'data-pattern-test-retained',
    'yes',
  );

  // Adjust opacity slider via keyboard -> updates live without remounting
  const slider = page.getByRole('slider', { name: '底纹强度' });
  await slider.focus();
  await slider.press('End');
  await expect(circuitLayer).toHaveCSS('opacity', '0.4');
  await expect(
    previewCanvas.locator('[data-canvas-pattern="circuit"]'),
  ).toHaveCSS('opacity', '0.4');

  // Auto-invert to dark ink (#000000) on light solid ('云白')
  await page.getByRole('radio', { name: '使用云白背景', exact: true }).click();
  expect(
    await circuitLayer.evaluate((el) => getComputedStyle(el).backgroundImage),
  ).toContain('%23000000');

  // The saved tile is ready when the reloaded canvas first renders.
  let releaseTiles!: () => void;
  const tileGate = new Promise<void>((resolve) => {
    releaseTiles = resolve;
  });
  await page.route(heroModule, async (route) => {
    await tileGate;
    await route.continue();
  });
  const tileRequest = page.waitForRequest(heroModule);
  try {
    await page.reload({ waitUntil: 'domcontentloaded' });
    await tileRequest;
    await expect(page.locator('.start-page')).toHaveCount(0);
  } finally {
    releaseTiles();
  }
  await expect(
    page.locator('.start-page > [data-canvas-pattern="circuit"]'),
  ).toHaveCSS('opacity', '0.4');

  // Legacy removed 'leopard' value safely falls back to 'none'
  expect(parseBackgroundPattern('leopard')).toBe('none');

  // Upload wallpaper -> hides pattern layer; switch back to solid -> restores pattern
  await enterSettings(page);
  await selectBackgroundMode(page, '壁纸');
  const data = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 160;
    canvas.height = 90;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#335577';
    ctx.fillRect(0, 0, 160, 90);
    return canvas.toDataURL().split(',')[1]!;
  });
  await page.getByLabel('上传壁纸文件').setInputFiles({
    name: 'wall.png',
    mimeType: 'image/png',
    buffer: Buffer.from(data, 'base64'),
  });
  await expect(page.locator('.start-page > [data-canvas-pattern]')).toHaveCount(
    0,
  );
  await selectBackgroundMode(page, '纯色');
  await expect(
    page.locator('.start-page > [data-canvas-pattern="circuit"]'),
  ).toHaveCSS('opacity', '0.4');
});

test('English canvas patterns wrap on a narrow screen and restore an inline legacy wave', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript((key) => {
    if (!localStorage.getItem(key))
      localStorage.setItem(
        key,
        JSON.stringify({
          schemaVersion: 2,
          language: 'en',
          themeMode: 'light',
          backgroundSettings: { pattern: 'wiggle' },
        }),
      );
  }, PREFERENCES_KEY);

  const heroRequests: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.endsWith('/hero-pattern-tiles.ts'))
      heroRequests.push(request.url());
  });
  await page.goto('/');
  const wave = page.locator('.start-page > [data-canvas-pattern="wiggle"]');
  await expect(wave).toHaveCSS('background-size', '120px 44px');
  await page
    .getByRole('button', { name: 'Open resource navigation', exact: true })
    .click();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();

  const choices = page.getByRole('radio', { name: /^Use .* pattern$/ });
  await expect(choices).toHaveCount(11);
  await page.getByRole('radio', { name: 'Use Crosshair pattern' }).click();
  const cross = page.locator(
    '.home-preview-canvas [data-canvas-pattern="cross"]',
  );
  await expect(cross).toHaveCSS('background-size', '40px 40px');
  await expect(cross).toHaveCSS('background-image', /%23ffffff/);
  await page
    .getByRole('radio', { name: 'Use Follow theme background' })
    .click();
  await expect(cross).toHaveCSS('background-image', /%23000000/);
  const bounds = await choices.evaluateAll((items) =>
    items.map((item) => {
      const { left, right, top } = item.getBoundingClientRect();
      return { left, right, top };
    }),
  );
  expect(new Set(bounds.map(({ top }) => top)).size).toBeGreaterThan(1);
  expect(bounds.every(({ left, right }) => left >= 0 && right <= 390)).toBe(
    true,
  );

  await page.getByRole('radio', { name: 'Use Dashed grid pattern' }).click();
  const dashed = page.locator(
    '.home-preview-canvas [data-canvas-pattern="dashed-grid"]',
  );
  await expect(dashed).toHaveCSS('background-size', '48px 48px');
  await expect
    .poll(() =>
      page.evaluate(
        (key) =>
          JSON.parse(localStorage.getItem(key)!).backgroundSettings.pattern,
        PREFERENCES_KEY,
      ),
    )
    .toBe('dashed-grid');
  expect(heroRequests).toEqual([]);
});
