import { writeFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { compactNavigation, useNavigationFixture } from './navigation-fixture';
import { mockSuggestions } from './suggestion-fixture';
import {
  enterSettings,
  primaryIsland,
  waitForSettings,
} from './settings-helpers';

const viewports = [
  { width: 2560, height: 1440 },
  { width: 1200, height: 800 },
  { width: 390, height: 844 },
];
const pages = ['主题', '布局', '壁纸', '网站管理', '书签', '数据与备份'];

test.beforeEach(async ({ page }) => {
  await useNavigationFixture(page, compactNavigation);
  await mockSuggestions(page);
});

async function openDrawer(page: Page, settings = false) {
  if (page.viewportSize()!.width < 768)
    await page
      .getByRole('button', {
        name: settings ? '打开设置导航' : '打开资源导航',
        exact: true,
      })
      .click();
}

async function selectPage(page: Page, name: string) {
  await openDrawer(page, true);
  const section = ['主题', '布局', '壁纸'].includes(name)
    ? '主题与布局'
    : name === '网站管理'
      ? '网站与分类'
      : name;
  await page
    .getByRole('navigation', { name: '设置导航' })
    .getByRole('button', { name: section, exact: true })
    .click();
  if (section === '主题与布局') {
    await page
      .getByRole('tab', {
        name: name === '布局' ? '布局' : '主题',
        exact: true,
      })
      .click();
    await page
      .getByRole('region', {
        name:
          name === '布局'
            ? '布局设置内容'
            : name === '壁纸'
              ? '画布背景'
              : '界面主题',
        exact: true,
      })
      .scrollIntoViewIfNeeded();
  } else if (name !== section)
    await page.getByRole('tab', { name, exact: true }).click();
  await expect(
    page.getByRole('heading', { name: section, exact: true }),
  ).toBeVisible();
  await expect(page.locator('.settings-content')).toHaveAttribute(
    'data-content-phase',
    'idle',
  );
  const panels = page.locator(
    '.settings-page[data-active=true] .settings-panels-body',
  );
  if (await panels.count())
    await expect(panels).toHaveAttribute('data-content-phase', 'idle');
}

// Record real rAF frames, including native scroll geometry, rather than relying
// on a screenshot or assuming every legitimately long settings page fits.
async function record(page: Page, expanded: boolean, interrupt = false) {
  if (expanded) await openDrawer(page);
  return page.evaluate(
    async ({ expanded, interrupt }) => {
      const shell = document.querySelector<HTMLElement>('.primary-island')!;
      const settings = shell.querySelector<HTMLElement>('.primary-settings')!;
      const target = document.querySelector<HTMLElement>(
        '.settings-destination',
      )!;
      const request = (settingsMode: boolean) => {
        const returnButton = shell.querySelector<HTMLButtonElement>(
          '.settings-page[data-active=true] .settings-page-header button:last-child',
        );
        const label = settingsMode ? '设置' : '搜索';
        const button =
          document.querySelector<HTMLButtonElement>(
            `[data-slot=sidebar-footer] button[aria-label="${label}"]`,
          ) ?? returnButton;
        if (!button) throw new Error('Missing settings toggle');
        button.click();
      };
      const started = performance.now();
      const frames: {
        time: number;
        shell: number;
        settings: number;
        target: number;
        shellWidth: number;
        settingsWidth: number;
        targetWidth: number;
        opacity: number;
        columns: {
          left: number;
          right: number;
          frame: number;
        } | null;
        busy: boolean;
        expanded: boolean;
        top: number;
        clipped: boolean;
        rootOverflow: boolean;
        wallpaperFilter: string;
        wallpaperOpacity: string;
        scroll: {
          name: string;
          client: number;
          content: number;
          overflow: boolean;
        }[];
      }[] = [];
      let reversed = false;
      let resumed = false;
      request(expanded);
      while (performance.now() - started < 1000) {
        await new Promise(requestAnimationFrame);
        const time = performance.now() - started;
        const busy = shell.dataset.morphing === 'true';
        const isExpanded = shell.dataset.expanded === 'true';
        if (busy || isExpanded) {
          const bounds = shell.getBoundingClientRect();
          const inner = settings.getBoundingClientRect();
          const wallpaper = getComputedStyle(
            document.querySelector('.start-page > [data-home-wallpaper]') ??
              document.querySelector('.start-page')!,
          );
          const active = settings.querySelector(
            '.settings-page[data-active=true]',
          )!;
          const left = active.querySelector(
            '.settings-personalization-controls > :first-child',
          );
          const right = settings.querySelector(
            '.settings-shared-preview[data-visible=true] .settings-preview',
          );
          const frame = right?.querySelector('.home-preview-frame');
          const destination = target.getBoundingClientRect();
          const scroll = [
            ...active.querySelectorAll<HTMLElement>(
              '.settings-controls-scroll [data-slot=scroll-area-viewport], .settings-page-scroll',
            ),
          ]
            .filter((n) => !n.closest('.settings-subpanel[data-active=false]'))
            .map((n) => ({
              name: n.getAttribute('aria-label') ?? n.className,
              client: n.clientHeight,
              content: n.scrollHeight,
              overflow: n.scrollHeight > n.clientHeight + 1,
            }));
          frames.push({
            time,
            shell: bounds.height,
            settings: inner.height,
            target: destination.height,
            shellWidth: bounds.width,
            settingsWidth: inner.width,
            targetWidth: destination.width,
            opacity: Number(getComputedStyle(settings).opacity),
            columns:
              left && right && frame
                ? {
                    left: left.clientWidth,
                    right: right.clientWidth,
                    frame: frame.clientWidth,
                  }
                : null,
            busy,
            expanded: isExpanded,
            top: inner.top - bounds.top,
            clipped: getComputedStyle(shell).overflowY === 'hidden',
            rootOverflow:
              document.documentElement.scrollHeight > innerHeight ||
              document.documentElement.scrollWidth > innerWidth,
            wallpaperFilter: wallpaper.filter,
            wallpaperOpacity: wallpaper.opacity,
            scroll,
          });
        }
        // Reverse twice while running, then settle in the originally requested mode.
        if (
          interrupt &&
          busy &&
          time > 95 &&
          !reversed &&
          isExpanded === expanded
        ) {
          request(!expanded);
          reversed = true;
        } else if (
          interrupt &&
          busy &&
          time > 190 &&
          reversed &&
          !resumed &&
          isExpanded !== expanded
        ) {
          request(expanded);
          resumed = true;
        }
        if (time > (interrupt ? 680 : 470) && !busy && isExpanded === expanded)
          break;
      }
      if (interrupt && (!reversed || !resumed))
        throw new Error('Both reversal requests must occur during playback');
      return frames;
    },
    { expanded, interrupt },
  );
}

function assertFrames(frames: Awaited<ReturnType<typeof record>>) {
  const moving = frames.filter((frame) => frame.busy);
  expect(moving.length).toBeGreaterThan(2);
  for (const frame of moving) {
    expect(Math.abs(frame.settings - frame.target)).toBeLessThan(1);
    expect(Math.abs(frame.settingsWidth - frame.targetWidth)).toBeLessThan(1);
    expect(Math.abs(frame.top)).toBeLessThan(1);
    expect(frame.clipped).toBe(true);
    expect(frame.rootOverflow).toBe(false);
    // Fullscreen dimming competes with both island transitions in Firefox.
    // Keep the wallpaper static; geometry checks above still require a real morph.
    expect(frame.wallpaperFilter).toBe('none');
    expect(frame.wallpaperOpacity).toBe('1');
  }
}

const settingsWidthLock = (page: Page) =>
  primaryIsland(page).evaluate((node) =>
    node.style.getPropertyValue('--settings-viewport-width'),
  );

test('mid-width settings keep both columns and the preview at their settled widths', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const opening = await record(page, true);
  await waitForSettings(page, true);
  const settled = opening.at(-1)!;
  expect(settled.busy).toBe(false);
  expect(settled.columns?.left).toBeGreaterThan(0);
  expect(settled.columns?.right).toBeGreaterThan(0);
  expect(settled.columns?.frame).toBeGreaterThan(0);
  expect(await settingsWidthLock(page)).toBe('');

  const closing = await record(page, false);
  await waitForSettings(page, false);
  expect(await settingsWidthLock(page)).toBe('');
  const framesPath = info.outputPath('mid-width-frames.json');
  await writeFile(framesPath, JSON.stringify({ opening, closing }, null, 2));
  await info.attach('mid-width island frames', {
    path: framesPath,
    contentType: 'application/json',
  });
  for (const frames of [opening, closing]) {
    assertFrames(frames);
    const visible = frames.filter(
      ({ busy, opacity }) => busy && opacity > 0.02,
    );
    expect(visible.length).toBeGreaterThan(2);
    expect(
      visible.some(
        ({ opacity, shellWidth, targetWidth }) =>
          opacity < 0.98 && Math.abs(shellWidth - targetWidth) > 8,
      ),
    ).toBe(true);
    for (const frame of visible) {
      expect(frame.columns, `${frame.time}ms`).toEqual(settled.columns);
    }
  }

  await enterSettings(page);
  await page.setViewportSize({ width: 1600, height: 900 });
  await expect
    .poll(() =>
      page.locator('.primary-settings').evaluate((node) => {
        const destination = document.querySelector('.settings-destination')!;
        return node.clientWidth - destination.clientWidth;
      }),
    )
    .toBe(0);
  expect(
    await page
      .locator('.primary-settings')
      .evaluate((node) => node.clientWidth),
  ).toBeGreaterThan(settled.settingsWidth);
  expect(await settingsWidthLock(page)).toBe('');
});

