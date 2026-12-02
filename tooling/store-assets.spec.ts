import { expect, test, type Page } from '@playwright/test';
import { mkdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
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
  browser,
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
  const brunoAce = (
    await readFile(
      resolve(
        'packages/ui/node_modules/@fontsource/bruno-ace/files/bruno-ace-latin-400-normal.woff2',
      ),
    )
  ).toString('base64');
  const logo = (
    await readFile(resolve('apps/extension/public/favicon.svg'))
  ).toString('base64');
  const shot = async (name: string) =>
    (await readFile(resolve(directory, name))).toString('base64');
  const light = await shot('01-home-light.png');
  const dark = await shot('02-home-dark-pattern.png');
  // Same hero-patterns topography the product canvas uses.
  const uiRequire = createRequire(resolve('packages/ui/package.json'));
  const { topography } = uiRequire('hero-patterns') as {
    topography: (color: string, opacity: number) => string;
  };
  const contour = topography('#1d2433', 1);
  const dots = ['#af3029', '#5e81ac', '#66800b', '#907aa9']
    .map((color) => `<i style="background:${color}"></i>`)
    .join('');
  // Render the tile at 2x DPR, then downsample to the exact store size.
  const hd = await browser.newContext({
    viewport: { width: 440, height: 280 },
    deviceScaleFactor: 2,
  });
  const tile = await hd.newPage();
  await tile.setContent(`
    <style>
      @font-face {font-family:Geist; font-weight:100 900; src:url(data:font/woff2;base64,${geist}); font-display:block;}
      @font-face {font-family:'Bruno Ace'; font-weight:400; src:url(data:font/woff2;base64,${brunoAce}) format('woff2'); font-display:block;}
      * {box-sizing:border-box;}
      body {margin:0; font-family:Geist,sans-serif; color:#1b1d21;}
      main {position:relative; overflow:hidden; width:440px; height:280px; background:linear-gradient(135deg,#f8f7f4 0%,#f4f4f3 45%,#eef1f6 100%);}
      main::before {content:''; position:absolute; inset:0; background-image:${contour}; background-size:420px 420px; opacity:0.06;}
      .brand {position:absolute; left:32px; top:50%; transform:translateY(-50%); z-index:2;}
      .brand img {width:40px; height:40px; display:block; border-radius:11px; box-shadow:0 1px 2px #0000001f, 0 4px 10px #0000000f;}
      h1 {margin:15px 0 0; font-family:'Bruno Ace',sans-serif; font-size:28px; line-height:1.1; font-weight:700; font-synthesis:weight; letter-spacing:0.03em; color:#17191d;}
      p {margin:8px 0 0; font-size:12px; font-weight:450; color:#686c74; letter-spacing:0.005em;}
      .dots {display:flex; gap:7px; margin-top:20px;}
      .dots i {width:7px; height:7px; border-radius:50%; box-shadow:inset 0 0 0 0.5px #0000001a;}
      .card {position:absolute; width:300px; height:240px; border-radius:12px; overflow:hidden;}
      .card img {display:block; width:448px; height:280px;}
      .back {left:180px; top:58px; box-shadow:0 0 0 1px #ffffff1f, 0 6px 18px #10141a29;}
      .front {left:196px; top:74px; background:#fff; box-shadow:0 0 0 1px #10141a14, 0 1px 2px #10141a14, 0 8px 18px #10141a14, 0 24px 48px #10141a1f;}
      .front::after {content:''; position:absolute; inset:0; border-radius:12px; box-shadow:inset 0 0 0 1px #ffffffb3; pointer-events:none;}
    </style>
    <main>
      <div class="brand"><img src="data:image/svg+xml;base64,${logo}" alt=""><h1>Oripel</h1><p>Local-first new tab</p><div class="dots">${dots}</div></div>
      <div class="card back"><img src="data:image/png;base64,${dark}" alt=""></div>
      <div class="card front"><img src="data:image/png;base64,${light}" alt=""></div>
    </main>
  `);
  await tile.evaluate(() => document.fonts.ready.then(() => undefined));
  const hires = (await tile.screenshot({ animations: 'disabled' })).toString(
    'base64',
  );
  await hd.close();
  await page.goto('about:blank');
  await page.setViewportSize({ width: 440, height: 280 });
  await page.setContent(
    `<style>body{margin:0}canvas{display:block}</style><canvas width="440" height="280"></canvas>`,
  );
  await page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const context = document.querySelector('canvas')!.getContext('2d')!;
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, 440, 280);
  }, hires);
  await capture(page, 'promo-small-440x280.png', 440, 280);
  await info.attach('asset directory', {
    body: directory,
    contentType: 'text/plain',
  });
});
