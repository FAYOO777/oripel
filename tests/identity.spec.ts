import { readFile } from 'node:fs/promises';
import { test, expect, type Page } from './app-test';
import {
  DEFAULT_PREFERENCES,
  PREFERENCES_KEY,
  parsePreferences,
} from '../packages/core/src/preferences';
import {
  isValidWordmarkColor,
  parseIdentitySettings,
  parseWordmarkColor,
  resolveWordmarkColor,
  validateIdentityText,
  validateWordmark,
} from '../packages/core/src/identity';
import { enterSettings } from './settings-helpers';
import { recordContentHandoff } from './content-motion-helpers';

const controls = (page: Page) => page.locator('#settings-page-identity');
async function select(page: Page, name: string, id: string) {
  await expect(
    page.getByRole('dialog', { name: 'Oripel', exact: true }),
  ).toBeHidden();
  if (!(await page.getByRole('navigation', { name: '设置导航' }).isVisible()))
    await page
      .getByRole('button', { name: '打开设置导航', exact: true })
      .click();
  await page
    .getByRole('navigation', { name: '设置导航' })
    .getByRole('button', { name, exact: true })
    .click();
  await expect(page.locator(`#settings-title-${id}`)).toBeFocused();
  await expect(page.locator('.settings-content')).toHaveAttribute(
    'data-content-phase',
    'idle',
  );
}
async function seed(page: Page) {
  await page.addInitScript(
    ({ key, value }) => {
      if (!localStorage.getItem(key))
        localStorage.setItem(key, JSON.stringify(value));
    },
    {
      key: PREFERENCES_KEY,
      value: {
        ...DEFAULT_PREFERENCES,
        schemaVersion: 2,
        onlineSuggestions: false,
        futureIdentity: { preserve: true },
      },
    },
  );
  await page.goto('/');
}
async function open(page: Page) {
  await enterSettings(page);
  await select(page, '名称与图标', 'identity');
}
async function read(page: Page) {
  return page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)!),
    PREFERENCES_KEY,
  );
}

