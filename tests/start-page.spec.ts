import { expect, test } from '@playwright/test';
import { resolveDestination } from '../packages/core/src/search';

test('desktop navigation and bookmark folders are interactive', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: '你好，今天也从容一点。' }),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'GitHub', exact: true }),
  ).toHaveAttribute('href', 'https://github.com/');
  const workspace = page.getByRole('button', { name: '工作空间', exact: true });
  await workspace.click();
  await expect(workspace).toHaveAttribute('aria-expanded', 'false');
  await expect(
    page.getByRole('link', { name: 'MDN Web Docs', exact: true }),
  ).toBeHidden();
  await workspace.click();
  await expect(
    page.getByRole('link', { name: 'MDN Web Docs', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: '设计灵感', exact: true }).click();
  await expect(
    page.getByRole('link', { name: 'Are.na', exact: true }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test('collapsed icons remain compact on hover and folders can expand the sidebar', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: '折叠侧边栏', exact: true }).click();
  const sidebar = page.getByRole('complementary', { name: '资源侧边栏' });
  await sidebar.hover();
  await expect(sidebar).toHaveAttribute('data-expanded', 'false');
  await expect(sidebar).toHaveCSS('width', '48px');
  await page.getByRole('button', { name: '设计灵感', exact: true }).click();
  await expect(sidebar).toHaveAttribute('data-expanded', 'true');
  await expect(
    page.getByRole('link', { name: 'Are.na', exact: true }),
  ).toBeVisible();
});

test('hover expansion overlays the canvas and closes when the pointer leaves', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: '侧边栏模式', exact: true }).click();
  await page.getByRole('menuitemradio', { name: /^悬停展开/ }).click();
  await page.mouse.move(700, 100);
  const sidebar = page.getByRole('complementary', { name: '资源侧边栏' });
  await expect(sidebar).toHaveAttribute('data-expanded', 'false');
  await expect(sidebar).toHaveCSS('width', '48px');
  await expect(page.locator('[data-slot=sidebar-gap]')).toHaveCSS(
    'width',
    '48px',
  );
  const before = await page.getByRole('search').boundingBox();
  await page.getByRole('link', { name: 'GitHub', exact: true }).hover();
  await expect(sidebar).toHaveAttribute('data-expanded', 'true');
  const after = await page.getByRole('search').boundingBox();
  expect(after?.x).toBe(before?.x);
  await page.mouse.move(700, 100);
  await expect(sidebar).toHaveAttribute('data-expanded', 'false');
  await page.reload();
  await expect(sidebar).toHaveAttribute('data-expanded', 'false');
});

for (const [engine, hostname, pathname] of [
  ['Google', 'www.google.com', '/search'],
  ['Bing', 'www.bing.com', '/search'],
  ['DuckDuckGo', 'duckduckgo.com', '/'],
] as const) {
  test(`${engine} receives the encoded search query`, async ({ page }) => {
    await page.route(`https://${hostname}/**`, (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: '<title>Search destination</title>',
      }),
    );
    await page.goto('/');
    await page.getByRole('button', { name: /^切换搜索引擎/ }).click();
    await page
      .getByRole('menuitemradio', { name: engine, exact: true })
      .click();
    const input = page.getByRole('textbox', { name: '搜索或输入网址' });
    await expect(input).toBeFocused();
    await input.fill('开源 & React');
    await input.press('Enter');
    await page.waitForURL(`https://${hostname}/**`);
    const url = new URL(page.url());
    expect(url.pathname).toBe(pathname);
    expect(url.searchParams.get('q')).toBe('开源 & React');
  });
}

for (const [input, destination] of [
  [
    'https://example.com/docs?q=fff#start',
    'https://example.com/docs?q=fff#start',
  ],
  ['example.com/docs', 'https://example.com/docs'],
] as const) {
  test(`URL navigation: ${input}`, async ({ page }) => {
    await page.route('https://example.com/**', (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: '<title>URL destination</title>',
      }),
    );
    await page.goto('/');
    await page.getByRole('textbox', { name: '搜索或输入网址' }).fill(input);
    await page.getByRole('button', { name: '开始搜索或前往网址' }).click();
    await expect(page).toHaveURL(destination);
  });
}

