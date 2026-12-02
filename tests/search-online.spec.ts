import {
  prototypeNavigation,
  useBookmarkFixture,
  useCatalogFixture,
} from './navigation-fixture';
import { BOOKMARK_FOLDERS } from '../packages/core/src/navigation';
import { expect, test, type Route } from './app-test';
import {
  canRequestSuggestions,
  getSuggestionEndpoint,
  parseOnlineSuggestions,
} from '../packages/core/src/online-suggestions';
import {
  getSearchSuggestions,
  isAddressLikeInput,
  normalizeResultUrl,
  resolveDestination,
} from '../packages/core/src/search';
import { parsePreferences } from '../packages/core/src/preferences';

const inputName = '搜索或输入网址';

// Ignore cancellation in this transport deliberately: stale completions must
// remain harmless even when an underlying network implementation ignores abort.
async function uncancellableTransport(page: import('@playwright/test').Page) {
  await page.addInitScript(() => {
    const original = window.fetch;
    window.fetch = (input, init) => {
      if (String(input).includes('/__fff/suggestions/')) {
        const options = { ...init };
        delete options.signal;
        return original(input, options);
      }
      return original(input, init);
    };
  });
}

test.beforeEach(async ({ page }) => useBookmarkFixture(page));

test('local selection survives delayed suggestions inserted above it', async ({
  page,
}) => {
  let pending: Route | undefined;
  await page.route('**/__fff/suggestions/**', (route) => {
    pending = route;
  });
  await page.goto('/');
  const input = page.getByRole('combobox', { name: inputName });
  const list = page.getByRole('listbox', { name: '搜索结果' });
  await input.fill('react');
  await expect(list.getByRole('option')).toHaveCount(1);
  await input.press('ArrowDown');
  const selectedId = await input.getAttribute('aria-activedescendant');
  await expect.poll(() => Boolean(pending)).toBe(true);
  await pending!.fulfill({
    contentType: 'application/json',
    body: JSON.stringify(['react', ['react docs', 'react tutorial']]),
  });
  await expect(list.getByRole('option')).toHaveCount(3);
  expect(await input.getAttribute('aria-activedescendant')).toBe(selectedId);
  await expect(list.getByRole('option', { selected: true })).toContainText(
    'React',
  );
  expect(await list.locator('[cmdk-group-heading]').allTextContents()).toEqual([
    '在线搜索建议',
    '书签',
  ]);
  await expect(page.getByText('加载中', { exact: true })).toHaveCount(0);
});

test('out of order query responses cannot replace current suggestions', async ({
  page,
}) => {
  await uncancellableTransport(page);
  const pending = new Map<string, Route>();
  await page.route('**/__fff/suggestions/**', (route) => {
    pending.set(new URL(route.request().url()).searchParams.get('q')!, route);
  });
  await page.goto('/');
  const input = page.getByRole('combobox', { name: inputName });
  await input.fill('react');
  await expect.poll(() => pending.has('react')).toBe(true);
  await input.fill('reactive');
  await expect.poll(() => pending.has('reactive')).toBe(true);
  await pending.get('reactive')!.fulfill({
    contentType: 'application/json',
    body: JSON.stringify(['reactive', ['current response']]),
  });
  await expect(
    page.getByRole('option', { name: /current response/ }),
  ).toBeVisible();
  await pending.get('react')!.fulfill({
    contentType: 'application/json',
    body: JSON.stringify(['react', ['stale response']]),
  });
  await expect(
    page.getByRole('option', { name: /current response/ }),
  ).toBeVisible();
  await expect(
    page.getByRole('option', { name: /stale response/ }),
  ).toHaveCount(0);
});

test('switching engines preserves query and rejects a late response from the previous engine', async ({
  page,
}) => {
  await uncancellableTransport(page);
  const pending = new Map<string, Route>();
  await page.route('**/__fff/suggestions/**', (route) => {
    pending.set(
      new URL(route.request().url()).pathname.split('/').pop()!,
      route,
    );
  });
  await page.goto('/');
  const input = page.getByRole('combobox', { name: inputName });
  await input.fill('react');
  await expect.poll(() => pending.has('google')).toBe(true);
  await page.getByRole('button', { name: /^切换搜索引擎/ }).click();
  await page.getByRole('option', { name: 'Bing', exact: true }).click();
  await expect(input).toHaveValue('react');
  await expect.poll(() => pending.has('bing')).toBe(true);
  await pending.get('bing')!.fulfill({
    contentType: 'application/json',
    body: JSON.stringify(['react', ['bing result']]),
  });
  await expect(
    page.getByRole('option', { name: 'bing result Bing' }),
  ).toBeVisible();
  await pending.get('google')!.fulfill({
    contentType: 'application/json',
    body: JSON.stringify(['react', ['google stale']]),
  });
  await expect(page.getByRole('option', { name: /google stale/ })).toHaveCount(
    0,
  );
  await expect(
    page.getByRole('option', { name: 'bing result Bing' }),
  ).toBeVisible();
});

