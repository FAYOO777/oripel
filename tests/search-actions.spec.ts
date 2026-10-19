import { expect, test as base, type Page } from '@playwright/test';
import { mockSuggestions } from './suggestion-fixture';
import { enterSettings, returnHome } from './settings-helpers';

// Native background tabs need full Chromium; headless shell stalls these tabs
// even for a standalone anchor on an otherwise empty HTTP page.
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

const inputOf = (page: Page) =>
  page.getByRole('combobox', { name: '搜索或输入网址' });
const resultOf = (page: Page, name: RegExp) =>
  page.getByRole('listbox', { name: '搜索结果' }).getByRole('option', { name });

async function waitForResults(page: Page, query: string) {
  // The mocked online group can arrive during expansion and move local rows.
  // Test native link actions on their settled targets, not between two layouts.
  await expect(
    resultOf(page, new RegExp(`${query} 官网 Google`)),
  ).toBeVisible();
  await expect
    .poll(() =>
      page
        .locator('.search-suggestions')
        .evaluate((node) => node.getAnimations().length),
    )
    .toBe(0);
}

test.beforeEach(async ({ page, context }) => {
  await mockSuggestions(page);
  await context.route(
    /^https:\/\/(?:github\.com|react\.dev|www\.google\.com)\//,
    (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: '<title>Destination</title>',
      }),
  );
});

for (const action of ['modifier', 'middle'] as const) {
  for (const [query, name, destination] of [
    ['github', /GitHub github.com/, 'https://github.com/'],
    ['react', /React react.dev/, 'https://react.dev/'],
    [
      'react',
      /react 官网 Google/,
      'https://www.google.com/search?q=react+%E5%AE%98%E7%BD%91',
    ],
  ] as const) {
    test(`${action} click opens ${name.source} once in a new tab`, async ({
      page,
      context,
    }) => {
      await page.goto('/');
      const originalUrl = page.url();
      await inputOf(page).fill(query);
      await waitForResults(page, query);
      const result = resultOf(page, name);
      await expect(result).toHaveAttribute('href', destination);
      expect(await result.evaluate((node) => node.tagName)).toBe('A');
      const newPage = context.waitForEvent('page');
      await result.click(
        action === 'middle'
          ? { button: 'middle' }
          : { modifiers: ['ControlOrMeta'] },
      );
      const opened = await newPage;
      // Chromium can append its own metadata to a background Google search.
      const expected = new URL(destination);
      // A background tab may defer load; its committed destination is sufficient.
      await expect
        .poll(() => {
          const url = new URL(opened.url());
          return (
            url.origin === expected.origin &&
            url.pathname === expected.pathname &&
            [...expected.searchParams].every(
              ([key, value]) => url.searchParams.get(key) === value,
            )
          );
        })
        .toBe(true);
      await expect(page).toHaveURL(originalUrl);
      expect(context.pages()).toHaveLength(2);
      await opened.close();
    });
  }
}

test('plain click and Enter on a focused link each navigate exactly once in the current tab', async ({
  page,
  context,
}) => {
  for (const action of ['click', 'enter']) {
    await page.goto('/');
    await inputOf(page).fill('github');
    await waitForResults(page, 'github');
    const result = resultOf(page, /GitHub github.com/);
    let destinations = 0;
    const count = (request: import('@playwright/test').Request) => {
      if (
        request.isNavigationRequest() &&
        request.url() === 'https://github.com/'
      )
        destinations++;
    };
    page.on('request', count);
    if (action === 'click') await result.click();
    else {
      await result.focus();
      await result.press('Enter');
    }
    await expect(page).toHaveURL('https://github.com/');
    expect(destinations).toBe(1);
    expect(context.pages()).toHaveLength(1);
    page.off('request', count);
  }
});

