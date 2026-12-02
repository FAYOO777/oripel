import { BOOKMARK_FOLDERS } from '../packages/core/src/navigation';
import { prototypeNavigation, useCatalogFixture } from './navigation-fixture';
import { mockSuggestions } from './suggestion-fixture';
import { expect, test, type Page } from './app-test';
import { getSearchSuggestions } from '../packages/core/src/search';

test.beforeEach(async ({ page }) => {
  await mockSuggestions(page);
  await useCatalogFixture(page, prototypeNavigation);
});

const searchInput = (page: Page) =>
  page.getByRole('combobox', { name: '搜索或输入网址' });
const searchResults = (page: Page) =>
  page.getByRole('listbox', { name: '搜索结果' });
const island = (page: Page) =>
  page.locator('.primary-home [data-slot=input-group]');

async function stubDestination(page: Page, pattern: string) {
  await page.route(pattern, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<title>Search destination</title>',
    }),
  );
}

test('focus alone stays closed; typing expands downward without moving the input', async ({
  page,
}) => {
  await page.setViewportSize({ width: 2560, height: 1440 });
  await page.goto('/');
  const input = searchInput(page);
  await expect(input).toBeFocused();
  await expect(input).toHaveAttribute('aria-expanded', 'false');
  await expect(island(page)).toHaveCSS('height', '60px');
  const before = await input.boundingBox();
  const frame = await island(page).boundingBox();
  await page.mouse.click(2000, 200);
  await input.focus();
  await expect(searchResults(page)).toBeHidden();
  await input.fill('react');
  const list = searchResults(page);
  await expect(list).toBeVisible();
  await expect(list.getByRole('option')).toHaveCount(4);
  await expect(list.locator('[aria-selected=true]')).toHaveCount(0);
  await expect(list.getByText('模拟', { exact: true })).toHaveCount(0);
  await expect(list.getByRole('group', { name: /在线搜索建议/ })).toBeVisible();
  await expect(
    list.getByRole('group', { name: '书签', exact: true }),
  ).toBeVisible();
  await expect(
    list.getByRole('group', { name: '常用网站', exact: true }),
  ).toHaveCount(0);
  expect(await input.boundingBox()).toEqual(before);
  await expect
    .poll(async () => (await island(page).boundingBox())!.height)
    .toBeGreaterThan(200);
  const expanded = await island(page).boundingBox();
  expect(expanded!.x).toBe(frame!.x);
  expect(expanded!.y).toBe(frame!.y);
  expect(expanded!.width).toBe(frame!.width);
  const fewHeight = expanded!.height;
  await input.fill('https');
  await expect(list.getByRole('option')).toHaveCount(
    getSearchSuggestions('https', {
      favorites: prototypeNavigation.sites,
      bookmarks: BOOKMARK_FOLDERS,
    }).flatMap((group) => group.items).length,
  );
  await expect
    .poll(async () => (await island(page).boundingBox())!.height)
    .toBeGreaterThan(fewHeight);
  expect(await input.boundingBox()).toEqual(before);
});

test('Escape keeps the query closed until editing or arrow navigation; clearing collapses', async ({
  page,
}) => {
  await page.goto('/');
  const input = searchInput(page);
  await input.fill('react');
  await expect(searchResults(page)).toBeVisible();
  await input.press('ArrowDown');
  await expect(searchResults(page).locator('[aria-selected=true]')).toHaveCount(
    1,
  );
  await input.press('Escape');
  await expect(input).toHaveValue('react');
  await expect(input).toBeFocused();
  await expect(input).toHaveAttribute('aria-expanded', 'false');
  await expect(input).not.toHaveAttribute('aria-activedescendant');
  await expect(island(page)).toHaveCSS('height', '60px');
  await page.mouse.click(1200, 150);
  await expect(input).toBeFocused();
  await input.click();
  await expect(input).toHaveAttribute('aria-expanded', 'true');
  await input.press('Escape');
  await input.press('ArrowDown');
  await expect(input).toHaveAttribute('aria-expanded', 'true');
  await expect(searchResults(page).getByRole('option').first()).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await input.fill('');
  await expect(searchResults(page)).toBeHidden();
  await expect(island(page)).toHaveCSS('height', '60px');
  await input.fill('   ');
  await expect(input).toHaveAttribute('aria-expanded', 'false');
});

