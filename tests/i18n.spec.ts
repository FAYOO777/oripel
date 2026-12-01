import { expect, test, type Page } from '@playwright/test';
import {
  formatGreetingDate,
  type GreetingSettings,
} from '../packages/core/src/greeting';
import { resolveLanguage, translate } from '../packages/core/src/i18n';
import {
  PREFERENCES_KEY,
  parsePreferences,
} from '../packages/core/src/preferences';

const dailyGreeting: GreetingSettings = {
  enabled: true,
  mode: 'daily',
  customText: '欢迎回来。',
  showDate: false,
  nickname: '',
  timeOfDayEnabled: false,
  birthday: null,
  newYearEnabled: false,
};

const customGreeting: GreetingSettings = {
  ...dailyGreeting,
  mode: 'custom',
  customText: '保持自定义欢迎语。',
};

async function seed(page: Page, record: Record<string, unknown>) {
  await page.addInitScript(
    ({ key, value }) => {
      if (localStorage.getItem(key) === null)
        localStorage.setItem(key, JSON.stringify(value));
    },
    { key: PREFERENCES_KEY, value: record },
  );
}

const input = (page: Page) => page.locator('input[name=q]');
const greeting = (page: Page) =>
  page.locator('#search-canvas [data-home-greeting][data-search-background]');
const modeButton = (page: Page, name: string) =>
  page
    .locator('[data-mode-switch]')
    .getByRole('button', { name, exact: true })
    .first();
const welcome = (page: Page) => page.locator('[data-onboarding="welcome"]');
const spotlight = (page: Page) => page.locator('[data-onboarding="spotlight"]');

async function openSettings(page: Page, name: string, searchName: string) {
  await modeButton(page, name).click();
  await expect(page.getByTestId('primary-island')).toHaveAttribute(
    'data-expanded',
    'true',
  );
  await expect(page.getByTestId('primary-island')).toHaveAttribute(
    'data-morphing',
    'false',
  );
  await expect(page.locator('[data-language-option="en"]')).toBeVisible();
  await expect(modeButton(page, searchName)).toBeVisible();
}

async function returnHome(page: Page, name: string) {
  await modeButton(page, name).click();
  await expect(page.getByTestId('primary-island')).toHaveAttribute(
    'data-expanded',
    'false',
  );
  await expect(page.getByTestId('primary-island')).toHaveAttribute(
    'data-morphing',
    'false',
  );
}

async function readPreferences(page: Page) {
  return page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)!) as Record<string, unknown>,
    PREFERENCES_KEY,
  );
}

test('system language resolution and localized greeting dates follow the active language', () => {
  expect(resolveLanguage('system', 'zh-Hant-TW')).toBe('zh-CN');
  expect(resolveLanguage('system', 'zh-CN')).toBe('zh-CN');
  expect(resolveLanguage('system', 'en-GB')).toBe('en');
  expect(resolveLanguage('system', 'fr-FR')).toBe('en');
  expect(resolveLanguage('en', 'zh-CN')).toBe('en');
  expect(resolveLanguage('zh-CN', 'en-US')).toBe('zh-CN');
  expect(translate('en', 'search.emptyTitle')).toBe('No local matches');
  const date = new Date(2026, 10, 29, 12);
  const english = formatGreetingDate(date, 'en');
  const chinese = formatGreetingDate(date, 'zh-CN');
  expect(english).toContain('2026');
  expect(chinese).toContain('2026');
  expect(english).not.toBe(chinese);
});

test('v2 parsing preserves known language values, defaults to system and keeps unknown fields', () => {
  expect(
    parsePreferences(
      JSON.stringify({ schemaVersion: 2, language: 'en', future: { a: 1 } }),
    ),
  ).toMatchObject({ language: 'en', future: { a: 1 } });
  expect(
    parsePreferences(JSON.stringify({ schemaVersion: 2, language: 'zh-CN' }))
      .language,
  ).toBe('zh-CN');
  expect(parsePreferences(JSON.stringify({ schemaVersion: 2 })).language).toBe(
    'system',
  );
  expect(
    parsePreferences(
      JSON.stringify({
        schemaVersion: 2,
        language: 'zh-TW',
        future: ['keep'],
      }),
    ),
  ).toMatchObject({ language: 'system', future: ['keep'] });
});

