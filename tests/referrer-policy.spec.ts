import { test as base, expect, type Page } from '@playwright/test';
import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, dirname } from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { PREFERENCES_KEY } from '../packages/core/src/preferences';
import { useNavigationFixture } from './navigation-fixture';

interface Receiver {
  origin: string;
  hits: { path: string; headers: IncomingHttpHeaders }[];
}

async function listen(server: Server) {
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const address = server.address();
  if (!address || typeof address === 'string')
    throw new Error('Missing test port');
  return `http://127.0.0.1:${address.port}`;
}
async function close(server: Server) {
  server.closeAllConnections();
  await new Promise<void>((done, reject) =>
    server.close((error) => (error ? reject(error) : done())),
  );
}

// Local receivers observe real browser HTTP traffic. Navigation requests are
// never intercepted or forwarded through Playwright's API request client.
const test = base.extend<{ receiver: Receiver; productionOrigin: string }>({
  browser: [
    async ({ playwright, browserName }, use) => {
      const browser = await playwright[browserName].launch(
        browserName === 'chromium' ? { channel: 'chromium' } : {},
      );
      try {
        await use(browser);
      } finally {
        await browser.close();
      }
    },
    { scope: 'worker' },
  ],
  receiver: async ({ browserName }, use, testInfo) => {
    const hits: Receiver['hits'] = [];
    const server = createServer((request, response) => {
      hits.push({ path: request.url!, headers: request.headers });
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      response.end(
        '<!doctype html><title>Local receiver</title><p>Received</p>',
      );
    });
    const origin = await listen(server);
    try {
      await use({ origin, hits });
    } finally {
      await close(server);
      await testInfo.attach(`${browserName}-receiver-requests`, {
        body: JSON.stringify(hits, null, 2),
        contentType: 'application/json',
      });
    }
  },
  productionOrigin: async ({ receiver }, use) => {
    const root = resolve('apps/web/dist');
    const server = createServer((request, response) => {
      void (async () => {
        const pathname = new URL(request.url!, 'http://test.invalid').pathname;
        if (pathname === '/control') {
          response.writeHead(200, { 'Content-Type': 'text/html' });
          response.end(
            `<a href="${receiver.origin}/collect/control">Control link</a>`,
          );
          return;
        }
        const file = resolve(
          root,
          '.' + (pathname === '/' ? '/index.html' : pathname),
        );
        if (!file.startsWith(root + '/')) throw new Error('Invalid asset path');
        const types: Record<string, string> = {
          '.html': 'text/html',
          '.js': 'application/javascript',
          '.css': 'text/css',
          '.json': 'application/json',
          '.webmanifest': 'application/manifest+json',
          '.png': 'image/png',
          '.webp': 'image/webp',
          '.ttf': 'font/ttf',
        };
        const body = await readFile(file);
        response.writeHead(200, {
          'Content-Type': types[extname(file)] ?? 'application/octet-stream',
        });
        response.end(body);
      })().catch(() => {
        response.writeHead(404);
        response.end();
      });
    });
    const origin = await listen(server);
    try {
      await use(origin);
    } finally {
      await close(server);
    }
  },
});

async function seed(page: Page, engine = 'google') {
  await page.addInitScript(
    ({ key, engine }) => {
      localStorage.setItem(
        key,
        JSON.stringify({ engine, onlineSuggestions: false }),
      );
    },
    { key: PREFERENCES_KEY, engine },
  );
}
async function fixture(page: Page, receiver: Receiver) {
  await seed(page);
  await useNavigationFixture(page, {
    categories: [{ id: 'privacy', name: '隐私测试', order: 0 }],
    sites: [
      {
        id: 'privacy-site',
        category: 'privacy',
        name: 'Privacy favorite',
        url: `${receiver.origin}/collect/favorite?raw=1#original`,
        mark: 'P',
        tone: 'neutral',
        order: 0,
      },
    ],
    folders: [
      {
        id: 'workspace',
        name: '隐私书签',
        links: [
          {
            name: 'Privacy bookmark',
            url: `${receiver.origin}/collect/bookmark?raw=2#original`,
            mark: 'B',
            tone: 'neutral',
          },
        ],
      },
    ],
  });
}
async function assertNoReferrer(receiver: Receiver, target: string) {
  const url = new URL(target);
  await expect
    .poll(
      () =>
        receiver.hits.filter((hit) => hit.path === url.pathname + url.search)
          .length,
    )
    .toBe(1);
  const hit = receiver.hits.find(
    (hit) => hit.path === url.pathname + url.search,
  )!;
  expect(hit.headers.referer).toBeUndefined();
}

test('negative control actually sends a referrer between different HTTP origins without the policy', async ({
  page,
  productionOrigin,
  receiver,
}) => {
  await page.goto(`${productionOrigin}/control`);
  await page.getByRole('link').click();
  await expect
    .poll(
      () =>
        receiver.hits.find((hit) => hit.path === '/collect/control')?.headers
          .referer,
    )
    .toBe(`${productionOrigin}/`);
});

