import { returnToSearch } from './ai-ui-actions';
import { expect, test, type Page } from './app-test';
import { writeFile } from 'node:fs/promises';
import { PREFERENCES_KEY } from '../packages/core/src/preferences';

const shell = (page: Page) => page.getByTestId('primary-island');
const ai = (page: Page) =>
  page.getByRole('region', { name: 'Pel', exact: true });
async function settled(page: Page, mode: string) {
  await expect(shell(page)).toHaveAttribute('data-mode', mode);
  await expect(shell(page)).toHaveAttribute('data-morphing', 'false');
}
async function openAi(page: Page) {
  // A reduced-motion mode change can settle before the old Sheet unmounts.
  await expect(
    page.getByRole('dialog', { name: 'Oripel', exact: true }),
  ).toBeHidden();
  const trigger = page
    .locator('[data-mode-switch]')
    .getByRole('button', { name: 'Pel', exact: true });
  if (!(await trigger.isVisible()))
    await page
      .getByRole('button', { name: /打开资源导航|打开设置导航/, exact: true })
      .click();
  await trigger.click();
  await settled(page, 'ai');
}
test.beforeEach(async ({ page }) => {
  await page.addInitScript(
    (key) =>
      localStorage.setItem(
        key,
        JSON.stringify({ schemaVersion: 2, onlineSuggestions: false }),
      ),
    PREFERENCES_KEY,
  );
});

test('one shell preserves input, selection and AI instance; home restores shortcuts without an AI modal', async ({
  page,
}) => {
  await page.goto('/');
  const input = page.locator('input[name=q]');
  await input.fill('keep island selection');
  await input.evaluate((n: HTMLInputElement) =>
    n.setSelectionRange(2, 9, 'backward'),
  );
  const originalInput = await input.elementHandle();
  const originalShell = await shell(page).elementHandle();
  await expect(page.locator('[data-ai-assistant]')).toHaveCount(0);
  const nav = await page
    .getByRole('complementary', { name: '资源侧边栏' })
    .boundingBox();
  await openAi(page);
  await expect(ai(page)).toBeVisible();
  const originalAi = await page.locator('[data-ai-assistant]').elementHandle();
  await expect(
    ai(page).getByRole('heading', { name: 'Pel', exact: true }),
  ).toBeFocused();
  await expect(
    ai(page).getByRole('heading', { name: '想整理什么？', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: '跳到 Pel 对话', exact: true }),
  ).toBeAttached();
  await expect(page.getByRole('dialog', { name: 'Pel' })).toHaveCount(0);
  await expect(page.locator('[data-slot=dialog-overlay]')).toHaveCount(0);
  await expect(input).toHaveValue('keep island selection');
  expect(await input.evaluate((n) => n.closest('[inert]') !== null)).toBe(true);
  expect(
    await page.getByRole('complementary', { name: '资源侧边栏' }).boundingBox(),
  ).toEqual(nav);
  await page
    .locator('[data-mode-switch]')
    .getByRole('button', { name: 'Pel', exact: true })
    .click();
  await settled(page, 'ai');
  expect(await page.locator('[data-ai-assistant]').count()).toBe(1);
  // Navigation remains reachable: there is no modal focus trap.
  await page.getByRole('button', { name: '设置', exact: true }).focus();
  await expect(
    page.getByRole('button', { name: '设置', exact: true }),
  ).toBeFocused();
  const settingsTooltip = page
    .locator('[data-slot="tooltip-content"]')
    .filter({ hasText: '设置' });
  await expect(settingsTooltip).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(settingsTooltip).toBeHidden();
  await settled(page, 'ai');
  await page.keyboard.press('Escape');
  await settled(page, 'home');
  await expect(input).toBeFocused();
  expect(
    await input.evaluate((n: HTMLInputElement) => [
      n.selectionStart,
      n.selectionEnd,
      n.selectionDirection,
    ]),
  ).toEqual([2, 9, 'backward']);
  expect(
    await originalInput!.evaluate(
      (n) => n === document.querySelector('input[name=q]'),
    ),
  ).toBe(true);
  expect(
    await originalShell!.evaluate(
      (n) => n === document.querySelector('.primary-island'),
    ),
  ).toBe(true);
  expect(
    await originalAi!.evaluate(
      (n) => n === document.querySelector('[data-ai-assistant]'),
    ),
  ).toBe(true);
  await page.keyboard.press('Control+k');
  expect(
    await input.evaluate((n: HTMLInputElement) => [
      n.selectionStart,
      n.selectionEnd,
    ]),
  ).toEqual([0, 21]);
  await page.keyboard.type('works');
  await expect(input).toHaveValue('works');
});

