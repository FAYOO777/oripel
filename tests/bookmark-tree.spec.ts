import { test as base, expect, type Page } from '@playwright/test';
import { PREFERENCES_KEY } from '../packages/core/src/preferences';
import { getSearchSuggestions } from '../packages/core/src/search';
import { compactNavigation, useNavigationFixture } from './navigation-fixture';
import { nestedBookmarks } from './bookmark-fixture';

const test = base.extend({
  browser: [
    async ({ playwright, browserName }, use) => {
      const browser = await playwright[browserName].launch(
        browserName === 'chromium' ? { channel: 'chromium' } : {},
      );
      try {
        await use(browser);
      } finally {
        await browser.close();
      }
    },
    { scope: 'worker' },
  ],
});

const row = (page: Page, id: string) => page.locator(`[data-folder="${id}"]`);
const trigger = (page: Page, id: string) =>
  row(page, id).locator(':scope > button');
const content = (page: Page, id: string) =>
  page.locator(`[data-bookmark-content="${id}"]`);
const region = (page: Page) => page.getByRole('region', { name: '书签文件夹' });
const height = (page: Page, id: string) =>
  content(page, id).evaluate((n) => n.getBoundingClientRect().height);

test.beforeEach(async ({ page }) => {
  await useNavigationFixture(page, {
    ...compactNavigation,
    folders: nestedBookmarks,
  });
});

async function togglePaused(page: Page, id: string) {
  await row(page, id).evaluate(async (n) => {
    n.querySelector<HTMLButtonElement>(':scope > button')!.click();
    await new Promise(requestAnimationFrame);
    const animations = [
      n.querySelector(':scope > button .bookmark-chevron')!,
      n.querySelector('[data-bookmark-content]')!,
    ].flatMap((el) => el.getAnimations());
    // Gecko must commit the pending pause before seeking a CSS transition.
    for (const animation of animations) animation.pause();
    await Promise.all(animations.map((animation) => animation.ready));
    for (const animation of animations) animation.currentTime = 0;
    await new Promise(requestAnimationFrame);
  });
}
async function sample(page: Page, id: string, time: number) {
  return row(page, id).evaluate(async (n, time) => {
    const panel = n.querySelector<HTMLElement>('[data-bookmark-content]')!;
    const arrow = n.querySelector<SVGElement>(
      ':scope > button .bookmark-chevron',
    )!;
    for (const el of [panel, arrow])
      for (const animation of el.getAnimations()) animation.currentTime = time;
    // Flush the sampled pose into the rendering timeline before testing reversal.
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    const matrix = new DOMMatrixReadOnly(
      getComputedStyle(arrow).transform === 'none'
        ? undefined
        : getComputedStyle(arrow).transform,
    );
    return {
      height: panel.getBoundingClientRect().height,
      angle: (Math.atan2(matrix.b, matrix.a) * 180) / Math.PI,
      opacity: getComputedStyle(panel).opacity,
    };
  }, time);
}
async function finish(page: Page) {
  await page.evaluate(() => {
    for (const el of document.querySelectorAll(
      '[data-bookmark-content], .bookmark-chevron',
    ))
      for (const animation of el.getAnimations()) animation.finish();
  });
  await expect
    .poll(() =>
      region(page).evaluate((n) => n.getAnimations({ subtree: true }).length),
    )
    .toBe(0);
}
async function expectNaturalHeight(page: Page, id: string) {
  expect(
    await content(page, id).evaluate((n) =>
      Math.abs(
        n.getBoundingClientRect().height - n.firstElementChild!.scrollHeight,
      ),
    ),
  ).toBeLessThan(1);
}