// Canvas-created fixtures have real decodable pixel data; each ICO size has a
// different color so the test catches a largest-frame-only implementation.
async function fixtures(page: Page) {
  return page.evaluate(async () => {
    const png = async (size: number, color: string) => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      canvas.getContext('2d')!.fillStyle = color;
      canvas.getContext('2d')!.fillRect(0, 0, size, size);
      return new Uint8Array(
        await (
          await new Promise<Blob>((r) =>
            canvas.toBlob((b) => r(b!), 'image/png'),
          )
        ).arrayBuffer(),
      );
    };
    const parts = await Promise.all([
      png(16, 'red'),
      png(32, 'lime'),
      png(48, 'blue'),
    ]);
    const ico = (frames: Uint8Array[], sizes: number[]) => {
      const out = new Uint8Array(
        6 + frames.length * 16 + frames.reduce((sum, p) => sum + p.length, 0),
      );
      const view = new DataView(out.buffer);
      view.setUint16(2, 1, true);
      view.setUint16(4, frames.length, true);
      let start = 6 + frames.length * 16;
      frames.forEach((frame, i) => {
        const offset = 6 + i * 16;
        out[offset] = out[offset + 1] = sizes[i]!;
        view.setUint16(offset + 4, 1, true);
        view.setUint16(offset + 6, 32, true);
        view.setUint32(offset + 8, frame.length, true);
        view.setUint32(offset + 12, start, true);
        out.set(frame, start);
        start += frame.length;
      });
      return [...out];
    };
    const dib = (size: number) => {
      const bytes = new Uint8Array(
          40 + size * size * 4 + Math.ceil(size / 32) * 4 * size,
        ),
        v = new DataView(bytes.buffer);
      v.setUint32(0, 40, true);
      v.setInt32(4, size, true);
      v.setInt32(8, size * 2, true);
      v.setUint16(12, 1, true);
      v.setUint16(14, 32, true);
      for (let i = 40; i < 40 + size * size * 4; i += 4) {
        bytes[i] = 255;
        bytes[i + 3] = 255;
      }
      return bytes;
    };
    return {
      png: [...(await png(128, 'purple'))],
      ico: ico(parts, [16, 32, 48]),
      missing: ico(parts.slice(0, 2), [16, 32]),
      broken: ico([parts[0]!, parts[1]!, new Uint8Array(40)], [16, 32, 48]),
      dib: ico([16, 32, 48].map(dib), [16, 32, 48]),
      wrongSize: ico(parts, [16, 32, 64]),
    };
  });
}
const svg =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g"><stop stop-color="red"/><stop offset="1" stop-color="blue"/></linearGradient><clipPath id="c"><circle cx="32" cy="32" r="30"/></clipPath></defs><rect width="64" height="64" fill="url(#g)" clip-path="url(#c)"/></svg>';
async function upload(
  page: Page,
  data: number[] | string,
  name: string,
  mimeType: string,
) {
  await controls(page)
    .getByLabel('上传标签页图标')
    .setInputFiles({
      name,
      mimeType,
      buffer: typeof data === 'string' ? Buffer.from(data) : Buffer.from(data),
    });
  await expect(controls(page).getByRole('status')).toBeEmpty();
}

test('old preferences, nested unknown fields, Unicode limits remain compatible', () => {
  expect(parseIdentitySettings(parsePreferences(null).identity)).toEqual({
    tabTitle: '',
    wordmark: '',
    wordmarkColor: '',
    wordmarkFont: '',
    favicon: null,
  });
  expect(parseWordmarkColor('')).toBe('');
  expect(parseWordmarkColor('foreground')).toBe('foreground');
  expect(parseWordmarkColor('#36C')).toBe('#3366cc');
  expect(parseWordmarkColor('red')).toBeNull();
  expect(isValidWordmarkColor('#a93f3f')).toBe(true);
  expect(isValidWordmarkColor('javascript:alert(1)')).toBe(false);
  expect(resolveWordmarkColor('')).toBeUndefined();
  expect(resolveWordmarkColor('foreground')).toBe('var(--sidebar-foreground)');
  expect(resolveWordmarkColor('#3b82a6')).toBe('#3b82a6');
  const parsed = parsePreferences(
    JSON.stringify({
      ...DEFAULT_PREFERENCES,
      future: 42,
      identity: {
        tabTitle: '中文😀',
        wordmark: '历史中文',
        favicon: null,
        future: 7,
      },
    }),
  );
  expect(parsed).toMatchObject({
    future: 42,
    identity: { future: 7, tabTitle: '中文😀', wordmark: '历史中文' },
  });
  expect(validateIdentityText('😀'.repeat(60), 60).valid).toBe(true);
  expect(validateIdentityText('😀'.repeat(61), 60).valid).toBe(false);
  expect(validateWordmark('My Start').valid).toBe(true);
  expect(validateWordmark(' '.repeat(24)).valid).toBe(true);
  for (const invalid of [
    '中文',
    'Start2',
    'Hi!',
    'A\tB',
    'Start\n',
    'A\u00a0B',
    'W'.repeat(25),
  ])
    expect(validateWordmark(invalid).valid).toBe(false);
});

test('navigation, independent text drafts, simulated IME, persistence and shared wordmark', async ({
  page,
  context,
  browserName,
}, info) => {
  await seed(page);
  await page.evaluate(() => {
    const key = 'oripel:preferences:v2';
    const saved = JSON.parse(localStorage.getItem(key)!);
    saved.identity = {
      tabTitle: '',
      wordmark: '历史中文',
      favicon: null,
      future: 'kept',
    };
    localStorage.setItem(key, JSON.stringify(saved));
  });
  await page.reload();
  const legacyRaw = await page.evaluate(() =>
    localStorage.getItem('oripel:preferences:v2'),
  );
  await expect(page.locator('.brand-wordmark').first()).toHaveText('历史中文');
  await open(page);
  expect(
    await page.evaluate(() => localStorage.getItem('oripel:preferences:v2')),
  ).toBe(legacyRaw);
  const title = controls(page).getByRole('textbox', {
      name: '标签页名称',
      exact: true,
    }),
    wordmark = controls(page).getByRole('textbox', {
      name: '导航岛顶部文字',
      exact: true,
    });
  await title.fill('我的标签 😀');
  await expect(page).toHaveTitle('我的标签 😀');
  expect((await read(page)).identity).toMatchObject({
    wordmark: '历史中文',
    future: 'kept',
  });
  await expect(
    controls(page).getByText('已保留此前保存的文字。', { exact: false }),
  ).toBeVisible();
  const backup = await page.evaluate(async () => {
    const base = '/@fs/root/fff-start/packages/core/src/';
    const { exportBackup, inspectBackup } = await import(base + 'backup.ts');
    const { parsePreferences } = await import(base + 'preferences.ts');
    const { DEFAULT_SAVE_STATUS } = await import(
      base + 'preferences-storage.ts'
    );
    const raw = localStorage.getItem('oripel:preferences:v2');
    const result = await exportBackup(() => ({
      preferences: parsePreferences(raw),
      status: DEFAULT_SAVE_STATUS,
    }));
    await inspectBackup(result.blob);
    return raw === localStorage.getItem('oripel:preferences:v2');
  });
  expect(backup).toBe(true);
  await wordmark.fill('W'.repeat(24));
  await expect(page.locator('.home-preview-canvas .brand-wordmark')).toHaveText(
    'W'.repeat(24),
  );
  const brand = page.locator('.home-preview-canvas .brand-wordmark');
  expect(
    await brand.evaluate((el) => ({
      height: getComputedStyle(el).height,
      overflow: getComputedStyle(el).textOverflow,
      font: getComputedStyle(el).fontFamily,
      size: getComputedStyle(el).fontSize,
      lineHeight: getComputedStyle(el).lineHeight,
    })),
  ).toMatchObject({
    height: '32px',
    overflow: 'ellipsis',
    font: /Bruno Ace/,
    size: '19px',
    lineHeight: '32px',
  });
  await expect(brand).toHaveAttribute('title', 'W'.repeat(24));
  await page.evaluate(() => document.fonts.ready);
  const font = await brand.evaluate((el) => {
    const ctx = document.createElement('canvas').getContext('2d')!;
    ctx.font = `19px ${getComputedStyle(el).fontFamily}`;
    const actual = ctx.measureText('My Start').width;
    ctx.font = '26px cursive';
    return {
      loaded: [...document.fonts].some(
        (face) =>
          face.family.replaceAll('"', '').replaceAll("'", '') ===
            'Vampiro One' && face.status === 'loaded',
      ),
      actual,
      fallback: ctx.measureText('My Start').width,
      clipped: el.scrollWidth > el.clientWidth,
    };
  });
  expect(font.loaded).toBe(true);
  expect(font.actual).not.toBe(font.fallback);
  expect(font.clipped).toBe(true);
  await info.attach('loaded-wordmark-font', {
    body: JSON.stringify(font),
    contentType: 'application/json',
  });
  if (browserName === 'chromium') {
    const cdp = await context.newCDPSession(page);
    await cdp.send('DOM.enable');
    await cdp.send('CSS.enable');
    const { root } = await cdp.send('DOM.getDocument');
    const { nodeId } = await cdp.send('DOM.querySelector', {
      nodeId: root.nodeId,
      selector: '.brand-wordmark',
    });
    const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
    expect(
      fonts.some(
        (face) =>
          face.familyName === 'Bruno Ace' &&
          face.isCustomFont &&
          face.glyphCount > 0,
      ),
    ).toBe(true);
    await info.attach('rendered-wordmark-fonts', {
      body: JSON.stringify(fonts),
      contentType: 'application/json',
    });
    await cdp.detach();
  }
  for (const invalid of ['导航中文', 'Start2', 'Hi!', 'A\tB', 'W'.repeat(25)]) {
    await wordmark.fill(invalid);
    await expect(wordmark).toHaveValue(invalid);
    await expect(wordmark).toHaveAttribute('aria-invalid', 'true');
    expect((await read(page)).identity.wordmark).toBe('W'.repeat(24));
    await expect(controls(page).locator('#identity-wordmark-error')).toHaveText(
      '尚未保存：仅支持英文字母和空格，最多 24 个字符。此前有效值继续生效。',
    );
  }
  await wordmark.fill('  My Start  ');
  await expect(brand).toHaveText('My Start');
  expect((await read(page)).identity.wordmark).toBe('  My Start  ');
  await wordmark.focus();
  await wordmark.evaluate((el) =>
    el.dispatchEvent(
      new CompositionEvent('compositionstart', { bubbles: true }),
    ),
  );
  await wordmark.evaluate((el) => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )!.set!.call(el, '组合中文');
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect(wordmark).toHaveAttribute('aria-invalid', 'false');
  expect((await read(page)).identity.wordmark).toBe('  My Start  ');
  await wordmark.evaluate((el) =>
    el.dispatchEvent(
      new CompositionEvent('compositionend', {
        data: '组合中文',
        bubbles: true,
      }),
    ),
  );
  await expect(wordmark).toHaveValue('组合中文');
  await expect(wordmark).toHaveAttribute('aria-invalid', 'true');
  expect((await read(page)).identity.wordmark).toBe('  My Start  ');
  await wordmark.fill('   ');
  await expect(brand).toHaveText('Oripel');
  await wordmark.fill('');
  expect((await read(page)).identity.wordmark).toBe('');

  await title.focus();
  await title.evaluate((el) =>
    el.dispatchEvent(
      new CompositionEvent('compositionstart', { data: '', bubbles: true }),
    ),
  );
  await title.evaluate((el) => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )!.set!.call(el, '正在组合');
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect(page).toHaveTitle('我的标签 😀');
  await title.evaluate((el) =>
    el.dispatchEvent(
      new CompositionEvent('compositionend', {
        data: '正在组合',
        bubbles: true,
      }),
    ),
  );
  await expect(page).toHaveTitle('正在组合');
  await title.fill('😀'.repeat(61));
  await expect(title).toHaveAttribute('aria-invalid', 'true');
  await expect(page).toHaveTitle('正在组合');
  await controls(page)
    .locator('section[aria-label="标签页名称"]')
    .getByRole('button', { name: '恢复名称' })
    .click();
  await expect(title).toHaveValue('');
  await expect(page).toHaveTitle('Oripel Tab');
  await title.fill('跨标签同步');
  const other = await context.newPage();
  await other.goto('/');
  await expect(other).toHaveTitle('跨标签同步');
  await wordmark.fill('Shared Start');
  await expect(other.locator('.brand-wordmark').first()).toHaveText(
    'Shared Start',
  );
  await title.fill('');
  await expect(other).toHaveTitle('Oripel Tab');
  await page.reload();
  await expect(page).toHaveTitle('Oripel Tab');
  await open(page);
  await expect(wordmark).toHaveValue('Shared Start');
  await select(page, '网站与分类', 'sites');
  await expect(
    page.locator('.management-navigation-island .brand-wordmark'),
  ).toHaveText('Shared Start');
  await select(page, '名称与图标', 'identity');
  await controls(page)
    .locator('section[aria-label="导航岛顶部文字"]')
    .getByRole('button', { name: '恢复顶部文字' })
    .click();
  await expect(brand).toHaveText('Oripel');
  await expect(brand).not.toHaveClass(/brand-wordmark-custom/);
  expect((await read(page)).futureIdentity).toEqual({ preserve: true });
  await page.screenshot({ path: info.outputPath('identity-page.png') });
});

test('personalization group keeps preview, divider and natural opacity through all new boundaries', async ({
  page,
}, info) => {
  await seed(page);
  await enterSettings(page);
  const preview = page.getByTestId('home-preview'),
    original = await preview.elementHandle();
  for (const [name, id] of [
    ['名称与图标', 'identity'],
    ['欢迎语', 'greeting'],
    ['主题与布局', 'appearance'],
    ['名称与图标', 'identity'],
  ] as const) {
    const frames = await recordContentHandoff(
      page.locator('.settings-content'),
      '.settings-page',
      () =>
        page
          .getByRole('navigation', { name: '设置导航' })
          .getByRole('button', { name, exact: true })
          .click(),
      '.settings-personalization-preview',
    );
    const visible = frames.filter((f) => f.companionVisible);
    expect(visible.length).toBeGreaterThan(2);
    expect(visible.every((f) => f.companionOpacity === 1)).toBe(true);
    expect(await preview.evaluate((node, old) => node === old, original)).toBe(
      true,
    );
    await expect(page.locator(`#settings-title-${id}`)).toBeFocused();
    await info.attach(id, {
      body: JSON.stringify(frames),
      contentType: 'application/json',
    });
  }
  await expect(page.locator('.settings-header-divider')).toHaveCount(1);
  await expect(page.locator('#settings-page-appearance')).toHaveAttribute(
    'inert',
    '',
  );
  await select(page, '通用', 'general');
  await select(page, '名称与图标', 'identity');
  expect(await preview.evaluate((node, old) => node === old, original)).toBe(
    true,
  );
});

test('SVG, PNG, PNG/DIB ICO frames, rejection, replacement, backup and cross-tab favicon', async ({
  page,
  context,
}, info) => {
  // Exercise the actual extension's head in the isolated Vite preview.
  const extensionHtml = await readFile(
    'apps/extension/src/entrypoints/newtab/index.html',
    'utf8',
  );
  const extensionIcons = extensionHtml
    .match(/<link\s+rel="icon"[^>]*>/gu)!
    .join('\n');
  await context.route(/http:\/\/127\.0\.0\.1:\d+\/$/u, async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      body: (await response.text()).replace(
        /<link rel="icon"[^>]*>/u,
        extensionIcons,
      ),
    });
  });
  await context.route(
    /\/(?:icon-\d+|favicon-(?:dark|light)-\d+)\.png$/u,
    (route) =>
      route.fulfill({
        path:
          'apps/extension/public/' +
          new URL(route.request().url()).pathname.slice(1),
        contentType: 'image/png',
      }),
  );
  await context.addInitScript(() => {
    document.addEventListener(
      'readystatechange',
      function rememberInitialIcons() {
        if (document.readyState !== 'interactive') return;
        document.removeEventListener('readystatechange', rememberInitialIcons);
        for (const link of document.head.querySelectorAll('link[rel="icon"]'))
          link.setAttribute('data-parsed-icon', '');
      },
    );
  });
  const sizes = [16, 32, 48] as const;
  const icons = (tab: Page) => tab.locator('head link[rel="icon"]');
  async function expectDefaults(tab: Page) {
    await expect(icons(tab)).toHaveCount(6);
    for (const theme of ['light', 'dark']) {
      for (const size of sizes) {
        const link = tab.locator(
          `head link[rel="icon"][media="(prefers-color-scheme: ${theme})"][sizes="${size}x${size}"]`,
        );
        await expect(link).toHaveAttribute('type', 'image/png');
        await expect(link).toHaveAttribute(
          'href',
          new RegExp(`/favicon-${theme}-${size}\\.png$`),
        );
      }
    }
  }
  async function expectCustom(tab: Page) {
    await expect(icons(tab)).toHaveCount(3);
    for (const [index, size] of sizes.entries()) {
      await expect(icons(tab).nth(index)).toHaveAttribute(
        'sizes',
        `${size}x${size}`,
      );
      await expect(icons(tab).nth(index)).toHaveAttribute('href', /^blob:/u);
      await expect(icons(tab).nth(index)).not.toHaveAttribute('media', /.+/u);
    }
  }
  await seed(page);
  await open(page);
  await expectDefaults(page);
  await expect(page.locator('head link[data-parsed-icon]')).toHaveCount(6);
  const tiles = await icons(page).evaluateAll(async (links) => {
    return Promise.all(
      links.map(async (link) => {
        const image = new Image();
        image.src = (link as HTMLLinkElement).href;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(image, 0, 0);
        const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const center =
          (Math.floor(canvas.height / 2) * canvas.width +
            Math.floor(canvas.width / 2)) *
            4 +
          3;
        const opaque = data.findIndex(
          (channel, index) => index % 4 === 3 && channel === 255,
        );
        return {
          theme: image.src.includes('favicon-dark') ? 'dark' : 'light',
          size: canvas.width,
          height: canvas.height,
          cornerAlpha: data[3],
          centerAlpha: data[center],
          ink: [...data.slice(opaque - 3, opaque)],
        };
      }),
    );
  });
  for (const tile of tiles) {
    expect(sizes).toContain(tile.size);
    expect(tile.height).toBe(tile.size);
    expect(tile.cornerAlpha).toBe(0);
    expect(tile.centerAlpha).toBe(0);
    expect(tile.ink).toEqual(
      tile.theme === 'dark' ? [245, 245, 245] : [29, 29, 29],
    );
  }
  await expect(
    controls(page)
      .getByRole('region', { name: '浏览器标签页示意' })
      .getByRole('img', { name: '32px 图标', exact: true })
      .first(),
  ).toHaveAttribute('src', /\/default-favicon\.png$/u);
  const data = await fixtures(page);
  await upload(page, data.png, 'picture.png', 'image/png');
  await expect(controls(page).getByRole('alert')).toHaveCount(0);
  const original = (await read(page)).identity.favicon;
  await expectCustom(page);
  const other = await context.newPage();
  await other.goto('/');
  await expectCustom(other);
  for (const [content, name, mime, message] of [
    [
      svg.replace('<defs>', '<image href="https://example.org/a.png"/><defs>'),
      'external.svg',
      'image/svg+xml',
      'image',
    ],
    [
      svg.replace('<defs>', '<script>alert(1)</script><defs>'),
      'script.svg',
      'image/svg+xml',
      'script',
    ],
    [
      svg.replace('<defs>', '<g onclick="a()"/><defs>'),
      'event.svg',
      'image/svg+xml',
      '事件',
    ],
    [svg.replace('64 64', '64 32'), 'rectangle.svg', 'image/svg+xml', '正方形'],
    [data.missing, 'missing.ico', 'image/x-icon', '48×48'],
    [data.broken, 'broken.ico', 'image/x-icon', '48×48'],
    [data.wrongSize, 'wrong.ico', 'image/x-icon', '64×64'],
    [data.png.slice(0, 50), 'truncated.png', 'image/png', '不完整'],
    ['not an image', 'fake.png', 'image/png', 'SVG XML'],
  ] as const) {
    await upload(
      page,
      typeof content === 'string' ? content : [...content],
      name,
      mime,
    );
    await expect(controls(page).getByRole('alert')).toContainText(message);
    expect((await read(page)).identity.favicon).toEqual(original);
  }
  await upload(page, svg, 'gradient.svg', 'image/svg+xml');
  await expect(controls(page).getByRole('alert')).toHaveCount(0);
  await upload(page, data.dib, 'dib.ico', 'image/x-icon');
  await expect(controls(page).getByRole('alert')).toHaveCount(0);
  await upload(page, data.ico, 'colors.ico', 'image/x-icon');
  await expect(controls(page).getByRole('alert')).toHaveCount(0);
  const colors = await page.evaluate(async () => {
    const modulePath = '/@fs/root/fff-start/packages/core/src/';
    const { db } = await import(modulePath + 'storage.ts');
    const p = JSON.parse(localStorage.getItem('oripel:preferences:v2')!);
    const result = [];
    for (const size of [16, 32, 48]) {
      const { blob } = await db.websiteIcons.get(p.identity.favicon[size]);
      const image = await createImageBitmap(blob),
        c = document.createElement('canvas');
      c.width = c.height = size;
      c.getContext('2d')!.drawImage(image, 0, 0);
      result.push([...c.getContext('2d')!.getImageData(0, 0, 1, 1).data]);
      image.close();
    }
    return result;
  });
  expect(colors).toEqual([
    [255, 0, 0, 255],
    [0, 255, 0, 255],
    [0, 0, 255, 255],
  ]);
  await expectCustom(other);
  await page.reload();
  await expectCustom(page);
  await open(page);
  const backup = await page.evaluate(async () => {
    const core = '/@fs/root/fff-start/packages/core/src/';
    const { exportBackup, inspectBackup } = await import(core + 'backup.ts');
    const { parsePreferences } = await import(core + 'preferences.ts');
    const raw = localStorage.getItem('oripel:preferences:v2');
    const state = () => ({
      preferences: parsePreferences(raw),
      status: {
        state: 'saved',
        hasUnsavedChanges: false,
        readError: null,
        writeError: null,
        protectionError: null,
      },
    });
    const result = await exportBackup(state);
    const summary = await inspectBackup(result.blob);
    return {
      summary,
      unchanged: raw === localStorage.getItem('oripel:preferences:v2'),
      bytes: [...new Uint8Array(await result.blob.arrayBuffer())],
    };
  });
  expect(backup.unchanged).toBe(true);
  expect(backup.summary.logos).toBe(12);
  await info.attach('identity.oripelbackup', {
    body: Buffer.from(backup.bytes),
    contentType: 'application/zip',
  });
  await controls(page)
    .locator('section[aria-label="标签页图标"]')
    .getByRole('button', { name: '恢复图标' })
    .click();
  for (const tab of [page, other]) await expectDefaults(tab);
  await page.reload();
  await expectDefaults(page);

  await page.evaluate(async (bytes) => {
    const core = '/@fs/root/fff-start/packages/core/src/';
    const ui = '/@fs/root/fff-start/packages/ui/src/lib/';
    const { restoreBackup } = await import(core + 'backup.ts');
    const { readPreferenceBackupState, refreshPreferences } = await import(
      ui + 'use-preferences.ts'
    );
    await restoreBackup(new Blob([new Uint8Array(bytes)]), {
      readState: readPreferenceBackupState,
    });
    refreshPreferences();
  }, backup.bytes);
  for (const tab of [page, other]) await expectCustom(tab);
});

