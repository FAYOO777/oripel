import { test, expect, type Locator, type Page } from './app-test';
import { useBookmarkFixture } from './navigation-fixture';
import { PREFERENCES_KEY } from '../packages/core/src/preferences';

async function tabTo(page: Page, target: Locator) {
  for (let step = 0; step < 30; step++) {
    if (await target.evaluate((node) => node === document.activeElement)) break;
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
  await expect(target).toHaveCSS('outline-style', 'solid');
  await expect(target).toHaveCSS('outline-width', '2px');
  await expect(target).toHaveCSS('outline-offset', '-2px');
}

test('English settings and bookmarks keep their accessible names, borders and keyboard focus', async ({
  page,
}) => {
  await useBookmarkFixture(page, [
    {
      id: 'unnamed-root',
      name: '',
      links: [],
      children: [{ id: 'nested', name: 'Reference', links: [] }],
    },
  ]);
  await page.addInitScript((key) => {
    localStorage.setItem(
      key,
      JSON.stringify({
        schemaVersion: 2,
        onboardingCompleted: true,
        language: 'en',
      }),
    );
  }, PREFERENCES_KEY);
  await page.goto('/');
  const category = page
    .locator('.category-tabs')
    .getByRole('tab', { selected: true });
  await tabTo(page, category);
  await page.keyboard.press('ArrowRight');
  await expect(
    page.locator('.category-tabs').getByRole('tab', { selected: true }),
  ).toHaveCSS('outline-style', 'solid');

  await expect(
    page.getByRole('button', { name: 'Untitled folder', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const settings = page.getByRole('region', { name: 'Settings', exact: true });
  const appearanceTab = settings
    .getByRole('tablist', { name: 'Theme and layout sections' })
    .getByRole('tab', { selected: true });
  await tabTo(page, appearanceTab);
  const segments = settings.locator('.appearance-segments').first();
  await expect(segments).toHaveCSS('border-bottom-width', '1px');
  await expect(segments).toHaveCSS('border-right-width', '1px');
  expect(
    await segments.evaluate(
      (node) => getComputedStyle(node, '::after').content,
    ),
  ).toBe('none');

  await page
    .getByRole('navigation', { name: 'Settings navigation' })
    .getByRole('button', { name: 'Bookmarks', exact: true })
    .click();
  const tree = settings.getByRole('list', { name: 'Bookmark management tree' });
  const folder = tree.getByRole('button', {
    name: 'Untitled folder',
    exact: true,
  });
  await expect(folder).toBeVisible();
  await expect(
    tree.locator(':scope > :first-child .bookmark-manage-row').first(),
  ).toHaveCSS('border-top-width', '0px');
  await folder.click();
  await expect(
    tree.locator('[data-folder="nested"] .bookmark-manage-row'),
  ).toHaveCSS('border-top-width', '1px');

  await page.setViewportSize({ width: 480, height: 824 });
  await page
    .getByRole('button', { name: 'Open settings navigation', exact: true })
    .click();
  await expect(
    page.getByRole('dialog', { name: 'Oripel', exact: true }),
  ).toHaveAccessibleDescription('Favorite sites and bookmarks');
});
