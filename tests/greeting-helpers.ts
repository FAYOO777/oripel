import type { Page } from '@playwright/test';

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
