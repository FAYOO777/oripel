import { expect, test, type Route } from '@playwright/test';
import { compactNavigation, useNavigationFixture } from './navigation-fixture';
import { enterSettings, returnHome } from './settings-helpers';
import { PREFERENCES_KEY } from '../packages/core/src/preferences';

async function general(page: import('@playwright/test').Page) {
  await enterSettings(page);
  await page.getByRole('button', { name: '搜索设置', exact: true }).click();
  await expect(page.locator('.settings-content')).toHaveAttribute(
    'data-content-phase',
    'idle',
  );
  return page.getByRole('switch', { name: '在线搜索建议' });
}

test.beforeEach(async ({ page }) => {
  await useNavigationFixture(page, {
    ...compactNavigation,
    sites: [
      {
        id: 'privacy-react',
        name: 'React local',
        url: 'https://local.example/react',
        category: 'work',
        order: 0,
        mark: 'R',
        tone: 'neutral',
      },
    ],
  });
});

test('privacy switch defaults on, persists off across reload/tabs and preserves local results', async ({
  page,
  context,
}) => {
  const requests: string[] = [];
  await context.route('**/__fff/suggestions/**', (route) => {
    requests.push(route.request().url());
    return route.fulfill({
      contentType: 'application/json',
      body: '["react",["react online"]]',
    });
  });
  await page.goto('/');
  const input = page.locator('input[name=q]');
  await input.fill('react');
  await expect(
    page.getByRole('option', { name: /react online/ }),
  ).toBeVisible();
  await expect(page.getByRole('option', { name: /React local/ })).toBeVisible();
  await expect(
    page.getByRole('option', { name: /React react.dev/ }),
  ).toBeVisible();
  const toggle = await general(page);
  await expect(toggle).toBeChecked();
  await expect(toggle).toHaveAccessibleDescription(
    '开启后，输入的搜索内容可能发送至搜索建议服务；关闭后仅显示本地建议。',
  );
  await toggle.focus();
  await page.keyboard.press('Space');
  await expect(toggle).not.toBeChecked();
  await page.reload();
  await page.locator('input[name=q]').waitFor();
  const off = await general(page);
  await expect(off).not.toBeChecked();
  await returnHome(page);
  requests.length = 0;
  await input.fill('react');
  await expect(page.getByRole('option', { name: /React local/ })).toBeVisible();
  await expect(
    page.getByRole('option', { name: /React react.dev/ }),
  ).toBeVisible();
  await page.getByRole('button', { name: /^切换搜索引擎/ }).click();
  await page.getByRole('option', { name: 'Bing', exact: true }).click();
  await page.waitForTimeout(600);
  expect(requests).toEqual([]);
  const other = await context.newPage();
  await other.goto('/');
  await expect(await general(other)).not.toBeChecked();
  await (await generalSwitch(other)).click();
  await expect
    .poll(() =>
      page.evaluate(
        (key) => JSON.parse(localStorage.getItem(key)!).onlineSuggestions,
        PREFERENCES_KEY,
      ),
    )
    .toBe(true);
  await expect(
    page.getByRole('option', { name: /react online/ }),
  ).toBeVisible();
  expect(requests.length).toBeGreaterThan(0);
  await other.close();
});

async function generalSwitch(page: import('@playwright/test').Page) {
  return page.getByRole('switch', { name: '在线搜索建议' });
}

test('turning off aborts pending work and rapid toggles reject stale responses and cached results', async ({
  page,
  context,
}) => {
  await page.addInitScript(() => {
    const fetch = window.fetch;
    Reflect.set(window, 'suggestionAborts', 0);
    window.fetch = (input, init) => {
      if (String(input).includes('/__fff/suggestions/')) {
        init?.signal?.addEventListener('abort', () =>
          Reflect.set(
            window,
            'suggestionAborts',
            Reflect.get(window, 'suggestionAborts') + 1,
          ),
        );
        // Deliberately let the network finish after abort to test stale-result isolation.
        const options = { ...init };
        delete options.signal;
        return fetch(input, options);
      }
      return fetch(input, init);
    };
  });
  const pending: Route[] = [];
  await context.route('**/__fff/suggestions/**', (route) => {
    pending.push(route);
  });
  await page.goto('/');
  const input = page.locator('input[name=q]');
  await input.fill('react');
  await expect.poll(() => pending.length).toBe(1);
  const other = await context.newPage();
  await other.goto('/');
  const toggle = await general(other);
  await toggle.click();
  await expect
    .poll(() => page.evaluate(() => Reflect.get(window, 'suggestionAborts')))
    .toBe(1);
  await expect(page.getByRole('option', { name: /React local/ })).toBeVisible();
  await toggle.click();
  await expect.poll(() => pending.length).toBe(2);
  await pending[1]!.fulfill({
    contentType: 'application/json',
    body: '["react",["current online"]]',
  });
  await expect(
    page.getByRole('option', { name: /current online/ }),
  ).toBeVisible();
  await pending[0]!.fulfill({
    contentType: 'application/json',
    body: '["react",["stale online"]]',
  });
  await expect(page.getByRole('option', { name: /stale online/ })).toHaveCount(
    0,
  );
  await toggle.click();
  await expect(
    page.getByRole('option', { name: /current online/ }),
  ).toHaveCount(0);
  await toggle.click();
  await expect.poll(() => pending.length).toBe(3);
  await expect(
    page.getByRole('option', { name: /current online/ }),
  ).toHaveCount(0);
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await input.fill('rea');
  await input.fill('reactive');
  await input.fill('');
  await pending[2]!.fulfill({
    contentType: 'application/json',
    body: '["react",["late online"]]',
  });
  await input.fill('react');
  await page.waitForTimeout(600);
  expect(pending).toHaveLength(3);
  await expect(page.getByRole('group', { name: '在线搜索建议' })).toHaveCount(
    0,
  );
  await expect(page.getByRole('option', { name: /React local/ })).toBeVisible();
  await other.close();
});
