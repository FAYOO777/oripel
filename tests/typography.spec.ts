import { test, expect } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import {
  DEFAULT_PREFERENCES,
  PREFERENCES_KEY,
} from '../packages/core/src/preferences';
import { compactNavigation } from './navigation-fixture';
import { enterSettings, returnHome } from './settings-helpers';

test('local variable fonts share weights across home, settings and live preview', async ({
  page,
  context,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'Actual glyph fonts use Chromium CDP.');
  test.setTimeout(60000);
  await mkdir('.output/typography', { recursive: true });
  await page.setViewportSize({ width: 2560, height: 1440 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(
    ({ key, preferences }) => {
      localStorage.setItem(key, JSON.stringify(preferences));
    },
    {
      key: PREFERENCES_KEY,
      preferences: {
        ...DEFAULT_PREFERENCES,
        schemaVersion: 2,
        onlineSuggestions: false,
        navigation: {
          ...DEFAULT_PREFERENCES.navigation,
          catalog: {
            ...compactNavigation,
            sites: compactNavigation.sites.map((site) => ({
              ...site,
              name:
                site.id === 'github'
                  ? 'Geist 中文混排 123 龘'
                  : site.id === 'notion'
                    ? '较长的自定义网站名称 Long website name 2026 测试截断'
                    : site.name,
            })),
          },
        },
      },
    },
  );
  const fontRequests: string[] = [];
  page.on('request', (request) => {
    if (request.resourceType() === 'font') fontRequests.push(request.url());
  });
  await page.goto('/');
  await page.evaluate(() => document.fonts.ready);
  const site = page.locator(
    '.navigation-home a[href="https://github.com/"] > span',
  );
  await expect(site).toHaveCSS('font-weight', '500');
  await expect(page.locator('body')).toHaveCSS('font-synthesis', 'none');
  await expect(
    page.getByRole('combobox', { name: '搜索或输入网址' }),
  ).toHaveCSS('font-weight', '500');
  await expect(page.getByRole('tab', { name: '工作', exact: true })).toHaveCSS(
    'font-weight',
    '500',
  );
  await expect(page.locator('.brand-wordmark')).toHaveCSS(
    'font-family',
    '"Vampiro One", cursive',
  );
  await expect(page.locator('.brand-wordmark')).toHaveCSS('font-weight', '400');

  // CDP reports the fonts that actually rendered glyphs, rather than only the stack.
  const cdp = await context.newCDPSession(page);
  await cdp.send('DOM.enable');
  await cdp.send('CSS.enable');
  const { root } = await cdp.send('DOM.getDocument');
  const { nodeId } = await cdp.send('DOM.querySelector', {
    nodeId: root.nodeId,
    selector: '.navigation-home a[href="https://github.com/"] > span',
  });
  const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
  expect(
    fonts.some((font) => font.familyName === 'Geist' && font.isCustomFont),
  ).toBe(true);
  expect(
    fonts.some(
      (font) => font.familyName.startsWith('Noto Sans SC') && font.isCustomFont,
    ),
  ).toBe(true);
  expect(fonts.every((font) => font.isCustomFont)).toBe(true);

  const geometry = async () =>
    page.evaluate(() => {
      const rect = (selector: string) => {
        const node = document.querySelector<HTMLElement>(selector)!;
        const bounds = node.getBoundingClientRect();
        return { width: bounds.width, height: bounds.height };
      };
      return {
        rootOverflow: document.documentElement.scrollWidth > innerWidth,
        sidebar: rect('[data-slot="sidebar-inner"]'),
        island: rect('.primary-island'),
      };
    });
  const metrics: Record<string, unknown> = { fonts };
  for (const mode of ['dark', 'light'] as const) {
    if (mode === 'light') {
      await page
        .getByRole('radiogroup', { name: '主题模式' })
        .getByRole('radio', { name: '浅色', exact: true })
        .click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
      await returnHome(page);
    }
    await page.evaluate(() => document.fonts.ready);
    await expect(
      page.locator('[data-search-background] > [data-home-greeting]'),
    ).toHaveCSS('opacity', '1');
    metrics[`${mode}Home`] = await geometry();
    expect((await geometry()).rootOverflow).toBe(false);
    await page.screenshot({ path: `.output/typography/${mode}-home.png` });
    await enterSettings(page);
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator('#settings-title-appearance')).toHaveCSS(
      'font-weight',
      '600',
    );
    await expect(
      page.getByText('选择界面配色，立即生效。', { exact: true }),
    ).toHaveCSS('font-weight', '400');
    await expect(
      page
        .getByRole('radiogroup', { name: '主题模式' })
        .getByRole('radio', { name: '深色', exact: true }),
    ).toHaveCSS('font-weight', '500');
    await expect(page.locator('.home-preview-canvas')).toHaveCSS(
      'font-weight',
      '500',
    );
    await expect(page.locator('.home-preview-canvas')).toHaveCSS(
      'font-family',
      await page
        .locator('body')
        .evaluate((node) => getComputedStyle(node).fontFamily),
    );
    await expect(
      page.locator('.home-preview-canvas .brand-wordmark'),
    ).toHaveCSS('font-weight', '400');
    metrics[`${mode}Settings`] = await geometry();
    expect((await geometry()).rootOverflow).toBe(false);
    await page.screenshot({ path: `.output/typography/${mode}-settings.png` });
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  expect((await geometry()).rootOverflow).toBe(false);
  const controls = await page
    .locator('.settings-appearance-controls')
    .evaluate((node) => ({
      width: node.clientWidth,
      scrollWidth: node.scrollWidth,
    }));
  expect(controls.scrollWidth).toBeLessThanOrEqual(controls.width + 1);
  await returnHome(page);
  // Long custom names still truncate inside their row; fonts do not force overflow.
  const longName = page.getByRole('link', { name: /较长的自定义网站名称/ });
  await expect(longName).toBeVisible();
  const text = longName.locator('span').last();
  await expect(text).toHaveCSS('text-overflow', 'ellipsis');
  const layout = await longName.evaluate((node) => ({
    width: node.clientWidth,
    scrollWidth: node.scrollWidth,
  }));
  expect(layout.scrollWidth).toBeLessThanOrEqual(layout.width + 1);
  expect(fontRequests.length).toBeGreaterThan(1);
  expect(
    fontRequests.every(
      (url) => new URL(url).origin === new URL(page.url()).origin,
    ),
  ).toBe(true);
  await writeFile(
    '.output/typography/metrics.json',
    JSON.stringify(
      { ...metrics, narrowControls: controls, fontRequests },
      null,
      2,
    ),
  );
});