test('superseded upload and restore cannot publish late frames; save failure retains retryable resources', async ({
  page,
}) => {
  await seed(page);
  await open(page);
  const data = await fixtures(page);
  // Delay the first decode while preserving real decoder behavior.
  await page.evaluate(() => {
    const original = HTMLImageElement.prototype.decode;
    let first = true;
    HTMLImageElement.prototype.decode = async function () {
      if (first) {
        first = false;
        await new Promise((r) => setTimeout(r, 500));
      }
      return original.call(this);
    };
  });
  const file = controls(page).getByLabel('上传标签页图标');
  await file.setInputFiles({
    name: 'first.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from(svg),
  });
  await upload(page, data.png, 'last.png', 'image/png');
  const selected = (await read(page)).identity.favicon;
  await page.waitForTimeout(650);
  expect((await read(page)).identity.favicon).toEqual(selected);
  await page.evaluate(() => {
    const original = HTMLImageElement.prototype.decode;
    HTMLImageElement.prototype.decode = async function () {
      await new Promise((r) => setTimeout(r, 300));
      return original.call(this);
    };
  });
  await file.setInputFiles({
    name: 'slow.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from(svg),
  });
  await controls(page)
    .locator('section[aria-label="标签页图标"]')
    .getByRole('button', { name: '恢复图标' })
    .click();
  await page.waitForTimeout(500);
  expect((await read(page)).identity.favicon).toBeNull();
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'oripel:preferences:v2')
        throw new DOMException('test quota', 'QuotaExceededError');
      original.call(this, key, value);
    };
  });
  await upload(page, data.png, 'quota.png', 'image/png');
  await expect(page.getByTestId('preference-save-notice')).toContainText(
    '浏览器存储空间不足',
  );
  expect((await read(page)).identity.favicon).toBeNull();
  await expect(page.locator('head link[rel=icon]')).toHaveCount(3);
});