test('settings and AI switch directly and retain the settings section', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await settled(page, 'settings');
  await page
    .getByRole('navigation', { name: '设置导航' })
    .getByRole('button', { name: '通用', exact: true })
    .click();
  await expect(
    page.getByRole('heading', { name: '数据与备份', exact: true }),
  ).toBeVisible();
  const transitions = await page.evaluate(async () => {
    const island = document.querySelector('.primary-island')!;
    const modes: string[] = [];
    const observer = new MutationObserver(() =>
      modes.push(island.getAttribute('data-mode')!),
    );
    observer.observe(island, {
      attributes: true,
      attributeFilter: ['data-mode'],
    });
    (document.querySelector('[data-ai-trigger]') as HTMLButtonElement).click();
    await new Promise((r) => setTimeout(r, 800));
    observer.disconnect();
    return modes;
  });
  await settled(page, 'ai');
  expect(transitions).not.toContain('home');
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await settled(page, 'settings');
  await expect(
    page.getByRole('heading', { name: '通用', exact: true, level: 1 }),
  ).toBeFocused();
  await openAi(page);
  await returnToSearch(page);
  await settled(page, 'home');
});

test('rapid reversals continue from the current pose; all three views and hidden descendants settle correctly', async ({
  page,
}, info) => {
  await page.goto('/');
  const frames = await page.evaluate(async () => {
    const island = document.querySelector<HTMLElement>('.primary-island')!;
    const samples: {
      t: number;
      mode: string;
      w: number;
      h: number;
      x: number;
      y: number;
      busy: boolean;
      opacity: number;
    }[] = [];
    const click = (label: string) =>
      (
        document.querySelector(
          `[data-slot=sidebar-footer] button[aria-label="${label}"]`,
        ) as HTMLButtonElement
      ).click();
    const start = performance.now();
    let one = false,
      two = false,
      three = false;
    click('Pel');
    while (performance.now() - start < 1250) {
      await new Promise(requestAnimationFrame);
      const t = performance.now() - start;
      if (t > 130 && !one) {
        click('设置');
        one = true;
      }
      if (t > 245 && !two) {
        click('Pel');
        two = true;
      }
      if (t > 350 && !three) {
        click('Pel');
        three = true;
      }
      const r = island.getBoundingClientRect();
      samples.push({
        t,
        mode: island.dataset.mode!,
        w: r.width,
        h: r.height,
        x: r.x,
        y: r.y,
        busy: island.dataset.morphing === 'true',
        opacity: Number(
          getComputedStyle(island.querySelector('.primary-ai')!).opacity,
        ),
      });
    }
    return samples;
  });
  await settled(page, 'ai');
  await writeFile(
    info.outputPath('frames.json'),
    JSON.stringify(frames, null, 2),
  );
  expect(frames.filter((f) => f.busy).length).toBeGreaterThan(5);
  expect(frames.some((f) => f.opacity > 0 && f.opacity < 1)).toBe(true);
  for (const f of frames) {
    expect(f.w).toBeGreaterThan(100);
    expect(f.h).toBeGreaterThan(20);
    expect(f.x).toBeGreaterThanOrEqual(0);
    expect(f.y).toBeGreaterThanOrEqual(0);
  }
  // Catch a one-frame snap back to the search/settings destination on reversal.
  for (let n = 1; n < frames.length; n++)
    if (frames[n]!.t - frames[n - 1]!.t < 45) {
      expect(Math.abs(frames[n]!.w - frames[n - 1]!.w)).toBeLessThan(180);
      expect(Math.abs(frames[n]!.h - frames[n - 1]!.h)).toBeLessThan(180);
    }
  expect(
    await page
      .locator('.primary-home')
      .evaluate((n) => n.hasAttribute('inert')),
  ).toBe(true);
  expect(
    await page
      .locator('.primary-settings')
      .evaluate((n) => n.hasAttribute('inert')),
  ).toBe(true);
  await returnToSearch(page);
  await settled(page, 'home');
  expect(
    await page.locator('.primary-ai').evaluate((n) => n.hasAttribute('inert')),
  ).toBe(true);
});

