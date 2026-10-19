import { expect, type Page } from '@playwright/test';

export const primaryIsland = (page: Page) => page.getByTestId('primary-island');

export async function waitForSettings(page: Page, expanded: boolean) {
  await expect(primaryIsland(page)).toHaveAttribute(
    'data-expanded',
    String(expanded),
  );
  await expect(primaryIsland(page)).toHaveAttribute('data-morphing', 'false');
}

export async function enterSettings(page: Page) {
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await waitForSettings(page, true);
}

export async function returnHome(page: Page) {
  // A closing mobile Sheet briefly retains its footer during the exit animation.
  await expect(
    page.getByRole('dialog', { name: 'FFF Start', exact: true }),
  ).toBeHidden();
  await page.getByRole('button', { name: '返回首页', exact: true }).click();
  await waitForSettings(page, false);
  await expect(
    page.getByRole('combobox', { name: '搜索或输入网址' }),
  ).toBeFocused();
}

export async function openWallpaperSettings(page: Page) {
  await enterSettings(page);
  await page.getByRole('tab', { name: '壁纸', exact: true }).click();
  await expect(
    page.getByRole('tabpanel', { name: '壁纸', exact: true }),
  ).toHaveCSS('opacity', '1');
}

export async function selectBackgroundMode(page: Page, mode: '壁纸' | '纯色') {
  await page
    .getByRole('radiogroup', { name: '背景模式', exact: true })
    .getByRole('radio', { name: mode, exact: true })
    .click();
}

export async function selectBackgroundPreset(page: Page, name: string) {
  await selectBackgroundMode(page, name === '雾隐山湖' ? '壁纸' : '纯色');
  await page
    .getByRole('radio', { name: `使用${name}背景`, exact: true })
    .click();
}
