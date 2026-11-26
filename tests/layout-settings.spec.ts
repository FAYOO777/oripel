import { expect, test } from '@playwright/test';
import {
  parseLayoutPreferences,
  parsePreferences,
  PREFERENCES_KEY,
} from '../packages/core/src/preferences';
import { enterSettings, returnHome, waitForSettings } from './settings-helpers';
import { mockSuggestions } from './suggestion-fixture';

test('search width changes preview / homepage without moving expanded settings', async ({
  page,
}, testInfo) => {
  expect(parseLayoutPreferences(null)).toEqual({
    navigationWidth: 'standard',
    searchWidth: 'standard',
    aiSize: 'medium',
  });
  expect(
    parsePreferences(
      '{"layout":{"navigationWidth":"unknown","searchWidth":"compact","future":true}}',
    ).layout,
  ).toMatchObject({
    navigationWidth: 'standard',
    searchWidth: 'compact',
    future: true,
  });
  await mockSuggestions(page);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.addInitScript((key) => {
    if (!localStorage.getItem(key))
      localStorage.setItem(
        key,
        JSON.stringify({
          schemaVersion: 2,
          onlineSuggestions: false,
          future: 42,
        }),
      );
  }, PREFERENCES_KEY);
  await page.goto('/');
  const root = page.locator('html');
  await expect(root).toHaveAttribute('data-navigation-width', 'standard');
  await expect(
    page.locator('.resource-layout [data-slot=sidebar-gap]'),
  ).toHaveCSS('width', '272px');
  await expect(page.locator('#search-canvas > .search-stage')).toHaveCSS(
    'width',
    '540px',
  );
  await enterSettings(page);
  await page.getByRole('tab', { name: '布局', exact: true }).click();
  await page
    .getByRole('region', { name: '布局', exact: true })
    .scrollIntoViewIfNeeded();
  const navigation = page.getByRole('radiogroup', {
    name: '导航岛宽度',
    exact: true,
  });
  const search = page.getByRole('radiogroup', {
    name: '搜索岛宽度',
    exact: true,
  });
  const preview = page.locator('.home-preview-viewport');
  await preview.evaluate((node) => node.setAttribute('data-retained', 'yes'));
  const island = page.getByTestId('primary-island');
  const geometry = () =>
    island.evaluate((node) => {
      const { left, top, width, height, right } = node.getBoundingClientRect();
      return { left, top, width, height, right };
    });
  const baseline = await geometry();
  // Observe actual intermediate frames, before ResizeObserver can conceal a
  // temporary anchor-relative displacement with an instant correction.
  const recorder = await island.evaluateHandle((node) => {
    let active = true;
    const frames: {
      left: number;
      top: number;
      width: number;
      height: number;
      right: number;
    }[] = [];
    const sample = () => {
      if (!active) return;
      const { left, top, width, height, right } = node.getBoundingClientRect();
      frames.push({ left, top, width, height, right });
      requestAnimationFrame(sample);
    };
    sample();
    return {
      stop: () => {
        active = false;
        return frames;
      },
    };
  });
  const measurements = [];
  for (const [label, preset, width] of [
    ['紧凑', 'compact', 480],
    ['标准', 'standard', 540],
    ['宽敞', 'spacious', 600],
    ['紧凑', 'compact', 480],
  ] as const) {
    await search.getByRole('radio', { name: label, exact: true }).click();
    await expect(root).toHaveAttribute('data-search-width', preset);
    await expect(page.locator('.home-preview-main .search-stage')).toHaveCSS(
      'width',
      `${width}px`,
    );
    await waitForSettings(page, true);
    await expect
      .poll(() =>
        island.evaluate((node) =>
          node
            .getAnimations()
            .some((animation) => animation.playState === 'running'),
        ),
      )
      .toBe(false);
    const measured = await geometry();
    for (const key of ['left', 'top', 'width', 'height', 'right'] as const)
      expect(Math.abs(measured[key] - baseline[key])).toBeLessThan(0.5);
    await expect(preview).toHaveAttribute('data-retained', 'yes');
    measurements.push({ preset, previewSearchWidth: width, ...measured });
  }
  const frames = await recorder.evaluate((recorder) => recorder.stop());
  await recorder.dispose();
  expect(frames.length).toBeGreaterThan(4);
  for (const frame of frames)
    for (const key of ['left', 'top', 'width', 'height', 'right'] as const)
      expect(Math.abs(frame[key] - baseline[key])).toBeLessThan(0.5);
  await search.getByRole('radio', { name: '宽敞', exact: true }).click();
  await returnHome(page);
  await expect(page.locator('#search-canvas > .search-stage')).toHaveCSS(
    'width',
    '600px',
  );
  await enterSettings(page);
  expect(await geometry()).toEqual(baseline);
  await expect(
    page
      .getByRole('navigation', { name: '设置导航' })
      .getByRole('button', { name: '主题与布局', exact: true }),
  ).toHaveAttribute('aria-current', 'page');
  await expect(
    page.getByRole('region', { name: '布局', exact: true }),
  ).toBeVisible();
  await navigation.getByRole('radio', { name: '宽敞', exact: true }).click();
  await expect(island).toHaveCSS('width', `${1920 - 304 - 8}px`);
  await expect.poll(async () => (await geometry()).left).toBe(304);
  await expect(page.locator('[data-preview-navigation]')).toHaveCSS(
    'width',
    '288px',
  );
  const widerNavigation = await geometry();
  await expect(preview).toHaveAttribute('data-retained', 'yes');
  const saved = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)!),
    PREFERENCES_KEY,
  );
  expect(saved.layout).toEqual({
    navigationWidth: 'spacious',
    searchWidth: 'spacious',
    aiSize: 'medium',
  });
  expect(saved.schemaVersion).toBe(2);
  expect(saved.future).toBe(42);
  await returnHome(page);
  await expect(
    page.locator('.resource-layout [data-slot=sidebar-gap]'),
  ).toHaveCSS('width', '304px');
  await expect(page.locator('#search-canvas > .search-stage')).toHaveCSS(
    'width',
    '600px',
  );
  await page.reload();
  await expect(root).toHaveAttribute('data-navigation-width', 'spacious');
  await expect(root).toHaveAttribute('data-search-width', 'spacious');
  await expect(page.locator('#search-canvas > .search-stage')).toHaveCSS(
    'width',
    '600px',
  );
  const report = {
    viewport: '1920x1080',
    baseline,
    measurements,
    widerNavigation,
    frames,
  };
  await testInfo.attach('settings-layout-geometry', {
    body: JSON.stringify(report, null, 2),
    contentType: 'application/json',
  });
  console.log(JSON.stringify(report));
});