test('IME delays the latest destination; IME and consumed Escape never close AI', async ({
  page,
}) => {
  await page.goto('/');
  await page.locator('input[name=q]').dispatchEvent('compositionstart');
  await page
    .locator('[data-mode-switch]')
    .getByRole('button', { name: 'Pel', exact: true })
    .click();
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await expect(shell(page)).toHaveAttribute('data-mode', 'home');
  await page.locator('input[name=q]').dispatchEvent('compositionend');
  await settled(page, 'settings');
  await openAi(page);
  await ai(page).dispatchEvent('compositionstart');
  await page.keyboard.press('Escape');
  await settled(page, 'ai');
  await ai(page).dispatchEvent('compositionend');
  await ai(page).evaluate((n) => {
    const e = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
    });
    e.preventDefault();
    n.dispatchEvent(e);
  });
  await settled(page, 'ai');
  await page.keyboard.press('Escape');
  await settled(page, 'home');
});

for (const theme of ['dark', 'light'])
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 390, height: 640 },
  ])
    test(`bounded ${theme} island at ${viewport.width}x${viewport.height} supports resize and reduced motion`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await page.emulateMedia({
        reducedMotion: 'reduce',
        colorScheme: theme as 'dark' | 'light',
      });
      await page.addInitScript(
        ({ key, theme }) =>
          localStorage.setItem(
            key,
            JSON.stringify({ themeMode: theme, onlineSuggestions: false }),
          ),
        { key: PREFERENCES_KEY, theme },
      );
      await page.goto('/');
      await openAi(page);
      await expect(page.locator('.primary-ai')).toHaveCSS(
        'transition-duration',
        '0s',
      );
      const bounds = await shell(page).boundingBox();
      const canvas = await page.locator('#search-canvas').boundingBox();
      expect(
        Math.abs(
          bounds!.x + bounds!.width / 2 - (canvas!.x + canvas!.width / 2),
        ),
      ).toBeLessThan(1);
      // The floating mobile launcher reserves the first 64 px of the canvas.
      const clearance = viewport.width < 768 ? 64 : 0;
      expect(
        Math.abs(
          bounds!.y + bounds!.height / 2 - (viewport.height + clearance) / 2,
        ),
      ).toBeLessThan(1);
      if (clearance) expect(bounds!.y).toBeGreaterThanOrEqual(clearance);
      expect(bounds!.width).toBeLessThanOrEqual(
        Math.min(
          Math.max(1024, viewport.width * 0.66),
          1344,
          viewport.width - 32,
        ),
      );
      expect(bounds!.height).toBeCloseTo(
        Math.min(
          Math.max(736, viewport.height * 0.78),
          992,
          viewport.height - clearance - 32,
        ),
        0,
      );
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(viewport.width);
      expect(
        await page
          .getByRole('region', { name: 'Pel 对话' })
          .evaluate(
            (n) => n.clientHeight > 0 && n.scrollWidth <= n.clientWidth,
          ),
      ).toBe(true);
      if (viewport.width < 768) {
        await page
          .getByRole('button', { name: '打开资源导航', exact: true })
          .click();
        await expect(
          page.getByRole('dialog', { name: 'Oripel', exact: true }),
        ).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(
          page.getByRole('dialog', { name: 'Oripel', exact: true }),
        ).toBeHidden();
        await settled(page, 'ai');
        await page
          .getByRole('button', { name: '打开资源导航', exact: true })
          .click();
        await page.getByRole('button', { name: '设置', exact: true }).click();
        await settled(page, 'settings');
        await openAi(page);
      }
      await page.screenshot({
        path: `.output/ai-island/${theme}-${viewport.width}-${test.info().project.name}.png`,
      });
      await page.setViewportSize({ width: 1000, height: 600 });
      await expect(shell(page)).toHaveAttribute('data-ai-settled', '');
      await expect
        .poll(async () => {
          const b = await shell(page).boundingBox();
          return Math.round(b!.y + b!.height / 2);
        })
        .toBe(300);
      await returnToSearch(page);
      await settled(page, 'home');
      await expect(page.locator('input[name=q]')).toBeFocused();
      expect(
        await page.evaluate(() => [
          document.documentElement.scrollWidth,
          document.documentElement.scrollHeight,
        ]),
      ).toEqual([1000, 600]);
    });

test('AI morph reads minified seconds as 600ms and reaches a real intermediate size', async ({
  page,
}) => {
  await page.goto('/');
  await page.evaluate(() =>
    document.documentElement.style.setProperty('--motion-island', '.6s'),
  );
  const initial = (await shell(page).boundingBox())!.width;
  await page
    .locator('[data-mode-switch]')
    .getByRole('button', { name: 'Pel', exact: true })
    .click();
  await expect
    .poll(() =>
      shell(page).evaluate((n) =>
        n.getAnimations().some((a) => a.effect?.getTiming().duration === 600),
      ),
    )
    .toBe(true);
  await expect
    .poll(async () => {
      const width = (await shell(page).boundingBox())!.width;
      return width > initial + 1 && width < 671;
    })
    .toBe(true);
  await settled(page, 'ai');
});