test('native link context menu and Meta-click are not cancelled by the application', async ({
  page,
}) => {
  await page.goto('/');
  await inputOf(page).fill('github');
  await waitForResults(page, 'github');
  const result = resultOf(page, /GitHub github.com/);
  await result.evaluate((node) => {
    node.addEventListener(
      'contextmenu',
      (event) => {
        queueMicrotask(() => {
          node.setAttribute(
            'data-context-prevented',
            String(event.defaultPrevented),
          );
        });
      },
      { once: true },
    );
  });
  await result.click({ button: 'right' });
  await expect(result).toHaveAttribute('data-context-prevented', 'false');
  await expect(page).toHaveURL(
    new URL('/', test.info().project.use.baseURL).href,
  );
  await page.keyboard.press('Escape');
  // Linux cannot emulate macOS browser chrome; assert the Meta event reaches
  // native default handling, then cancel only in this test to keep the page open.
  const metaPrevented = await result.evaluate((node) => {
    let prevented = true;
    const observe = (event: MouseEvent) => {
      prevented = event.defaultPrevented;
      event.preventDefault();
    };
    document.addEventListener('click', observe, { once: true });
    node.dispatchEvent(
      new MouseEvent('click', {
        bubbles: true,
        cancelable: true,
        metaKey: true,
      }),
    );
    return prevented;
  });
  expect(metaPrevented).toBe(false);
});

for (const selected of ['local', 'online'] as const) {
  test(`submit arrow always searches original query with ${selected} selection`, async ({
    page,
  }) => {
    await page.goto('/');
    const query = selected === 'local' ? 'github' : 'react';
    const input = inputOf(page);
    await input.fill(query);
    if (selected === 'local') await input.press('ArrowUp');
    else {
      await expect(resultOf(page, /react 官网 Google/)).toBeVisible();
      await input.press('ArrowDown');
      await input.press('ArrowDown');
    }
    await expect(page.getByRole('option', { selected: true })).toContainText(
      selected === 'local' ? 'GitHub' : 'react 官网',
    );
    await expect(input).toHaveValue(query);
    await page.getByRole('button', { name: '开始搜索或前往网址' }).click();
    await page.waitForURL('https://www.google.com/**');
    expect(new URL(page.url()).searchParams.get('q')).toBe(query);
  });
}

test('clear button collapses results, restores greeting and focus without moving or resizing input', async ({
  page,
}) => {
  await page.setViewportSize({ width: 2560, height: 1440 });
  await page.goto('/');
  const input = inputOf(page);
  const clear = page.getByRole('button', { name: '清空搜索内容' });
  await expect(clear).toHaveCount(0);
  const before = await input.boundingBox();
  await input.fill('react');
  await input.press('ArrowUp');
  await expect(clear).toBeVisible();
  expect(await input.boundingBox()).toEqual(before);
  await clear.click();
  await expect(input).toHaveValue('');
  await expect(input).toBeFocused();
  await expect(input).not.toHaveAttribute('aria-activedescendant');
  await expect(page.locator('.search-island')).toHaveCSS('height', '60px');
  await expect(page.locator('.search-greeting')).toHaveCSS('opacity', '1');
  await expect(clear).toHaveCount(0);
  expect(await input.boundingBox()).toEqual(before);
});

test('typing from the wallpaper preserves first character, existing text, and uppercase', async ({
  page,
}) => {
  await page.goto('/');
  const input = inputOf(page);
  await page.mouse.click(1300, 200);
  // Focus must exist before the first key, without a keydown recovery handler.
  await expect(input).toBeFocused();
  await input.evaluate((node) => {
    node.addEventListener(
      'beforeinput',
      (event) => {
        node.setAttribute(
          'data-native-first-character',
          `${event.isTrusted}:${(event as InputEvent).data}`,
        );
      },
      { once: true },
    );
  });
  await page.keyboard.type('React');
  await expect(input).toHaveAttribute('data-native-first-character', 'true:R');
  await expect(input).toBeFocused();
  await expect(input).toHaveValue('React');
  await page.mouse.click(1300, 200);
  await expect(page.locator('.search-island')).toHaveCSS('height', '60px');
  await page.keyboard.type(' docs');
  await expect(input).toHaveValue('React docs');
});

