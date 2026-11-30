import { expect, test, type Page } from '@playwright/test';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { PREFERENCES_KEY } from '../packages/core/src/preferences';
import { mockBookmarkSource } from '../tests/navigation-fixture';

const directory = resolve('.output/store-assets');
const groups = [
  [
    'work',
    '工作',
    [
      ['GitHub', 'github.com'],
      ['Linear', 'linear.app'],
      ['Notion', 'notion.so'],
      ['CodePen', 'codepen.io'],
    ],
  ],
  [
    'design',
    '设计',
    [
      ['Figma', 'figma.com'],
      ['Are.na', 'are.na'],
      ['Dribbble', 'dribbble.com'],
      ['Behance', 'behance.net'],
    ],
  ],
  [
    'reading',
    '阅读',
    [
      ['MDN', 'developer.mozilla.org'],
      ['Wikipedia', 'wikipedia.org'],
      ['NASA', 'nasa.gov'],
      ['Internet Archive', 'archive.org'],
    ],
  ],
] as const;
const catalog = {
  categories: groups.map(([id, name], order) => ({ id, name, order })),
  sites: groups.flatMap(([category, , sites]) =>
    sites.map(([name, host], order) => ({
      id: host,
      category,
      name,
      url: `https://${host}/`,
      order,
      mark: name[0],
      tone: 'neutral',
      logo: {
        type: 'brand',
        id:
          (
            {
              'Are.na': 'arena',
              MDN: 'mdnwebdocs',
              'Internet Archive': 'internetarchive',
            } as Record<string, string>
          )[name] ?? name.toLowerCase(),
      },
    })),
  ),
};

async function capture(
  page: Page,
  filename: string,
  width = 1280,
  height = 800,
) {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const buffer = await page.screenshot({
    path: resolve(directory, filename),
    animations: 'disabled',
  });
  expect(buffer.readUInt32BE(16)).toBe(width);
  expect(buffer.readUInt32BE(20)).toBe(height);
}