test.describe('system preference follows the browser language', () => {
  test.describe('en-US', () => {
    test.use({ locale: 'en-US' });

    test('renders the English home and welcome card', async ({ page }) => {
      await seed(page, {
        schemaVersion: 2,
        onboardingCompleted: false,
        greetingSettings: dailyGreeting,
      });
      await page.goto('/');
      await expect(page.locator('html')).toHaveAttribute('lang', 'en');
      const englishWelcome = page.getByRole('dialog', {
        name: 'Welcome to Oripel',
      });
      await expect(englishWelcome).toBeVisible();
      await expect(
        englishWelcome.getByText('A local-first, quiet browser start page.'),
      ).toBeVisible();
      await expect(input(page)).toHaveAttribute(
        'placeholder',
        'Search or enter a URL',
      );
      await expect(
        englishWelcome.getByRole('button', { name: 'Start now' }),
      ).toBeVisible();
      await expect(
        englishWelcome.getByRole('button', {
          name: 'Take the 30-second tour',
        }),
      ).toBeVisible();
      await englishWelcome.getByRole('button', { name: 'Start now' }).click();
      await expect(englishWelcome).toHaveCount(0);
      await expect(
        page.getByRole('combobox', { name: 'Search or enter a URL' }),
      ).toBeVisible();
      await expect(greeting(page)).not.toBeEmpty();
      expect(await greeting(page).innerText()).not.toMatch(/\p{Script=Han}/u);
      await expect(greeting(page)).toHaveText(
        /Welcome back\.|What would you like to do today\?|A fresh page\./,
      );
      await expect(
        page.getByRole('complementary', { name: 'Resource sidebar' }),
      ).toBeVisible();
      await expect(page.getByText('Bookmarks', { exact: true })).toBeVisible();
      for (const name of ['Settings', 'Pel', 'Search'])
        await expect(modeButton(page, name)).toBeVisible();
      await expect(
        page.getByRole('button', { name: 'Expand navigation' }),
      ).toBeVisible();
    });
  });

  test.describe('zh-CN', () => {
    test.use({ locale: 'zh-CN' });

    test('renders the Chinese home and welcome card', async ({ page }) => {
      await seed(page, {
        schemaVersion: 2,
        onboardingCompleted: false,
        greetingSettings: dailyGreeting,
      });
      await page.goto('/');
      await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
      const chineseWelcome = page.getByRole('dialog', {
        name: '欢迎使用 Oripel',
      });
      await expect(chineseWelcome).toBeVisible();
      await expect(
        chineseWelcome.getByText('本地优先、安静克制的浏览器起始页。'),
      ).toBeVisible();
      await expect(input(page)).toHaveAttribute(
        'placeholder',
        '搜索，或输入网址',
      );
      await expect(
        chineseWelcome.getByRole('button', { name: '直接开始' }),
      ).toBeVisible();
      await expect(
        chineseWelcome.getByRole('button', { name: '开始 30 秒导览' }),
      ).toBeVisible();
      await chineseWelcome.getByRole('button', { name: '直接开始' }).click();
      await expect(chineseWelcome).toHaveCount(0);
      await expect(
        page.getByRole('combobox', { name: '搜索或输入网址' }),
      ).toBeVisible();
      await expect(greeting(page)).toHaveText(
        /欢迎回来。|今天想做点什么？|新的一页。/,
      );
      await expect(
        page.getByRole('complementary', { name: '资源侧边栏' }),
      ).toBeVisible();
      await expect(
        page.getByTestId('bookmarks').getByText('书签', { exact: true }),
      ).toBeVisible();
      for (const name of ['设置', 'Pel', '搜索'])
        await expect(modeButton(page, name)).toBeVisible();
      await expect(
        page.getByRole('button', { name: '展开导航' }),
      ).toBeVisible();
    });
  });
});