test('matching a favorite does not replace plain Enter search, including after engine switching', async ({
  page,
}) => {
  await stubDestination(page, 'https://www.bing.com/**');
  await page.goto('/');
  const input = searchInput(page);
  await input.fill('GitHub');
  await expect(
    searchResults(page).getByRole('option', { name: /GitHub github.com/ }),
  ).toBeVisible();
  await page.getByRole('button', { name: /^切换搜索引擎/ }).click();
  await page.getByRole('option', { name: 'Bing', exact: true }).click();
  await expect(input).toBeFocused();
  await expect(input).toHaveValue('GitHub');
  await expect(searchResults(page).locator('[aria-selected=true]')).toHaveCount(
    0,
  );
  await input.press('Enter');
  await page.waitForURL('https://www.bing.com/**');
  expect(new URL(page.url()).searchParams.get('q')).toBe('GitHub');
});

for (const [query, name, url] of [
  ['github', 'GitHub', 'https://github.com/'],
  ['react', 'React', 'https://react.dev/'],
] as const) {
  test(`explicit keyboard selection opens local result: ${name}`, async ({
    page,
  }) => {
    await stubDestination(page, `${url}**`);
    await page.goto('/');
    const input = searchInput(page);
    await input.fill(query);
    await expect(
      searchResults(page).locator('[aria-selected=true]'),
    ).toHaveCount(0);
    await input.press('ArrowUp');
    const selected = searchResults(page).getByRole('option', {
      selected: true,
    });
    await expect(selected).toContainText(name);
    await expect(input).toBeFocused();
    expect(await input.getAttribute('aria-activedescendant')).toBe(
      await selected.getAttribute('id'),
    );
    await input.press('Enter');
    await expect(page).toHaveURL(url);
  });
}

test('online transport suggestions submit the chosen text through the current engine', async ({
  page,
}) => {
  await stubDestination(page, 'https://www.google.com/**');
  await page.goto('/');
  const input = searchInput(page);
  await input.fill('react');
  await expect(searchResults(page).getByRole('option')).toHaveCount(4);
  await input.press('ArrowDown');
  await input.press('ArrowDown');
  await expect(
    searchResults(page).getByRole('option', { selected: true }),
  ).toContainText('react 官网');
  await input.press('Enter');
  await page.waitForURL('https://www.google.com/**');
  expect(new URL(page.url()).searchParams.get('q')).toBe('react 官网');
});

test('clicking a result works and direct URL Enter keeps its existing behavior', async ({
  page,
}) => {
  await stubDestination(page, 'https://www.figma.com/**');
  await stubDestination(page, 'https://example.com/**');
  await page.goto('/');
  await searchInput(page).fill('figma');
  await searchResults(page)
    .getByRole('option', { name: /Figma figma.com/ })
    .click();
  await expect(page).toHaveURL('https://www.figma.com/');
  await page.goto('/');
  await searchInput(page).fill('https://example.com/docs?q=fff#start');
  await searchInput(page).press('Enter');
  await expect(page).toHaveURL('https://example.com/docs?q=fff#start');
});

