import { expect, test } from './app-test';
import {
  expectContentHandoff,
  observeContentMotion,
} from './content-motion-helpers';
import { enterSettings, returnHome } from './settings-helpers';
import { compactNavigation, useNavigationFixture } from './navigation-fixture';
import { mockSuggestions } from './suggestion-fixture';

test.beforeEach(async ({ page }) => {
  await useNavigationFixture(page, compactNavigation);
  await mockSuggestions(page);
});

test('minified seconds preserve category and settings content timings', async ({
  page,
}) => {
  await page.goto('/');
  // Reproduce production CSS serialization without changing the actual timings.
  await page.evaluate(() => {
    const style = document.documentElement.style;
    style.setProperty('--motion-content-half', '.225s');
    style.setProperty('--motion-content', '.45s');
    style.setProperty('--motion-island', '.6s');
  });
  const categoryRoot = page.locator('[data-category-viewport]');
  const category = await observeContentMotion(
    categoryRoot,
    '[data-category-pane]',
  );
  await page.getByRole('tab', { name: '设计', exact: true }).click();
  expect((await category.sample(0, 0.5)).duration).toBe(225);
  expect(
    await page
      .locator('[data-category-indicator]')
      .evaluate(
        (node) => node.getAnimations()[0]!.effect!.getTiming().duration,
      ),
  ).toBe(450);
  await category.finish(0);
  expect((await category.sample(1, 0.5)).duration).toBe(225);
  await category.finish(1);
  await expect(categoryRoot).toHaveAttribute('data-phase', 'idle');
  await category.stop();

  await enterSettings(page);
  const root = page.locator('.settings-content');
  const settings = await observeContentMotion(root, '.settings-page');
  await page.getByRole('button', { name: '书签', exact: true }).click();
  const exit = await settings.sample(0, 0.5);
  expect(exit.duration).toBe(225);
  expect(exit.panels.find((panel) => panel.active)?.opacity).toBeCloseTo(0.5);
  await settings.finish(0);
  const entry = await settings.sample(1, 0.5);
  expect(entry.duration).toBe(225);
  expect(entry.owner).toBe('bookmarks');
  expect(entry.panels.find((panel) => panel.active)?.opacity).toBeCloseTo(0.5);
  await settings.finish(1);
  await expect(root).toHaveAttribute('data-content-phase', 'idle');
  await settings.stop();
});

for (const width of [2560, 1200, 390]) {
  test(`islands share a prepared 600ms timeline and hand off without overlapping text at ${width}`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: width === 2560 ? 1440 : 844 });
    await page.goto('/');
    await page.locator('input[name=q]').fill('保留的文字');
    if (width < 768)
      await page.getByRole('button', { name: '打开资源导航' }).click();
    const records = [];
    for (const expanded of [true, false]) {
      const record = await page
        .getByRole('button', {
          name: expanded ? '设置' : width < 768 ? '返回首页' : '搜索',
          exact: true,
        })
        .evaluate(async (button, expanded) => {
          const shell = document.querySelector<HTMLElement>('.primary-island')!;
          const nav = document.querySelector(
            expanded ? '.navigation-settings' : '.navigation-home',
          )!;
          const state = (selector: string) => {
            const node = document.querySelector(selector);
            if (!node) return 0;
            const style = getComputedStyle(node);
            return style.visibility === 'visible' ? Number(style.opacity) : 0;
          };
          const begin = performance.now();
          const frames = [];
          (button as HTMLButtonElement).click();
          do {
            await new Promise(requestAnimationFrame);
            const main = shell
              .getAnimations()
              .find((animation) => !(animation instanceof CSSTransition));
            const left = nav
              ?.getAnimations()
              .find(
                (animation) =>
                  animation instanceof CSSTransition &&
                  animation.transitionProperty === 'transform',
              );
            frames.push({
              at: performance.now() - begin,
              mainDuration: main?.effect?.getComputedTiming().endTime,
              navDuration: left?.effect?.getComputedTiming().endTime,
              mainEnd:
                main?.startTime != null
                  ? Number(main.startTime) +
                    Number(main.effect!.getComputedTiming().endTime)
                  : null,
              navEnd:
                left?.startTime != null
                  ? Number(left.startTime) +
                    Number(left.effect!.getComputedTiming().endTime)
                  : null,
              home: state('.primary-home'),
              settings: state('.primary-settings'),
              navHome: state('.navigation-home'),
              navSettings: state('.navigation-settings'),
              overflow:
                document.documentElement.scrollWidth > innerWidth ||
                document.documentElement.scrollHeight > innerHeight,
            });
          } while (performance.now() - begin < 950);
          return frames;
        }, expanded);
      records.push(record);
      expect(record.some((frame) => frame.mainDuration === 600)).toBe(true);
      expect(
        record.some((frame) => Math.min(frame.home, frame.settings) > 0.001),
      ).toBe(false);
      expect(record.some((frame) => frame.overflow)).toBe(false);
      if (width >= 768) {
        expect(
          record.some(
            (frame) => Math.min(frame.navHome, frame.navSettings) > 0.001,
          ),
        ).toBe(false);
        const both = record.find(
          (frame) => frame.mainEnd !== null && frame.navEnd !== null,
        )!;
        expect(both).toBeDefined();
        expect(both.navDuration).toBe(600);
        expect(Math.abs(both.mainEnd! - both.navEnd!)).toBeLessThan(20);
      }
    }
    await info.attach('island timelines', {
      body: JSON.stringify(records, null, 2),
      contentType: 'application/json',
    });
    await expect(page.locator('input[name=q]')).toHaveValue('保留的文字');
    await expect(page.locator('input[name=q]')).toBeFocused();
  });
}

