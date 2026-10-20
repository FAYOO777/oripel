import { expect, test } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { backgroundSettings } from '../packages/core/src/background';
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
  await page.getByLabel('选择背景颜色').fill('#345678');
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
