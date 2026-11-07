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
  await expect(site).toBeVisible();
  await expect(
    page.getByText('偏好数据无法识别', { exact: false }),
  ).toHaveCount(0);
  await expect(page.locator('[data-preference-save-notice]')).toHaveCount(0);
  await expect(site).toHaveCSS('font-weight', '500');
  await expect(page.locator('body')).toHaveCSS('font-synthesis', 'none');
  await expect(
    page.getByRole('combobox', { name: '搜索或输入网址' }),
  ).toHaveCSS('font-weight', '400');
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
      '400',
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

for (const themeMode of ['dark', 'light'] as const) {
  test(`shared roles survive page inheritance and Portals (${themeMode})`, async ({
    page,
    browserName,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(
      ({ key, preferences }) =>
        localStorage.setItem(key, JSON.stringify(preferences)),
      {
        key: PREFERENCES_KEY,
        preferences: {
          ...DEFAULT_PREFERENCES,
          themeMode,
          onlineSuggestions: false,
          navigation: {
            ...DEFAULT_PREFERENCES.navigation,
            catalog: compactNavigation,
          },
        },
      },
    );
    await page.goto('/');
    await expect(
      page
        .locator('.navigation-home')
        .getByRole('link', { name: 'GitHub', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText('偏好数据无法识别', { exact: false }),
    ).toHaveCount(0);
    await expect(page.locator('[data-preference-save-notice]')).toHaveCount(0);
    await expect(page.locator('html')).toHaveAttribute('data-theme', themeMode);
    const role = async (
      node: import('@playwright/test').Locator,
      size: number,
      line: number,
      weight: string,
    ) => {
      await expect(node).toBeVisible();
      await expect(node).toHaveCSS('font-size', `${size}px`);
      await expect(node).toHaveCSS('line-height', `${line}px`);
      await expect(node).toHaveCSS('font-weight', weight);
      await expect(node).toHaveCSS('letter-spacing', 'normal');
    };
    const input = page.getByRole('combobox', { name: '搜索或输入网址' });
    await role(page.locator('body'), 14, 22, '400');
    await role(input, 16, 24, '400');
    await role(
      page.getByRole('tab', { name: '工作', exact: true }),
      14,
      20,
      '500',
    );
    const placeholder = async (node: import('@playwright/test').Locator) => {
      expect(
        await node.evaluate((el) => {
          const css = getComputedStyle(el, '::placeholder');
          return {
            size: css.fontSize,
            line: css.lineHeight,
            weight: css.fontWeight,
            spacing: css.letterSpacing,
          };
        }),
      ).toEqual({
        size: '16px',
        // Chromium single-line input placeholders report normal even with explicit
        // line-height; the host is checked at 24px. Textarea and Firefox expose it.
        line:
          browserName === 'chromium' &&
          (await node.evaluate((el) => el.tagName === 'INPUT'))
            ? 'normal'
            : '24px',
        weight: '400',
        spacing: 'normal',
      });
    };
    await placeholder(input);
    await enterSettings(page);
    await role(page.locator('#settings-title-appearance'), 20, 28, '600');
    await role(
      page.getByRole('radio', { name: '深色', exact: true }),
      14,
      20,
      '500',
    );
    // Preview controls share the shipping components, including the input role.
    await role(page.locator('.home-preview-canvas input'), 16, 24, '400');
    await page
      .getByRole('navigation', { name: '设置导航' })
      .getByRole('button', { name: '网站与分类', exact: true })
      .click();
    await page.getByRole('tab', { name: '网站管理', exact: true }).click();
    await page
      .getByRole('button', { name: '编辑网站 GitHub', exact: true })
      .click();
    const dialog = page.getByRole('dialog');
    await role(dialog.locator('[data-slot=dialog-title]'), 16, 24, '600');
    await role(dialog.locator('[data-slot=dialog-description]'), 14, 22, '400');
    await role(dialog.locator('label').first(), 14, 20, '500');
    await role(dialog.getByLabel('网站名称', { exact: true }), 16, 24, '400');
    const select = dialog.locator('[data-slot=select-trigger]');
    await role(select, 14, 20, '500');
    await select.click();
    await role(page.getByRole('option').first(), 14, 20, '500');
    await page.keyboard.press('Escape');
    await expect(select).toBeFocused();
    // Narrow + user spacing override must retain the editable fields and actions.
    await page.setViewportSize({ width: 390, height: 844 });
    const spacingStyle = await page.addStyleTag({
      content:
        '* { line-height:1.5 !important; letter-spacing:0.12em !important; word-spacing:0.16em !important; } p { margin-bottom:2em !important; }',
    });
    await expect(dialog.getByLabel('网站名称', { exact: true })).toBeVisible();
    await expect(
      dialog.getByRole('button', { name: '保存', exact: true }),
    ).toBeInViewport();
    expect(
      await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    ).toBe(true);
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 1440, height: 960 });
    await spacingStyle.evaluate((el) => el.parentNode?.removeChild(el));
    await returnHome(page);
    await page.getByRole('button', { name: 'AI 助手', exact: true }).click();
    await expect(page.getByTestId('primary-island')).toHaveAttribute(
      'data-morphing',
      'false',
    );
    const composer = page.getByLabel('管理请求', { exact: true });
    await role(composer, 16, 24, '400');
    await placeholder(composer);
    await page
      .getByRole('button', { name: '更多 AI 选项', exact: true })
      .click();
    await role(
      page.getByRole('menuitem', { name: 'API 配置', exact: true }),
      14,
      20,
      '500',
    );
    await page.getByRole('menuitem', { name: 'API 配置', exact: true }).click();
    await role(
      page.getByText('DeepSeek API Key', { exact: true }),
      14,
      20,
      '500',
    );
    await role(page.locator('#deepseek-key'), 16, 24, '400');
    // Root-font scaling is checked as relative sizing, never claimed as browser zoom.
    await page.addStyleTag({ content: 'html { font-size: 20px; }' });
    await role(page.locator('#deepseek-key'), 20, 30, '400');
  });
}

test('compact button variants and Popover keep roles inside a reading container', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(
    ({ key, value }) => localStorage.setItem(key, JSON.stringify(value)),
    { key: PREFERENCES_KEY, value: DEFAULT_PREFERENCES },
  );
  // Mount the real shared components through Vite; no duplicated component CSS.
  const componentBase = new URL(
    '../packages/ui/src/components/',
    import.meta.url,
  ).pathname;
  await page.route('**/src/main.tsx*', async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      body:
        (await response.text()) +
        `
import roleReact from '/node_modules/.vite/deps/react.js';
import { Button as RoleButton } from '/@fs${componentBase}button.tsx';
import { InputGroupButton as RoleGroupButton } from '/@fs${componentBase}input-group.tsx';
import { Popover as RolePopover, PopoverTrigger as RoleTrigger, PopoverContent as RoleContent, PopoverTitle as RoleTitle, PopoverDescription as RoleDescription } from '/@fs${componentBase}popover.tsx';
const roleNode = document.createElement('section');
roleNode.setAttribute('aria-label', '角色变体夹具');
roleNode.className='type-reading fixed top-4 right-4 z-[100] flex flex-col gap-3 bg-background p-4';
document.body.append(roleNode);
const e = roleReact.createElement;
createRoot(roleNode).render(e(roleReact.Fragment, null,
  ...['default','xs','sm','lg'].map(size=>e(RoleButton,{key:size,size}, '按钮 '+size)),
  ...['xs','sm'].map(size=>e(RoleGroupButton,{key:'group'+size,size},'附加按钮 '+size)),
  e(RolePopover,null,e(RoleTrigger,{asChild:true},e(RoleButton,null,'打开角色浮层')),
    e(RoleContent,null,e(RoleTitle,null,'共享浮层标题'),e(RoleDescription,null,'说明中文 Geist 123')))
));
`,
    });
  });
  await page.goto('/');
  const fixture = page.getByRole('region', { name: '角色变体夹具' });
  await expect(fixture).toBeVisible();
  await expect(
    page.getByText('偏好数据无法识别', { exact: false }),
  ).toHaveCount(0);
  await expect(page.locator('[data-preference-save-notice]')).toHaveCount(0);
  await expect(fixture).toHaveCSS('font-size', '16px');
  await expect(fixture).toHaveCSS('line-height', '26px');
  await expect(fixture).toHaveCSS('font-weight', '400');
  for (const button of await fixture.getByRole('button').all()) {
    await expect(button).toHaveCSS('font-size', '14px');
    await expect(button).toHaveCSS('line-height', '20px');
    await expect(button).toHaveCSS('font-weight', '500');
  }
  await fixture.getByRole('button', { name: '打开角色浮层' }).click();
  const title = page.locator('[data-slot=popover-title]');
  await expect(title).toBeVisible();
  await expect(title).toHaveCSS('font-size', '16px');
  await expect(title).toHaveCSS('line-height', '24px');
  await expect(title).toHaveCSS('font-weight', '600');
  const description = page.locator('[data-slot=popover-description]');
  await expect(description).toHaveCSS('font-size', '14px');
  await expect(description).toHaveCSS('line-height', '22px');
  await expect(description).toHaveCSS('font-weight', '400');
  await page.keyboard.press('Escape');
  await expect(
    fixture.getByRole('button', { name: '打开角色浮层' }),
  ).toBeFocused();
});