for (const failure of ['network', 'malformed', 'timeout'] as const) {
  test(`${failure} quietly preserves local results and Enter search`, async ({
    page,
  }) => {
    let pending: Route | undefined;
    await page.route('**/__fff/suggestions/**', (route) => {
      if (failure === 'network') return route.abort();
      if (failure === 'malformed')
        return route.fulfill({
          contentType: 'application/json',
          body: '{invalid',
        });
      pending = route;
    });
    await page.route('https://www.google.com/**', (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: '<title>Search</title>',
      }),
    );
    await page.goto('/');
    const input = page.getByRole('combobox', { name: inputName });
    await input.fill('react');
    await expect(
      page.getByRole('option', { name: /React react.dev/ }),
    ).toBeVisible();
    if (failure === 'timeout') {
      await expect.poll(() => Boolean(pending)).toBe(true);
      await page.waitForTimeout(4200);
    } else await page.waitForTimeout(400);
    await expect(page.getByRole('group', { name: '在线搜索建议' })).toHaveCount(
      0,
    );
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(page.getByRole('option', { selected: true })).toHaveCount(0);
    await input.press('Enter');
    await page.waitForURL('https://www.google.com/**');
    expect(new URL(page.url()).searchParams.get('q')).toBe('react');
  });
}

test('addresses and prefixes never reach the suggestion transport; ordinary input is debounced', async ({
  page,
}) => {
  await page.clock.install();
  const queries: string[] = [];
  await page.route('**/__fff/suggestions/**', (route) => {
    queries.push(new URL(route.request().url()).searchParams.get('q')!);
    return route.fulfill({ contentType: 'application/json', body: '["",[]]' });
  });
  await page.goto('/');
  const input = page.getByRole('combobox', { name: inputName });
  for (const query of [
    '192.',
    '192.168.5.112',
    '10.10.20.1',
    'localhost:8080',
    'nas.local',
    'nas:80',
    'https',
    'http:',
    'https://example.com/private',
    '[::1]',
    '2001:db8::1',
    'fe80::1%eth0',
    'server/path',
  ]) {
    expect(isAddressLikeInput(query), query).toBe(true);
    await input.fill(query);
    await page.clock.runFor(300);
  }
  expect(queries).toEqual([]);
  for (const query of ['r', 're', 'rea', 'react']) {
    await input.fill(query);
    await page.clock.runFor(50);
  }
  expect(queries).toEqual([]);
  await page.clock.runFor(260);
  await expect.poll(() => queries).toEqual(['react']);
  expect(resolveDestination('nas:8080', 'google')).toBe('https://nas:8080/');
  expect(resolveDestination('2001:db8:0:0:0:0:0:1', 'google')).toBe(
    'https://[2001:db8::1]/',
  );
  expect(resolveDestination('::1', 'google')).toBe('https://[::1]/');
  expect(resolveDestination('localhost:8080', 'google')).toBe(
    'https://localhost:8080/',
  );
});

test('outside click and keyboard blur collapse without clearing; refocus/click restores results', async ({
  page,
}) => {
  await page.route('**/__fff/suggestions/**', (route) =>
    route.fulfill({
      contentType: 'application/json',
      body: '["react",["react docs"]]',
    }),
  );
  await page.goto('/');
  const input = page.getByRole('combobox', { name: inputName });
  const frame = page.locator('.search-island');
  await input.fill('react');
  await expect(page.getByRole('option', { name: /react docs/ })).toBeVisible();
  await page.mouse.click(1300, 200);
  await expect(frame).toHaveCSS('height', '60px');
  await expect(input).toHaveValue('react');
  await expect(input).toBeFocused();
  await input.click();
  await expect(page.getByRole('listbox', { name: '搜索结果' })).toBeVisible();
  await input.press('Escape');
  await expect(frame).toHaveCSS('height', '60px');
  await input.click();
  await expect(page.getByRole('listbox', { name: '搜索结果' })).toBeVisible();
  await page.getByRole('button', { name: '设置', exact: true }).focus();
  await expect(frame).toHaveCSS('height', '60px');
  await expect(input).toHaveValue('react');
});

test('online preference can disable requests without disabling local search', async ({
  page,
}) => {
  await page.clock.install();
  await page.addInitScript(() =>
    localStorage.setItem(
      'oripel:preferences:v1',
      JSON.stringify({ onlineSuggestions: false }),
    ),
  );
  const requests: string[] = [];
  await page.route('**/__fff/suggestions/**', (route) => {
    requests.push(route.request().url());
    return route.abort();
  });
  await page.goto('/');
  await page.getByRole('combobox', { name: inputName }).fill('react');
  await expect(
    page.getByRole('option', { name: /React react.dev/ }),
  ).toBeVisible();
  await page.clock.runFor(1000);
  expect(requests).toEqual([]);
  expect(parsePreferences(null).onlineSuggestions).toBe(true);
});