test('Pel loads each view on demand and the large island expands at 2560px', async ({
  page,
}) => {
  const assistantModule = '**/packages/ui/src/components/ai-assistant.tsx*';
  const settingsModule = '**/packages/ui/src/components/ai-settings.tsx*';
  const requests = new Set<string>();
  page.on('request', (request) => {
    requests.add(new URL(request.url()).pathname.split('/').at(-1)!);
  });
  await page.setViewportSize({ width: 2560, height: 1440 });
  await page.goto('/');
  await expect(page.locator('input[name=q]')).toBeFocused();
  expect(requests.has('ai-assistant.tsx')).toBe(false);
  expect(requests.has('ai-settings.tsx')).toBe(false);

  await page.getByRole('button', { name: '设置', exact: true }).click();
  await settled(page, 'settings');
  await page.getByRole('tab', { name: '布局', exact: true }).click();
  await page
    .getByRole('radiogroup', { name: 'Pel 岛大小' })
    .getByRole('radio', { name: '大', exact: true })
    .click();
  expect(requests.has('ai-settings.tsx')).toBe(false);
  const settingsRequested = page.waitForRequest(settingsModule);
  await page
    .getByRole('navigation', { name: '设置导航' })
    .getByRole('button', { name: 'Pel', exact: true })
    .click();
  await settingsRequested;
  await expect(
    page.getByRole('heading', { name: 'Pel', exact: true, level: 1 }),
  ).toBeFocused();
  await expect(
    page
      .getByRole('region', { name: 'Pel 设置内容' })
      .getByText('服务连接', { exact: true }),
  ).toBeVisible();
  expect(requests.has('ai-assistant.tsx')).toBe(false);

  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(assistantModule, async (route) => {
    await promise;
    await route.continue();
  });
  try {
    await openAi(page);
    await expect(
      page.getByText('正在加载 Pel…', { exact: true }),
    ).toBeVisible();
    expect((await shell(page).boundingBox())!.width).toBeCloseTo(1728, 0);
    expect((await shell(page).boundingBox())!.height).toBeCloseTo(1216, 0);
  } finally {
    release();
  }
  await expect(ai(page)).toBeVisible();
  await expect(
    ai(page).getByRole('heading', { name: 'Pel', exact: true }),
  ).toBeFocused();
});

