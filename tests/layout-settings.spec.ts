import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  parseLayoutPreferences,
  parsePreferences,
  PREFERENCES_KEY,
} from '../packages/core/src/preferences';
import {
  enterSettings,
  primaryIsland,
  returnHome,
  waitForSettings,
} from './settings-helpers';
import { mockSuggestions } from './suggestion-fixture';

test('search width changes preview / homepage without moving expanded settings', async ({
  page,
}, testInfo) => {
  expect(parseLayoutPreferences(null)).toEqual({
    navigationWidth: 'standard',
    searchWidth: 'standard',
    aiSize: 'medium',
    cardRadius: 10,
    navigationSide: 'left',
    mirrorRightLayout: false,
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
    cardRadius: 10,
    navigationSide: 'left',
    mirrorRightLayout: false,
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

async function openLayout(page: Page) {
  await enterSettings(page);
  await page.getByRole('tab', { name: '布局', exact: true }).click();
  return page.getByRole('region', { name: '布局设置内容' });
}

test('card radius updates both islands and preview, syncs to another tab and resets to 10px', async ({
  page,
  context,
}) => {
  await page.goto('/');
  const other = await context.newPage();
  await other.goto('/');
  const layout = await openLayout(page);
  const row = layout.getByRole('region', { name: '卡片圆角' });
  const slider = row.getByRole('slider', { name: '卡片圆角' });
  const reset = row.getByRole('button', { name: '恢复默认' });
  const preview = page.getByTestId('home-preview-island');
  const frame = page.locator('.home-preview-frame');
  const homeSearch = other.locator('.primary-home .search-island');
  await expect(row.getByText('10px')).toBeVisible();
  await expect(reset).toBeHidden();
  await slider.press('Home');
  await expect(slider).toHaveAttribute('aria-valuenow', '0');
  await expect(row.getByText('0px')).toBeVisible();
  for (const surface of [primaryIsland(page), preview, frame, homeSearch])
    await expect(surface).toHaveCSS('border-top-left-radius', '0px');
  await expect(
    homeSearch.locator('[data-slot=input-group-addon] button').first(),
  ).toHaveCSS('border-top-left-radius', '0px');
  expect(
    await slider.evaluate((node) =>
      Number.parseFloat(getComputedStyle(node).borderRadius),
    ),
  ).toBeGreaterThan(16);
  await layout
    .getByRole('radiogroup', { name: 'Pel 岛大小' })
    .getByRole('radio', { name: '大', exact: true })
    .click();
  await expect(preview).toHaveAttribute('data-preview-mode', 'ai');
  await expect(page.locator('.home-preview-pel-layer .rounded-2xl')).toHaveCSS(
    'border-top-left-radius',
    '0px',
  );
  await slider.press('End');
  await expect(row.getByText('16px')).toBeVisible();
  await expect(primaryIsland(page)).toHaveCSS('border-top-left-radius', '16px');
  await expect(preview).toHaveCSS('border-top-left-radius', '16px');
  await expect(frame).toHaveCSS('border-top-left-radius', '18px');
  await expect(homeSearch).toHaveCSS('border-top-left-radius', '20px');
  await slider.press('ArrowLeft');
  await expect(row.getByText('15px')).toBeVisible();
  await other.reload();
  await expect(other.locator('html')).toHaveCSS('--radius', '15px');
  await reset.click();
  await expect(row.getByText('10px')).toBeVisible();
  await expect(reset).toBeHidden();
  await expect(other.locator('html')).toHaveCSS('--radius', '10px');
});

async function position(node: Locator) {
  return node.evaluate((element) => {
    const { left, right, top, width, height } = element.getBoundingClientRect();
    return { left, right, top, width, height };
  });
}

async function expectModeOrder(menu: Locator, order: string[]) {
  await expect
    .poll(() =>
      menu
        .locator('[data-navigation-mode]')
        .evaluateAll((items) =>
          items.map((item) => item.getAttribute('data-navigation-mode')),
        ),
    )
    .toEqual(order);
  // The reorder itself must align both real and scaled read-only indicators.
  await expect
    .poll(() =>
      menu.evaluate((node) => {
        const pill = node
          .querySelector('[data-mode-indicator]')!
          .getBoundingClientRect();
        const active = node
          .querySelector('[data-active=true]')!
          .getBoundingClientRect();
        return Math.max(
          Math.abs(pill.left - active.left),
          Math.abs(pill.right - active.right),
        );
      }),
    )
    .toBeLessThan(0.5);
}

test('right layout mirrors destinations and optionally mirrors both preview families and the footer', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const shell = primaryIsland(page);
  const sidebar = page.locator(
    '.resource-layout > [data-slot=sidebar] [data-slot=sidebar-inner]',
  );
  const canvas = page.locator('#search-canvas');
  const root = page.locator('html');
  const settingsAnchor = page.locator('.settings-destination');
  const aiAnchor = page.locator('.ai-destination');
  const footer = sidebar.locator('[data-mode-switch]');
  const homePreview = page.locator('.home-preview-navigation');
  const previewFooter = homePreview.locator('[data-mode-switch]');
  const previewCanvas = page.locator('.home-preview-main');
  const homePreviewLayer = page.locator(
    '.settings-personalization-preview .settings-preview',
  );
  const managementPreviewLayer = page.locator(
    '.settings-management-preview .management-preview',
  );
  const normal = ['settings', 'ai', 'home'];
  const mirrored = ['home', 'ai', 'settings'];
  const layout = await openLayout(page);
  const side = layout.getByRole('radiogroup', { name: '导航岛位置' });
  const right = side.getByRole('radio', { name: '右侧' });
  const left = side.getByRole('radio', { name: '左侧' });
  const mirror = layout.getByRole('switch', {
    name: '同步镜像底部按钮与设置预览',
  });
  const controls = page.locator(
    '.settings-page[data-active=true] .settings-page-body > :first-child',
  );
  const expectColumns = async (
    previewLayer: Locator,
    previewFirst: boolean,
  ) => {
    const preview = await position(previewLayer);
    const editing = await position(controls);
    expect(
      Math.abs(
        previewFirst
          ? preview.right - editing.left
          : editing.right - preview.left,
      ),
    ).toBeLessThan(0.5);
  };

  await expect(root).toHaveAttribute('data-navigation-side', 'left');
  await expect(mirror).toBeHidden();
  expect((await position(sidebar)).left).toBe(8);
  await expectColumns(homePreviewLayer, false);
  await right.click();
  await expect(root).toHaveAttribute('data-navigation-side', 'right');
  await expect(mirror).toBeVisible();
  await expect(mirror).not.toBeChecked();
  await expect(async () => {
    expect((await position(sidebar)).right).toBe(1432);
    expect((await position(canvas)).left).toBe(0);
    expect((await position(canvas)).right).toBe(1168);
    expect(await position(shell)).toEqual(await position(settingsAnchor));
    expect((await position(shell)).right).toBe(1168);
    expect((await position(homePreview)).left).toBeGreaterThan(
      (await position(previewCanvas)).right,
    );
    await expectColumns(homePreviewLayer, false);
  }).toPass();
  await expectModeOrder(footer, normal);
  await expectModeOrder(previewFooter, normal);

  await mirror.click();
  await expect(root).toHaveAttribute('data-mirror-right', 'true');
  await expectModeOrder(footer, mirrored);
  await expectModeOrder(previewFooter, mirrored);
  await expect(async () => {
    await expectColumns(homePreviewLayer, true);
  }).toPass();
  await left.click();
  await expect(mirror).toBeHidden();
  await expect(root).not.toHaveAttribute('data-mirror-right', 'true');
  await expectModeOrder(footer, normal);
  await expect(async () => {
    await expectColumns(homePreviewLayer, false);
  }).toPass();
  await right.click();
  await expect(mirror).toBeChecked();

  const navigation = sidebar.getByRole('navigation', { name: '设置导航' });
  for (const [name, layer] of [
    ['名称与图标', homePreviewLayer],
    ['欢迎语', homePreviewLayer],
    ['网站与分类', managementPreviewLayer],
    ['书签', managementPreviewLayer],
  ] as const) {
    await navigation.getByRole('button', { name, exact: true }).click();
    await expect(
      page.getByRole('heading', { name, exact: true }),
    ).toBeVisible();
    await expect(page.locator('.settings-content')).toHaveAttribute(
      'data-content-phase',
      'idle',
    );
    await expectColumns(layer, true);
  }
  await expectModeOrder(
    managementPreviewLayer.locator('[data-mode-switch]'),
    mirrored,
  );
  // Narrow layouts keep the preview above the controls even with mirroring on.
  await page.setViewportSize({ width: 1100, height: 900 });
  expect((await position(managementPreviewLayer)).top).toBeLessThan(
    (await position(controls)).top,
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  await navigation
    .getByRole('button', { name: '主题与布局', exact: true })
    .click();
  await expect(page.locator('.settings-content')).toHaveAttribute(
    'data-content-phase',
    'idle',
  );
  await returnHome(page);
  const home = await position(shell);
  expect((home.left + home.right) / 2).toBe(584);
  await footer.getByRole('button', { name: '设置', exact: true }).click();
  await expect(shell).toHaveAttribute('data-playing', 'true');
  const locked = shell.locator('.primary-settings');
  await expect(locked).toHaveCSS('width', '1160px');
  await waitForSettings(page, true);
  expect(await position(shell)).toEqual(await position(settingsAnchor));
  await footer.getByRole('button', { name: 'Pel', exact: true }).click();
  await expect(shell).toHaveAttribute('data-playing', 'true');
  await waitForSettings(page, true);
  await expect(shell).toHaveAttribute('data-ai-settled', '');
  expect(await position(shell)).toEqual(await position(aiAnchor));
  expect((await position(shell)).right).toBeLessThan(
    (await position(sidebar)).left,
  );
  await enterSettings(page);
  expect(await position(shell)).toEqual(await position(settingsAnchor));
  await returnHome(page);
  expect(await position(shell)).toEqual(home);
  await page.reload();
  await expect(root).toHaveAttribute('data-mirror-right', 'true');
  expect(await position(shell)).toEqual(home);
  await expectModeOrder(footer, mirrored);
});

test('a synced side change retargets a running settings morph and repositions settled Pel immediately', async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const peer = await context.newPage();
  await peer.goto('/');
  const update = (patch: {
    navigationSide?: 'left' | 'right';
    aiSize?: 'max';
  }) =>
    peer.evaluate(
      ({ key, patch }) => {
        const current = JSON.parse(localStorage.getItem(key)!);
        localStorage.setItem(
          key,
          JSON.stringify({
            ...current,
            layout: { ...current.layout, ...patch },
          }),
        );
      },
      { key: PREFERENCES_KEY, patch },
    );
  const shell = primaryIsland(page);
  const root = page.locator('html');
  const footer = page.locator(
    '.resource-layout > [data-slot=sidebar] [data-mode-switch]',
  );

  await update({ aiSize: 'max' });
  await expect(root).toHaveAttribute('data-layout-motion', '');
  await footer.getByRole('button', { name: '设置', exact: true }).click();
  await expect(shell).toHaveAttribute('data-playing', 'true');
  await update({ navigationSide: 'right' });
  await expect(root).toHaveAttribute('data-navigation-side', 'right');
  await expect(shell).toHaveAttribute('data-morphing', 'true');
  await waitForSettings(page, true);
  expect(await position(shell)).toMatchObject({ left: 8, right: 1168 });
  expect(
    await shell.evaluate((node) =>
      node.style.getPropertyValue('--settings-viewport-width'),
    ),
  ).toBe('');

  await footer.getByRole('button', { name: 'Pel', exact: true }).click();
  await expect(shell).toHaveAttribute('data-ai-settled', '');
  await waitForSettings(page, true);
  expect(await position(shell)).toMatchObject({ left: 8, right: 1168 });
  // Compare first layout after the root mutation, before a CSS transition could
  // hide a mismatch between the fixed shell and its destination probe.
  await shell.evaluate((node) => {
    const observer = new MutationObserver(() => {
      const ai = document
        .querySelector('.ai-destination')!
        .getBoundingClientRect();
      const { left, right } = node.getBoundingClientRect();
      node.setAttribute(
        'data-test-ai-inset-error',
        String(Math.abs(ai.left - left) + Math.abs(ai.right - right)),
      );
      observer.disconnect();
    });
    observer.observe(document.documentElement, {
      attributeFilter: ['data-navigation-side'],
    });
  });
  await update({ navigationSide: 'left' });
  await expect(shell).toHaveAttribute('data-test-ai-inset-error', '0');
  expect(await position(shell)).toMatchObject({ left: 272, right: 1432 });
});

test('mobile right layout opens the navigation drawer from the right and restores focus', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript((key) => {
    localStorage.setItem(
      key,
      JSON.stringify({
        schemaVersion: 2,
        layout: {
          navigationSide: 'right',
          mirrorRightLayout: true,
          aiSize: 'max',
        },
      }),
    );
  }, PREFERENCES_KEY);
  await page.goto('/');
  const shell = primaryIsland(page);
  const trigger = page.getByRole('button', { name: '打开资源导航' });
  expect((await position(trigger)).right).toBe(374);
  const open = async (button: Locator) => {
    await button.click();
    const drawer = page.getByRole('dialog', { name: 'Oripel', exact: true });
    await expect.poll(async () => (await position(drawer)).right).toBe(390);
    return drawer;
  };
  const drawer = await open(trigger);
  await expectModeOrder(drawer.locator('[data-mode-switch]'), [
    'home',
    'ai',
    'settings',
  ]);
  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();
  await expect(trigger).toBeFocused();
  await open(trigger);
  await enterSettings(page);
  expect(await position(shell)).toMatchObject({ left: 8, right: 382 });
  await open(page.getByRole('button', { name: '打开设置导航' }));
  await drawer
    .locator('[data-mode-switch]')
    .getByRole('button', { name: 'Pel', exact: true })
    .click();
  await expect(shell).toHaveAttribute('data-ai-settled', '');
  expect(await position(shell)).toMatchObject({ left: 8, right: 382 });
});
