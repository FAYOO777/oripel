import { expect, type Page } from '@playwright/test';

/** Follow the actual menu used by the shipping UI, never hidden test controls. */
export async function aiMenuAction(page: Page, label: string) {
  await page.getByRole('button', { name: '更多 AI 选项', exact: true }).click();
  await page.getByRole('menuitem', { name: label, exact: true }).click();
}
export async function aiLegacy(page: Page) {
  await page.getByRole('button', { name: '更多 AI 选项', exact: true }).click();
  const item = page.getByRole('menuitem', {
    name: '切换到单次操作',
    exact: true,
  });
  if ((await item.count()) && (await item.isEnabled())) await item.click();
  else await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toBeHidden();
}