test('resource boundaries, transparent SVG pixels and strict backup references', async ({
  page,
}) => {
  await seed(page);
  const data = await fixtures(page);
  const results = await page.evaluate(
    async ({ data, svg }) => {
      const base = '/@fs/root/fff-start/packages/core/src/';
      const { prepareFavicon } = await import(base + 'favicon.ts');
      const { parsePreferences } = await import(base + 'preferences.ts');
      const { DEFAULT_SAVE_STATUS } = await import(
        base + 'preferences-storage.ts'
      );
      const { exportBackup, inspectBackup } = await import(base + 'backup.ts');
      const { openZip, packZip, jsonBlob, digest } = await import(
        base + 'backup-zip.ts'
      );
      const failures: string[] = [];
      const bad = async (blob: Blob) => {
        try {
          await prepareFavicon(
            new File([blob], 'misleading.png', { type: 'image/png' }),
          );
          failures.push('ACCEPTED');
        } catch (error) {
          failures.push((error as Error).message);
        }
      };
      await bad(new Blob([new Uint8Array(1024 * 1024 + 1)]));
      const canvas = document.createElement('canvas');
      for (const [w, h] of [
        [32, 32],
        [64, 128],
      ]) {
        canvas.width = w!;
        canvas.height = h!;
        await bad(
          await new Promise<Blob>((r) =>
            canvas.toBlob((b) => r(b!), 'image/png'),
          ),
        );
      }
      const huge = new Uint8Array(data.png),
        v = new DataView(huge.buffer);
      v.setUint32(16, 100000);
      v.setUint32(20, 100000);
      await bad(new Blob([huge]));
      await bad(
        new Blob([
          svg.replace('<defs>', '<animate attributeName="opacity"/><defs>'),
        ]),
      );
      await bad(
        new Blob([
          svg.replace('<defs>', '<text x="0" y="20">字体依赖</text><defs>'),
        ]),
      );
      await bad(
        new Blob([svg.replace('url(#g)', 'url(https://example.org/g)')]),
      );
      await prepareFavicon(
        new File(
          [svg.replace('viewBox=', 'width="64" height="64px" viewBox=')],
          'units.svg',
        ),
      );
      await bad(new Blob([svg.replace('0 0 64 64', '0,,0 64 64')]));
      await bad(
        new Blob([
          svg.replace('viewBox=', 'width="1e999" height="1e999" viewBox='),
        ]),
      );
      const frames = await prepareFavicon(
        new File([svg], 'test.svg', { type: 'image/svg+xml' }),
      );
      const bitmap = await createImageBitmap(frames[16]);
      canvas.width = canvas.height = 16;
      canvas.getContext('2d')!.drawImage(bitmap, 0, 0);
      bitmap.close();
      const alpha = canvas.getContext('2d')!.getImageData(0, 0, 1, 1).data[3];
      const saved = localStorage.getItem('oripel:preferences:v2');
      const backup = await exportBackup(() => ({
        preferences: parsePreferences(saved),
        status: DEFAULT_SAVE_STATUS,
      }));
      const archive = await openZip(backup.blob);
      const map = new Map<string, Blob>();
      for (const name of archive.entries.keys())
        map.set(
          name,
          await archive.read(
            name,
            name.endsWith('.json') ? 'application/json' : 'image/png',
          ),
        );
      const manifest = JSON.parse(await map.get('manifest.json')!.text());
      const preference = JSON.parse(await map.get('preferences.json')!.text());
      preference.identity = {
        tabTitle: '备份标题',
        wordmark: '导航',
        favicon: { 16: 'missing', 32: 'missing', 48: 'missing' },
      };
      const p = jsonBlob(preference);
      map.set('preferences.json', p);
      manifest.documents.preferences = {
        ...manifest.documents.preferences,
        size: p.size,
        sha256: await digest(p),
      };
      map.set('manifest.json', jsonBlob(manifest));
      let referenceError = '';
      try {
        await inspectBackup(await packZip(map));
      } catch (error) {
        referenceError = (error as Error).message;
      }
      // Build an internally consistent archive with a resolvable but wrong-sized
      // favicon. All hashes match; only the semantic dimension check can reject it.
      const image = frames[32],
        sha256 = await digest(image),
        path = `assets/${sha256}.bin`;
      map.set(path, image);
      manifest.logos = [
        {
          id: 'wrong-size',
          image: { path, sha256, size: image.size, mime: 'image/png' },
        },
      ];
      preference.identity.favicon = {
        16: 'wrong-size',
        32: 'wrong-size',
        48: 'wrong-size',
      };
      const changed = jsonBlob(preference);
      map.set('preferences.json', changed);
      manifest.documents.preferences = {
        ...manifest.documents.preferences,
        size: changed.size,
        sha256: await digest(changed),
      };
      map.set('manifest.json', jsonBlob(manifest));
      let dimensionError = '';
      try {
        await inspectBackup(await packZip(map));
      } catch (error) {
        dimensionError = (error as Error).message;
      }
      return {
        failures,
        alpha,
        referenceError,
        dimensionError,
        unchanged: saved === localStorage.getItem('oripel:preferences:v2'),
      };
    },
    { data, svg },
  );
  expect(results.failures).toHaveLength(9);
  expect(results.failures.every((error) => error !== 'ACCEPTED')).toBe(true);
  expect(results.failures[0]).toContain('1 MB');
  expect(results.failures[1]).toContain('64×64');
  expect(results.failures[2]).toContain('正方形');
  expect(results.failures[3]).toContain('尺寸过大');
  expect(results.alpha).toBe(0);
  expect(results.referenceError).toContain('资源缺失');
  expect(results.dimensionError).toContain('实际尺寸不符');
  expect(results.unchanged).toBe(true);
});

