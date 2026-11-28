import { selectBackgroundPreset } from './settings-helpers';
import { expect, test, type Page } from '@playwright/test';
import { enterSettings } from './settings-helpers';
import {
  expectContentHandoff,
  observeContentMotion,
  recordContentHandoff,
} from './content-motion-helpers';
import { compactNavigation, useNavigationFixture } from './navigation-fixture';
import { mockSuggestions } from './suggestion-fixture';

test.beforeEach(async ({ page }) => {
  await useNavigationFixture(page, compactNavigation);
  await mockSuggestions(page);
  await page.goto('/');
  await enterSettings(page);
});

// Appearance is one scrolling page now. Exercise the same handoff contract on
// four representative primary pages; website/category secondary tabs are covered below.
const transitionPages = {
  appearance: '主题与布局',
  greeting: '欢迎语',
  sites: '网站与分类',
  general: '数据与备份',
};
const settingsPages = {
  appearance: '主题与布局',
  greeting: '欢迎语',
  sites: '网站与分类',
  bookmarks: '书签',
  general: '数据与备份',
};
async function primaryTrigger(page: Page, label: string) {
  const navigation = page.getByRole('navigation', {
    name: '设置导航',
    exact: true,
  });
  if (!(await navigation.isVisible()))
    await page
      .getByRole('button', { name: '打开设置导航', exact: true })
      .click();
  return navigation.getByRole('button', { name: label, exact: true });
}
const pageRoot = (page: Page) => page.locator('.settings-content');

for (const [from, to] of [
  ['appearance', 'sites'],
  ['sites', 'greeting'],
  ['greeting', 'bookmarks'],
  ['general', 'appearance'],
  ['appearance', 'greeting'],
] as const) {
  test(`shared preview opacity follows ${from} → ${to} without remounting`, async ({
    page,
  }, info) => {
    await (await primaryTrigger(page, settingsPages[from])).click();
    await settle(page, from);
    const original = await page.getByTestId('home-preview').elementHandle();
    const trigger = await primaryTrigger(page, settingsPages[to]);
    const frames = await recordContentHandoff(
      pageRoot(page),
      '.settings-page',
      () => trigger.click(),
      '.settings-personalization-preview',
    );
    const bothPersonal =
      ['appearance', 'greeting'].includes(from) &&
      ['appearance', 'greeting'].includes(to);
    const visible = frames.filter((frame) => frame.companionVisible);
    expect(visible.length).toBeGreaterThan(2);
    for (const frame of visible) {
      expect(frame.companionOpacity).not.toBeNull();
      if (bothPersonal) expect(frame.companionOpacity).toBe(1);
      else
        expect(Math.abs(frame.companionOpacity! - frame.opacity)).toBeLessThan(
          0.03,
        );
    }
    if (!bothPersonal)
      expect(
        visible.some(
          (frame) =>
            frame.companionOpacity! > 0.05 && frame.companionOpacity! < 0.95,
        ),
      ).toBe(true);
    expect(
      await page
        .getByTestId('home-preview')
        .evaluate((node, old) => node === old, original),
    ).toBe(true);
    expect(
      await page
        .locator('.settings-personalization-preview')
        .evaluate((node) => node.getAnimations().length),
    ).toBe(0);
    await info.attach('preview and panel natural frames', {
      body: JSON.stringify(frames),
      contentType: 'application/json',
    });
  });
}

test('shared preview follows a rapid reversal and reduced motion without a second clock', async ({
  page,
}) => {
  const preview = page.locator('.settings-personalization-preview');
  const original = await page.getByTestId('home-preview').elementHandle();
  await (await primaryTrigger(page, '网站与分类')).click();
  await expect
    .poll(() =>
      preview.evaluate((node) => Number(getComputedStyle(node).opacity)),
    )
    .toBeLessThan(0.95);
  await (await primaryTrigger(page, '欢迎语')).click();
  await settle(page, 'greeting');
  await expect(preview).toHaveCSS('opacity', '1');
  await (await primaryTrigger(page, '数据与备份')).click();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await settle(page, 'general');
  await expect(preview).toBeHidden();
  await (await primaryTrigger(page, '主题与布局')).click();
  await settle(page, 'appearance');
  await expect(preview).toHaveCSS('opacity', '1');
  expect(await preview.evaluate((node) => node.getAnimations().length)).toBe(0);
  expect(
    await page
      .getByTestId('home-preview')
      .evaluate((node, old) => node === old, original),
  ).toBe(true);
});

