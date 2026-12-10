import { useBookmarkFixture } from './navigation-fixture';
import { FAVORITES, BOOKMARK_FOLDERS } from '../packages/core/src/navigation';
import { expect, test } from './app-test';
import { canRequestSuggestions } from '../packages/core/src/online-suggestions';
import {
  formatResultUrl,
  getSearchSuggestions,
  isAddressLikeInput,
  resolveDestination,
} from '../packages/core/src/search';
import {
  PATH_RESULT_URL,
  LONG_RESULT_URL,
  useUrlResultFixture,
} from './url-result-fixture';

test.beforeEach(async ({ page }) => useBookmarkFixture(page));

test('Start shifts left by exactly four pixels without changing navigation geometry', async ({
  page,
}) => {
  await page.setViewportSize({ width: 2560, height: 1440 });
  await page.goto('/');
  await page.evaluate(() => document.fonts.ready);
  const brand = page.locator(
    '.resource-layout [data-slot=sidebar-container] .brand-wordmark',
  );
  await expect(brand).toHaveCSS('transform', 'matrix(1, 0, 0, 1, -4, 0)');
  await expect(brand).toHaveCSS('font-family', '"Bruno Ace", sans-serif');
  await expect(brand).toHaveCSS('color', 'oklch(0.985 0 0)');
  await expect(brand).toHaveCSS('font-size', '19px');
  const positions = await brand.evaluate((node) => {
    const element = node as HTMLElement;
    const elements = [
      element,
      element.parentElement!,
      document.querySelector('[data-slot=sidebar-inner]')!,
      document.querySelector('[aria-label="常用网站分类"]')!,
      document.querySelector('[data-slot=sidebar-content]')!,
      document.querySelector('[data-slot=sidebar-footer]')!,
    ];
    const measure = () =>
      elements.map((item) => item.getBoundingClientRect().toJSON());
    element.style.transform = 'none';
    const before = measure();
    element.style.removeProperty('transform');
    return { before, after: measure() };
  });
  expect(positions.after[0]).toEqual({
    ...positions.before[0],
    x: positions.before[0].x - 4,
    left: positions.before[0].left - 4,
    right: positions.before[0].right - 4,
  });
  expect(positions.after.slice(1)).toEqual(positions.before.slice(1));
});

test('URL display strips scheme and www while retaining paths, queries, fragments and explicit ports', () => {
  for (const [input, expected] of [
    ['https://www.github.com/', 'github.com'],
    ['https://react.dev/learn', 'react.dev/learn'],
    ['https://www.example.com/docs/guide', 'example.com/docs/guide'],
    [
      'https://www.example.com:8443/docs/?q=a%20b&lang=zh#install',
      'example.com:8443/docs/?q=a%20b&lang=zh#install',
    ],
    ['https://www.example.com:443/', 'example.com:443'],
    ['http://localhost:80/?view=compact', 'localhost:80?view=compact'],
    ['http://[::1]:8080/docs', '[::1]:8080/docs'],
    ['https://www.www.example.com/', 'www.example.com'],
    ['https://user:password@www.example.com/docs', 'example.com/docs'],
    ['not a valid URL', 'not a valid URL'],
    ['mailto:hello@example.com', 'mailto:hello@example.com'],
  ])
    expect(formatResultUrl(input!), input).toBe(expected);
  expect(formatResultUrl(LONG_RESULT_URL)).toBe(
    LONG_RESULT_URL.replace('https://www.', ''),
  );
});

test('local result details contain only formatted URLs and keep original targets, IDs, rank and deduplication', () => {
  const favorites = [
    { name: 'Read docs', url: 'https://www.example.com/docs/guide?lang=zh' },
    { name: 'docs', url: 'https://www.example.com:8443/docs#install' },
  ];
  const bookmarks = [
    {
      id: 'docs',
      name: 'Private folder',
      links: [
        { name: 'Duplicate docs', url: favorites[0]!.url },
        { name: 'React docs', url: PATH_RESULT_URL },
      ],
    },
  ];
  const data = { favorites, bookmarks };
  const original = JSON.stringify(data);
  const groups = getSearchSuggestions('docs', data);
  expect(groups[0]!.items.map((item) => [item.value, item.detail])).toEqual([
    [favorites[1]!.url, 'example.com:8443/docs#install'],
    [favorites[0]!.url, 'example.com/docs/guide?lang=zh'],
  ]);
  expect(groups[1]!.items).toEqual([
    {
      id: 'bookmark-docs-link-1',
      label: 'React docs',
      value: PATH_RESULT_URL,
      detail: 'react.dev/learn?source=fff#quick-start',
      kind: 'bookmark',
    },
  ]);
  expect(getSearchSuggestions('Private folder', data)).toEqual([]);
  expect(JSON.stringify(data)).toBe(original);
});