for (const engine of ['google', 'bing', 'duckduckgo']) {
  test(`${engine} keyword submission sends no referrer to the real receiver`, async ({
    page,
    receiver,
  }) => {
    await seed(page, engine);
    // Replace only test engine data in the served module; production endpoints
    // and the application's getSearchUrl / location.assign logic are unchanged.
    await page.route('**/packages/core/src/search.ts*', async (route) => {
      const response = await route.fetch();
      await route.fulfill({
        response,
        body:
          (await response.text()) +
          `\nfor (const engine of SEARCH_ENGINES) engine.endpoint = ${JSON.stringify(receiver.origin)} + '/collect/search-' + engine.id;`,
      });
    });
    await page.goto('/');
    const input = page.getByRole('combobox', { name: '搜索或输入网址' });
    await input.fill('privacy example');
    await input.press('Enter');
    const target = `${receiver.origin}/collect/search-${engine}?q=privacy+example`;
    await expect(page).toHaveURL(target);
    await assertNoReferrer(receiver, target);
  });
}

test('direct URL location.assign preserves the original target without sending a referrer', async ({
  page,
  receiver,
}) => {
  await fixture(page, receiver);
  await page.goto('/');
  const target = `${receiver.origin}/collect/direct?raw=a%20b#original`;
  await page.getByRole('combobox', { name: '搜索或输入网址' }).fill(target);
  await page.getByRole('button', { name: '开始搜索或前往网址' }).click();
  await expect(page).toHaveURL(target);
  await assertNoReferrer(receiver, target);
});

for (const kind of ['favorite', 'bookmark', 'result'] as const) {
  for (const action of ['click', 'modifier', 'middle'] as const) {
    test(`${kind} ${action} retains native navigation and sends no referrer`, async ({
      page,
      context,
      receiver,
    }) => {
      await fixture(page, receiver);
      await page.goto('/');
      if (kind === 'result')
        await page
          .getByRole('combobox', { name: '搜索或输入网址' })
          .fill('Privacy favorite');
      const link =
        kind === 'result'
          ? page.getByRole('option', { name: /Privacy favorite/ })
          : page.getByRole('link', {
              name:
                kind === 'favorite' ? 'Privacy favorite' : 'Privacy bookmark',
              exact: true,
            });
      const target = (await link.getAttribute('href'))!;
      const source = page.url();
      if (action === 'click') {
        await link.click();
        await expect(page).toHaveURL(target);
        expect(context.pages()).toHaveLength(1);
      } else {
        const opened = context.waitForEvent('page');
        await link.click(
          action === 'middle'
            ? { button: 'middle' }
            : { modifiers: ['ControlOrMeta'] },
        );
        const next = await opened;
        await expect(next).toHaveURL(target);
        await expect(page).toHaveURL(source);
        await next.close();
      }
      await assertNoReferrer(receiver, target);
    });
  }
}

test('production PWA cached offline HTML retains the policy and saved light theme on its next real navigation', async ({
  page,
  context,
  productionOrigin,
  receiver,
}) => {
  test.setTimeout(45_000);
  await page.addInitScript((key) => {
    if (localStorage.getItem(key) === null)
      localStorage.setItem(
        key,
        JSON.stringify({
          schemaVersion: 2,
          themeMode: 'light',
          onlineSuggestions: false,
        }),
      );
  }, PREFERENCES_KEY);
  await page.goto(productionOrigin);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.reload();
  await expect
    .poll(() =>
      page.evaluate(() => Boolean(navigator.serviceWorker.controller)),
    )
    .toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(
    page.getByRole('combobox', { name: '搜索或输入网址' }),
  ).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.locator('meta[name=color-scheme]')).toHaveAttribute(
    'content',
    'light',
  );
  await expect(page.locator('head > script[src*="theme-init-"]')).toHaveCount(
    1,
  );
  await context.setOffline(false);
  const target = `${receiver.origin}/collect/pwa-offline?raw=1#original`;
  await page.getByRole('combobox', { name: '搜索或输入网址' }).fill(target);
  await page.getByRole('combobox', { name: '搜索或输入网址' }).press('Enter');
  await expect(page).toHaveURL(target);
  await assertNoReferrer(receiver, target);
});