test.use({
  viewport: { width: 1280, height: 800 },
  deviceScaleFactor: 1,
  reducedMotion: 'reduce',
});
test('capture store screenshots and the small promotional tile', async ({
  page,
  baseURL,
}, info) => {
  expect(new URL(baseURL!).hostname).toBe('127.0.0.1');
  await mkdir(directory, { recursive: true });
  await page.route('**/*', (route) =>
    new URL(route.request().url()).origin === baseURL
      ? route.fallback()
      : route.abort(),
  );
  const bookmarks = mockBookmarkSource([
    {
      id: 'workspace',
      name: '工作空间',
      links: [
        {
          name: 'React 文档',
          url: 'https://react.dev/',
          mark: 'R',
          tone: 'neutral',
        },
        {
          name: 'CSS 参考',
          url: 'https://developer.mozilla.org/en-US/docs/Web/CSS',
          mark: 'C',
          tone: 'neutral',
        },
      ],
    },
    {
      id: 'reading',
      name: '待读文章',
      links: [
        {
          name: '浏览器开发文档',
          url: 'https://developer.chrome.com/',
          mark: 'D',
          tone: 'neutral',
        },
      ],
    },
  ]).replace("kind:'mock'", "kind:'extension'");
  // Only this synthetic browser context gets the fixture. Render the genuine
  // production bookmark view so the screenshot has the same geometry.
  await page.route('**/src/main.tsx*', async (route) => {
    const response = await route.fetch();
    const source = await response.text();
    const marker = /suggestionTransport:\s*["']same-origin["']/u;
    expect(source).toMatch(marker);
    await route.fulfill({
      response,
      body: source.replace(
        marker,
        (match) => `${match}, bookmarkSource: ${bookmarks}`,
      ),
    });
  });
  await page.addInitScript(
    ({ key, catalog }) => {
      if (!localStorage.getItem(key))
        localStorage.setItem(
          key,
          JSON.stringify({
            schemaVersion: 2,
            onboardingCompleted: true,
            themeMode: 'light',
            themePalette: 'nord',
            onlineSuggestions: false,
            backgroundSettings: { mode: 'solid', followTheme: true },
            greetingSettings: { mode: 'custom', customText: '从这里开始。' },
            navigation: {
              catalog,
              favoritesPercent: 60,
              openFolderIds: ['workspace'],
            },
          }),
        );
    },
    { key: PREFERENCES_KEY, catalog },
  );
  const search = page.getByRole('combobox', { name: '搜索或输入网址' });
  const update = async (patch: Record<string, unknown>) => {
    await page.evaluate(
      ({ key, patch }) => {
        localStorage.setItem(
          key,
          JSON.stringify({
            ...JSON.parse(localStorage.getItem(key)!),
            ...patch,
          }),
        );
      },
      { key: PREFERENCES_KEY, patch },
    );
    await page.reload();
  };
  await page.goto('/');
  await expect(search).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'GitHub', exact: true }),
  ).toBeVisible();
  await capture(page, '01-home-light.png');
  await update({
    themeMode: 'dark',
    themePalette: 'everforest',
    backgroundSettings: {
      mode: 'solid',
      followTheme: true,
      pattern: 'topography',
      patternOpacity: 24,
    },
  });
  await expect(
    page.locator('.start-page > [data-canvas-pattern="topography"]'),
  ).toBeVisible();
  await capture(page, '02-home-dark-pattern.png');
  await page.getByRole('button', { name: '展开导航', exact: true }).click();
  await expect(
    page.getByRole('button', { name: '收起导航', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Figma', exact: true }),
  ).toBeVisible();
  await capture(page, '03-expanded-board.png');
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await page.getByRole('button', { name: /更多配色/ }).click();
  await expect(
    page.getByRole('radio', { name: '深空', exact: true }),
  ).toBeVisible();
  await capture(page, '04-settings-themes.png');
  await update({
    onboardingCompleted: false,
    themeMode: 'light',
    themePalette: 'flexoki',
    backgroundSettings: { mode: 'solid', followTheme: true },
  });
  await expect(
    page.getByRole('dialog', { name: '欢迎使用 Oripel' }),
  ).toBeVisible();
  await capture(page, '05-onboarding-or-pel.png');

  const font = (
    await readFile(
      resolve('packages/ui/src/assets/fonts/VampiroOne-Regular.ttf'),
    )
  ).toString('base64');
  await page.goto('about:blank');
  await page.setViewportSize({ width: 440, height: 280 });
  await page.setContent(`
    <style>
      @font-face {font-family:Oripel; src:url(data:font/ttf;base64,${font}); font-display:block;}
      * {box-sizing:border-box;}
      body {margin:0; font-family:system-ui,sans-serif; color:#f7eee3; background:#232a2e;}
      main {position:relative; overflow:hidden; width:440px; height:280px; display:grid; align-content:center; padding:0 54px; background:radial-gradient(ellipse at 95% 5%, #4c6560, transparent 69%),#232a2e;}
      main::after {content:''; position:absolute; width:400px; height:230px; top:110px; left:244px; border-radius:36px; transform:rotate(-27deg); border:1px solid #84958a; box-shadow:0 0 0 17px #ffffff0a,0 0 0 34px #ffffff08,0 0 0 51px #ffffff06;}
      h1,p {position:relative; z-index:1; margin:0;}
      h1 {font:72px/1.05 Oripel,cursive; color:#f4c2a8;}
      p {font-size:16px; color:#f7eee3; margin-top:12px;}
    </style>
    <main><h1>Oripel</h1><p>A local-first new tab</p></main>
  `);
  await capture(page, 'promo-small-440x280.png', 440, 280);
  await info.attach('asset directory', {
    body: directory,
    contentType: 'text/plain',
  });
});
