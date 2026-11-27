import { expect, test, type Page } from '@playwright/test';
import { PREFERENCES_KEY } from '../packages/core/src/preferences';
import { enterSettings } from './settings-helpers';
import { mockSuggestions } from './suggestion-fixture';

async function openLayoutTab(page: Page) {
  await enterSettings(page);
  await page.getByRole('tab', { name: '布局', exact: true }).click();
  return page.getByRole('region', { name: '布局设置内容' });
}

test('navigation side switch plays 600ms WAAPI FLIP without residual transform', async ({
  page,
}) => {
  await mockSuggestions(page);
  await page.setViewportSize({ width: 1440, height: 680 });
  await page.addInitScript((key) => {
    if (!localStorage.getItem(key)) {
      localStorage.setItem(
        key,
        JSON.stringify({
          schemaVersion: 2,
          onlineSuggestions: false,
          layout: {
            navigationSide: 'left',
            mirrorRightLayout: false,
          },
        }),
      );
    }
  }, PREFERENCES_KEY);

  await page.goto('/');
  const layout = await openLayoutTab(page);
  const side = layout.getByRole('radiogroup', { name: '导航岛位置' });
  const right = side.getByRole('radio', { name: '右侧' });
  const left = side.getByRole('radio', { name: '左侧' });
  const mirrorRow = layout.locator('.layout-mirror-reveal');

  await expect(mirrorRow).toHaveAttribute('data-open', 'false');
  await expect(mirrorRow).toHaveAttribute('aria-hidden', 'true');
  await expect(mirrorRow).toHaveJSProperty('inert', true);

  await right.click();
  // Sample mid-animation WAAPI state and non-zero intermediate translateX
  // immediately before running attribute assertions.
  const mid = await page.evaluate(async () => {
    await new Promise((r) =>
      requestAnimationFrame(() => requestAnimationFrame(r)),
    );
    const selectors = [
      "[data-slot='sidebar-container']",
      '.primary-island[data-settings-settled]',
      '.home-preview-navigation',
      '.home-preview-main',
    ];
    const items = selectors.map((selector) => {
      const el = document.querySelector<HTMLElement>(selector)!;
      const anims = el.getAnimations();
      const timing = anims[0]?.effect?.getComputedTiming();
      const tx = new DOMMatrixReadOnly(getComputedStyle(el).transform).m41;
      return {
        selector,
        count: anims.length,
        duration: timing?.duration,
        tx,
      };
    });
    const previewMain = document
      .querySelector<HTMLElement>('.home-preview-main')!
      .getBoundingClientRect();
    const previewIslandEl = document.querySelector<HTMLElement>(
      '.home-preview-island',
    )!;
    const previewIsland = previewIslandEl.getBoundingClientRect();
    const previewIslandCenterOffset = Math.abs(
      previewIsland.left +
        previewIsland.width / 2 -
        (previewMain.left + previewMain.width / 2),
    );
    return {
      items,
      previewIslandAnims: previewIslandEl.getAnimations().length,
      previewIslandCenterOffset,
    };
  });

  await expect(page.locator('html')).toHaveAttribute(
    'data-navigation-side',
    'right',
  );
  await expect(mirrorRow).toHaveAttribute('data-open', 'true');
  await expect(mirrorRow).not.toHaveAttribute('aria-hidden', 'true');
  await expect(mirrorRow).toHaveJSProperty('inert', false);

  for (const item of mid.items) {
    expect(item.count).toBe(1);
    expect(item.duration).toBe(600);
    expect(Math.abs(item.tx)).toBeGreaterThan(5);
  }
  const previewMain = mid.items.find(
    (item) => item.selector === '.home-preview-main',
  )!;
  expect(previewMain.tx).toBeGreaterThan(200);
  expect(previewMain.tx).toBeLessThanOrEqual(272.5);
  expect(mid.previewIslandAnims).toBe(0);
  expect(mid.previewIslandCenterOffset).toBeLessThan(0.5);

  // Wait for animations to finish and verify zero residual transform.
  await expect
    .poll(async () =>
      page.evaluate(() => {
        const selectors = [
          "[data-slot='sidebar-container']",
          '.primary-island[data-settings-settled]',
          '.home-preview-navigation',
          '.home-preview-main',
        ];
        return selectors.every((selector) => {
          const el = document.querySelector<HTMLElement>(selector)!;
          return (
            el.getAnimations().length === 0 &&
            getComputedStyle(el).transform === 'none'
          );
        });
      }),
    )
    .toBe(true);

  await left.click();
  await expect(mirrorRow).toHaveAttribute('data-open', 'false');
  await expect(mirrorRow).toHaveAttribute('aria-hidden', 'true');
  await expect(mirrorRow).toHaveJSProperty('inert', true);
});

