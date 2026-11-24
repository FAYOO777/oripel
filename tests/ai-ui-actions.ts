import { expect, type Page } from '@playwright/test';

/** Follow the actual menu used by the shipping UI, never hidden test controls. */
export async function aiMenuAction(page: Page, label: string) {
  await page
    .getByRole('button', { name: '更多 Pel 选项', exact: true })
    .click();
  await page.getByRole('menuitem', { name: label, exact: true }).click();
}

export async function returnToSearch(page: Page) {
  if (await page.evaluate(() => matchMedia('(width < 768px)').matches)) {
    await aiMenuAction(page, '返回搜索');
  } else {
    await page.getByRole('button', { name: '搜索', exact: true }).click();
  }
}
export async function aiLegacy(page: Page) {
  await page
    .getByRole('button', { name: '更多 Pel 选项', exact: true })
    .click();
  const item = page.getByRole('menuitem', {
    name: '切换到单次操作',
    exact: true,
  });
  if ((await item.count()) && (await item.isEnabled())) await item.click();
  else await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toBeHidden();
}

export async function openAiSettings(page: Page) {
  const shortcut = page.getByRole('button', {
    name: '前往 Pel 设置',
    exact: true,
  });
  if (await shortcut.isVisible()) {
    await shortcut.click();
  } else {
    const settings = page.getByRole('button', { name: '设置', exact: true });
    if (!(await settings.isVisible()))
      await page
        .getByRole('button', { name: '打开资源导航', exact: true })
        .click();
    await settings.click();
    await expect(page.getByTestId('primary-island')).toHaveAttribute(
      'data-morphing',
      'false',
    );
    await expect(
      page.getByRole('dialog', { name: 'FFF Start', exact: true }),
    ).toBeHidden();
    if (
      !(await page
        .getByRole('heading', { name: 'Pel', exact: true, level: 1 })
        .isVisible())
    ) {
      const nav = page.getByRole('navigation', {
        name: '设置导航',
        exact: true,
      });
      if (!(await nav.isVisible()))
        await page
          .getByRole('button', { name: '打开设置导航', exact: true })
          .click();
      await nav.getByRole('button', { name: 'Pel', exact: true }).click();
    }
  }
  await expect(page.getByTestId('primary-island')).toHaveAttribute(
    'data-mode',
    'settings',
  );
  await expect(
    page.getByRole('heading', { name: 'Pel', exact: true, level: 1 }),
  ).toBeFocused();
  return page.getByRole('region', { name: 'Pel 设置内容', exact: true });
}

export async function openAiFromSettings(page: Page) {
  await expect(
    page.getByRole('dialog', { name: 'FFF Start', exact: true }),
  ).toBeHidden();
  const assistant = page
    .locator('[data-mode-switch]')
    .getByRole('button', { name: 'Pel', exact: true });
  if (!(await assistant.isVisible()))
    await page
      .getByRole('button', { name: '打开设置导航', exact: true })
      .click();
  await assistant.click();
  await expect(page.getByTestId('primary-island')).toHaveAttribute(
    'data-mode',
    'ai',
  );
  await expect(page.getByTestId('primary-island')).toHaveAttribute(
    'data-morphing',
    'false',
  );
  await expect(
    page.getByRole('dialog', { name: 'FFF Start', exact: true }),
  ).toBeHidden();
}

export async function deleteAiKey(page: Page) {
  await page.getByRole('button', { name: '更多连接选项', exact: true }).click();
  await page.getByRole('menuitem', { name: '删除 Key', exact: true }).click();
}