async function settle(page: Page, id: string) {
  const root = pageRoot(page);
  await expect(root).toHaveAttribute('data-content-phase', 'idle');
  await expect(root.locator(':scope > [data-active=true]')).toHaveAttribute(
    'data-content-id',
    id,
  );
}

for (const [from, fromLabel] of Object.entries(transitionPages)) {
  for (const [to, toLabel] of Object.entries(transitionPages)) {
    if (from === to) continue;
    test(`retained preview ${from} → ${to} fades the actual outgoing and incoming panels`, async ({
      page,
    }, info) => {
      await (await primaryTrigger(page, fromLabel)).click();
      await settle(page, from);
      const preview = page.getByTestId('home-preview');
      const original = await preview.elementHandle();
      const shell = await page.getByTestId('primary-island').boundingBox();
      const samples = await expectContentHandoff({
        root: pageRoot(page),
        panels: '.settings-page',
        trigger: await primaryTrigger(page, toLabel),
        from,
        to,
      });
      await info.attach('exit and entry midpoint samples', {
        body: JSON.stringify(samples),
        contentType: 'application/json',
      });
      expect(
        await preview.evaluate((node, original) => node === original, original),
      ).toBe(true);
      expect(await page.getByTestId('primary-island').boundingBox()).toEqual(
        shell,
      );
      await expect(await primaryTrigger(page, toLabel)).toHaveAttribute(
        'aria-current',
        'page',
      );
    });
  }
}

for (const [from, fromLabel] of Object.entries(settingsPages)) {
  for (const [to, toLabel] of Object.entries(settingsPages)) {
    if (from === to) continue;
    test(`settings ${from} → ${to} follows the same content handoff contract`, async ({
      page,
    }) => {
      const navigation = page.getByRole('navigation', { name: '设置导航' });
      await navigation
        .getByRole('button', { name: fromLabel, exact: true })
        .click();
      await settle(page, from);
      await expectContentHandoff({
        root: pageRoot(page),
        panels: '.settings-page',
        trigger: navigation.getByRole('button', { name: toLabel, exact: true }),
        from,
        to,
      });
      await expect(page.locator(`#settings-title-${to}`)).toBeFocused();
    });
  }
}

for (const reverse of [false, true]) {
  test(`management secondary tabs ${reverse ? 'websites → categories' : 'categories → websites'} reuse the handoff`, async ({
    page,
  }) => {
    await page.getByRole('button', { name: '网站与分类', exact: true }).click();
    await settle(page, 'sites');
    if (reverse) {
      await page.getByRole('tab', { name: '网站管理', exact: true }).click();
      await expect(
        page.locator(
          '[data-settings-page=sites] .settings-subpanel[data-active=true]',
        ),
      ).toHaveAttribute('data-content-id', 'websites');
      await expect(
        page.locator('[data-settings-page=sites] .settings-panels-body'),
      ).toHaveAttribute('data-content-phase', 'idle');
    }
    await expectContentHandoff({
      root: page.locator('[data-settings-page=sites] .settings-panels-body'),
      panels: '.settings-subpanel',
      trigger: page.getByRole('tab', {
        name: reverse ? '分类管理' : '网站管理',
        exact: true,
      }),
      from: reverse ? 'websites' : 'categories',
      to: reverse ? 'categories' : 'websites',
    });
  });
}

for (const phase of ['exiting', 'entering'] as const) {
  for (const reverse of [false, true]) {
    test(`${phase} interrupted by ${reverse ? 'reversal' : 'a third tab'} keeps the rendered opacity and latest target`, async ({
      page,
    }) => {
      const root = pageRoot(page);
      const probe = await observeContentMotion(root, '.settings-page');
      try {
        await (await primaryTrigger(page, '网站与分类')).click();
        let index = 0;
        await probe.sample(index, 0.5);
        if (phase === 'entering') {
          await probe.finish(index++);
          await probe.sample(index, 0.5);
        }
        const to = reverse ? 'appearance' : 'general';
        await (await primaryTrigger(page, transitionPages[to])).click();
        const start = await probe.sample(++index, 0);
        const active = start.panels.find((panel) => panel.active)!;
        expect(start.owner).toBe(phase === 'entering' ? 'sites' : 'appearance');
        expect(active.opacity).toBeCloseTo(0.5, 2);
        expect(start.phase).toBe(
          phase === 'exiting' && reverse ? 'entering' : 'exiting',
        );
        await probe.finish(index++);
        if (!(phase === 'exiting' && reverse)) {
          const entry = await probe.sample(index, 0.5);
          expect(entry.owner).toBe(to);
          expect(
            entry.panels.find((panel) => panel.active)!.opacity,
          ).toBeCloseTo(0.5, 2);
          await probe.finish(index);
        }
        await settle(page, to);
      } finally {
        await probe.stop();
      }
    });
  }
}