for (const viewport of viewports) {
  test(`settings keep target-height layout without transient scrollbars at ${viewport.width}x${viewport.height}`, async ({
    page,
  }, info) => {
    test.setTimeout(60_000);
    await page.setViewportSize(viewport);
    await page.goto('/');
    const initial = await record(page, true);
    await waitForSettings(page, true);
    await writeFile(
      info.outputPath('initial-frames.json'),
      JSON.stringify(initial, null, 2),
    );
    const preview = await page.getByTestId('home-preview').elementHandle();
    const samples = [];
    for (const name of pages) {
      await selectPage(page, name);
      const baseline = await page
        .locator('.settings-page[data-active=true]')
        .evaluate((n) =>
          [
            ...n.querySelectorAll<HTMLElement>(
              '.settings-controls-scroll [data-slot=scroll-area-viewport], .settings-page-scroll',
            ),
          ]
            .filter((n) => !n.closest('.settings-subpanel[data-active=false]'))
            .map((n) => ({
              name: n.getAttribute('aria-label') ?? n.className,
              overflow: n.scrollHeight > n.clientHeight + 1,
            })),
        );
      const closing = await record(page, false);
      await waitForSettings(page, false);
      await expect(page.locator('input[name=q]')).toBeFocused();
      expect(
        await primaryIsland(page).evaluate((n) =>
          n.style.getPropertyValue('--settings-viewport-height'),
        ),
      ).toBe('');
      const opening = await record(page, true);
      await waitForSettings(page, true);
      await expect(
        page.locator('.settings-page[data-active=true] > header h1'),
      ).toBeFocused();
      samples.push({ name, baseline, opening, closing });
    }
    const path = info.outputPath('frames.json');
    await writeFile(path, JSON.stringify(samples, null, 2));
    await info.attach('rAF settings morph frames', {
      path,
      contentType: 'application/json',
    });
    assertFrames(initial);
    for (const sample of samples) {
      for (const frames of [sample.opening, sample.closing]) {
        assertFrames(frames);
        for (const frame of frames.filter((frame) => frame.busy))
          for (const scroll of frame.scroll) {
            const stable = sample.baseline.find(
              (item) => item.name === scroll.name,
            )!;
            if (!stable.overflow)
              expect(scroll.overflow, `${sample.name} at ${frame.time}ms`).toBe(
                false,
              );
          }
      }
    }
    expect(
      await page
        .getByTestId('home-preview')
        .evaluate((n, original) => n === original, preview),
    ).toBe(true);
  });
}