test('mirrorRightLayout toggle plays 450ms WAAPI FLIP on columns, mode buttons and pill', async ({
  page,
}) => {
  await mockSuggestions(page);
  await page.setViewportSize({ width: 1440, height: 680 });
  await page.addInitScript((key) => {
    if (!localStorage.getItem(key)) {
      localStorage.setItem(
        key,
        JSON.stringify({
          schemaVersion: 2,
          onlineSuggestions: false,
          layout: {
            navigationSide: 'right',
            mirrorRightLayout: false,
          },
        }),
      );
    }
  }, PREFERENCES_KEY);

  await page.goto('/');
  const layout = await openLayoutTab(page);

  // Initial load with saved navigationSide='right' must not play FLIP.
  const initialAnims = await page.evaluate(() => {
    const sidebar = document.querySelector("[data-slot='sidebar-container']")!;
    return sidebar.getAnimations().length;
  });
  expect(initialAnims).toBe(0);

  // Scroll controls slightly and verify scrollTop & switch focus survive FLIP.
  await layout.evaluate((el) => {
    el.scrollTop = 48;
  });
  const mirror = layout.getByRole('switch', {
    name: '同步镜像底部按钮与设置预览',
  });
  await mirror.focus();
  const scrollBeforeClick = await layout.evaluate((el) => el.scrollTop);
  expect(scrollBeforeClick).toBeGreaterThan(0);
  await mirror.click();
  await expect(page.locator('html')).toHaveAttribute(
    'data-mirror-right',
    'true',
  );

  const mid = await page.evaluate(async () => {
    await new Promise((r) =>
      requestAnimationFrame(() => requestAnimationFrame(r)),
    );
    const controls = document.querySelector<HTMLElement>(
      ".settings-page[data-active='true'] > .settings-page-body.settings-appearance > *",
    )!;
    const preview = document.querySelector<HTMLElement>(
      ".settings-shared-preview[data-visible='true'] > .settings-preview",
    )!;
    const buttons = Array.from(
      document.querySelectorAll<HTMLElement>(
        '[data-sidebar=sidebar] [data-mode-switch] [data-navigation-mode]',
      ),
    );
    const pill = document.querySelector<HTMLElement>(
      '[data-sidebar=sidebar] [data-mode-indicator]',
    )!;
    return {
      controls: {
        count: controls.getAnimations().length,
        duration: controls.getAnimations()[0]?.effect?.getComputedTiming()
          .duration,
        tx: new DOMMatrixReadOnly(getComputedStyle(controls).transform).m41,
      },
      preview: {
        count: preview.getAnimations().length,
        duration: preview.getAnimations()[0]?.effect?.getComputedTiming()
          .duration,
        tx: new DOMMatrixReadOnly(getComputedStyle(preview).transform).m41,
      },
      buttons: buttons.map((b) => ({
        mode: b.dataset.navigationMode,
        count: b.getAnimations().length,
        duration: b.getAnimations()[0]?.effect?.getComputedTiming().duration,
        tx: new DOMMatrixReadOnly(getComputedStyle(b).transform).m41,
      })),
      pillCount: pill.getAnimations().length,
      pillDuration: pill.getAnimations()[0]?.effect?.getComputedTiming()
        .duration,
    };
  });

  expect(mid.controls.count).toBe(1);
  expect(mid.controls.duration).toBe(450);
  expect(Math.abs(mid.controls.tx)).toBeGreaterThan(5);
  expect(mid.preview.count).toBe(1);
  expect(mid.preview.duration).toBe(450);
  expect(Math.abs(mid.preview.tx)).toBeGreaterThan(5);

  const outerButtons = mid.buttons.filter((b) => b.mode !== 'ai');
  for (const btn of outerButtons) {
    expect(btn.count).toBe(1);
    expect(btn.duration).toBe(450);
    expect(Math.abs(btn.tx)).toBeGreaterThan(5);
  }
  expect(mid.pillCount).toBe(1);
  expect(mid.pillDuration).toBe(450);

  // Wait for completion, then verify alignment, preserved scroll/focus, and no residual transform.
  await expect
    .poll(async () =>
      page.evaluate(() => {
        const controls = document.querySelector<HTMLElement>(
          ".settings-page[data-active='true'] > .settings-page-body.settings-appearance > *",
        )!;
        const preview = document.querySelector<HTMLElement>(
          ".settings-shared-preview[data-visible='true'] > .settings-preview",
        )!;
        const buttons = Array.from(
          document.querySelectorAll<HTMLElement>(
            '[data-sidebar=sidebar] [data-mode-switch] [data-navigation-mode]',
          ),
        );
        return (
          [controls, preview, ...buttons].every(
            (el) =>
              el.getAnimations().length === 0 &&
              getComputedStyle(el).transform === 'none',
          ) &&
          document
            .querySelector<HTMLElement>(
              '[data-sidebar=sidebar] [data-mode-indicator]',
            )!
            .getAnimations().length === 0
        );
      }),
    )
    .toBe(true);

  const settled = await page.evaluate(() => {
    const pill = document
      .querySelector<HTMLElement>(
        '[data-sidebar=sidebar] [data-mode-indicator]',
      )!
      .getBoundingClientRect();
    const activeBtn = document
      .querySelector<HTMLElement>(
        '[data-sidebar=sidebar] [data-mode-switch] [data-sidebar=menu-button][data-active=true]',
      )!
      .getBoundingClientRect();
    const controls = document.querySelector<HTMLElement>(
      '[aria-label="布局设置内容"]',
    )!;
    return {
      dx: Math.abs(pill.left - activeBtn.left),
      dw: Math.abs(pill.width - activeBtn.width),
      scrollTop: controls.scrollTop,
    };
  });
  expect(settled.dx).toBeLessThan(0.5);
  expect(settled.dw).toBeLessThan(0.5);
  expect(settled.scrollTop).toBe(scrollBeforeClick);
  await expect(mirror).toBeFocused();
});

