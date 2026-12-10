import { expect, test, type Page } from './app-test';
import { PREFERENCES_KEY } from '../packages/core/src/preferences';

const shell = (page: Page) => page.getByTestId('primary-island');
const controls = (page: Page) =>
  page.locator(
    '[data-sidebar=sidebar] [data-slot=sidebar-footer] [data-mode-switch]',
  );
const names = { home: '搜索', settings: '设置', ai: 'Pel' } as const;
type Mode = keyof typeof names;
async function settled(page: Page, mode: Mode) {
  await expect(shell(page)).toHaveAttribute('data-mode', mode);
  await expect(shell(page)).toHaveAttribute('data-morphing', 'false');
}
async function drawer(page: Page) {
  await expect(
    page.getByRole('dialog', { name: 'Oripel', exact: true }),
  ).toBeHidden();
  if (page.viewportSize()!.width < 768) {
    await page
      .getByRole('button', {
        name:
          (await shell(page).getAttribute('data-mode')) === 'settings'
            ? '打开设置导航'
            : '打开资源导航',
        exact: true,
      })
      .click();
    await expect
      .poll(async () =>
        Math.round(
          (await page
            .getByRole('dialog', { name: 'Oripel', exact: true })
            .boundingBox())!.x,
        ),
      )
      .toBe(0);
  }
}
async function select(page: Page, mode: Mode, key?: 'Enter' | 'Space') {
  await drawer(page);
  const button = controls(page).getByRole('button', {
    name: names[mode],
    exact: true,
  });
  if (key) {
    await button.focus();
    await page.keyboard.press(key);
  } else await button.click();
  await settled(page, mode);
}
test.beforeEach(async ({ page }) => {
  await page.addInitScript(
    (key) =>
      localStorage.setItem(
        key,
        JSON.stringify({
          schemaVersion: 2,
          onlineSuggestions: false,
          layout: { navigationWidth: 'compact' },
        }),
      ),
    PREFERENCES_KEY,
  );
});

for (const reduced of [false, true])
  test(`six directions, repeated selection, stable footer and keyboard (reduced=${reduced})`, async ({
    page,
  }, info) => {
    await page.emulateMedia({
      reducedMotion: reduced ? 'reduce' : 'no-preference',
    });
    await page.goto('/');
    const input = page.locator('input[name=q]');
    await input.fill('保留搜索内容');
    await input.evaluate((n: HTMLInputElement) =>
      n.setSelectionRange(1, 4, 'backward'),
    );
    const footer = controls(page);
    await expect(footer.getByRole('button')).toHaveText(['', '', '']);
    const original = await footer.elementHandle();
    const bounds = await footer.boundingBox();
    // Euler circuit covers every ordered pair once.
    for (const [i, mode] of (
      ['settings', 'ai', 'home', 'ai', 'settings', 'home'] as Mode[]
    ).entries()) {
      const frames = await footer.evaluate(async (node, label) => {
        const samples: {
          x: number;
          y: number;
          opacity: string;
          transform: string;
          filter: string;
        }[] = [];
        node
          .querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!
          .click();
        const start = performance.now();
        do {
          await new Promise(requestAnimationFrame);
          const b = node.getBoundingClientRect();
          const ancestors = [
            node,
            node.parentElement!,
            node.parentElement!.parentElement!,
          ];
          for (const ancestor of ancestors) {
            const s = getComputedStyle(ancestor);
            samples.push({
              x: b.x,
              y: b.y,
              opacity: s.opacity,
              transform: s.transform,
              filter: s.filter,
            });
          }
        } while (performance.now() - start < 650);
        return samples;
      }, names[mode]);
      await settled(page, mode);
      for (const sample of frames) {
        expect(sample.x).toBeCloseTo(bounds!.x, 1);
        expect(sample.y).toBeCloseTo(bounds!.y, 1);
        expect(sample.opacity).toBe('1');
        expect(sample.transform).toBe('none');
        expect(sample.filter).toBe('none');
      }
      await expect(footer.locator('[aria-pressed=true]')).toHaveCount(1);
      await expect(
        footer.getByRole('button', { name: names[mode], exact: true }),
      ).toHaveAttribute('aria-pressed', 'true');
      if (mode === 'home') await expect(input).toBeFocused();
      await select(page, mode, i % 2 ? 'Space' : 'Enter');
      await expect(shell(page)).toHaveAttribute('data-mode', mode);
      if (!reduced && i < 3)
        await page.screenshot({
          path: `.output/navigation-modes-20261114/${info.project.name}-${mode}.png`,
        });
    }
    expect(
      await original!.evaluate(
        (n) => n === document.querySelector('[data-mode-switch]'),
      ),
    ).toBe(true);
    await expect(input).toHaveValue('保留搜索内容');
    expect(
      await input.evaluate((n: HTMLInputElement) => [
        n.selectionStart,
        n.selectionEnd,
        n.selectionDirection,
      ]),
    ).toEqual([1, 4, 'backward']);
    await expect(
      footer.getByRole('button', { name: '搜索', exact: true }),
    ).toBeFocused();
    // Tab focus uses the shared sidebar focus ring.
    const button = footer.getByRole('button', { name: '设置', exact: true });
    await button.focus();
    await page.keyboard.press('Tab');
    const focused = footer.getByRole('button', {
      name: 'Pel',
      exact: true,
    });
    await expect(focused).toBeFocused();
    expect(await focused.evaluate((n) => n.matches(':focus-visible'))).toBe(
      true,
    );
    await expect(focused).not.toHaveCSS('box-shadow', 'none');
  });