test('a formatted path result retains its exact href for click and explicit keyboard activation', async ({
  page,
}) => {
  await useUrlResultFixture(page);
  await page.route('https://react.dev/**', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<title>Destination</title>',
    }),
  );
  for (const action of ['click', 'keyboard']) {
    await page.goto('/');
    const input = page.getByRole('combobox', { name: '搜索或输入网址' });
    await input.fill('react');
    const result = page.getByRole('option', {
      name: 'React react.dev/learn?source=fff#quick-start',
      exact: true,
    });
    await expect(result).toBeVisible();
    await expect(result).toHaveAttribute('href', PATH_RESULT_URL);
    expect(await result.evaluate((node) => node.tagName)).toBe('A');
    if (action === 'click') await result.click();
    else {
      await input.press('ArrowDown');
      await expect(result).toHaveAttribute('aria-selected', 'true');
      await input.press('Enter');
    }
    await expect(page).toHaveURL(PATH_RESULT_URL);
  }
});

test('long URL details stay single-line and truncate within the unchanged island on desktop and mobile', async ({
  page,
}) => {
  await useUrlResultFixture(page);
  await page.goto('/');
  const input = page.getByRole('combobox', { name: '搜索或输入网址' });
  await input.fill('tailwind');
  const result = page.getByRole('option', {
    name: /^Tailwind CSS tailwindcss.com\/docs\//,
  });
  const detail = result.locator('span.block').nth(1);
  await expect(result).toHaveAttribute('href', LONG_RESULT_URL);
  await expect(detail).toHaveText(formatResultUrl(LONG_RESULT_URL));
  for (const width of [2560, 320]) {
    await page.setViewportSize({ width, height: width === 2560 ? 1440 : 568 });
    await expect(detail).toHaveCSS('text-overflow', 'ellipsis');
    await expect(detail).toHaveCSS('white-space', 'nowrap');
    expect(
      await detail.evaluate((node) => node.scrollWidth > node.clientWidth),
    ).toBe(true);
    const island = (await page.locator('.search-island').boundingBox())!;
    const bounds = (await detail.boundingBox())!;
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(
      island.x + island.width,
    );
    expect(island.width).toBe(width === 2560 ? 540 : 288);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
  }
});

test('address prefix privacy rules are conservative but leave ordinary keywords and numeric phrases available', () => {
  for (const value of [
    '0',
    '1',
    '10',
    '19',
    '192',
    '255',
    '001',
    '192.',
    '192.168.',
    '10.0.0.1',
    'htt',
    ' HTT ',
    'http',
    'https',
    'https:',
    'https:/',
    'https://nas.local/private',
    'localhost',
    'nas.local',
    'router.lan',
    'nas:8080',
    '::1',
    '[::1]:8080',
    '2001:db8::1',
    'fe80::1%eth0',
  ]) {
    expect(isAddressLikeInput(value), value).toBe(true);
    expect(canRequestSuggestions(value), value).toBe(false);
  }
  for (const value of [
    'h',
    'ht',
    'html',
    'httpie',
    'http2',
    'https tutorial',
    '256',
    '999',
    '2026',
    '12345',
    '192 天',
    '10 books',
    'react',
    '中文输入',
    'nas',
  ]) {
    expect(isAddressLikeInput(value), value).toBe(false);
    expect(canRequestSuggestions(value), value).toBe(true);
  }
  expect(resolveDestination('192.168.5.112:8080/docs', 'google')).toBe(
    'https://192.168.5.112:8080/docs',
  );
  expect(resolveDestination('https://react.dev/learn', 'bing')).toBe(
    'https://react.dev/learn',
  );
});

for (const engine of ['google', 'bing', 'duckduckgo'] as const) {
  test(`${engine} never requests protected prefixes but still returns keyword suggestions and local address matches`, async ({
    page,
  }) => {
    await page.clock.install();
    await page.addInitScript(
      (engine) =>
        localStorage.setItem(
          'oripel:preferences:v1',
          JSON.stringify({ engine }),
        ),
      engine,
    );
    const queries: string[] = [];
    await page.route('**/__fff/suggestions/**', (route) => {
      const url = new URL(route.request().url());
      expect(url.pathname).toBe(`/__fff/suggestions/${engine}`);
      const query = url.searchParams.get('q')!;
      queries.push(query);
      return route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify([query, [`${query} docs`]]),
      });
    });
    await page.goto('/');
    const input = page.getByRole('combobox', { name: '搜索或输入网址' });
    for (const value of [
      '1',
      '19',
      '192',
      '192.',
      '192.168.5.112',
      '10',
      '10.0.',
      'htt',
      'http',
      'https',
      'https:',
      'https:/',
      'https://nas.local/',
      'localhost:8080',
      'nas.local',
      '[::1]',
      '2001:db8::1',
    ]) {
      await input.fill(value);
      await page.clock.runFor(300);
    }
    expect(queries).toEqual([]);
    await input.fill('htt');
    await expect(
      page.getByRole('listbox', { name: '搜索结果' }).getByRole('option'),
    ).toHaveCount(
      getSearchSuggestions('htt', {
        favorites: FAVORITES,
        bookmarks: BOOKMARK_FOLDERS,
      }).flatMap((group) => group.items).length,
    );
    await expect(
      page.getByRole('group', { name: '在线搜索建议', exact: true }),
    ).toHaveCount(0);
    await input.fill('react');
    await page.clock.runFor(260);
    await expect.poll(() => queries).toEqual(['react']);
    await expect(
      page.getByRole('option', { name: /^react docs / }),
    ).toBeVisible();
  });
}