test('decoder timeout releases temporary URL and reports failure', async ({
  page,
}) => {
  await seed(page);
  const data = await fixtures(page);
  const result = await page.evaluate(async (png) => {
    const base = '/@fs/root/fff-start/packages/core/src/';
    const { prepareFavicon } = await import(base + 'favicon.ts');
    const original = HTMLImageElement.prototype.decode;
    const revoke = URL.revokeObjectURL;
    let released = 0;
    HTMLImageElement.prototype.decode = () => new Promise(() => {});
    URL.revokeObjectURL = (url) => {
      released++;
      revoke(url);
    };
    const start = performance.now();
    let error = '';
    try {
      await prepareFavicon(new File([new Uint8Array(png)], 'timeout.png'));
    } catch (failure) {
      error = (failure as Error).message;
    } finally {
      HTMLImageElement.prototype.decode = original;
      URL.revokeObjectURL = revoke;
    }
    return { error, released, elapsed: performance.now() - start };
  }, data.png);
  expect(result.error).toContain('超时');
  expect(result.released).toBeGreaterThan(0);
  expect(result.elapsed).toBeLessThan(6500);
});

test('narrow personalization page retains independent scrolling and one shared preview', async ({
  page,
}, info) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page);
  await page.getByRole('button', { name: '打开资源导航', exact: true }).click();
  await enterSettings(page);
  await select(page, '名称与图标', 'identity');
  await expect(page.getByTestId('home-preview')).toBeVisible();
  const field = controls(page).getByRole('textbox', {
    name: '导航岛顶部文字',
    exact: true,
  });
  await field.fill('W'.repeat(24));
  expect(
    await controls(page).evaluate(
      (node) => node.scrollWidth <= node.clientWidth,
    ),
  ).toBe(true);
  await expect(page.locator('.home-preview-canvas .brand-wordmark')).toHaveText(
    'W'.repeat(24),
  );
  const viewport = controls(page).getByRole('region', {
    name: '名称与图标设置内容',
  });
  expect(
    await viewport.evaluate((el) => el.scrollHeight > el.clientHeight),
  ).toBe(true);
  await page.screenshot({ path: info.outputPath('identity-narrow.png') });
});