test('installed Firefox new-tab extension sends no referrer through its native link and search submit', async ({
  playwright,
  browserName,
  receiver,
}, testInfo) => {
  test.skip(browserName !== 'firefox', 'Firefox-only extension runtime');
  test.setTimeout(45_000);

  // Reuse WXT's existing web-ext installation tool, without new dependencies.
  // Playwright does not expose moz-extension pages, so use Firefox's own RDP.
  interface RemoteFirefox {
    client: {
      request<T>(request: string | Record<string, unknown>): Promise<T>;
    };
    installTemporaryAddon(
      path: string,
      openDevTools: boolean,
    ): Promise<unknown>;
    getInstalledAddon(id: string): Promise<{ manifestURL: string }>;
    disconnect(): void;
  }
  const extensionRequire = createRequire(
    resolve('apps/extension/package.json'),
  );
  const remoteModule = (await import(
    pathToFileURL(
      resolve(
        dirname(extensionRequire.resolve('web-ext')),
        'lib/firefox/remote.js',
      ),
    ).href
  )) as {
    connectWithMaxRetries(options: {
      port: number;
      maxRetries: number;
    }): Promise<RemoteFirefox>;
  };
  const reservation = createServer();
  const port = Number(new URL(await listen(reservation)).port);
  await close(reservation);
  const context = await playwright.firefox.launchPersistentContext(
    testInfo.outputPath('firefox-profile'),
    {
      args: ['-start-debugger-server', String(port)],
      firefoxUserPrefs: {
        'devtools.debugger.remote-enabled': true,
        'devtools.debugger.prompt-connection': false,
        'devtools.debugger.force-local': true,
      },
    },
  );
  let remote: RemoteFirefox | undefined;
  try {
    remote = await remoteModule.connectWithMaxRetries({ port, maxRetries: 30 });
    await remote.installTemporaryAddon(
      resolve('apps/extension/.output/firefox-mv3'),
      false,
    );
    const addon = await remote.getInstalledAddon('fff-start@local.invalid');
    const source = new URL('newtab.html', addon.manifestURL).href;
    const { tabs } = await remote.client.request<{
      tabs: { actor: string }[];
    }>('listTabs');
    const descriptor = tabs[0]?.actor;
    if (!descriptor) throw new Error('Firefox has no test tab');
    const visit = () =>
      remote!.client.request({
        to: descriptor,
        type: 'navigateTo',
        url: source,
        waitForLoad: true,
      });
    const evaluate = async (expression: string) => {
      const { frame } = await remote!.client.request<{
        frame: { webExtensionInspectedWindowActor: string };
      }>({ to: descriptor, type: 'getTarget' });
      const { evalResult } = await remote!.client.request<{
        evalResult: { value?: unknown; exceptionInfo?: unknown };
      }>({
        to: frame.webExtensionInspectedWindowActor,
        type: 'eval',
        webExtensionCallerInfo: {
          addonId: 'fff-start@local.invalid',
          url: addon.manifestURL,
        },
        expression,
        options: {},
      });
      if (evalResult.exceptionInfo)
        throw new Error(JSON.stringify(evalResult.exceptionInfo));
      return evalResult.value;
    };
    await visit();
    expect(await evaluate('location.href')).toBe(source);
    const favorite = `${receiver.origin}/collect/extension-favorite?raw=1#original`;
    const preferences = {
      schemaVersion: 2,
      themeMode: 'light',
      onlineSuggestions: false,
      navigation: {
        catalog: {
          categories: [{ id: 'privacy', name: '隐私测试', order: 0 }],
          sites: [
            {
              id: 'privacy-site',
              name: 'Privacy favorite',
              url: favorite,
              category: 'privacy',
              mark: 'P',
              tone: 'neutral',
              order: 0,
            },
          ],
        },
      },
    };
    await evaluate(
      `localStorage.setItem(${JSON.stringify(PREFERENCES_KEY)}, ${JSON.stringify(JSON.stringify(preferences))})`,
    );
    await visit();
    await expect
      .poll(() =>
        evaluate(
          `Boolean(document.querySelector('a[href*="extension-favorite"]'))`,
        ),
      )
      .toBe(true);
    expect(await evaluate('document.documentElement.dataset.theme')).toBe(
      'light',
    );
    expect(
      await evaluate(
        'document.querySelector("meta[name=color-scheme]").content',
      ),
    ).toBe('light');
    expect(
      await evaluate(
        'document.querySelector("head > script[src*=theme-init-]").type',
      ),
    ).toBe('');
    await evaluate(
      `document.querySelector('a[href*="extension-favorite"]').click()`,
    );
    await assertNoReferrer(receiver, favorite);

    await visit();
    const target = `${receiver.origin}/collect/extension-submit?raw=2#original`;
    await expect
      .poll(() => evaluate('Boolean(document.querySelector("input"))'))
      .toBe(true);
    await evaluate(`(() => {
      const input = document.querySelector('input');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(target)});
      input.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await expect
      .poll(() =>
        evaluate(
          `Boolean(document.querySelector('button[aria-label="清空搜索内容"]'))`,
        ),
      )
      .toBe(true);
    await evaluate('document.querySelector("button[type=submit]").click()');
    await assertNoReferrer(receiver, target);
  } finally {
    remote?.disconnect();
    await context.close();
  }
});
