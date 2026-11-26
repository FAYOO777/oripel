import { expect, test, type Page } from '@playwright/test';
import {
  DEFAULT_PREFERENCES,
  PREFERENCES_KEY,
} from '../packages/core/src/preferences';
import { overflowNavigation, useNavigationFixture } from './navigation-fixture';
import { enterSettings, returnHome } from './settings-helpers';
import { observeContentMotion } from './content-motion-helpers';

declare global {
  interface Window {
    splitPreferenceReads?: number;
    splitStorageSubscriptions?: number;
  }
}
const root = (page: Page) => page.locator('.settings-content');
async function trigger(page: Page, name: string) {
  // A closing Radix Sheet briefly remains visible before Presence unmounts it.
  await expect(
    page.getByRole('dialog', { name: 'Oripel', exact: true }),
  ).toBeHidden();
  const nav = page.getByRole('navigation', { name: '设置导航', exact: true });
  if (!(await nav.isVisible()))
    await page
      .getByRole('button', { name: '打开设置导航', exact: true })
      .click();
  return nav.getByRole('button', { name, exact: true });
}
async function select(page: Page, name: string, id: string) {
  await (await trigger(page, name)).click();
  await expect(root(page)).toHaveAttribute('data-content-phase', 'idle');
  await expect(page.locator(`#settings-title-${id}`)).toBeFocused();
  await expect(
    page.getByRole('dialog', { name: 'Oripel', exact: true }),
  ).toBeHidden();
}
async function fixture(page: Page, reduce: boolean) {
  await page.emulateMedia({
    reducedMotion: reduce ? 'reduce' : 'no-preference',
  });
  await useNavigationFixture(page, overflowNavigation);
  await page.addInitScript(
    ({ key, value }) => {
      if (!localStorage.getItem(key))
        localStorage.setItem(key, JSON.stringify(value));
    },
    {
      key: PREFERENCES_KEY,
      value: {
        ...DEFAULT_PREFERENCES,
        onlineSuggestions: false,
        navigation: {
          ...DEFAULT_PREFERENCES.navigation,
          openFolderIds: ['workspace'],
          catalog: {
            categories: overflowNavigation.categories,
            sites: overflowNavigation.sites,
          },
        },
        greetingSettings: {
          ...DEFAULT_PREFERENCES.greetingSettings,
          enabled: true,
          mode: 'custom',
          customText: '拆分设置 中文 2026',
          timeOfDayEnabled: false,
        },
        futureSplitCheck: { preserve: true },
      },
    },
  );
  await page.goto('/');
  await expect(
    page.locator('[data-search-background] > [data-home-greeting]'),
  ).toHaveText('拆分设置 中文 2026');
  await expect(
    page.getByText('偏好数据无法识别', { exact: false }),
  ).toHaveCount(0);
  if (
    !(await page.getByRole('button', { name: '设置', exact: true }).isVisible())
  )
    await page
      .getByRole('button', { name: '打开资源导航', exact: true })
      .click();
  await enterSettings(page);
  await expect(page.getByTestId('home-preview')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

for (const [width, reduce] of [
  [1440, false],
  [1440, true],
  [1200, true],
  [390, true],
] as const) {
  test(`personalization split keeps one preview and independent panels at ${width}, reduce=${reduce}`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 960 });
    await fixture(page, reduce);
    const preview = page.getByTestId('home-preview');
    const original = await preview.elementHandle();
    const background = await preview
      .locator('.home-preview-canvas')
      .elementHandle();
    const frame = await preview.boundingBox();
    const resources: string[] = [];
    page.on('request', (r) => {
      if (r.resourceType() === 'image') resources.push(r.url());
    });
    await preview.locator('[data-preview-sites]').evaluate((el) => {
      el.scrollTop = 80;
    });
    const scroll = await preview
      .locator('[data-preview-sites]')
      .evaluate((el) => el.scrollTop);
    expect(scroll).toBeGreaterThan(0);
    await page.evaluate((key) => {
      const read = Storage.prototype.getItem;
      window.splitPreferenceReads = 0;
      window.splitStorageSubscriptions = 0;
      const subscribe = window.addEventListener.bind(window);
      window.addEventListener = (
        ...args: Parameters<typeof window.addEventListener>
      ) => {
        if (args[0] === 'storage') window.splitStorageSubscriptions!++;
        subscribe(...args);
      };
      Storage.prototype.getItem = function (k) {
        if (this === localStorage && k === key) window.splitPreferenceReads!++;
        return read.call(this, k);
      };
    }, PREFERENCES_KEY);
    const category = await preview
      .locator('[data-slot=tabs-trigger][data-state=active]')
      .textContent();
    const stable = async () => {
      await expect(
        preview.locator('[data-slot=tabs-trigger][data-state=active]'),
      ).toHaveText(category!);
      await expect(
        preview.locator('[data-bookmark-content=workspace]'),
      ).toHaveAttribute('data-open', 'true');
      expect(await preview.evaluate((el, old) => el === old, original)).toBe(
        true,
      );
      expect(
        await preview
          .locator('.home-preview-canvas')
          .evaluate((el, old) => el === old, background),
      ).toBe(true);
      expect(await preview.boundingBox()).toEqual(frame);
      expect(
        await preview
          .locator('[data-preview-sites]')
          .evaluate((el) => el.scrollTop),
      ).toBe(scroll);
    };
    await expect(
      page.getByRole('region', { name: '主题设置内容', exact: true }),
    ).toBeVisible();
    await page.getByRole('tab', { name: '布局', exact: true }).click();
    await expect(
      page.getByRole('region', { name: '布局设置内容', exact: true }),
    ).toBeVisible();
    await stable();
    await page.getByRole('tab', { name: '主题', exact: true }).click();
    await expect(
      page.getByRole('region', { name: '主题设置内容', exact: true }),
    ).toBeVisible();
    await stable();
    await expect(
      page.getByRole('switch', { name: '显示欢迎语', exact: true }),
    ).toBeHidden();
    if (!reduce) {
      const probe = await observeContentMotion(root(page), '.settings-page');
      await (await trigger(page, '欢迎语')).click();
      const exiting = await probe.sample(0, 0.5);
      expect(exiting.owner).toBe('appearance');
      expect(
        exiting.panels.find((p) => p.id === 'appearance')!.opacity,
      ).toBeCloseTo(0.5, 1);
      await stable();
      await probe.finish(0);
      const entering = await probe.sample(1, 0.5);
      expect(entering.owner).toBe('greeting');
      expect(
        entering.panels.find((p) => p.id === 'greeting')!.opacity,
      ).toBeCloseTo(0.5, 1);
      await stable();
      await probe.finish(1);
      await probe.stop();
      await info.attach('handoff-midpoints', {
        body: JSON.stringify({ exiting, entering }),
        contentType: 'application/json',
      });
      await expect(page.locator('#settings-title-greeting')).toBeFocused();
    } else await select(page, '欢迎语', 'greeting');
    await stable();
    const navButton = await trigger(page, '欢迎语');
    await expect(navButton).toHaveAttribute('aria-current', 'page');
    await expect(navButton).toHaveAttribute(
      'aria-controls',
      'settings-page-greeting',
    );
    // Close a mobile Sheet opened only for checking its navigation semantics.
    if (width === 390) await page.keyboard.press('Escape');
    await expect(
      page.getByRole('region', { name: '欢迎语设置内容', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('switch', { name: '显示欢迎语', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('radio', { name: '固定自定义', exact: true }),
    ).toBeChecked();
    await expect(
      page.getByRole('switch', { name: '显示日期', exact: true }),
    ).toHaveCount(0);
    await expect(page.locator('#settings-page-appearance')).toHaveAttribute(
      'inert',
      '',
    );
    expect(await page.evaluate(() => window.splitStorageSubscriptions)).toBe(0);
    await page.getByRole('radio', { name: '每日文案', exact: true }).click();
    const subsAfterDaily = await page.evaluate(
      () => window.splitStorageSubscriptions,
    );
    for (const name of ['时段问候', '节日问候'])
      await expect(
        page.getByRole('switch', { name, exact: true }),
      ).toBeVisible();
    await expect(
      page.getByLabel('昵称（可选）', { exact: true }),
    ).toBeVisible();
    await page.screenshot({ path: info.outputPath('greeting-page.png') });
    const month = page.getByRole('combobox', { name: '生日月份', exact: true });
    await month.click();
    await page.getByRole('option', { name: '2 月', exact: true }).click();
    await expect(page.getByRole('listbox')).toBeHidden();
    await select(page, '主题与布局', 'appearance');
    await stable();
    await page.screenshot({ path: info.outputPath('appearance-page.png') });
    await expect(page.locator('#settings-page-greeting')).toHaveAttribute(
      'inert',
      '',
    );
    // Interrupted selection settles at the latest destination with the same preview.
    await (await trigger(page, '欢迎语')).click();
    await (await trigger(page, '主题与布局')).click();
    await select(page, '欢迎语', 'greeting');
    await stable();
    await expect(month).toHaveText('2 月');
    await expect(
      page.getByRole('combobox', { name: '生日日期', exact: true }),
    ).toHaveText('日期');
    expect(resources).toEqual([]);
    expect(await page.evaluate(() => window.splitStorageSubscriptions)).toBe(
      subsAfterDaily,
    );
    await info.attach('existing-store-snapshot-reads', {
      body: JSON.stringify(
        await page.evaluate(() => ({
          reads: window.splitPreferenceReads,
          newSubscriptions: window.splitStorageSubscriptions,
        })),
      ),
      contentType: 'application/json',
    });
    const viewport = page.getByRole('region', {
      name: '欢迎语设置内容',
      exact: true,
    });
    await page
      .getByRole('combobox', { name: '生日日期', exact: true })
      .scrollIntoViewIfNeeded();
    await expect(preview).toBeInViewport();
    expect(
      await viewport.evaluate((el) => el.scrollHeight > el.clientHeight),
    ).toBe(width < 1280);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
    ).toBe(false);
  });
}

test('greeting edits persist through preview, home, reload and another tab', async ({
  page,
  context,
}) => {
  await fixture(page, true);
  await select(page, '欢迎语', 'greeting');
  const text = page.getByLabel('自定义文案', { exact: true });
  await text.fill('新入口保持同步。');
  await expect(
    page.locator('.home-preview-canvas [data-home-greeting]'),
  ).toHaveText('新入口保持同步。');
  await returnHome(page);
  await expect(
    page.locator('[data-search-background] > [data-home-greeting]'),
  ).toHaveText('新入口保持同步。');
  await page.reload();
  await expect(
    page.locator('[data-search-background] > [data-home-greeting]'),
  ).toHaveText('新入口保持同步。');
  const other = await context.newPage();
  await other.goto('/');
  await expect(
    other.locator('[data-search-background] > [data-home-greeting]'),
  ).toHaveText('新入口保持同步。');
  await enterSettings(page);
  await select(page, '欢迎语', 'greeting');
  await page.getByLabel('自定义文案', { exact: true }).fill('跨标签保留同步。');
  await expect(
    other.locator('[data-search-background] > [data-home-greeting]'),
  ).toHaveText('跨标签保留同步。');
  expect(
    await page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key)!).futureSplitCheck,
      PREFERENCES_KEY,
    ),
  ).toEqual({ preserve: true });
});
