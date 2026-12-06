import { expect, test } from './app-test';
import { mkdir, writeFile } from 'node:fs/promises';
import { PREFERENCES_KEY } from '../packages/core/src/preferences';
import { solidForeground } from '../packages/core/src/background';
import { enterSettings, selectBackgroundMode } from './settings-helpers';

test('shared backgrounds blend continuously, retain decoded resources and settle to the latest choice', async ({
  page,
}, info) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.addInitScript((key) => {
    if (!localStorage.getItem(key))
      localStorage.setItem(
        key,
        JSON.stringify({ schemaVersion: 2, onlineSuggestions: false }),
      );
    Reflect.set(window, 'revokedBackgrounds', []);
    const revoke = URL.revokeObjectURL;
    URL.revokeObjectURL = (url) => {
      Reflect.get(window, 'revokedBackgrounds').push(url);
      revoke(url);
    };
  }, PREFERENCES_KEY);
  await page.goto('/');
  const home = page.locator('.start-page');
  const homeLayers = home.locator(':scope > [data-background-layer]');
  await expect(homeLayers).toHaveCount(1);
  await expect(homeLayers).toHaveCSS('opacity', '1');
  await enterSettings(page);
  await selectBackgroundMode(page, '壁纸');
  const preview = page.locator('.home-preview-canvas');
  await preview.evaluate((node) => node.setAttribute('data-retained', 'yes'));
  const view = page
    .locator('.settings-controls-scroll [data-slot=scroll-area-viewport]')
    .first();
  const file = page.getByLabel('上传壁纸文件');
  for (const [name, color] of [
    ['first.png', '#b24848'],
    ['second.png', '#315a88'],
  ]) {
    const data = await page.evaluate((color) => {
      const canvas = document.createElement('canvas');
      canvas.width = 320;
      canvas.height = 180;
      const context = canvas.getContext('2d')!;
      context.fillStyle = color!;
      context.fillRect(0, 0, 320, 180);
      return canvas.toDataURL().split(',')[1]!;
    }, color);
    await file.setInputFiles({
      name: name!,
      mimeType: 'image/png',
      buffer: Buffer.from(data, 'base64'),
    });
    await expect(
      page.getByRole('radio', { name: `使用壁纸 ${name}`, exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: /^(上传壁纸|上传并保存壁纸)$/ }),
    ).toBeEnabled();
  }
  await view.evaluate((node) => (node.scrollTop = 80));
  const recorder = await page.evaluateHandle(() => {
    const main = document.querySelector('.start-page')!;
    const preview = document.querySelector('.home-preview-canvas')!;
    const island = document.querySelector('.primary-island')!;
    const read = (node: Element) => ({
      layers: [
        ...node.querySelectorAll(':scope > [data-background-layer]'),
      ].map((layer) => ({
        id: layer.getAttribute('data-background-layer-id'),
        mode: layer.getAttribute('data-background-layer'),
        opacity: Number(getComputedStyle(layer).opacity),
        color: getComputedStyle(layer).backgroundColor,
      })),
      color: getComputedStyle(node)
        .getPropertyValue('--background-scene-color')
        .trim(),
      foreground: getComputedStyle(node.querySelector('.search-greeting')!)
        .color,
    });
    const sample = () => {
      const { left, top, width, height, right } =
        island.getBoundingClientRect();
      return {
        at: performance.now(),
        home: read(main),
        preview: read(preview),
        geometry: { left, top, width, height, right },
      };
    };
    const frames: ReturnType<typeof sample>[] = [];
    let running = true;
    const tick = () => {
      if (!running) return;
      frames.push(sample());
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
  await selectBackgroundMode(page, '纯色');
  await selectBackgroundMode(page, '壁纸');
  const first = page.getByRole('radio', {
    name: '使用壁纸 first.png',
    exact: true,
  });
  const second = page.getByRole('radio', {
    name: '使用壁纸 second.png',
    exact: true,
  });
  await first.click();
  await expect(homeLayers).toHaveCount(1);
  await expect(page.getByTestId('canvas-background')).toHaveCSS(
    'background-image',
    /blob:/,
  );
  const firstUrl = await page
    .getByTestId('canvas-background')
    .evaluate(
      (node) => getComputedStyle(node).backgroundImage.match(/blob:[^")]+/)![0],
    );

  // Hold a real decode result so pending input cannot replace the visible image.
  await page.evaluate(() => {
    Reflect.set(window, 'backgroundDecodes', []);
    const decode = HTMLImageElement.prototype.decode;
    Reflect.set(window, 'originalBackgroundDecode', decode);
    HTMLImageElement.prototype.decode = function () {
      return decode.call(this).then(
        () =>
          new Promise<void>((resolve) => {
            Reflect.get(window, 'backgroundDecodes').push({
              url: this.src,
              resolve,
            });
          }),
      );
    };
  });
  await second.click();
  await expect
    .poll(() =>
      page.evaluate(() => Reflect.get(window, 'backgroundDecodes').length),
    )
    .toBe(1);
  await expect(page.getByTestId('canvas-background')).toHaveCSS(
    'background-image',
    new RegExp(firstUrl),
  );
  await page.evaluate(() =>
    Reflect.get(window, 'backgroundDecodes')[0].resolve(),
  );
  await expect
    .poll(() =>
      homeLayers.evaluateAll((nodes) =>
        nodes.some((n) => {
          const alpha = Number(getComputedStyle(n).opacity);
          return alpha > 0.05 && alpha < 0.95;
        }),
      ),
    )
    .toBe(true);
  expect(
    await page.evaluate(
      (url) => Reflect.get(window, 'revokedBackgrounds').includes(url),
      firstUrl,
    ),
  ).toBe(false);
  await expect(homeLayers).toHaveCount(1);
  await expect
    .poll(() =>
      page.evaluate(
        (url) => Reflect.get(window, 'revokedBackgrounds').includes(url),
        firstUrl,
      ),
    )
    .toBe(true);

  await first.click();
  await expect
    .poll(() =>
      page.evaluate(() => Reflect.get(window, 'backgroundDecodes').length),
    )
    .toBe(2);
  await second.click();
  await expect
    .poll(() =>
      page.evaluate(() => Reflect.get(window, 'backgroundDecodes').length),
    )
    .toBe(3);
  await selectBackgroundMode(page, '纯色');
  const staleUrl = await page.evaluate(() => {
    const stale = Reflect.get(window, 'backgroundDecodes')[1];
    stale.resolve();
    return stale.url as string;
  });
  await expect
    .poll(() =>
      page.evaluate(
        (url) => Reflect.get(window, 'revokedBackgrounds').includes(url),
        staleUrl,
      ),
    )
    .toBe(true);
  await expect(homeLayers).toHaveCount(1);
  await expect(page.getByTestId('canvas-background')).toHaveCount(0);

  await page.evaluate(() => {
    HTMLImageElement.prototype.decode = Reflect.get(
      window,
      'originalBackgroundDecode',
    );
    for (const pending of Reflect.get(window, 'backgroundDecodes'))
      pending.resolve();
  });
  await selectBackgroundMode(page, '纯色');
  await expect(homeLayers).toHaveCount(1);
  await expect(homeLayers).toHaveAttribute('data-background-layer', 'solid');
  await page.getByRole('radio', { name: '使用云白背景', exact: true }).click();
  await expect(home).toHaveCSS('background-color', 'rgb(238, 240, 242)');
  await page.getByRole('button', { name: '选择背景颜色' }).click();
  const color = page
    .getByRole('dialog', { name: '选择背景颜色' })
    .getByRole('textbox', { name: 'HEX' });
  for (const next of ['#222222', '#bbbbbb', '#334455', '#eeddaa', '#112233']) {
    await color.fill(next);
    await color.press('Enter');
  }
  await color.press('Escape');
  await expect(homeLayers).toHaveCount(1);
  await expect(home).toHaveCSS('background-color', 'rgb(17, 34, 51)');

  await selectBackgroundMode(page, '壁纸');
  await expect
    .poll(() =>
      homeLayers.evaluateAll((nodes) =>
        nodes.some((n) => {
          const alpha = Number(getComputedStyle(n).opacity);
          return alpha > 0.05 && alpha < 0.95;
        }),
      ),
    )
    .toBe(true);
  await selectBackgroundMode(page, '纯色');
  await selectBackgroundMode(page, '壁纸');
  await expect(homeLayers).toHaveCount(1);
  await expect(homeLayers).toHaveAttribute(
    'data-background-layer',
    'wallpaper',
  );
  await expect(preview).toHaveAttribute('data-retained', 'yes');

  const frames = await recorder.evaluate((record) => record.stop());
  expect(
    frames.some((frame) =>
      frame.home.layers.some((l) => l.opacity > 0 && l.opacity < 1),
    ),
  ).toBe(true);
  const solidFrames = frames.filter((frame) =>
    frame.home.layers.every((l) => l.mode === 'solid'),
  );
  expect(solidFrames.length).toBeGreaterThan(2);
  const geometry = frames[0]!.geometry;
  for (const frame of frames) {
    expect(frame.home).toEqual(frame.preview);
    expect(frame.geometry).toEqual(geometry);
    expect(frame.home.layers.some((layer) => layer.opacity === 1)).toBe(true);
  }
  for (const frame of solidFrames)
    expect(frame.home.foreground).toBe(
      solidForeground(frame.home.color) === '#ffffff'
        ? 'rgb(255, 255, 255)'
        : 'rgb(0, 0, 0)',
    );
  // A same-mode color change must not remount or reset the controls.
  await selectBackgroundMode(page, '纯色');
  await expect(homeLayers).toHaveCount(1);
  await view.evaluate((node) => (node.scrollTop = 40));
  await page.getByRole('button', { name: '选择背景颜色' }).click();
  const scroll = await view.evaluate((node) => node.scrollTop);
  await color.fill('#334455');
  await color.press('Enter');
  await expect(home).toHaveCSS('background-color', 'rgb(51, 68, 85)');
  expect(await view.evaluate((node) => node.scrollTop)).toBe(scroll);
  await color.press('Escape');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await selectBackgroundMode(page, '壁纸');
  await expect(homeLayers).toHaveCount(1);
  await expect(homeLayers).toHaveCSS('opacity', '1');
  await selectBackgroundMode(page, '纯色');
  await expect(home).toHaveCSS('background-color', 'rgb(51, 68, 85)');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.reload();
  await expect(homeLayers).toHaveCount(1);
  await expect(homeLayers).toHaveCSS('opacity', '1');
  await expect(home).toHaveCSS('background-color', 'rgb(51, 68, 85)');
  await mkdir('.output/background-transition', { recursive: true });
  await writeFile(
    '.output/background-transition/chromium.json',
    JSON.stringify(frames),
  );
  await info.attach('background-frames', {
    body: JSON.stringify(frames),
    contentType: 'application/json',
  });
});