test('blank wallpaper, greeting and canvas gap close panels without blurring the native input', async ({
  page,
}) => {
  await page.goto('/');
  const input = inputOf(page);
  await input.fill('react');
  await input.press('ArrowUp');
  const before = await input.boundingBox();
  await input.evaluate((node: HTMLInputElement) => {
    node.setSelectionRange(2, 4);
    node.addEventListener('blur', () =>
      node.setAttribute('data-blurred', 'true'),
    );
  });
  for (const target of ['wallpaper', 'greeting', 'gap']) {
    if (target === 'wallpaper') await page.mouse.click(1300, 200);
    else if (target === 'greeting')
      await page.locator('.search-greeting').click();
    else
      await page.locator('.search-stage').click({ position: { x: 2, y: 40 } });
    await expect(input).toBeFocused();
    await expect(input).not.toHaveAttribute('data-blurred');
    await expect(input).toHaveAttribute('aria-expanded', 'false');
    await expect(input).not.toHaveAttribute('aria-activedescendant');
    await expect(input).toHaveValue('react');
    expect(
      await input.evaluate((node: HTMLInputElement) => [
        node.selectionStart,
        node.selectionEnd,
      ]),
    ).toEqual([2, 4]);
    await expect(page.locator('.search-island')).toHaveCSS('height', '60px');
    expect(await input.boundingBox()).toEqual(before);
  }
  await page.getByRole('button', { name: /^切换搜索引擎/ }).click();
  await expect(page.getByRole('listbox', { name: '搜索引擎' })).toBeVisible();
  await page.mouse.click(1300, 200);
  await expect(input).toBeFocused();
  await expect(input).toHaveAttribute('aria-expanded', 'false');
  await input.click();
  await expect(page.getByRole('listbox', { name: '搜索结果' })).toBeVisible();
});

test('clicking blank wallpaper after a sidebar control restores input focus before any key is pressed', async ({
  page,
}) => {
  await page.goto('/');
  const input = inputOf(page);
  await input.fill('已有 ');
  await page.getByRole('tab', { name: '工作', exact: true }).click();
  await expect(input).not.toBeFocused();
  await page.mouse.click(1300, 200);
  await expect(input).toBeFocused();
  await expect(input).toHaveAttribute('aria-expanded', 'false');
  await page.keyboard.type('text');
  await expect(input).toHaveValue('已有 text');
});

test('native composition after a wallpaper click commits Chinese once and preserves the prefix (not a real system IME test)', async ({
  page,
  context,
  browserName,
}) => {
  test.skip(
    browserName !== 'chromium',
    'Chromium CDP composition transport only; real system IME still needs manual verification',
  );
  await page.goto('/');
  const input = inputOf(page);
  await input.fill('已有 ');
  await page.mouse.click(1300, 200);
  await expect(input).toBeFocused();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Input.imeSetComposition', {
    text: 'zhongwen',
    selectionStart: 8,
    selectionEnd: 8,
  });
  // These synthetic keys only check the app's guards, not an OS candidate UI.
  const keys = await input.evaluate((node) => {
    return [{ isComposing: true }, { keyCode: 229 }, {}].flatMap((flags) =>
      ['ArrowDown', 'ArrowUp', ' ', '1', 'Enter', 'Escape'].map((key) => {
        const event = new KeyboardEvent('keydown', {
          key,
          ...flags,
          bubbles: true,
          cancelable: true,
        });
        node.dispatchEvent(event);
        return { key, prevented: event.defaultPrevented };
      }),
    );
  });
  expect(keys.every((event) => !event.prevented)).toBe(true);
  await expect(input).not.toHaveAttribute('aria-activedescendant');
  await cdp.send('Input.imeSetComposition', {
    text: '中文',
    selectionStart: 2,
    selectionEnd: 2,
  });
  await cdp.send('Input.insertText', { text: '中文' });
  await expect(input).toHaveValue('已有 中文');
  await expect(page).toHaveURL(
    new URL('/', test.info().project.use.baseURL).href,
  );
  await cdp.detach();
});

test('browser modifier shortcuts are not consumed and Ctrl/Cmd+B no longer toggles sidebar', async ({
  page,
}) => {
  await page.goto('/');
  await inputOf(page).fill('retained');
  await page.mouse.click(1300, 200);
  const states = await page.evaluate(() => {
    const output = [];
    const originalFocus = document.activeElement;
    for (const modifier of ['ctrlKey', 'metaKey', 'altKey']) {
      const event = new KeyboardEvent('keydown', {
        key: 'b',
        [modifier]: true,
        bubbles: true,
        cancelable: true,
      });
      document.body.dispatchEvent(event);
      output.push({
        modifier,
        prevented: event.defaultPrevented,
        focusUnchanged: document.activeElement === originalFocus,
      });
    }
    return output;
  });
  expect(
    states.every((state) => !state.prevented && state.focusUnchanged),
  ).toBe(true);
  await expect(inputOf(page)).toHaveValue('retained');
  expect(
    await page.evaluate(() => document.cookie.includes('sidebar_state=')),
  ).toBe(false);
});