test('wallpaper preference updates and resizing do not restart the incoming panel or remount the preview', async ({
  page,
}) => {
  const root = pageRoot(page);
  const preview = await page.getByTestId('home-preview').elementHandle();
  await (await primaryTrigger(page, '网站与分类')).click();
  await settle(page, 'sites');
  const probe = await observeContentMotion(root, '.settings-page');
  try {
    await (await primaryTrigger(page, '主题与布局')).click();
    await probe.sample(0, 0.5);
    await probe.finish(0);
    await probe.sample(1, 0.5);
    await selectBackgroundPreset(page, '云白');
    await page.setViewportSize({ width: 390, height: 844 });
    const during = await probe.sample(1, 0.5);
    expect(during.owner).toBe('appearance');
    expect(during.panels.find((panel) => panel.active)!.opacity).toBeCloseTo(
      0.5,
      2,
    );
    expect(
      await page.evaluate(() => window.contentMotionProbe!.animations.length),
    ).toBe(2);
    await probe.finish(1);
    await settle(page, 'appearance');
    expect(
      await page
        .getByTestId('home-preview')
        .evaluate((node, old) => node === old, preview),
    ).toBe(true);
    await expect(page.locator('[data-preview-background]')).toHaveCSS(
      'background-color',
      'rgb(238, 240, 242)',
    );
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  } finally {
    await probe.stop();
  }
});

test('keyboard activation and clicking the selected tab use the same handoff without extra animations', async ({
  page,
}) => {
  await (await primaryTrigger(page, '网站与分类')).click();
  await settle(page, 'sites');
  const root = page.locator('[data-settings-page=sites] .settings-panels-body');
  const probe = await observeContentMotion(root, '.settings-subpanel');
  try {
    await page.getByRole('tab', { name: '分类管理', exact: true }).focus();
    await page.keyboard.press('ArrowRight');
    const exit = await probe.sample(0, 0.5);
    expect(exit.owner).toBe('categories');
    await probe.finish(0);
    const entry = await probe.sample(1, 0.5);
    expect(entry.owner).toBe('websites');
    expect(entry.panels.find((panel) => panel.active)!.opacity).toBeCloseTo(
      0.5,
      2,
    );
    await probe.finish(1);
    await expect(root).toHaveAttribute('data-content-phase', 'idle');
    await expect(root.locator('[data-active=true]')).toHaveAttribute(
      'data-content-id',
      'websites',
    );
    await page.getByRole('tab', { name: '网站管理', exact: true }).click();
    expect(
      await page.evaluate(() => window.contentMotionProbe!.animations.length),
    ).toBe(2);
  } finally {
    await probe.stop();
  }
});

for (const phase of ['exiting', 'entering'] as const) {
  test(`enabling reduced motion during ${phase} cancels the handoff and reveals the latest target`, async ({
    page,
  }) => {
    const root = pageRoot(page);
    const probe = await observeContentMotion(root, '.settings-page');
    try {
      await (await primaryTrigger(page, '数据与备份')).click();
      await probe.sample(0, 0.5);
      if (phase === 'entering') {
        await probe.finish(0);
        await probe.sample(1, 0.5);
      }
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await settle(page, 'general');
      await expect(root.locator('[data-content-id=general]')).toHaveCSS(
        'opacity',
        '1',
      );
      expect(
        await root
          .locator('.settings-page')
          .evaluateAll(
            (nodes) => nodes.flatMap((node) => node.getAnimations()).length,
          ),
      ).toBe(0);
    } finally {
      await probe.stop();
    }
  });
}

test('reduced motion switches every primary page immediately without an initial content animation', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const root = pageRoot(page);
  for (const [id, label] of Object.entries(transitionPages)) {
    await (await primaryTrigger(page, label)).click();
    await settle(page, id);
    expect(
      await root
        .locator('.settings-page')
        .evaluateAll(
          (nodes) => nodes.flatMap((node) => node.getAnimations()).length,
        ),
    ).toBe(0);
  }
});