test('local rank and URL deduplication are stable and preserve meaningful URL differences', () => {
  const data = {
    favorites: [
      { name: 'URL only', url: 'https://example.com/react' },
      { name: 'Learn React', url: 'https://example.com/learn' },
      { name: 'React Native', url: 'https://example.com/native' },
      { name: 'React', url: 'https://EXAMPLE.com:443' },
    ],
    bookmarks: [
      {
        id: 'a',
        name: 'react folder',
        links: [
          { name: 'React duplicate favorite', url: 'https://example.com/' },
          { name: 'React path', url: 'https://example.com/a' },
          { name: 'React trailing slash', url: 'https://example.com/a/' },
          { name: 'React query one', url: 'https://example.com/a?q=1' },
          { name: 'React query two', url: 'https://example.com/a?q=2' },
        ],
      },
      {
        id: 'b',
        name: 'another folder',
        links: [
          { name: 'React duplicate bookmark', url: 'https://example.com/a' },
        ],
      },
    ],
  };
  const snapshot = JSON.stringify(data);
  const groups = getSearchSuggestions('REACT', data);
  expect(groups[0]!.items.map((item) => item.label)).toEqual([
    'React',
    'React Native',
    'Learn React',
    'URL only',
  ]);
  expect(groups[1]!.items).toHaveLength(4);
  expect(groups[1]!.items.map((item) => item.value)).toEqual([
    'https://example.com/a',
    'https://example.com/a/',
    'https://example.com/a?q=1',
    'https://example.com/a?q=2',
  ]);
  expect(JSON.stringify(data)).toBe(snapshot);
  expect(getSearchSuggestions('another folder', data)).toEqual([]);
  expect(normalizeResultUrl('http://example.com/')).not.toBe(
    normalizeResultUrl('https://example.com/'),
  );
});

test('provider formats are validated and engines keep separate services', () => {
  expect(
    parseOnlineSuggestions(['react', ['a', 'a', null, 42, '', ' b ']]),
  ).toEqual(['a', 'b']);
  expect(parseOnlineSuggestions({ results: ['unexpected'] })).toEqual([]);
  expect(new URL(getSuggestionEndpoint('google', 'react')).hostname).toBe(
    'suggestqueries.google.com',
  );
  expect(
    new URL(getSuggestionEndpoint('bing', 'react')).searchParams.get('query'),
  ).toBe('react');
  expect(new URL(getSuggestionEndpoint('duckduckgo', 'react')).hostname).toBe(
    'duckduckgo.com',
  );
  expect(canRequestSuggestions('react docs')).toBe(true);
  expect(canRequestSuggestions('')).toBe(false);
  expect(canRequestSuggestions('a'.repeat(201))).toBe(false);
});

test('online suggestions are trimmed and deduplicated before keeping the first five in provider order', () => {
  expect(
    parseOnlineSuggestions([
      'query',
      [' c ', 'c', '', null, 'a', ' a ', 42, 'e', 'b', 'd', 'f', 'g'],
    ]),
  ).toEqual(['c', 'a', 'e', 'b', 'd']);
  expect(parseOnlineSuggestions(['query', ['one', 'one', 'two']])).toEqual([
    'one',
    'two',
  ]);
  expect(parseOnlineSuggestions(['query', []])).toEqual([]);
});

for (const engine of ['google', 'bing', 'duckduckgo'] as const) {
  test(`${engine} shows at most five online suggestions without limiting local groups or keyboard navigation`, async ({
    page,
  }) => {
    await page.addInitScript((engine) => {
      localStorage.setItem('oripel:preferences:v1', JSON.stringify({ engine }));
    }, engine);
    await useCatalogFixture(page, prototypeNavigation);
    const values = ['t z', 't a', 't y', 't b', 't x'];
    await page.route('**/__fff/suggestions/**', (route) => {
      expect(new URL(route.request().url()).pathname).toBe(
        `/__fff/suggestions/${engine}`,
      );
      return route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify([
          't',
          [values[0], values[0], ...values.slice(1), 't sixth', 't seventh'],
        ]),
      });
    });
    await page.goto('/');
    const input = page.getByRole('combobox', { name: inputName });
    const list = page.getByRole('listbox', { name: '搜索结果' });
    await input.fill('t');
    const online = list.getByRole('group', {
      name: '在线搜索建议',
      exact: true,
    });
    const options = online.getByRole('option');
    await expect(options).toHaveCount(5);
    expect(await options.locator('span.block').allTextContents()).toEqual(
      values,
    );
    const local = getSearchSuggestions('t', {
      favorites: prototypeNavigation.sites,
      bookmarks: BOOKMARK_FOLDERS,
    });
    for (const group of local) {
      await expect(
        list
          .getByRole('group', { name: group.label, exact: true })
          .getByRole('option'),
      ).toHaveCount(group.items.length);
    }
    expect(local.some((group) => group.items.length > 5)).toBe(true);
    expect(
      await list.locator('[cmdk-group-heading]').allTextContents(),
    ).toEqual(['在线搜索建议', '常用网站', '书签']);
    const labels = [
      ...values,
      ...local.flatMap((group) => group.items.map((item) => item.label)),
    ];
    await expect(list.getByRole('option')).toHaveCount(labels.length);
    for (const label of [...labels, labels[0]!]) {
      await input.press('ArrowDown');
      await expect(list.getByRole('option', { selected: true })).toContainText(
        label,
      );
      await expect(input).toHaveValue('t');
    }
  });
}