test('only the result region scrolls, and keyboard selection stays in view', async ({
  page,
}) => {
  await page.setViewportSize({ width: 2560, height: 1440 });
  await page.goto('/');
  const input = searchInput(page);
  const before = await input.boundingBox();
  await input.fill('https');
  const list = searchResults(page);
  await expect(list.getByRole('option')).toHaveCount(
    getSearchSuggestions('https', {
      favorites: prototypeNavigation.sites,
      bookmarks: BOOKMARK_FOLDERS,
    }).flatMap((group) => group.items).length,
  );
  await expect.poll(() => list.evaluate((node) => node.clientHeight)).toBe(384);
  expect(await list.evaluate((node) => node.scrollHeight)).toBeGreaterThan(384);
  expect(await list.locator('[cmdk-group-heading]').allTextContents()).toEqual([
    '常用网站',
    '书签',
  ]);
  await input.press('ArrowUp');
  const selected = list.getByRole('option', { selected: true });
  await expect(selected).toContainText('Hacker News');
  await expect
    .poll(() => list.evaluate((node) => node.scrollTop))
    .toBeGreaterThan(0);
  const region = (await list.boundingBox())!;
  await expect
    .poll(async () => {
      const item = (await selected.boundingBox())!;
      return (
        item.y >= region.y &&
        item.y + item.height <= region.y + region.height + 1
      );
    })
    .toBe(true);
  expect(await input.boundingBox()).toEqual(before);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await input.press('ArrowDown');
  await expect(list.getByRole('option').first()).toHaveAttribute(
    'aria-selected',
    'true',
  );
  // The inner divider can remain one pixel above the first group's heading.
  await expect
    .poll(() => list.evaluate((node) => node.scrollTop))
    .toBeLessThanOrEqual(1);
  await input.press('ArrowUp');
  await expect
    .poll(() => list.evaluate((node) => node.scrollTop))
    .toBeGreaterThan(0);
  // Both queries match all fixtures, so this catches stale scroll without a size change.
  await input.fill('http');
  await expect(list.locator('[aria-selected=true]')).toHaveCount(0);
  await expect.poll(() => list.evaluate((node) => node.scrollTop)).toBe(0);
  await input.press('ArrowUp');
  await expect
    .poll(() => list.evaluate((node) => node.scrollTop))
    .toBeGreaterThan(0);
  await input.fill('');
  await expect(island(page)).toHaveCSS('height', '60px');
  await input.fill('http');
  await expect(list).toBeVisible();
  await expect.poll(() => list.evaluate((node) => node.scrollTop)).toBe(0);
});

test('rapid edits reset selection and reduced motion stays usable on narrow screens', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  const input = searchInput(page);
  for (const value of ['https', 'github', '', 'a', ' ', 'react'])
    await input.fill(value);
  const list = searchResults(page);
  await expect(list.getByRole('option')).toHaveCount(4);
  await expect(list.locator('[aria-selected=true]')).toHaveCount(0);
  await input.press('ArrowUp');
  await input.fill('figma');
  await expect(list.locator('[aria-selected=true]')).toHaveCount(0);
  await expect(input).not.toHaveAttribute('aria-activedescendant');
  await expect(
    list.getByRole('option', { name: /Figma figma.com/ }),
  ).toBeVisible();
  const box = (await island(page).boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(320);
  expect(box.y + box.height).toBeLessThanOrEqual(568);
  expect(
    await list.evaluate((node) => getComputedStyle(node).transitionDuration),
  ).toBe('0s');
  expect(errors).toEqual([]);
});

test('local search uses names and URLs, hides empty groups and does not match folder labels', () => {
  expect(
    getSearchSuggestions('   ', {
      favorites: prototypeNavigation.sites,
      bookmarks: BOOKMARK_FOLDERS,
    }),
  ).toEqual([]);
  expect(
    getSearchSuggestions('https', {
      favorites: prototypeNavigation.sites,
      bookmarks: BOOKMARK_FOLDERS,
    }).map((group) => group.id),
  ).toEqual(['favorites', 'bookmarks']);
  expect(
    getSearchSuggestions('工作空间', {
      favorites: prototypeNavigation.sites,
      bookmarks: BOOKMARK_FOLDERS,
    }),
  ).toEqual([]);
  expect(
    getSearchSuggestions('no-matching-local-site', {
      favorites: prototypeNavigation.sites,
      bookmarks: BOOKMARK_FOLDERS,
    }),
  ).toEqual([]);
  expect(
    getSearchSuggestions('REACT', {
      favorites: prototypeNavigation.sites,
      bookmarks: BOOKMARK_FOLDERS,
    })[0]!.items[0]!.label,
  ).toBe('React');
});
