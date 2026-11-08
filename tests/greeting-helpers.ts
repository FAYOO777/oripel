import { expect, type Page } from '@playwright/test';
import { enterSettings } from './settings-helpers';

declare global {
  interface Window {
    __fff_greeting_now?: Date;
  }
}

export async function setFixedGreeting(
  page: Page,
  text: string = '欢迎回来。',
) {
  await page.addInitScript((greetingText) => {
    const key = 'fff-start:preferences:v2';
    const raw = localStorage.getItem(key);
    const prefs = raw ? JSON.parse(raw) : { schemaVersion: 2 };
    prefs.greetingSettings = {
      ...(prefs.greetingSettings ?? {}),
      enabled: true,
      mode: 'custom',
      customText: greetingText,
    };
    localStorage.setItem(key, JSON.stringify(prefs));
  }, text);
}

export async function setTestDate(page: Page, isoDate: string) {
  await page.addInitScript((date) => {
    window.__fff_greeting_now = new Date(date);
  }, isoDate);
}

export const greetingControls = (page: Page) =>
  page
    .getByRole('region', { name: '欢迎语设置内容', exact: true })
    .getByRole('region', { name: '欢迎语', exact: true });

export async function openGreetingSettings(page: Page) {
  if (
    !(await page.getByRole('button', { name: '设置', exact: true }).isVisible())
  )
    await page
      .getByRole('button', { name: '打开资源导航', exact: true })
      .click();
  await enterSettings(page);
  await expect(
    page.getByRole('dialog', { name: 'FFF Start', exact: true }),
  ).toBeHidden();
  if (
    (await page
      .locator('#settings-page-greeting')
      .getAttribute('data-active')) !== 'true'
  ) {
    const nav = page.getByRole('navigation', { name: '设置导航', exact: true });
    if (!(await nav.isVisible()))
      await page
        .getByRole('button', { name: '打开设置导航', exact: true })
        .click();
    await nav.getByRole('button', { name: '欢迎语', exact: true }).click();
  }
  await expect(page.locator('.settings-content')).toHaveAttribute(
    'data-content-phase',
    'idle',
  );
  await expect(page.locator('#settings-title-greeting')).toBeFocused();
  await expect(
    page.getByRole('dialog', { name: 'FFF Start', exact: true }),
  ).toBeHidden();
  await expect(greetingControls(page)).toBeVisible();
}
