import { expect, test, type Page } from './app-test';
import {
  PREFERENCES_KEY,
  DEFAULT_PREFERENCES,
} from '../packages/core/src/preferences';
import { enterSettings } from './settings-helpers';

const pages = [
  ['appearance', '主题与布局'],
  ['identity', '名称与图标'],
  ['greeting', '欢迎语'],
  ['general', '通用'],
  ['search', '搜索设置'],
  ['ai', 'Pel'],
  ['sites', '网站与分类'],
  ['bookmarks', '书签'],
  ['data', '数据与备份'],
] as const;

async function selectPage(page: Page, name: string) {
  const nav = page.getByRole('navigation', { name: '设置导航', exact: true });
  if (!(await nav.isVisible()))
    await page
      .getByRole('button', { name: '打开设置导航', exact: true })
      .click();
  const button = nav.getByRole('button', { name, exact: true });
  await button.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.settings-content')).toHaveAttribute(
    'data-content-phase',
    'idle',
  );
  await expect(
    page.getByRole('dialog', { name: 'Oripel', exact: true }),
  ).toBeHidden();
}

for (const width of [1440, 390]) {
  test(`organized settings navigation, focus and related controls at ${width}px`, async ({
    page,
  }, info) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width, height: 900 });
    if (width === 390) await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const themeMode of ['dark', 'light']) {
      await page.goto('/');
      await page.evaluate(
        ({ key, defaults, themeMode }) =>
          localStorage.setItem(
            key,
            JSON.stringify({
              ...defaults,
              schemaVersion: 2,
              themeMode,
              onlineSuggestions: false,
              greetingSettings: {
                ...defaults.greetingSettings,
                timeOfDayEnabled: false,
              },
            }),
          ),
        { key: PREFERENCES_KEY, defaults: DEFAULT_PREFERENCES, themeMode },
      );
      await page.reload();
      if (width === 390)
        await page
          .getByRole('button', { name: '打开资源导航', exact: true })
          .click();
      await enterSettings(page);
      const home = await page.getByTestId('home-preview').elementHandle();
      if (width === 390) {
        await expect(
          page.getByRole('dialog', { name: 'Oripel', exact: true }),
        ).toBeHidden();
        await page
          .getByRole('button', { name: '打开设置导航', exact: true })
          .click();
      }
      const nav = page.getByRole('navigation', {
        name: '设置导航',
        exact: true,
      });
      await expect(nav.locator('[data-slot=sidebar-group-label]')).toHaveText([
        '个性化',
        '使用偏好',
        '内容管理',
      ]);
      await expect(nav.getByRole('button')).toHaveText([
        '主题与布局',
        '名称与图标',
        '欢迎语',
        '通用',
        '搜索',
        'Pel',
        '网站与分类',
        '书签',
        '数据与备份',
      ]);
      await page.screenshot({
        path: `.output/settings-organization/${info.project.name}-${width}-${themeMode}-navigation.png`,
      });
      for (const [id, name] of [...pages.slice(1), pages[0]]) {
        await selectPage(page, name);
        await expect(page.locator(`#settings-title-${id}`)).toBeFocused();
        await expect(
          page.locator('.settings-page[data-active=true]'),
        ).toHaveAttribute('data-settings-page', id);
        expect(await home!.evaluate((node) => node.isConnected)).toBe(true);
        if (['search', 'ai', 'general', 'data'].includes(id)) {
          await expect(
            page.locator('.settings-personalization-preview'),
          ).toHaveAttribute('inert', '');
          await expect(
            page.locator('.settings-management-preview'),
          ).toHaveAttribute('inert', '');
        }
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        ).toBe(true);
      }
      await selectPage(page, '欢迎语');
      await expect(
        page.getByLabel('昵称（可选）', { exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole('switch', { name: '时段问候', exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole('switch', { name: '节日问候', exact: true }),
      ).toBeVisible();
      await page.screenshot({
        path: `.output/settings-organization/${info.project.name}-${width}-${themeMode}-daily.png`,
      });
      await page
        .getByRole('radio', { name: '固定自定义', exact: true })
        .check();
      await expect(
        page.getByLabel('自定义文案', { exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole('switch', { name: '时段问候', exact: true }),
      ).toHaveCount(0);
      await expect(
        page.getByRole('combobox', { name: '生日月份', exact: true }),
      ).toHaveCount(0);
      await expect(
        page.getByLabel('昵称（可选）', { exact: true }),
      ).toBeHidden();
      await page.getByLabel('自定义文案', { exact: true }).focus();
      await page.keyboard.press('Tab');
      // All daily fields are hidden and inert; focus exits the field group.
      expect(
        await page.evaluate(
          () => !!document.activeElement?.closest('[hidden], [inert]'),
        ),
      ).toBe(false);
      await page.screenshot({
        path: `.output/settings-organization/${info.project.name}-${width}-${themeMode}-custom.png`,
      });
    }
  });
}