for (const viewport of [
  { width: 2560, height: 1440 },
  { width: 1200, height: 800 },
  { width: 390, height: 844 },
]) {
  test(`natural content fades remain continuous across all primary page directions at ${viewport.width}`, async ({
    page,
  }, info) => {
    await page.setViewportSize(viewport);
    const root = pageRoot(page);
    const preview = await page.getByTestId('home-preview').elementHandle();
    const traces = [];
    // Every directed pair, including both directions involving the last tab.
    for (const to of [
      'sites',
      'general',
      'appearance',
      'general',
      'sites',
      'appearance',
    ]) {
      const trigger = await primaryTrigger(
        page,
        transitionPages[to as keyof typeof transitionPages],
      );
      const frames = await recordContentHandoff(root, '.settings-page', () =>
        trigger.click(),
      );
      traces.push({ to, frames });
      for (const phase of ['exiting', 'entering']) {
        expect(
          frames.some(
            (frame) =>
              frame.phase === phase &&
              frame.opacity > 0.05 &&
              frame.opacity < 0.95,
          ),
          `${to} needs a visible intermediate ${phase} frame`,
        ).toBe(true);
      }
      expect(
        frames.every((frame) => frame.visible <= 1 && !frame.overflow),
      ).toBe(true);
      expect(frames.at(-1)!.active).toBe(to);
      expect(frames.at(-1)!.opacity).toBe(1);
    }
    expect(
      await page
        .getByTestId('home-preview')
        .evaluate((node, old) => node === old, preview),
    ).toBe(true);
    await info.attach('natural content handoffs', {
      body: JSON.stringify(traces),
      contentType: 'application/json',
    });
  });
}

test('idle settings bodies are isolated and retain a scrolled birthday draft through a handoff', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 600 });
  await (await primaryTrigger(page, '欢迎语')).click();
  await settle(page, 'greeting');
  const greeting = page.locator('[data-settings-page=greeting]');
  const scroll = greeting.getByRole('region', { name: '欢迎语设置内容' });
  const month = greeting.getByRole('combobox', { name: '生日月份' });
  await month.click();
  await page.getByRole('option', { name: '2 月', exact: true }).click();
  await expect(month).toHaveText('2 月');
  const top = await scroll.evaluate((node) => {
    node.scrollTop = node.scrollHeight;
    return node.scrollTop;
  });
  expect(top).toBeGreaterThan(0);
  const divider = page.locator('.settings-header-divider');
  const dividerY = (await divider.boundingBox())!.y;
  const inactive = pageRoot(page).locator(
    ':scope > .settings-page[data-active=false] > .settings-page-body',
  );
  expect(await inactive.count()).toBeGreaterThan(0);
  expect(
    await inactive.evaluateAll((nodes) =>
      nodes.every(
        (node) => getComputedStyle(node).contentVisibility === 'hidden',
      ),
    ),
  ).toBe(true);

  const isolation = await pageRoot(page).evaluateHandle((root) => {
    const phases: Record<string, boolean> = {};
    const observer = new MutationObserver(() => {
      const phase = root.getAttribute('data-content-phase')!;
      if (phase === 'idle') return;
      phases[phase] = [
        ...root.querySelectorAll(
          ':scope > .settings-page > .settings-page-body',
        ),
      ].every((node) => getComputedStyle(node).contentVisibility === 'visible');
    });
    observer.observe(root, { attributeFilter: ['data-content-phase'] });
    return {
      collect: () => {
        observer.disconnect();
        return phases;
      },
    };
  });
  await (await primaryTrigger(page, '网站与分类')).click();
  await settle(page, 'sites');
  expect(await isolation.evaluate((value) => value.collect())).toEqual({
    exiting: true,
    entering: true,
  });
  expect((await divider.boundingBox())!.y).toBe(dividerY);
  const add = page.getByRole('button', { name: '新增分类', exact: true });
  await add.click();
  await expect(page.getByRole('dialog', { name: '新增分类' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(add).toBeFocused();

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await (await primaryTrigger(page, '欢迎语')).click();
  await settle(page, 'greeting');
  await expect(page.locator('#settings-title-greeting')).toBeFocused();
  expect(await scroll.evaluate((node) => node.scrollTop)).toBe(top);
  await expect(month).toHaveText('2 月');
  await expect(greeting.getByRole('combobox', { name: '生日日期' })).toHaveText(
    '日期',
  );
  expect((await divider.boundingBox())!.y).toBe(dividerY);
});