test('folder height reveals children, moves following rows and rotates its own arrow in both directions', async ({
  page,
}) => {
  await page.goto('/');
  const full = await height(page, 'workspace');
  expect(full).toBeGreaterThan(50);
  const siblingY = (await row(page, 'inspiration').boundingBox())!.y;
  await togglePaused(page, 'workspace');
  expect((await sample(page, 'workspace', 0)).height).toBeCloseTo(full, 1);
  const middle = await sample(page, 'workspace', 125);
  expect(middle.height).toBeGreaterThan(0);
  expect(middle.height).toBeLessThan(full);
  expect(middle.angle).toBeGreaterThan(0);
  expect(middle.angle).toBeLessThan(90);
  expect(middle.opacity).toBe('1');
  expect((await row(page, 'inspiration').boundingBox())!.y).toBeCloseTo(
    siblingY - full + middle.height,
    0,
  );
  await expect(trigger(page, 'workspace')).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  await expect(
    page.getByRole('link', { name: 'MDN Web Docs', exact: true }),
  ).toHaveCount(0);
  await finish(page);
  expect(await height(page, 'workspace')).toBe(0);
  await togglePaused(page, 'workspace');
  const entering = await sample(page, 'workspace', 125);
  expect(entering.height).toBeGreaterThan(0);
  expect(entering.height).toBeLessThan(full);
  await expect(content(page, 'workspace').locator(':scope > div')).toHaveCSS(
    'overflow',
    'hidden',
  );
  await finish(page);
  await expectNaturalHeight(page, 'workspace');
  expect((await row(page, 'inspiration').boundingBox())!.y).toBeCloseTo(
    siblingY,
    1,
  );
});

test('nested animations resolve intrinsic height while parents and children change together', async ({
  page,
}) => {
  await page.goto('/');
  await togglePaused(page, 'workspace');
  await finish(page);
  await togglePaused(page, 'workspace');
  await sample(page, 'workspace', 70);
  await togglePaused(page, 'frontend');
  await sample(page, 'frontend', 90);
  const beforeChild = await height(page, 'workspace');
  await sample(page, 'frontend', 190);
  expect(await height(page, 'workspace')).toBeGreaterThan(beforeChild);
  await togglePaused(page, 'patterns');
  await sample(page, 'patterns', 100);
  await finish(page);
  for (const id of ['workspace', 'frontend', 'patterns'])
    await expectNaturalHeight(page, id);
  // Open ancestors keep following real content, including additions after initial measurement.
  const before = await height(page, 'workspace');
  await content(page, 'patterns')
    .locator('ul')
    .evaluate((n) => {
      const li = document.createElement('li');
      li.textContent = '动态高度样例';
      li.style.height = '40px';
      n.append(li);
    });
  expect(await height(page, 'workspace')).toBeGreaterThan(before + 35);
  await expectNaturalHeight(page, 'workspace');
  await expect(trigger(page, 'empty-folder')).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  expect(
    await trigger(page, 'empty-folder')
      .locator('svg')
      .last()
      .evaluate((n) => getComputedStyle(n).transform),
  ).toBe('none');
  await trigger(page, 'empty-folder').evaluate((n) =>
    (n as HTMLButtonElement).click(),
  );
  await finish(page);
  expect(await height(page, 'empty-folder')).toBe(0);
});