test('settings contents exit before entry, settle on the latest target and retain the preview', async ({
  page,
}) => {
  await page.goto('/');
  await enterSettings(page);
  await page
    .locator('[data-testid=home-preview]')
    .evaluate((node) => node.setAttribute('data-retained', 'yes'));
  await expectContentHandoff({
    root: page.locator('.settings-content'),
    panels: '.settings-page',
    trigger: page.getByRole('button', { name: '通用', exact: true }),
    from: 'appearance',
    to: 'general',
  });
  await page.getByRole('button', { name: '书签', exact: true }).click();
  await page.getByRole('button', { name: '主题与布局', exact: true }).click();
  await expect(page.locator('.settings-content')).toHaveAttribute(
    'data-content-phase',
    'idle',
  );
  await expect(
    page.getByRole('radio', { name: '深色', exact: true }),
  ).toBeVisible();
  await expect(page.locator('[data-testid=home-preview]')).toHaveAttribute(
    'data-retained',
    'yes',
  );
  await page.getByRole('button', { name: '通用', exact: true }).click();
  await page.getByRole('button', { name: '书签', exact: true }).click();
  await expect(page.locator('.settings-content')).toHaveAttribute(
    'data-content-phase',
    'idle',
  );
  await expect(
    page.getByRole('heading', { name: '书签', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('list', { name: '书签管理树', exact: true }),
  ).toBeVisible();
  const preview = page.getByTestId('home-preview');
  const previewCategory = preview.locator('[role=tab][data-state=active]');
  const previousCategory = await previewCategory.textContent();
  await returnHome(page);
  await page.getByRole('tab', { name: '设计', exact: true }).click();
  await expect(previewCategory).toHaveText(previousCategory!);
  await enterSettings(page);
  await page.getByRole('button', { name: '主题与布局', exact: true }).click();
  await expect(previewCategory).toHaveText('设计');
  await expect(preview).toHaveAttribute('data-retained', 'yes');
});

test('category cleanup retains its carrier, font metrics and the clear final pose', async ({
  page,
}, info) => {
  await page.goto('/');
  await page
    .locator('[data-category-pane]')
    .evaluate((node) => node.setAttribute('data-retained', 'yes'));
  await page.getByRole('tab', { name: '设计', exact: true }).click();
  await expect(page.locator('[data-category-viewport]')).toHaveAttribute(
    'data-phase',
    'idle',
  );
  const pane = page.locator('[data-category-pane]');
  await expect(pane).toHaveAttribute('data-retained', 'yes');
  const stable = await pane.evaluate(async (node) => {
    const samples = [];
    for (let i = 0; i < 3; i++) {
      const label = node.querySelector('a span')!;
      const style = getComputedStyle(label);
      const layer = getComputedStyle(node);
      const bounds = label.getBoundingClientRect();
      samples.push({
        size: style.fontSize,
        weight: style.fontWeight,
        color: style.color,
        family: style.fontFamily,
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
        filter: layer.filter,
        transform: layer.transform,
      });
      await new Promise(requestAnimationFrame);
    }
    return samples;
  });
  expect(stable[1]).toEqual(stable[0]);
  expect(stable[2]).toEqual(stable[0]);
  expect(stable[0]!.filter).toBe('blur(0px)');
  expect(stable[0]!.transform).toBe('matrix(1, 0, 0, 1, 0, 0)');
  await info.attach('settled category text', {
    body: await pane.screenshot(),
    contentType: 'image/png',
  });
});

test('reveal, bookmark, capsule and dialog consumers follow the shared motion policy', async ({
  page,
}) => {
  await page.goto('/');
  const values = await page.evaluate(() => {
    const style = (selector: string) =>
      getComputedStyle(document.querySelector(selector)!);
    return {
      search: style('.search-suggestions').transitionDuration,
      bookmark: style('.bookmark-reveal').transitionDuration,
      arrow: style('.bookmark-chevron').transitionDuration,
      greeting: style('.search-greeting').transitionDuration,
    };
  });
  expect(values.search.split(',').map((s) => s.trim())).toContain('0.35s');
  expect(values.bookmark).toBe('0.4s');
  expect(values.arrow).toBe(values.bookmark);
  expect(values.greeting).toBe('0.3s');
  await page
    .getByRole('tab', { name: '设计', exact: true })
    .evaluate((node) => (node as HTMLButtonElement).click());
  expect(
    await page
      .locator('[data-category-indicator]')
      .evaluate(
        (node) => node.getAnimations()[0]!.effect!.getTiming().duration,
      ),
  ).toBe(450);
  await enterSettings(page);
  await page.getByRole('button', { name: '网站与分类', exact: true }).click();
  await page.getByRole('button', { name: '新增分类', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCSS(
    'animation-duration',
    '0.35s',
  );
});

test('reduced motion skips handoff delays, including when enabled midway', async ({
  page,
}) => {
  await page.goto('/');
  await page
    .getByRole('button', { name: '设置', exact: true })
    .evaluate((node) => (node as HTMLButtonElement).click());
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('.primary-island')).toHaveAttribute(
    'data-morphing',
    'false',
  );
  await page.getByRole('button', { name: '搜索设置', exact: true }).click();
  await expect(page.locator('.settings-content')).toHaveAttribute(
    'data-content-phase',
    'idle',
  );
  await expect(
    page.getByRole('switch', { name: '在线搜索建议', exact: true }),
  ).toBeVisible();
  await returnHome(page);
  await page.getByRole('tab', { name: '设计', exact: true }).click();
  await expect(page.locator('[data-category-viewport]')).toHaveAttribute(
    'data-phase',
    'idle',
  );
  expect(
    await page
      .locator('[data-category-pane]')
      .evaluate((node) => node.getAnimations().length),
  ).toBe(0);
});