test('rapid reverse continues from current visual position and reduced motion skips FLIP', async ({
  page,
}) => {
  await mockSuggestions(page);
  await page.setViewportSize({ width: 1440, height: 680 });
  await page.goto('/');
  const layout = await openLayoutTab(page);
  const side = layout.getByRole('radiogroup', { name: '导航岛位置' });
  const right = side.getByRole('radio', { name: '右侧' });
  const left = side.getByRole('radio', { name: '左侧' });

  await right.click();
  // Wait ~150ms mid-flight, then reverse and compare against the visual left
  // captured right before the click (allowing for click actionability latency).
  await page.waitForTimeout(150);
  const beforeReverseLeft = await page.evaluate(() => {
    return document
      .querySelector<HTMLElement>("[data-slot='sidebar-container']")!
      .getBoundingClientRect().left;
  });
  await left.click();
  const afterReverseLeft = await page.evaluate(() => {
    return document
      .querySelector<HTMLElement>("[data-slot='sidebar-container']")!
      .getBoundingClientRect().left;
  });
  // Must continue from the mid-flight visual position rather than snapping back to 8px.
  expect(afterReverseLeft).toBeGreaterThan(200);
  expect(beforeReverseLeft).toBeGreaterThan(200);

  await expect
    .poll(async () =>
      page.evaluate(
        () =>
          document
            .querySelector<HTMLElement>("[data-slot='sidebar-container']")!
            .getAnimations().length,
      ),
    )
    .toBe(0);

  // Enable prefers-reduced-motion and verify FLIP is skipped.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await right.click();
  const reducedAnims = await page.evaluate(() => {
    const sidebar = document.querySelector<HTMLElement>(
      "[data-slot='sidebar-container']",
    )!;
    return {
      count: sidebar.getAnimations().length,
      transform: getComputedStyle(sidebar).transform,
    };
  });
  expect(reducedAnims.count).toBe(0);
  expect(reducedAnims.transform).toBe('none');
});