test('becoming an address prefix aborts an in-flight keyword request and ignores its late response', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const original = window.fetch;
    window.fetch = (input, init) => {
      if (String(input).includes('/__fff/suggestions/')) {
        init?.signal?.addEventListener('abort', () =>
          document.documentElement.setAttribute(
            'data-suggestion-aborted',
            'true',
          ),
        );
        // Deliberately let the transport finish to test the stale-response guard.
        const options = { ...init };
        delete options.signal;
        return original(input, options);
      }
      return original(input, init);
    };
  });
  let pending: import('@playwright/test').Route | undefined;
  const queries: string[] = [];
  await page.route('**/__fff/suggestions/**', (route) => {
    queries.push(new URL(route.request().url()).searchParams.get('q')!);
    pending = route;
  });
  await page.goto('/');
  const input = page.getByRole('combobox', { name: '搜索或输入网址' });
  await input.fill('ht');
  await expect.poll(() => Boolean(pending)).toBe(true);
  await input.fill('htt');
  await expect(page.locator('html')).toHaveAttribute(
    'data-suggestion-aborted',
    'true',
  );
  await pending!.fulfill({
    contentType: 'application/json',
    body: '["ht",["private stale result"]]',
  });
  await page.waitForTimeout(350);
  expect(queries).toEqual(['ht']);
  await expect(
    page.getByRole('group', { name: '在线搜索建议', exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('option', { name: /private stale result/ }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('option', { name: 'GitHub github.com', exact: true }),
  ).toBeVisible();
});

test('favorite search results render saved brand, generic, upload and initials icons', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'oripel:preferences:v2',
      JSON.stringify({
        schemaVersion: 2,
        onboardingCompleted: true,
        onlineSuggestions: false,
        navigation: {
          catalog: {
            categories: [{ id: 'icons', name: '图标', order: 0 }],
            sites: [
              { name: 'Icon GitHub', logo: { type: 'brand', id: 'github' } },
              {
                name: 'Icon Antigravity',
                logo: { type: 'brand', id: 'antigravity' },
              },
              { name: 'Icon Terminal', logo: { type: 'icon', id: 'terminal' } },
              {
                name: 'Icon Upload',
                logo: {
                  type: 'upload',
                  imageId: 'search-icon-test',
                  monochrome: true,
                },
              },
              { name: 'Icon Initials' },
            ].map((site, order) => ({
              ...site,
              id: `site-${order}`,
              url: `https://icon-test.example/${order}`,
              category: 'icons',
              order,
            })),
          },
        },
      }),
    );
  });
  await page.goto('/');
  await page.evaluate(async () => {
    const modulePath = '/@fs/root/fff-start/packages/core/src/storage.ts';
    const { db } = await import(/* @vite-ignore */ modulePath);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 16;
    canvas.getContext('2d')!.fillRect(4, 4, 8, 8);
    const blob = await new Promise<Blob>((resolve) =>
      canvas.toBlob((blob) => resolve(blob!)),
    );
    await db.websiteIcons.put({ id: 'search-icon-test', blob });
  });
  const input = page.getByRole('combobox', { name: '搜索或输入网址' });
  await input.fill('Icon');
  const favorites = page.getByRole('group', { name: '常用网站', exact: true });
  for (const logo of [
    'brand:github',
    'brand:antigravity',
    'icon:terminal',
    'upload:search-icon-test',
    'monogram',
  ]) {
    await expect(
      favorites.locator(`[data-website-logo="${logo}"]`),
    ).toBeVisible();
  }
  await expect(favorites.locator('.lucide-globe')).toHaveCount(0);
  await input.press('ArrowDown');
  await expect(input).not.toHaveAttribute('aria-activedescendant', '');
  await expect(favorites.getByRole('option').first()).toHaveAttribute(
    'aria-selected',
    'true',
  );
});