test('480px Pel sizes keep one reachable resource navigation trigger on either side', async ({
  page,
}) => {
  await page.setViewportSize({ width: 480, height: 824 });
  await page.goto('/');
  const trigger = page.getByRole('button', {
    name: '打开资源导航',
    exact: true,
  });
  const floating = page.locator('.mobile-navigation-launcher button');
  const sheet = page.getByRole('dialog', { name: 'Oripel', exact: true });
  const updateLayout = (layout: Record<string, string | boolean>) =>
    page.evaluate(
      async ({ path, patch }) => {
        const { updatePreferences } = await import(path);
        updatePreferences((current: { layout?: object }) => ({
          layout: { ...current.layout, ...patch },
        }));
      },
      {
        path: '/@fs/root/fff-start/packages/ui/src/lib/use-preferences.ts',
        patch: layout,
      },
    );
  const verifyDrawerSlide = async (direction: -1 | 1) => {
    const pose = await sheet.evaluate(async (element) => {
      const [animation] = element.getAnimations();
      animation!.pause();
      await animation!.ready;
      animation!.currentTime = 0;
      const start = new DOMMatrix(getComputedStyle(element).transform);
      animation!.currentTime = 300;
      const middle = new DOMMatrix(getComputedStyle(element).transform);
      animation!.finish();
      const bounds = element.getBoundingClientRect();
      return {
        start: [start.a, start.d, start.e, start.f],
        middleX: middle.e,
        x: bounds.x,
        right: innerWidth - bounds.right,
        y: bounds.y,
        bottom: innerHeight - bounds.bottom,
      };
    });
    expect(pose.start).toEqual([1, 1, direction * 296, 0]);
    expect(pose.middleX * direction).toBeGreaterThan(0);
    expect(pose.middleX * direction).toBeLessThan(296);
    expect(pose.y).toBe(8);
    expect(pose.bottom).toBe(8);
    expect(direction < 0 ? pose.x : pose.right).toBe(8);
    await expect(sheet).toHaveCSS('border-top-width', '1px');
    await expect(sheet).not.toHaveCSS('border-top-left-radius', '0px');
    await expect(sheet).not.toHaveCSS('box-shadow', 'none');
  };
  await updateLayout({ aiSize: 'large' });
  await expect(floating).toBeVisible();
  await expect(floating.locator('svg path[fill="currentColor"]')).toHaveCount(
    3,
  );
  await expect(floating).not.toHaveCSS('box-shadow', 'none');
  expect((await floating.boundingBox())!.x).toBeCloseTo(16, 0);
  await trigger.click();
  await expect(sheet).toHaveCSS('animation-name', 'resource-drawer-open');
  await expect(sheet).toHaveCSS('animation-duration', '0.6s');
  await verifyDrawerSlide(-1);
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCSS('animation-name', 'resource-drawer-close');
  await expect(sheet).toBeHidden();
  await expect(floating).toBeFocused();

  await openAi(page);
  await expect(ai(page)).toBeVisible();
  await expect(trigger).toHaveCount(1);
  await expect(floating).toBeVisible();
  await expect
    .poll(async () => (await shell(page).boundingBox())!.width)
    .toBeCloseTo(448, 0);
  const button = (await floating.boundingBox())!;
  expect((await shell(page).boundingBox())!.y).toBeGreaterThan(
    button.y + button.height,
  );
  await trigger.click();
  await expect(sheet).toBeVisible();
  await sheet.getByRole('button', { name: '关闭资源导航' }).click();
  await expect(sheet).toBeHidden();
  await expect(floating).toBeFocused();

  await updateLayout({
    aiSize: 'medium',
    navigationSide: 'right',
    mirrorRightLayout: true,
  });
  expect(
    (await floating.boundingBox())!.x + (await floating.boundingBox())!.width,
  ).toBeCloseTo(464, 0);
  await expect
    .poll(async () => (await shell(page).boundingBox())!.width)
    .toBeCloseTo(448, 0);
  await trigger.click();
  await expect(sheet).toHaveAttribute('data-side', 'right');
  await verifyDrawerSlide(1);
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCSS('animation-name', 'resource-drawer-close');
  await expect(sheet).toBeHidden();
  await expect(floating).toBeFocused();

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await updateLayout({ aiSize: 'max' });
  await expect(floating).toBeHidden();
  await expect(
    ai(page).getByRole('button', { name: '打开资源导航' }),
  ).toBeVisible();
  await expect
    .poll(async () => (await shell(page).boundingBox())!.width)
    .toBeCloseTo(464, 0);
  await trigger.click();
  await expect(sheet).toHaveCSS('animation-name', 'none');
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect(trigger).toBeFocused();
});

test('returning home accepts immediate typing during Pel and settings transitions', async ({
  page,
}) => {
  const warnings: string[] = [];
  page.on('console', (msg) => {
    if (msg.text().includes('Blocked aria-hidden')) warnings.push(msg.text());
  });
  await page.goto('/');
  const input = page.locator('input[name=q]');
  async function typeDuringReturn(text: string) {
    expect(
      await input.evaluate((node) => document.activeElement === node),
    ).toBe(true);
    await page.keyboard.type(text);
    await expect(input).toHaveValue(text);
    await expect(shell(page)).toHaveAttribute('data-morphing', 'true');
    await settled(page, 'home');
    await expect(input).toHaveValue(text);
    await input.clear();
  }
  await openAi(page);
  await page.keyboard.press('Escape');
  await typeDuringReturn('instant1');
  await page.setViewportSize({ width: 480, height: 900 });
  await openAi(page);
  await ai(page)
    .getByRole('button', { name: '更多 Pel 选项', exact: true })
    .click();
  await page.getByRole('menuitem', { name: '返回搜索' }).click();
  await typeDuringReturn('instant2');
  await page.getByRole('button', { name: '打开资源导航', exact: true }).click();
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await settled(page, 'settings');
  await page
    .getByRole('button', { name: '返回首页', exact: true })
    .press('Enter');
  await typeDuringReturn('instant3');
  expect(warnings).toEqual([]);
});

test('empty navigation transfers focus to the canvas then settings heading', async ({
  page,
}) => {
  await page.addInitScript(
    (key) =>
      localStorage.setItem(
        key,
        JSON.stringify({
          schemaVersion: 2,
          language: 'en',
          onboardingCompleted: true,
          navigation: { catalog: { categories: [], sites: [] } },
        }),
      ),
    PREFERENCES_KEY,
  );
  await page.goto('/');
  await page
    .locator('.navigation-home')
    .getByRole('button', { name: 'Open settings' })
    .press('Enter');
  expect(await page.evaluate(() => document.activeElement?.id)).toBe(
    'search-canvas',
  );
  await settled(page, 'settings');
  await expect(page.locator('#settings-page-sites h1')).toBeFocused();
});