test('appearance, engine and sidebar preferences survive reload', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: '更换背景' }).click();
  await page.getByRole('radio', { name: '使用松林背景' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('main')).toHaveCSS(
    'background-color',
    'rgb(29, 41, 36)',
  );
  await page.getByRole('button', { name: /^切换搜索引擎/ }).click();
  await page.getByRole('menuitemradio', { name: 'Bing', exact: true }).click();
  await page.getByRole('button', { name: '折叠侧边栏', exact: true }).click();
  await page.reload();
  await expect(page.getByRole('main')).toHaveCSS(
    'background-color',
    'rgb(29, 41, 36)',
  );
  await expect(
    page.getByRole('button', { name: '切换搜索引擎，当前 Bing' }),
  ).toBeVisible();
  await expect(page.getByRole('complementary')).toHaveAttribute(
    'data-expanded',
    'false',
  );
  await page.getByRole('button', { name: '更换背景' }).click();
  await page.getByRole('radio', { name: '使用雾隐山湖背景' }).click();
  await expect(page.getByTestId('canvas-background')).toHaveCSS(
    'background-image',
    /misty-lake/,
  );
});

test('mobile drawer traps focus, opens folders, dismisses and handles resize', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByRole('complementary')).toBeHidden();
  const trigger = page.getByRole('button', { name: '打开资源导航' });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'FFF Start' });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Shift+Tab');
  expect(
    await dialog.evaluate((node) => node.contains(document.activeElement)),
  ).toBe(true);
  await dialog.getByRole('button', { name: '设计灵感', exact: true }).click();
  await expect(
    dialog.getByRole('link', { name: 'Are.na', exact: true }),
  ).toBeVisible();
  await page.mouse.click(380, 400);
  await expect(dialog).toBeHidden();
  await trigger.click();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await page.setViewportSize({ width: 1000, height: 800 });
  await expect(dialog).toBeHidden();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(dialog).toBeHidden();
});

test('narrow screens have no horizontal overflow and keep search usable', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/');
  await expect(page.getByRole('search')).toBeVisible();
  const width = await page.evaluate(() => ({
    document: document.documentElement.scrollWidth,
    viewport: window.innerWidth,
  }));
  expect(width.document).toBeLessThanOrEqual(width.viewport);
  await expect(
    page.getByRole('button', { name: '开始搜索或前往网址' }),
  ).toBeDisabled();
  await page.getByRole('textbox', { name: '搜索或输入网址' }).fill('FFF');
  await expect(
    page.getByRole('button', { name: '开始搜索或前往网址' }),
  ).toBeEnabled();
});

test('keyboard shortcut focuses search and missing storage does not break the page', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get: () => {
        throw new DOMException('Storage disabled', 'SecurityError');
      },
    });
  });
  await page.goto('/');
  await page.keyboard.press('Control+k');
  await expect(
    page.getByRole('textbox', { name: '搜索或输入网址' }),
  ).toBeFocused();
  await page.getByRole('button', { name: '更换背景' }).click();
  await page.getByRole('radio', { name: '使用墨黑背景' }).click();
  await expect(page.getByRole('main')).toHaveCSS(
    'background-color',
    'rgb(21, 24, 25)',
  );
});

test('Chinese IME confirmation does not submit search', async ({ page }) => {
  await page.goto('/');
  const input = page.getByRole('textbox', { name: '搜索或输入网址' });
  await input.fill('中文输入');
  const accepted = await input.evaluate((node) =>
    node.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        code: 'Enter',
        isComposing: true,
        bubbles: true,
        cancelable: true,
      }),
    ),
  );
  expect(accepted).toBe(false);
  await expect(page).toHaveURL('http://192.168.5.112:5173/');
  await expect(input).toHaveValue('中文输入');
});

test('blank input does nothing and non-web schemes remain search text', () => {
  expect(resolveDestination('  ', 'google')).toBeNull();
  const destination = resolveDestination('javascript:alert(1)', 'google');
  expect(new URL(destination!).hostname).toBe('www.google.com');
  expect(new URL(destination!).searchParams.get('q')).toBe(
    'javascript:alert(1)',
  );
  expect(resolveDestination('http://192.168.5.112:5173', 'bing')).toBe(
    'http://192.168.5.112:5173/',
  );
});
