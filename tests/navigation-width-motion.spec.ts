import { expect, test } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { PREFERENCES_KEY } from '../packages/core/src/preferences';
import { enterSettings, returnHome } from './settings-helpers';

test('layout widths animate continuously while keeping settings and preview stable', async ({
  page,
  browserName,
}, info) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.addInitScript((key) => {
    if (!localStorage.getItem(key))
      localStorage.setItem(
        key,
        JSON.stringify({
          schemaVersion: 2,
          onlineSuggestions: false,
          layout: { navigationWidth: 'compact', searchWidth: 'standard' },
        }),
      );
  }, PREFERENCES_KEY);
  await page.goto('/');
  const root = page.locator('html');
  const gap = page.locator('.resource-layout [data-slot=sidebar-gap]');
  await expect(gap).toHaveCSS('width', '240px');
  await expect(root).not.toHaveAttribute('data-layout-motion');
  await enterSettings(page);
  await page.getByRole('tab', { name: '布局', exact: true }).click();
  const island = page.getByTestId('primary-island');
  const preview = page.locator('.home-preview-viewport');
  await preview.evaluate((node) => node.setAttribute('data-retained', 'yes'));
  const view = page.getByRole('region', { name: '布局设置内容', exact: true });
  await view.evaluate((node) => (node.scrollTop = 40));
  const scrollTop = await view.evaluate((node) => node.scrollTop);
  const choices = page.getByRole('radiogroup', {
    name: '导航岛宽度',
    exact: true,
  });
  const search = page.getByRole('radiogroup', {
    name: '搜索岛宽度',
    exact: true,
  });
  const previewSearch = page.locator('.home-preview-main .search-stage');
  const searchRecorder = await island.evaluateHandle((node) => {
    let active = true;
    const frames: {
      at: number;
      left: number;
      top: number;
      width: number;
      height: number;
      right: number;
      previewWidth: number;
    }[] = [];
    const started = performance.now();
    const sample = () => {
      if (!active) return;
      const { left, top, width, height, right } = node.getBoundingClientRect();
      frames.push({
        at: performance.now() - started,
        left,
        top,
        width,
        height,
        right,
        previewWidth: Number.parseFloat(
          getComputedStyle(
            document.querySelector('.home-preview-main .search-stage')!,
          ).width,
        ),
      });
      requestAnimationFrame(sample);
    };
    sample();
    return {
      stop() {
        active = false;
        return frames;
      },
    };
  });
  await search.getByRole('radio', { name: '紧凑', exact: true }).click();
  await expect(previewSearch).toHaveCSS('width', '480px');
  await search.getByRole('radio', { name: '宽敞', exact: true }).click();
  await expect
    .poll(() => previewSearch.evaluate((node) => getComputedStyle(node).width))
    .not.toBe('480px');
  await search.getByRole('radio', { name: '标准', exact: true }).click();
  await expect(previewSearch).toHaveCSS('width', '540px');
  const searchFrames = await searchRecorder.evaluate((record) => record.stop());
  expect(
    searchFrames.some(
      ({ previewWidth }) => previewWidth > 481 && previewWidth < 539,
    ),
  ).toBe(true);
  for (const frame of searchFrames) {
    expect(frame.left).toBe(240);
    expect(frame.top).toBe(8);
    expect(frame.width).toBe(1352);
    expect(frame.height).toBe(884);
    expect(frame.right).toBe(1592);
  }
  await expect(preview).toHaveAttribute('data-retained', 'yes');
  expect(await view.evaluate((node) => node.scrollTop)).toBe(scrollTop);

  const recorder = await page.evaluateHandle(() => {
    const root = document.documentElement;
    const nav = document.querySelector('[data-slot=sidebar-inner]')!;
    const gap = document.querySelector('[data-slot=sidebar-gap]')!;
    const sidebar = document.querySelector('[data-slot=sidebar-container]')!;
    const island = document.querySelector('.primary-island')!;
    const preview = document.querySelector('.home-preview-navigation')!;
    const frames: [
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
    ][] = [];
    const events: { type: string; at: number; elapsed: number }[] = [];
    const began = performance.now();
    let active = true;
    const recordEvent = (event: TransitionEvent) => {
      if (event.target === sidebar && event.propertyName === 'width')
        events.push({
          type: event.type,
          at: performance.now() - began,
          elapsed: event.elapsedTime,
        });
    };
    const eventTypes = ['transitionrun', 'transitionend', 'transitioncancel'];
    for (const name of eventTypes)
      root.addEventListener(name, recordEvent as EventListener);
    const sample = () => {
      if (!active) return;
      const n = nav.getBoundingClientRect();
      const s = island.getBoundingClientRect();
      frames.push([
        performance.now() - began,
        n.left,
        n.width,
        n.height,
        s.left - n.right,
        s.right,
        gap.getBoundingClientRect().width,
        Number.parseFloat(getComputedStyle(preview).width),
      ]);
      requestAnimationFrame(sample);
    };
    sample();
    return {
      stop() {
        active = false;
        for (const name of eventTypes)
          root.removeEventListener(name, recordEvent as EventListener);
        return { frames, events };
      },
    };
  });
  await choices.getByRole('radio', { name: '宽敞', exact: true }).click();
  await expect(gap).toHaveCSS('width', '304px');
  const steady = await recorder.evaluate((record) => record.stop());
  expect(steady.frames.some(([, , width]) => width > 225 && width < 287)).toBe(
    true,
  );
  const end = steady.events.find(({ type }) => type === 'transitionend')!;
  // Gecko exposes elapsedTime with float32 precision (e.g. 0.60000002384s).
  // Keep a sub-microsecond tolerance rather than requiring decimal identity.
  expect(end.elapsed).toBeCloseTo(0.6, 6);
  await expect(root).toHaveCSS(
    'transition-timing-function',
    'cubic-bezier(0.45, 0, 0.55, 1)',
  );
  for (const [
    ,
    left,
    width,
    height,
    spacing,
    right,
    reserved,
    previewWidth,
  ] of steady.frames) {
    expect(left).toBe(8);
    expect(height).toBe(884);
    expect(Math.abs(spacing - 8)).toBeLessThan(0.05);
    // The sum of interpolated Gecko bounds can differ by ~0.00005 CSS pixels.
    expect(right).toBeCloseTo(1592, 3);
    expect(Math.abs(reserved - width - 16)).toBeLessThan(0.05);
    expect(Math.abs(previewWidth - width)).toBeLessThan(0.05);
  }
  await expect(preview).toHaveAttribute('data-retained', 'yes');
  expect(await view.evaluate((node) => node.scrollTop)).toBe(scrollTop);

  // Retarget before the earlier transition finishes, without waiting for it.
  await choices.getByRole('radio', { name: '紧凑', exact: true }).click();
  await expect
    .poll(() => gap.evaluate((node) => node.getBoundingClientRect().width))
    .toBeLessThan(295);
  await choices.getByRole('radio', { name: '宽敞', exact: true }).click();
  await choices.getByRole('radio', { name: '标准', exact: true }).click();
  await expect(gap).toHaveCSS('width', '272px');
  await expect(
    choices.getByRole('radio', { name: '标准', exact: true }),
  ).toHaveAttribute('aria-checked', 'true');
  expect(
    await page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key)!).layout.navigationWidth,
      PREFERENCES_KEY,
    ),
  ).toBe('standard');
  await expect(preview).toHaveAttribute('data-retained', 'yes');
  await returnHome(page);
  await expect(page.locator('#search-canvas > .search-stage')).toHaveCSS(
    'width',
    '540px',
  );
  await enterSettings(page);
  await expect(island).toHaveAttribute('data-settings-settled', '');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await choices.getByRole('radio', { name: '宽敞', exact: true }).click();
  await expect(gap).toHaveCSS('width', '304px');
  await search.getByRole('radio', { name: '紧凑', exact: true }).click();
  await expect(previewSearch).toHaveCSS('width', '480px');
  expect(
    await page.evaluate(() =>
      [
        document.documentElement,
        ...document.querySelectorAll(
          '.resource-layout :is([data-slot=sidebar-gap], [data-slot=sidebar-container])',
        ),
      ]
        .flatMap((node) => node.getAnimations())
        .some((effect) => effect.playState === 'running'),
    ),
  ).toBe(false);
  await page.reload();
  await expect(gap).toHaveCSS('width', '304px');
  await expect(page.locator('#search-canvas > .search-stage')).toHaveCSS(
    'width',
    '480px',
  );
  await expect(root).not.toHaveAttribute('data-layout-motion');
  await mkdir('.output/navigation-width-motion', { recursive: true });
  await writeFile(
    `.output/navigation-width-motion/${browserName}.json`,
    JSON.stringify({ ...steady, searchFrames }, null, 2),
  );
  await info.attach('navigation-width-frames', {
    body: JSON.stringify({ ...steady, searchFrames }),
    contentType: 'application/json',
  });
});
