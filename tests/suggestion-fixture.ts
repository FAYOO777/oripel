import { useBookmarkFixture } from './navigation-fixture';
import type { Page } from '@playwright/test';

// Deterministic test transport only; production never synthesizes suggestions.
export async function mockSuggestions(page: Page) {
  await useBookmarkFixture(page);
  await page.route('**/__fff/suggestions/**', (route) => {
    const query = new URL(route.request().url()).searchParams.get('q') ?? '';
    return route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify([query, [query, `${query} 官网`, `${query} 教程`]]),
    });
  });
}