test('wordmark color supports presets, auto foreground, hex validation, reset and cross-tab sync', async ({
  page,
  context,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await seed(page);
  await enterSettings(page);
  await select(page, '名称与图标', 'identity');

  const previewBrand = page.locator('.home-preview-canvas .brand-wordmark');
  const sidebarBrand = page.locator('[data-slot="sidebar"] .brand-wordmark');
  const hexInput = controls(page).getByRole('textbox', {
    name: 'HEX',
    exact: true,
  });
  const resetColor = controls(page).getByRole('button', {
    name: '恢复默认颜色',
    exact: true,
  });

  await expect(previewBrand).toHaveText('Oripel');
  await expect(previewBrand).toHaveCSS('color', 'oklch(0.985 0 0)');
  await expect(sidebarBrand).toHaveCSS('color', 'oklch(0.985 0 0)');
  await expect(hexInput).toHaveValue('#a93f3f');

  // Invalid draft while already default is rejected and cleared by reset
  await hexInput.fill('#12');
  await hexInput.press('Enter');
  await expect(hexInput).toHaveAttribute('aria-invalid', 'true');
  await expect(controls(page).getByRole('alert')).toContainText(
    '请输入有效的颜色代码',
  );
  expect((await read(page)).identity?.wordmarkColor ?? '').toBe('');
  await resetColor.click();
  await expect(hexInput).toHaveValue('#a93f3f');
  await expect(hexInput).toHaveAttribute('aria-invalid', 'false');
  await expect(controls(page).getByRole('alert')).toHaveCount(0);

  // Preset swatch updates preview, sidebar and storage
  await controls(page)
    .getByRole('radio', { name: '使用深海蓝字标颜色', exact: true })
    .click();
  await expect(previewBrand).toHaveCSS('color', 'rgb(59, 130, 166)');
  await expect(sidebarBrand).toHaveCSS('color', 'rgb(59, 130, 166)');
  await expect(hexInput).toHaveValue('#3b82a6');
  expect((await read(page)).identity.wordmarkColor).toBe('#3b82a6');

  // Follow-foreground adapts between dark and light themes
  await controls(page)
    .getByRole('radio', { name: '使用跟随文字色字标颜色', exact: true })
    .click();
  await expect(hexInput).toHaveValue('');
  expect((await read(page)).identity.wordmarkColor).toBe('foreground');
  const darkAutoColor = await sidebarBrand.evaluate(
    (node) => getComputedStyle(node).color,
  );
  const darkSidebarFg = await page
    .locator('[data-slot="sidebar"]')
    .evaluate((node) => getComputedStyle(node).color);
  expect(darkAutoColor).toBe(darkSidebarFg);

  // Focusing & blurring empty HEX in auto mode keeps 'foreground' without error
  await hexInput.focus();
  await hexInput.blur();
  await expect(controls(page).getByRole('alert')).toHaveCount(0);
  expect((await read(page)).identity.wordmarkColor).toBe('foreground');

  // Custom shorthand HEX normalizes & persists across tabs and management preview
  await hexInput.fill('#36C');
  await hexInput.press('Enter');
  await expect(hexInput).toHaveValue('#3366cc');
  await expect(previewBrand).toHaveCSS('color', 'rgb(51, 102, 204)');
  await expect(sidebarBrand).toHaveCSS('color', 'rgb(51, 102, 204)');
  expect((await read(page)).identity.wordmarkColor).toBe('#3366cc');

  const other = await context.newPage();
  await other.goto('/');
  await expect(other.locator('.brand-wordmark').first()).toHaveCSS(
    'color',
    'rgb(51, 102, 204)',
  );

  // Color picker updates live
  await controls(page)
    .getByRole('button', { name: '选择字标颜色', exact: true })
    .click();
  const picker = page.getByRole('dialog', { name: '选择字标颜色' });
  await picker.getByRole('button', { name: '#8CA7A1', exact: true }).click();
  await expect(previewBrand).toHaveCSS('color', 'rgb(140, 167, 161)');
  const pickerHex = picker.getByRole('textbox', { name: 'HEX', exact: true });
  await pickerHex.fill('22aa66');
  await pickerHex.press('Enter');
  await expect(pickerHex).toHaveValue('#22AA66');
  await pickerHex.press('Escape');
  await expect(picker).toBeHidden();
  await expect(previewBrand).toHaveCSS('color', 'rgb(34, 170, 102)');
  await expect(other.locator('.brand-wordmark').first()).toHaveCSS(
    'color',
    'rgb(34, 170, 102)',
  );
  await other.close();

  // Management navigation island preview inherits custom color
  await select(page, '网站与分类', 'sites');
  await expect(
    page.locator('.management-navigation-island .brand-wordmark'),
  ).toHaveCSS('color', 'rgb(34, 170, 102)');

  // Reload persists custom color, then reset restores default brand color
  await page.reload();
  await expect(sidebarBrand).toHaveCSS('color', 'rgb(34, 170, 102)');
  await enterSettings(page);
  await select(page, '名称与图标', 'identity');
  await resetColor.click();
  await expect(previewBrand).toHaveCSS('color', 'oklch(0.985 0 0)');
  await expect(sidebarBrand).toHaveCSS('color', 'oklch(0.985 0 0)');
  expect((await read(page)).identity.wordmarkColor).toBe('');
});

test('wordmark color presets adapt to active themePalette and use crisp SVG for follow-foreground', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await seed(page);
  await enterSettings(page);
  await page.getByRole('radio', { name: /苍林/ }).click();
  await select(page, '名称与图标', 'identity');

  await expect(
    controls(page).getByRole('radio', {
      name: '使用跟随主题色字标颜色',
      exact: true,
    }),
  ).toBeChecked();
  await expect(
    controls(page)
      .getByRole('radio', { name: '使用跟随文字色字标颜色', exact: true })
      .locator('svg'),
  ).toBeVisible();
  await expect(
    controls(page).getByRole('radio', {
      name: '使用嫩苔字标颜色',
      exact: true,
    }),
  ).toBeVisible();

  await controls(page)
    .getByRole('radio', { name: '使用嫩苔字标颜色', exact: true })
    .click();
  await expect(page.locator('[data-slot="sidebar"] .brand-wordmark')).toHaveCSS(
    'color',
    'rgb(167, 192, 128)',
  );

  await controls(page)
    .getByRole('radio', { name: '使用跟随主题色字标颜色', exact: true })
    .click();
  expect((await read(page)).identity.wordmarkColor).toBe('');
});