for (const viewport of viewports) {
  test(`interrupted morphs retain target layout and clean up after the latest closing at ${viewport.width}x${viewport.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto('/');
    assertFrames(await record(page, true, true));
    await waitForSettings(page, true);
    expect(await settingsWidthLock(page)).toBe('');
    const preview = await page.getByTestId('home-preview').elementHandle();
    assertFrames(await record(page, false, true));
    await waitForSettings(page, false);
    expect(await settingsWidthLock(page)).toBe('');
    expect(
      await primaryIsland(page).evaluate((n) =>
        n.style.getPropertyValue('--settings-viewport-height'),
      ),
    ).toBe('');
    await expect(page.locator('input[name=q]')).toBeFocused();
    await record(page, true);
    await waitForSettings(page, true);
    expect(
      await page
        .getByTestId('home-preview')
        .evaluate((n, original) => n === original, preview),
    ).toBe(true);
  });
}

test('target height follows viewport resizes, and genuinely long controls still scroll after morphing', async ({
  page,
}) => {
  await page.goto('/');
  await enterSettings(page);
  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    await expect
      .poll(() =>
        page
          .locator('.primary-settings')
          .evaluate((n) => n.getBoundingClientRect().height),
      )
      .toBe(viewport.height - 16);
  }
  for (const [name, selector] of [
    ['壁纸', '[data-slot=scroll-area-viewport][aria-label="主题设置内容"]'],
    ['网站管理', '[data-slot=scroll-area-viewport][aria-label="网站管理内容"]'],
    ['书签', '[data-slot=scroll-area-viewport][aria-label="书签管理内容"]'],
  ]) {
    await selectPage(page, name!);
    const scroll = page
      .locator('.settings-page[data-active=true]')
      .locator(selector!);
    await scroll.evaluate((n) => {
      const content = document.createElement('div');
      content.style.height = '2000px';
      (n.firstElementChild ?? n).append(content);
    });
    await scroll.hover();
    await page.mouse.wheel(0, 650);
    // Headless Firefox can resolve declared "thin" to "none" even in a blank
    // document. Verify actual scrolling rather than platform scrollbar chrome.
    await expect
      .poll(() => scroll.evaluate((n) => n.scrollTop))
      .toBeGreaterThan(0);
    expect(await scroll.evaluate((n) => getComputedStyle(n).overflowY)).toBe(
      'scroll',
    );
  }
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(
    844,
  );
});

test('reduced motion uses the final settings size immediately and releases the temporary dimensions', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await enterSettings(page);
  expect(await settingsWidthLock(page)).toBe('');
  const destination = await page.locator('.settings-destination').boundingBox();
  expect(await page.locator('.primary-settings').boundingBox()).toEqual(
    destination,
  );
  expect(
    await page
      .locator('.primary-settings')
      .evaluate((n) => n.getBoundingClientRect().height),
  ).toBe(944);
  expect(
    await primaryIsland(page).evaluate((n) => n.getAnimations().length),
  ).toBe(0);
  await page
    .locator(
      '.settings-page[data-active=true] .settings-page-header button:last-child',
    )
    .evaluate((n: HTMLButtonElement) => n.click());
  await waitForSettings(page, false);
  expect(await settingsWidthLock(page)).toBe('');
  expect(
    await primaryIsland(page).evaluate((n) =>
      n.style.getPropertyValue('--settings-viewport-height'),
    ),
  ).toBe('');
  await expect(page.locator('input[name=q]')).toBeFocused();
});