test('quick switch, full English tour, settings switch, reload and cross-tab sync', async ({
  page,
  context,
}) => {
  await seed(page, {
    schemaVersion: 2,
    onboardingCompleted: false,
    greetingSettings: dailyGreeting,
  });
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
  await expect(welcome(page)).toBeVisible();

  await welcome(page)
    .getByRole('button', { name: 'English', exact: true })
    .click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(welcome(page).getByRole('heading')).toHaveText(
    'Welcome to Oripel',
  );
  await expect(input(page)).toHaveAttribute(
    'placeholder',
    'Search or enter a URL',
  );
  await expect(
    welcome(page).getByRole('button', { name: 'English', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');

  await welcome(page)
    .getByRole('button', { name: 'Take the 30-second tour' })
    .click();
  const steps = [
    'Search island',
    'Navigation island and board',
    'Appearance and settings',
    'Pel assistant',
  ];
  for (const [index, title] of steps.entries()) {
    await expect(spotlight(page)).toHaveAttribute(
      'data-onboarding-step',
      String(index + 1),
    );
    await expect(
      spotlight(page).getByRole('heading', { name: title }),
    ).toBeFocused();
    await expect(spotlight(page)).toContainText(`${index + 1} / 4`);
    if (index < steps.length - 1)
      await spotlight(page).getByRole('button', { name: 'Next' }).click();
  }
  await spotlight(page).getByRole('button', { name: 'Get started' }).click();
  await expect(input(page)).toBeFocused();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(greeting(page)).toHaveText(
    /Welcome back\.|What would you like to do today\?|A fresh page\./,
  );
  for (const name of ['Settings', 'Pel', 'Search'])
    await expect(modeButton(page, name)).toBeVisible();
  await expect(page.getByText('Bookmarks', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Expand navigation' }).click();
  await expect(
    page.getByRole('region', { name: 'Favorite sites board' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Collapse navigation' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Collapse navigation' }).click();

  await openSettings(page, 'Settings', 'Search');
  await expect(page.locator('[data-language-option="en"]')).toHaveAttribute(
    'data-state',
    'on',
  );
  await page.locator('[data-language-option="zh-CN"]').click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
  for (const name of ['设置', 'Pel', '搜索'])
    await expect(modeButton(page, name)).toBeVisible();

  await returnHome(page, '搜索');
  await expect(input(page)).toHaveAttribute('placeholder', '搜索，或输入网址');
  await expect(greeting(page)).toHaveText(
    /欢迎回来。|今天想做点什么？|新的一页。/,
  );
  expect((await readPreferences(page)).language).toBe('zh-CN');

  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
  await expect(input(page)).toHaveAttribute('placeholder', '搜索，或输入网址');

  const other = await context.newPage();
  await other.goto('/');
  await expect(other.locator('html')).toHaveAttribute('lang', 'zh-CN');
  await expect(input(other)).toHaveAttribute('placeholder', '搜索，或输入网址');

  await openSettings(other, '设置', '搜索');
  await other.locator('[data-language-option="en"]').click();
  await expect(other.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(input(page)).toHaveAttribute(
    'placeholder',
    'Search or enter a URL',
  );

  await other.locator('[data-language-option="system"]').click();
  await expect(other.locator('html')).toHaveAttribute('lang', 'zh-CN');
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
  await expect(input(page)).toHaveAttribute('placeholder', '搜索，或输入网址');
  expect((await readPreferences(page)).language).toBe('system');
});

test('switching language never rewrites custom sites, categories or greeting text', async ({
  page,
}) => {
  const navigation = {
    categoryOrder: ['personal'],
    siteOrder: { personal: ['homepage'] },
    favoritesPercent: 50,
    openFolderIds: ['workspace'],
    catalog: {
      categories: [{ id: 'personal', name: '我的分类', order: 0 }],
      sites: [
        {
          id: 'homepage',
          category: 'personal',
          name: '个人站点',
          url: 'https://example.com/',
          mark: '个',
          tone: 'neutral',
          order: 0,
        },
      ],
    },
  };
  await seed(page, {
    schemaVersion: 2,
    onboardingCompleted: true,
    greetingSettings: customGreeting,
    navigation,
  });
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: '保持自定义欢迎语。' }),
  ).toBeVisible();
  await expect(page.getByRole('tab', { name: '我的分类' })).toBeVisible();
  await expect(
    page.getByRole('link', { name: '个人站点', exact: true }),
  ).toBeVisible();
  const before = await readPreferences(page);

  await openSettings(page, '设置', '搜索');
  await page.locator('[data-language-option="en"]').click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await returnHome(page, 'Search');

  await expect(
    page.getByRole('heading', { name: '保持自定义欢迎语。' }),
  ).toBeVisible();
  await expect(page.getByRole('tab', { name: '我的分类' })).toBeVisible();
  await expect(
    page.getByRole('link', { name: '个人站点', exact: true }),
  ).toBeVisible();
  await expect(page.getByText('Bookmarks', { exact: true })).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Expand navigation' }),
  ).toBeVisible();

  await input(page).fill('个人');
  await expect(
    page.getByRole('listbox', { name: 'Search results' }),
  ).toBeVisible();
  await expect(
    page.getByRole('group', { name: 'Favorite sites' }),
  ).toBeVisible();
  await expect(page.getByRole('option', { name: /个人站点/ })).toBeVisible();

  const after = await readPreferences(page);
  expect(after.language).toBe('en');
  expect(after.navigation).toEqual(before.navigation);
  expect(after.greetingSettings).toEqual(before.greetingSettings);
  expect(
    (after.navigation as typeof navigation).catalog.categories[0]!.name,
  ).toBe('我的分类');
  expect((after.navigation as typeof navigation).catalog.sites[0]!.name).toBe(
    '个人站点',
  );
  expect((after.greetingSettings as GreetingSettings).customText).toBe(
    '保持自定义欢迎语。',
  );
});