test('wordmark font presets update sidebar and preview without height jitter or truncation, persist, and reset', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await seed(page);
  await enterSettings(page);
  await select(page, '名称与图标', 'identity');

  const sidebarBrand = page.locator('[data-slot="sidebar"] .brand-wordmark');
  const previewBrand = page.locator('.home-preview-canvas .brand-wordmark');
  await expect(sidebarBrand).toHaveAttribute('data-font', 'bruno-ace');
  await expect(previewBrand).toHaveAttribute('data-font', 'bruno-ace');

  for (const [id, label] of [
    ['vampiro', 'Vampiro One'],
    ['sedgwick', 'Sedgwick Ave Display'],
    ['shrikhand', 'Shrikhand'],
    ['syncopate', 'Syncopate'],
    ['orbitron', 'Orbitron'],
    ['audiowide', 'Audiowide'],
  ] as const) {
    await controls(page)
      .getByRole('radio', { name: `使用${label}字标字体`, exact: true })
      .click();
    await expect(sidebarBrand).toHaveAttribute('data-font', id);
    await expect(previewBrand).toHaveAttribute('data-font', id);
    const metrics = await sidebarBrand.evaluate((el) => ({
      height: el.getBoundingClientRect().height,
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
    }));
    expect(metrics.height).toBe(32);
    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth);
  }

  expect((await read(page)).identity.wordmarkFont).toBe('audiowide');
  await page.reload();
  await expect(sidebarBrand).toHaveAttribute('data-font', 'audiowide');

  await enterSettings(page);
  await select(page, '名称与图标', 'identity');
  await controls(page)
    .getByRole('button', { name: '恢复默认字体', exact: true })
    .click();
  await expect(sidebarBrand).toHaveAttribute('data-font', 'bruno-ace');
  expect((await read(page)).identity.wordmarkFont).toBe('');
});