test('typing does not steal focus from editable fields, controls, overlays, engine list or an inactive home canvas', async ({
  page,
}) => {
  await page.goto('/');
  await inputOf(page).fill('original');
  await page.evaluate(() => {
    const host = document.createElement('div');
    host.id = 'other-fields';
    host.style.cssText = 'position:fixed;top:10px;right:10px;z-index:100';
    host.innerHTML =
      '<input aria-label="other input"><textarea aria-label="other textarea"></textarea><div contenteditable="true" aria-label="editor" style="min-height:24px"></div><button>Other control</button>';
    document.getElementById('search-canvas')!.append(host);
  });
  for (const name of ['other input', 'other textarea', 'editor']) {
    const field = page.getByLabel(name);
    await field.click();
    await page.keyboard.type('text');
    await expect(field).toBeFocused();
  }
  await page.getByRole('button', { name: 'Other control' }).focus();
  await page.keyboard.type('x');
  await expect(
    page.getByRole('button', { name: 'Other control' }),
  ).toBeFocused();
  await enterSettings(page);
  await page.keyboard.type('p');
  await expect(page.locator('input[name=q]')).not.toBeFocused();
  await expect(page.locator('input[name=q]')).toHaveValue('original');
  await returnHome(page);
  await page.getByRole('button', { name: /^切换搜索引擎/ }).click();
  // Engine panel keeps its existing input focus and typing behavior; the canvas
  // handler must not append a second copy of any character.
  await page.keyboard.type('r');
  await expect(inputOf(page)).toHaveValue('originalr');
  await page.mouse.click(1300, 200);
  await page.locator('#search-canvas').evaluate((node) => {
    node.removeAttribute('data-type-to-search');
    (node as HTMLElement).focus();
  });
  await page.mouse.click(1300, 200);
  await page.keyboard.type('z');
  await expect(inputOf(page)).not.toBeFocused();
  await expect(inputOf(page)).toHaveValue('originalr');
});

test('top engine button is icon-only with tooltip, and all engine SVGs use currentColor', async ({
  page,
}) => {
  await page.goto('/');
  const button = page.getByRole('button', {
    name: '切换搜索引擎，当前 Google',
  });
  expect(await button.textContent()).toBe('');
  await expect(
    button.locator('[data-slot=search-engine-icon]'),
  ).toHaveAttribute('data-engine', 'google');
  const bounds = (await button.boundingBox())!;
  expect(bounds.width).toBeGreaterThanOrEqual(48);
  expect(bounds.height).toBeGreaterThanOrEqual(36);
  await button.hover();
  await expect(page.getByRole('tooltip')).toContainText('Google');
  await button.click();
  const icons = page
    .getByRole('listbox', { name: '搜索引擎' })
    .locator('[data-slot=search-engine-icon]');
  await expect(icons).toHaveCount(3);
  expect(
    await icons.evaluateAll((nodes) =>
      nodes.every(
        (node) =>
          node.getAttribute('fill') === 'currentColor' &&
          node.querySelectorAll('[fill]:not([fill="currentColor"])').length ===
            0,
      ),
    ),
  ).toBe(true);
  const input = inputOf(page);
  await page.getByRole('option', { name: 'Bing', exact: true }).click();
  await input.fill('react');
  await page.getByRole('button', { name: /^切换搜索引擎/ }).click();
  await page.getByRole('option', { name: 'DuckDuckGo', exact: true }).click();
  await expect(input).toHaveValue('react');
  const current = page.getByRole('button', {
    name: '切换搜索引擎，当前 DuckDuckGo',
  });
  expect(await current.textContent()).toBe('');
  await expect(
    current.locator('[data-slot=search-engine-icon]'),
  ).toHaveAttribute('data-engine', 'duckduckgo');
});
