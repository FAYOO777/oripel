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
  // Hide the dev-only mock hint without touching product source.
  await page.addInitScript(() => {
    const hint = 'Mock 测试书签';
    const scrub = () => {
      const walker = document.createTreeWalker(document, NodeFilter.SHOW_TEXT);
      const nodes: Text[] = [];
      while (walker.nextNode()) {
        const node = walker.currentNode as Text;
        if (node.data.includes(hint)) nodes.push(node);
      }
      for (const node of nodes) {
        const el = node.parentElement;
        if (el && el.textContent!.trim().startsWith(hint))
          el.style.display = 'none';
        else
          node.data = node.data.replace(/Mock 测试书签 · (非浏览器数据)?/u, '');
      }
    };
    new MutationObserver(scrub).observe(document, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    document.addEventListener('DOMContentLoaded', scrub);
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
            identity: {
              wordmark: 'Oripel',
              wordmarkColor: 'foreground',
              wordmarkFont: 'bruno-ace',
              tabTitle: '',
              favicon: null,
            },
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
  const identity = (wordmarkFont: string) => ({
    wordmark: 'Oripel',
    wordmarkColor: 'foreground',
    wordmarkFont,
    tabTitle: '',
    favicon: null,
  });
  await update({
    identity: identity('syncopate'),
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
  await update({
    identity: identity('orbitron'),
    themeMode: 'light',
    themePalette: 'catppuccin',
    backgroundSettings: { mode: 'solid', followTheme: true },
  });
  await page.getByRole('button', { name: '展开导航', exact: true }).click();
  await expect(
    page.getByRole('button', { name: '收起导航', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Figma', exact: true }),
  ).toBeVisible();
  await capture(page, '03-expanded-board.png');
  await update({
    identity: identity('audiowide'),
    themeMode: 'light',
    themePalette: 'rose-pine',
  });
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await page.getByRole('button', { name: /更多配色/ }).click();
  await expect(
    page.getByRole('radio', { name: '深空', exact: true }),
  ).toBeVisible();
  await capture(page, '04-settings-themes.png');
  await update({
    onboardingCompleted: false,
    identity: identity('bruno-ace'),
    themeMode: 'light',
    themePalette: 'flexoki',
    backgroundSettings: { mode: 'solid', followTheme: true },
  });
  await expect(
    page.getByRole('dialog', { name: '欢迎使用 Oripel' }),
  ).toBeVisible();
  await capture(page, '05-onboarding-or-pel.png');

  const geist = (
    await readFile(resolve('packages/ui/src/assets/fonts/Geist-Variable.woff2'))
  ).toString('base64');
  const logo = (
    await readFile(resolve('apps/extension/public/favicon.svg'))
  ).toString('base64');
  await page.goto('about:blank');
  await page.setViewportSize({ width: 440, height: 280 });
  await page.setContent(`
    <style>
      @font-face {font-family:Geist; font-weight:100 900; src:url(data:font/woff2;base64,${geist}); font-display:block;}
      * {box-sizing:border-box;}
      body {margin:0; font-family:Geist,sans-serif; color:#1d1d1d;}
      main {position:relative; overflow:hidden; width:440px; height:280px; background:#f6f4ef; display:flex; align-items:center; padding-left:34px;}
      .brand {width:176px; z-index:1;}
      .brand img {width:44px; height:44px; display:block; border-radius:12px; box-shadow:0 1px 2px #0002;}
      h1 {margin:18px 0 0; font-size:37px; line-height:1; font-weight:600; letter-spacing:-0.03em;}
      p {margin:10px 0 0; font-size:13.5px; color:#6b665e; letter-spacing:0.01em;}
      .card {position:absolute; left:226px; top:62px; width:236px; height:156px; border-radius:14px 0 0 14px; background:#fff; border:1px solid #dcd8cf; border-right:0; box-shadow:0 10px 30px #1d1d1d14, 0 1px 2px #1d1d1d10;}
      .rail {position:absolute; left:10px; top:14px; bottom:14px; width:30px; border-radius:10px; background:#f1eee8; border:1px solid #e3dfd6; display:grid; align-content:center; justify-items:center; gap:9px;}
      .rail i {display:block; width:12px; height:12px; border-radius:4px; background:#c9c4b8;}
      .rail i:first-child {background:#1d1d1d;}
      .search {position:absolute; left:58px; right:0; top:52px; height:30px; border-radius:15px 0 0 15px; background:#fff; border:1px solid #d6d1c6; border-right:0; box-shadow:0 2px 6px #1d1d1d0d; display:flex; align-items:center; padding-left:12px; gap:7px;}
      .search b {width:9px; height:9px; border:1.5px solid #8a857b; border-radius:50%;}
      .search span {height:4px; width:62px; border-radius:2px; background:#d8d4ca;}
      .row {position:absolute; left:58px; top:100px; display:flex; gap:9px;}
      .row u {display:block; width:30px; height:30px; border-radius:9px; background:#f1eee8; border:1px solid #e3dfd6;}
    </style>
    <main>
      <div class="brand"><img src="data:image/svg+xml;base64,${logo}" alt=""><h1>Oripel</h1><p>Local-first new tab</p></div>
      <div class="card"><div class="rail"><i></i><i></i><i></i></div><div class="search"><b></b><span></span></div><div class="row"><u></u><u></u><u></u><u></u></div></div>
    </main>
  `);
  await capture(page, 'promo-small-440x280.png', 440, 280);
  await info.attach('asset directory', {
    body: directory,
    contentType: 'text/plain',
  });
});