test('rapid reversals continue at the rendered height without leaving blank layout space', async ({
  page,
}) => {
  await page.goto('/');
  const full = await height(page, 'workspace');
  await togglePaused(page, 'workspace');
  const middle = await sample(page, 'workspace', 100);
  await togglePaused(page, 'workspace');
  const reversed = await sample(page, 'workspace', 0);
  expect(reversed.height).toBeCloseTo(middle.height, 0);
  expect(reversed.angle).toBeCloseTo(middle.angle, 0);
  await finish(page);
  expect(await height(page, 'workspace')).toBeCloseTo(full, 1);
  await trigger(page, 'workspace').evaluate(async (n) => {
    for (let i = 0; i < 9; i++) {
      (n as HTMLButtonElement).click();
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
  });
  await finish(page);
  await expect(trigger(page, 'workspace')).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  expect(await height(page, 'workspace')).toBe(0);
  expect(
    await content(page, 'workspace').evaluate((n) => n.getAnimations().length),
  ).toBe(0);
});

test('parent collapse preserves descendants and restores persistent state without initial animations', async ({
  page,
  context,
}) => {
  await page.goto('/');
  for (const id of ['frontend', 'patterns']) {
    await trigger(page, id).click();
    await finish(page);
  }
  await trigger(page, 'workspace').click();
  await finish(page);
  expect(
    await page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key)!).navigation.openFolderIds,
      PREFERENCES_KEY,
    ),
  ).toEqual(expect.arrayContaining(['frontend', 'patterns']));
  await page.reload();
  await expect(trigger(page, 'workspace')).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  await expect(
    page.getByRole('button', { name: '前端资料', exact: true }),
  ).toHaveCount(0);
  await trigger(page, 'workspace').click();
  await finish(page);
  for (const id of ['workspace', 'frontend', 'patterns']) {
    await expect(trigger(page, id)).toHaveAttribute('aria-expanded', 'true');
    await expectNaturalHeight(page, id);
  }
  await page.addInitScript(() => {
    const capture = () => {
      const panels = [
        ...document.querySelectorAll<HTMLElement>('[data-bookmark-content]'),
      ];
      if (!panels.length) {
        requestAnimationFrame(capture);
        return;
      }
      Reflect.set(
        window,
        'bookmarkBoot',
        panels.map((n) => ({
          id: n.dataset.bookmarkContent,
          height: n.getBoundingClientRect().height,
          animations: n.getAnimations().length,
        })),
      );
    };
    requestAnimationFrame(capture);
  });
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => Reflect.get(window, 'bookmarkBoot')))
    .toBeTruthy();
  const boot = (await page.evaluate(() =>
    Reflect.get(window, 'bookmarkBoot'),
  )) as { id: string; height: number; animations: number }[];
  for (const id of ['workspace', 'frontend', 'patterns']) {
    const item = boot.find((n) => n.id === id)!;
    expect(item.height).toBeGreaterThan(0);
    expect(item.animations).toBe(0);
  }
  const next = await context.newPage();
  await useNavigationFixture(next, {
    ...compactNavigation,
    folders: nestedBookmarks,
  });
  await next.goto('/');
  for (const id of ['workspace', 'frontend', 'patterns'])
    await expect(trigger(next, id)).toHaveAttribute('aria-expanded', 'true');
  await next.close();
});

test('scroll masks follow actual overflow during expansion, collapse and resizing', async ({
  page,
}) => {
  await page.goto('/');
  await trigger(page, 'frontend').click();
  await finish(page);
  await togglePaused(page, 'patterns');
  for (const time of [0, 60, 125, 200]) {
    await sample(page, 'patterns', time);
    await region(page).evaluate(async (n) => {
      n.scrollTop = 0;
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
    });
    const overflow = await region(page).evaluate(
      (n) => n.scrollHeight - n.clientHeight > 1,
    );
    await expect(region(page)).toHaveAttribute('data-after', String(overflow));
    await expect(region(page)).toHaveAttribute('data-before', 'false');
  }
  await finish(page);
  await expect(region(page)).toHaveAttribute('data-after', 'true');
  await expect(region(page)).toHaveCSS('scrollbar-width', 'none');
  await region(page).evaluate((n) => {
    n.scrollTop = n.scrollHeight;
  });
  await expect(region(page)).toHaveAttribute('data-after', 'false');
  await expect(region(page)).toHaveAttribute('data-before', 'true');
  await trigger(page, 'workspace').evaluate((n) =>
    (n as HTMLButtonElement).click(),
  );
  await finish(page);
  await expect(region(page)).toHaveAttribute('data-after', 'false');
  await expect(region(page)).toHaveAttribute('data-before', 'false');
  await expect(region(page)).toHaveCSS('mask-image', 'none');
  await page.setViewportSize({ width: 1440, height: 600 });
  await expect(region(page)).toHaveCSS('scrollbar-width', 'none');
});