for (const width of [1440, 768, 320])
  test(`compact navigation and drawer fit at ${width}px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');
    for (const mode of ['home', 'settings', 'ai'] as Mode[]) {
      await select(page, mode);
      await drawer(page);
      const footer = controls(page);
      const bounds = (await footer.boundingBox())!;
      expect(bounds.x).toBeGreaterThanOrEqual(0);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
      const sizes = await footer.getByRole('button').evaluateAll((nodes) =>
        nodes.map((n) => {
          const b = n.getBoundingClientRect();
          const children = [...n.children].map((c) =>
            c.getBoundingClientRect(),
          );
          return {
            width: b.width,
            fits:
              n.scrollWidth <= n.clientWidth &&
              children.every((c) => c.x >= b.x && c.right <= b.right),
            height: b.height,
          };
        }),
      );
      expect(sizes.every((s) => s.fits)).toBe(true);
      expect(
        Math.max(...sizes.map((s) => s.width)) -
          Math.min(...sizes.map((s) => s.width)),
      ).toBeLessThan(1);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(width);
      await page.screenshot({
        path: `.output/navigation-modes-20261114/${info.project.name}-${width}-${mode}.png`,
      });
      if (width < 768)
        await page
          .getByRole('button', { name: '关闭资源导航', exact: true })
          .click();
    }
  });

test('both previews share static controls without interactive mode actions or writes', async ({
  page,
}) => {
  let requests = 0;
  await page.route('https://api.deepseek.com/**', (route) => {
    requests++;
    return route.abort();
  });
  await page.goto('/');
  await select(page, 'settings');
  const before = await page.evaluate(
    (key) => localStorage.getItem(key),
    PREFERENCES_KEY,
  );
  for (const [section, preview] of [
    ['主题与布局', '.home-preview-navigation'],
    ['网站与分类', '.management-navigation-island'],
  ] as const) {
    await page
      .getByRole('navigation', { name: '设置导航' })
      .getByRole('button', { name: section, exact: true })
      .click();
    const footer = page.locator(`${preview} [data-mode-switch]`);
    await expect(footer).toBeVisible();
    await expect(footer.locator('[data-slot=sidebar-menu-button]')).toHaveText([
      '',
      '',
      '',
    ]);
    await expect(footer.locator('svg')).toHaveCount(3);
    await expect(footer.locator('button, a, [tabindex]')).toHaveCount(0);
    await footer
      .locator('[data-slot=sidebar-menu-button]')
      .evaluateAll((nodes) => nodes.forEach((n) => (n as HTMLElement).click()));
    await settled(page, 'settings');
  }
  expect(
    await page.evaluate((key) => localStorage.getItem(key), PREFERENCES_KEY),
  ).toBe(before);
  expect(requests).toBe(0);
});

test('unsent AI draft survives settings and search', async ({ page }) => {
  await page.route('**/src/main.tsx*', async (route) => {
    const response = await route.fetch();
    const source = await response.text();
    await route.fulfill({
      response,
      body:
        `import {createAiService} from '/@fs/root/fff-start/packages/core/src/ai.ts';
const testAi=createAiService({read:async()=>'isolated-fake-key',save:async()=>{},remove:async()=>{},subscribe:()=>()=>{}});
` +
        source.replace(
          /suggestionTransport:\s*["']same-origin["']/u,
          (m) => `${m},aiService:testAi`,
        ),
    });
  });
  await page.goto('/');
  await select(page, 'ai');
  const draft = page.getByLabel('管理请求', { exact: true });
  await draft.fill('未发送的中文草稿');
  await select(page, 'settings');
  await select(page, 'ai');
  await expect(draft).toHaveValue('未发送的中文草稿');
  await select(page, 'home');
  await select(page, 'ai');
  await expect(draft).toHaveValue('未发送的中文草稿');
});

for (const theme of ['dark', 'light'] as const)
  test(`icon controls retain tooltips, focus and compact geometry in ${theme}`, async ({
    page,
  }) => {
    await page.addInitScript(
      ({ key, theme }) => {
        const prefs = JSON.parse(localStorage.getItem(key)!);
        localStorage.setItem(
          key,
          JSON.stringify({ ...prefs, themeMode: theme }),
        );
      },
      { key: PREFERENCES_KEY, theme },
    );
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    for (const width of [1440, 320]) {
      await page.setViewportSize({ width, height: 800 });
      await drawer(page);
      const footer = controls(page);
      const buttons = footer.getByRole('button');
      await expect(buttons).toHaveText(['', '', '']);
      await expect(footer.locator('svg')).toHaveCount(3);
      await expect(footer.locator('[aria-pressed=true]')).toHaveAttribute(
        'aria-label',
        '搜索',
      );
      const bounds = await buttons.evaluateAll((nodes) =>
        nodes.map((n) => {
          const b = n.getBoundingClientRect();
          const icon = n.querySelector('svg')!.getBoundingClientRect();
          return {
            x: b.x,
            right: b.right,
            width: b.width,
            height: b.height,
            dx: icon.x + icon.width / 2 - b.x - b.width / 2,
            dy: icon.y + icon.height / 2 - b.y - b.height / 2,
          };
        }),
      );
      expect(
        Math.max(...bounds.map((b) => b.width)) -
          Math.min(...bounds.map((b) => b.width)),
      ).toBeLessThan(1);
      for (const b of bounds) {
        expect(b.height).toBe(32);
        expect(b.x).toBeGreaterThanOrEqual(0);
        expect(b.right).toBeLessThanOrEqual(width);
        expect(Math.abs(b.dx)).toBeLessThan(1);
        expect(Math.abs(b.dy)).toBeLessThan(1);
      }
      for (const name of ['设置', 'Pel', '搜索']) {
        const button = footer.getByRole('button', { name, exact: true });
        await button.hover();
        await expect(
          page.getByRole('tooltip', { name, exact: true }),
        ).toBeVisible();
        await page.mouse.move(width - 1, 1);
        await page.keyboard.press('Escape');
        await expect(page.locator('[data-slot=tooltip-content]')).toHaveCount(
          0,
        );
      }
      await buttons.nth(0).focus();
      await page.keyboard.press('Tab');
      await expect(buttons.nth(1)).toBeFocused();
      await expect(
        page.getByRole('tooltip', { name: 'Pel', exact: true }),
      ).toBeVisible();
      await expect(buttons.nth(1)).not.toHaveCSS('box-shadow', 'none');
      await page.keyboard.press('Escape');
      await page.screenshot({
        path: `.output/navigation-icons-20261114/${test.info().project.name}-${theme}-${width}.png`,
      });
      if (width < 768)
        await page
          .getByRole('button', { name: '关闭资源导航', exact: true })
          .click();
    }
  });

for (const theme of ['light', 'dark'] as const)
  test(`mode highlight and hover hierarchy in ${theme}`, async ({ page }) => {
    await page.addInitScript(
      ({ key, theme }) => {
        const prefs = JSON.parse(localStorage.getItem(key)!);
        localStorage.setItem(
          key,
          JSON.stringify({ ...prefs, themeMode: theme }),
        );
      },
      { key: PREFERENCES_KEY, theme },
    );
    await page.goto('/');
    const footer = controls(page);
    const selected = footer.getByRole('button', { name: '搜索', exact: true });
    const other = footer.getByRole('button', { name: '设置', exact: true });
    const sample = async () =>
      footer.evaluate((node) => {
        const probe = document.createElement('span');
        document.body.append(probe);
        const color = (value: string) => {
          probe.style.backgroundColor = value;
          return getComputedStyle(probe).backgroundColor;
        };
        const selected = node.querySelector<HTMLElement>('[data-active=true]')!;
        const other = node.querySelector<HTMLElement>('[aria-label="设置"]')!;
        const indicator = node.querySelector<HTMLElement>(
          '[data-mode-indicator]',
        )!;
        const values = {
          selected: getComputedStyle(indicator).backgroundColor,
          selectedButton: getComputedStyle(selected).backgroundColor,
          icon: getComputedStyle(selected.querySelector('svg')!).color,
          other: getComputedStyle(other).backgroundColor,
          otherIcon: getComputedStyle(other.querySelector('svg')!).color,
          expectedBackground: color('var(--sidebar-accent)'),
          expectedIcon: color('var(--sidebar-accent-foreground)'),
          muted: color('var(--muted-foreground)'),
          sidebar: color('var(--sidebar)'),
        };
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 1;
        const ctx = canvas.getContext('2d')!;
        const brightness = (foreground: string) => {
          ctx.fillStyle = values.sidebar;
          ctx.fillRect(0, 0, 1, 1);
          ctx.fillStyle = foreground;
          ctx.fillRect(0, 0, 1, 1);
          const data = ctx.getImageData(0, 0, 1, 1).data;
          return (data[0]! + data[1]! + data[2]!) / 3;
        };
        const result = {
          ...values,
          selectedBrightness: brightness(values.selected),
          otherBrightness: brightness(values.other),
          sidebarBrightness: brightness(values.sidebar),
        };
        probe.remove();
        return result;
      });
    const normal = await sample();
    expect(normal.selected).toBe(normal.expectedBackground);
    expect(normal.selectedButton).toBe('rgba(0, 0, 0, 0)');
    expect(normal.icon).toBe(normal.expectedIcon);
    expect(normal.otherIcon).toBe(normal.muted);
    await other.hover();
    const hovered = await sample();
    expect(hovered.otherIcon).toBe(normal.otherIcon);
    expect(hovered.selected).toBe(normal.selected);
    if (theme === 'light') {
      expect(hovered.selectedBrightness).toBeLessThan(hovered.otherBrightness);
      expect(hovered.otherBrightness).toBeLessThan(hovered.sidebarBrightness);
      expect(hovered.icon).not.toBe(hovered.muted);
    } else {
      expect(hovered.selectedBrightness).toBeGreaterThan(
        hovered.otherBrightness,
      );
      expect(hovered.otherBrightness).toBeGreaterThan(
        hovered.sidebarBrightness,
      );
    }
    await selected.hover();
    const selectedHover = await sample();
    expect(selectedHover.selected).toBe(normal.selected);
    expect(selectedHover.selectedButton).toBe(normal.selectedButton);
    await page.mouse.move(1000, 1);
    await expect(page.locator('[data-slot=tooltip-content]')).toHaveCount(0);
    await page.screenshot({
      path: `.output/navigation-highlight-20261114/${test.info().project.name}-${theme}.png`,
    });
    await other.click();
    await settled(page, 'settings');
    for (const [section, preview] of [
      ['主题与布局', '.home-preview-navigation'],
      ['网站与分类', '.management-navigation-island'],
    ] as const) {
      await page
        .getByRole('navigation', { name: '设置导航' })
        .getByRole('button', { name: section, exact: true })
        .click();
      const active = page.locator(
        `${preview} [data-mode-switch] [data-active=true]`,
      );
      await expect(page.locator(`${preview} [data-mode-indicator]`)).toHaveCSS(
        'background-color',
        normal.selected,
      );
      await expect(active).toHaveCSS('background-color', normal.selectedButton);
      await expect(active.locator('svg')).toHaveCSS('color', normal.icon);
    }
  });

test('desktop navigation recovers across a fractional mobile breakpoint', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const matchMedia = window.matchMedia.bind(window);
    // Use the 767px integer viewport as a stand-in for 767.5 CSS pixels:
    // innerWidth still reads 767, but neither of the old media queries matches.
    window.matchMedia = (query) =>
      matchMedia(query === '(max-width: 767px)' ? '(max-width: 766px)' : query);
  });
  await page.setViewportSize({ width: 960, height: 800 });
  await page.goto('/');
  const desktop = page.locator('[data-slot="sidebar-container"]');
  const trigger = page.getByRole('button', {
    name: '打开资源导航',
    exact: true,
  });
  const sheet = page.getByRole('dialog', { name: 'Oripel', exact: true });
  await expect(desktop).toBeVisible();
  await expect(trigger).toBeHidden();

  await page.setViewportSize({ width: 760, height: 800 });
  await expect(desktop).toHaveCount(0);
  await trigger.click();
  await expect(sheet).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await expect(sheet).toBeVisible();

  await page.setViewportSize({ width: 767, height: 800 });
  await expect(sheet).toBeVisible();
  await expect(desktop).toHaveCount(0);
  await page.setViewportSize({ width: 768, height: 800 });
  await expect(desktop).toBeVisible();
  await expect(sheet).toBeHidden();
  await expect(trigger).toBeHidden();

  await page.setViewportSize({ width: 720, height: 800 });
  await expect(trigger).toBeVisible();
  await expect(sheet).toBeHidden();
  await page.setViewportSize({ width: 960, height: 800 });
  await expect(desktop).toBeVisible();
  await expect(trigger).toBeHidden();
});
