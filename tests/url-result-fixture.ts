import { BOOKMARK_FOLDERS } from '../packages/core/src/navigation';
import { useBookmarkFixture } from './navigation-fixture';
import type { Page } from '@playwright/test';

export const PATH_RESULT_URL = 'https://react.dev/learn?source=fff#quick-start';
export const LONG_RESULT_URL = `https://www.tailwindcss.com/docs/${'long-section/'.repeat(24)}guide?lang=zh&view=compact#example`;

// Test/screenshot data only. Existing bookmarks have root URLs; replace two
// responses in this isolated browser context without editing stored app data.
export async function useUrlResultFixture(page: Page) {
  await useBookmarkFixture(
    page,
    BOOKMARK_FOLDERS.map((folder) => ({
      ...folder,
      links: folder.links.map((site) => ({
        ...site,
        url:
          site.url === 'https://react.dev/'
            ? PATH_RESULT_URL
            : site.url === 'https://tailwindcss.com/'
              ? LONG_RESULT_URL
              : site.url,
      })),
    })),
  );
  await page.route('**/packages/core/src/navigation.ts*', async (route) => {
    const response = await route.fetch();
    const source = await response.text();
    if (
      !source.includes('https://react.dev/') ||
      !source.includes('https://tailwindcss.com/')
    )
      throw new Error('Expected bookmark fixture URLs are missing');
    await route.fulfill({
      response,
      body: source
        .replace('https://react.dev/', PATH_RESULT_URL)
        .replace('https://tailwindcss.com/', LONG_RESULT_URL),
    });
  });
  await page.route('**/__fff/suggestions/**', (route) =>
    route.fulfill({ contentType: 'application/json', body: '["",[]]' }),
  );
}