test('keyboard disclosure and reduced motion work initially and during a running transition', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await trigger(page, 'workspace').press('Enter');
  expect(await height(page, 'workspace')).toBe(0);
  await trigger(page, 'workspace').press('Space');
  await expectNaturalHeight(page, 'workspace');
  expect(
    await content(page, 'workspace').evaluate((n) => n.getAnimations().length),
  ).toBe(0);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await togglePaused(page, 'workspace');
  await sample(page, 'workspace', 90);
  expect(await height(page, 'workspace')).toBeGreaterThan(0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await height(page, 'workspace')).toBe(0);
  expect(
    await content(page, 'workspace').evaluate((n) => n.getAnimations().length),
  ).toBe(0);
});

for (const action of ['click', 'enter', 'modifier', 'middle'] as const) {
  test(`nested bookmark native ${action} keeps its target and never toggles a folder`, async ({
    page,
    context,
  }) => {
    await page.goto('/');
    for (const id of ['frontend', 'patterns']) {
      await trigger(page, id).click();
      await finish(page);
    }
    const url = 'https://example.com/guides/1?view=all#reference';
    await context.route('https://example.com/**', (r) =>
      r.fulfill({
        contentType: 'text/html',
        body: '<title>Destination</title>',
      }),
    );
    const link = page.getByRole('link', { name: '交互参考 1', exact: true });
    await expect(link).toHaveAttribute('href', url);
    expect(
      await link.evaluate((n) => {
        const event = new MouseEvent('contextmenu', {
          bubbles: true,
          cancelable: true,
        });
        n.dispatchEvent(event);
        return event.defaultPrevented;
      }),
    ).toBe(false);
    if (action === 'click') await link.click();
    else if (action === 'enter') {
      await link.focus();
      await link.press('Enter');
    } else {
      const opening = context.waitForEvent('page');
      await link.click(
        action === 'middle'
          ? { button: 'middle' }
          : { modifiers: ['ControlOrMeta'] },
      );
      const next = await opening;
      await expect(next).toHaveURL(url);
      await next.close();
      await expect(page).toHaveURL(
        new URL('/', test.info().project.use.baseURL).href,
      );
      for (const id of ['workspace', 'frontend', 'patterns'])
        await expect(trigger(page, id)).toHaveAttribute(
          'aria-expanded',
          'true',
        );
      return;
    }
    await expect(page).toHaveURL(url);
    await page.goto('/');
    for (const id of ['workspace', 'frontend', 'patterns'])
      await expect(trigger(page, id)).toHaveAttribute('aria-expanded', 'true');
  });
}

test('nested bookmarks use existing search matching and stable link identities', () => {
  const data = { favorites: [], bookmarks: nestedBookmarks };
  const matches = getSearchSuggestions('交互参考 1', data).flatMap(
    (g) => g.items,
  );
  expect(matches[0]).toMatchObject({
    id: 'bookmark-patterns-link-0',
    value: 'https://example.com/guides/1?view=all#reference',
  });
  expect(getSearchSuggestions('前端资料', data)).toEqual([]);
});

test('bookmark disclosure persists immediately and refreshes the retained preview on return', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript((key) => {
    localStorage.setItem(
      key,
      JSON.stringify({ schemaVersion: 2, navigation: { openFolderIds: [] } }),
    );
  }, PREFERENCES_KEY);
  await page.goto('/');
  await page.getByRole('button', { name: '设置', exact: true }).click();
  const preview = page.getByTestId('home-preview');
  const previewFolder = preview.locator('[data-bookmark-content=workspace]');
  await expect(previewFolder).toHaveAttribute('data-open', 'false');
  const retained = await preview.elementHandle();
  await page.getByRole('button', { name: '搜索', exact: true }).click();
  const liveFolder = region(page).locator('[data-folder=workspace] > button');
  const savedIds = () =>
    page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key)!).navigation.openFolderIds,
      PREFERENCES_KEY,
    );
  await liveFolder.click();
  expect(await savedIds()).toContain('workspace');
  await expect(previewFolder).toHaveAttribute('data-open', 'false');
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await expect(previewFolder).toHaveAttribute('data-open', 'true');
  expect(
    await preview.evaluate((node, original) => node === original, retained),
  ).toBe(true);
});
