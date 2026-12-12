import { expect, test, type Page } from '@playwright/test';
import {
  formatGreetingDate,
  type GreetingSettings,
} from '../packages/core/src/greeting';
import {
  aiLanguageInstruction,
  createAiService,
} from '../packages/core/src/ai';
import { resolveLanguage, translate } from '../packages/core/src/i18n';
import { matchAiSlashCommands } from '../packages/ui/src/components/ai-slash-commands';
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
  await page
    .getByRole('navigation', {
      name: name === 'Settings' ? 'Settings navigation' : '设置导航',
    })
    .getByRole('button', {
      name: name === 'Settings' ? 'General' : '通用',
      exact: true,
    })
    .click();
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
      const englishWelcome = welcome(page);
      await expect(
        page.getByRole('dialog', { name: 'Welcome to Oripel' }),
      ).toBeVisible();
      await expect(
        englishWelcome.getByText(
          'A low-noise, low-friction browser start page.',
        ),
      ).toBeVisible();
      await expect(input(page)).toHaveAttribute(
        'placeholder',
        'Search or enter a URL',
      );
      await expect(
        englishWelcome.getByRole('button', { name: 'Skip' }),
      ).toBeVisible();
      await expect(
        englishWelcome.getByRole('button', { name: 'Continue' }),
      ).toBeVisible();
      await englishWelcome.getByRole('button', { name: 'Continue' }).click();
      await expect(
        englishWelcome.getByRole('heading', { name: 'Choose your look' }),
      ).toBeVisible();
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
      await expect(
        page
          .getByRole('tablist', { name: 'Favorite site categories' })
          .getByRole('tab'),
      ).toHaveText(['Work']);
      await expect(
        page.getByTestId('bookmarks').getByText('Bookmarks', { exact: true }),
      ).toBeVisible();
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
      const chineseWelcome = welcome(page);
      await expect(
        page.getByRole('dialog', { name: '欢迎使用 Oripel' }),
      ).toBeVisible();
      await expect(
        chineseWelcome.getByText('低噪、低阻力的浏览器起始页。'),
      ).toBeVisible();
      await expect(input(page)).toHaveAttribute(
        'placeholder',
        '搜索，或输入网址',
      );
      await expect(
        chineseWelcome.getByRole('button', { name: '跳过' }),
      ).toBeVisible();
      await expect(
        chineseWelcome.getByRole('button', { name: '继续' }),
      ).toBeVisible();
      await chineseWelcome.getByRole('button', { name: '继续' }).click();
      await expect(
        chineseWelcome.getByRole('heading', { name: '选择你的外观' }),
      ).toBeVisible();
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

  await welcome(page).getByRole('button', { name: 'Continue' }).click();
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
  await expect(
    page.getByTestId('bookmarks').getByText('Bookmarks', { exact: true }),
  ).toBeVisible();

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
  await expect(
    page.getByTestId('bookmarks').getByText('Bookmarks', { exact: true }),
  ).toBeVisible();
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

test('Pel request body carries the resolved language instruction', async () => {
  const bodies: { messages: { role: string; content: string }[] }[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    bodies.push(JSON.parse(String(init?.body)));
    return new Response(
      JSON.stringify({
        model: 'deepseek-flash',
        choices: [
          {
            finish_reason: 'tool_calls',
            message: {
              tool_calls: [
                {
                  type: 'function',
                  function: {
                    name: 'interpret_navigation',
                    arguments: JSON.stringify({
                      action: 'query',
                      scope: 'sites',
                      target: '',
                      category: '',
                      name: '',
                      url: '',
                      emptyOnly: false,
                    }),
                  },
                },
              ],
            },
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  }) as typeof fetch;
  try {
    const service = createAiService({
      read: async () => 'test-key-12345678',
      save: async () => {},
      remove: async () => {},
      subscribe: () => () => {},
    });
    await service.test(new AbortController().signal, 'en');
    await service.test(new AbortController().signal, 'zh-CN');
    expect(bodies[0]!.messages[0]!.content).toContain(
      'current interface language is English',
    );
    expect(bodies[1]!.messages[0]!.content).toContain('当前界面语言为简体中文');
  } finally {
    globalThis.fetch = original;
  }
});

test('Pel language instruction and English slash commands follow the resolved language', () => {
  expect(aiLanguageInstruction('en')).toContain('English');
  expect(aiLanguageInstruction('en')).not.toMatch(/[\u4e00-\u9fff]/u);
  expect(aiLanguageInstruction('zh-CN')).toContain('中文');
  expect(matchAiSlashCommands('/add', 'en')[0]?.command).toBe('/add-site');
  expect(matchAiSlashCommands('/新增', 'zh-CN')[0]?.command).toBe('/新增网站');
  expect(matchAiSlashCommands('/add', 'en')[0]?.description).not.toMatch(
    /[\u4e00-\u9fff]/u,
  );
  for (const command of [
    '/bookmarks',
    '/tidy',
    '/dedup',
    '/import-bookmarks',
  ]) {
    const localized = matchAiSlashCommands(command, 'en')[0];
    expect(localized?.command).toBe(command);
    expect(localized?.description).not.toMatch(/[\u4e00-\u9fff]/u);
  }
});

async function chineseText(locator: import('@playwright/test').Locator) {
  return locator.evaluate((root) => {
    const found: string[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode();
    while (node) {
      const text = node.textContent?.trim() ?? '';
      const element = node.parentElement;
      if (
        text &&
        /[\u4e00-\u9fff]/u.test(text) &&
        element &&
        element.checkVisibility({
          visibilityProperty: true,
          opacityProperty: true,
        }) &&
        !element.closest(
          '[data-language-quick], [data-language-option], script, style',
        )
      )
        found.push(text);
      node = walker.nextNode();
    }
    return found;
  });
}

async function clickSettingsPage(page: Page, id: string, name: string) {
  const nav = page.getByRole('navigation', {
    name: 'Settings navigation',
  });
  const wasVisible = await nav.isVisible();
  if (!wasVisible) {
    await page
      .getByRole('button', { name: 'Open settings navigation' })
      .click();
    await expect(nav).toBeVisible();
    await page.waitForTimeout(500);
  }
  const button = nav.getByRole('button', { name, exact: true });
  if (wasVisible) await button.click();
  else {
    await button.focus();
    await page.keyboard.press('Enter');
  }
  await expect(page.locator(`#settings-page-${id}`)).toHaveAttribute(
    'data-active',
    'true',
  );
  if (!wasVisible) await expect(nav).toBeHidden();
  await expect(page.locator('.settings-content')).toHaveAttribute(
    'data-content-phase',
    'idle',
  );
}

test('English mode leaves no Chinese interface copy on home, board, onboarding, settings, or Pel', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => {
    localStorage.setItem(
      'oripel:preferences:v2',
      JSON.stringify({
        schemaVersion: 2,
        onboardingCompleted: false,
        language: 'en',
        greetingSettings: {
          enabled: true,
          mode: 'custom',
          customText: 'Hello.',
        },
      }),
    );
  });
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  const welcome = page.locator('[data-onboarding="welcome"]');
  expect(await chineseText(welcome)).toEqual([]);
  await welcome.getByRole('button', { name: 'Continue' }).click();
  expect(await chineseText(welcome)).toEqual([]);
  await welcome
    .getByRole('button', { name: 'Take the 30-second tour' })
    .click();
  for (let step = 1; step <= 4; step++) {
    const spotlight = page.locator('[data-onboarding="spotlight"]');
    await expect(spotlight).toHaveAttribute(
      'data-onboarding-step',
      String(step),
    );
    expect(await chineseText(spotlight)).toEqual([]);
    if (step < 4) await spotlight.getByRole('button', { name: 'Next' }).click();
  }
  await page
    .locator('[data-onboarding="spotlight"]')
    .getByRole('button', { name: 'Get started' })
    .click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  expect(await chineseText(page.locator('#search-canvas'))).toEqual([]);
  expect(
    await chineseText(
      page.getByRole('complementary', { name: 'Resource sidebar' }),
    ),
  ).toEqual([]);
  await page.getByRole('button', { name: 'Expand navigation' }).click();
  await expect(
    page.getByRole('region', { name: 'Favorite sites board' }),
  ).toBeVisible();
  expect(await chineseText(page.locator('body'))).toEqual([]);
  await page.getByRole('button', { name: 'Collapse navigation' }).click();

  await page
    .locator('[data-mode-switch]')
    .getByRole('button', {
      name: 'Settings',
      exact: true,
    })
    .click();
  await expect(page.getByTestId('primary-island')).toHaveAttribute(
    'data-morphing',
    'false',
  );
  expect(
    await chineseText(
      page.getByRole('navigation', { name: 'Settings navigation' }),
    ),
  ).toEqual([]);
  const pages = [
    ['appearance', 'Theme & layout'],
    ['identity', 'Name & icon'],
    ['greeting', 'Greeting'],
    ['general', 'General'],
    ['search', 'Search settings'],
    ['ai', 'Pel'],
    ['sites', 'Sites & categories'],
    ['bookmarks', 'Bookmarks'],
  ] as const;
  for (const [id, name] of pages) {
    await clickSettingsPage(page, id, name);
    expect(await chineseText(page.locator('body'))).toEqual([]);
  }
  await clickSettingsPage(page, 'sites', 'Sites & categories');
  const work = page.locator(
    '.management-category-row[data-category-id="work"]',
  );
  await expect(work.getByTitle('Work')).toBeVisible();
  await expect(
    work.getByRole('button', { name: 'Rename category Work' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Add category', exact: true }).click();
  const siteDialog = page.getByRole('dialog');
  await expect(siteDialog).toBeVisible();
  expect(await chineseText(siteDialog)).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(siteDialog).toBeHidden();
  await page.getByRole('tab', { name: 'Sites', exact: true }).click();
  await page.getByRole('button', { name: 'Add site', exact: true }).click();
  await expect(siteDialog).toBeVisible();
  expect(await chineseText(siteDialog)).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(siteDialog).toBeHidden();
  await page
    .locator('[data-mode-switch]')
    .getByRole('button', {
      name: 'Pel',
      exact: true,
    })
    .click();
  await expect(page.locator('[data-ai-assistant]')).toBeVisible();
  expect(await chineseText(page.locator('[data-ai-assistant]'))).toEqual([]);
});

test('English Pel v1.2 controls, usage chart, slash commands and rich cards stay free of Chinese copy', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.route('**/src/main.tsx*', async (route) => {
    const response = await route.fetch();
    const source = await response.text();
    const injection = `import {createAiService} from '/@fs/root/fff-start/packages/core/src/ai.ts';
const testAi=createAiService({read:async()=>sessionStorage.getItem('test-only-ai-key')||'',save:async()=>{},remove:async()=>{},subscribe:()=>()=>{}});
import {createDevAiUsage as createTestAiUsage} from '/@fs/root/fff-start/apps/web/src/dev-ai-usage.ts';
const testUsage=createTestAiUsage();
`;
    await route.fulfill({
      response,
      body:
        injection +
        source.replace(
          /suggestionTransport:\s*["']same-origin["']/u,
          (match) => `${match}, aiService:testAi, aiUsage:testUsage`,
        ),
    });
  });
  await page.addInitScript(() => {
    sessionStorage.setItem('test-only-ai-key', 'test-only-fake-key');
    localStorage.setItem(
      'oripel:preferences:v2',
      JSON.stringify({
        schemaVersion: 2,
        onboardingCompleted: true,
        language: 'en',
        navigation: {
          categoryOrder: ['work'],
          siteOrder: { work: [] },
          catalog: {
            categories: [{ id: 'work', name: 'Work', order: 0 }],
            sites: [],
          },
        },
        greetingSettings: {
          enabled: true,
          mode: 'custom',
          customText: 'Hello.',
        },
      }),
    );
  });
  const reply = (value: unknown) => ({
    choices: [
      {
        finish_reason: 'tool_calls',
        message: {
          tool_calls: [
            {
              type: 'function',
              function: {
                name: 'discuss_navigation',
                arguments: JSON.stringify(value),
              },
            },
          ],
        },
      },
    ],
  });
  await page.route('https://api.deepseek.com/**', (route) => {
    const body = route.request().postDataJSON() as {
      messages: { content: string }[];
    };
    const text = String(body.messages.at(-1)?.content ?? '');
    if (text.includes('inventory'))
      return route.fulfill({
        json: reply({
          message: 'You have 12 bookmarks across two folders.',
          query: null,
          draft: null,
          overview: {
            metrics: [{ label: 'Bookmarks', value: '12' }],
            groups: [
              {
                title: 'Work',
                items: [{ name: 'GitHub', url: 'https://github.com' }],
              },
            ],
          },
          suggestions: [
            { label: 'Find duplicates', prompt: 'Find duplicate bookmarks' },
          ],
        }),
      });
    if (text.includes('options'))
      return route.fulfill({
        json: reply({
          message: 'Two ways to organize the same bookmarks.',
          query: null,
          draft: null,
          options: [
            {
              title: 'By topic',
              summary: 'Group bookmarks by topic.',
              prompt: 'Organize bookmarks by topic',
              recommended: true,
            },
            {
              title: 'By folder',
              summary: 'Keep the current folder structure.',
              prompt: 'Organize bookmarks by folder',
            },
          ],
        }),
      });
    return route.fulfill({
      json: reply({
        message: 'I prepared one site addition.',
        query: null,
        draft: {
          status: 'complete',
          missing: [],
          unhandled: [],
          steps: [
            {
              key: 's1',
              dependsOn: [],
              intent: {
                action: 'create_site',
                scope: 'sites',
                target: '',
                category: 'Work',
                name: 'Example',
                url: 'https://example.com',
                emptyOnly: false,
              },
            },
          ],
        },
      }),
    });
  });

  await page.goto('/');
  await page
    .locator('[data-mode-switch]')
    .getByRole('button', { name: 'Settings', exact: true })
    .click();
  await expect(page.getByTestId('primary-island')).toHaveAttribute(
    'data-morphing',
    'false',
  );
  await page
    .getByRole('navigation', { name: 'Settings navigation' })
    .getByRole('button', { name: 'Pel', exact: true })
    .click();
  await expect(page.locator('#settings-page-ai')).toHaveAttribute(
    'data-active',
    'true',
  );
  await expect(
    page.getByRole('switch', { name: 'Deep thinking', exact: true }),
  ).toBeChecked();
  await expect(
    page.getByRole('switch', {
      name: 'Share bookmark catalog with Pel',
      exact: true,
    }),
  ).not.toBeChecked();
  await expect(
    page.getByText('Usage statistics', { exact: true }),
  ).toBeVisible();
  await expect(page.getByText('7 days', { exact: true })).toBeVisible();
  await expect(page.getByText('1 month', { exact: true })).toBeVisible();
  await expect(page.getByText('6 months', { exact: true })).toBeVisible();
  expect(await chineseText(page.locator('body'))).toEqual([]);

  await page
    .locator('[data-mode-switch]')
    .getByRole('button', { name: 'Pel', exact: true })
    .click();
  await expect(page.getByTestId('primary-island')).toHaveAttribute(
    'data-morphing',
    'false',
  );
  const assistant = page.locator('[data-ai-assistant]');
  const composer = page.getByLabel('Manage request', { exact: true });
  await composer.fill('/');
  const commands = page.getByTestId('ai-slash-commands');
  await expect(commands).toBeVisible();
  for (const command of ['/bookmarks', '/tidy', '/dedup', '/import-bookmarks'])
    await expect(commands).toContainText(command);
  expect(await chineseText(assistant)).toEqual([]);
  await composer.fill('');

  await composer.fill('Show my bookmark inventory');
  await composer.press('Enter');
  const first = page.getByLabel('Pel result').last();
  await expect(
    first.getByRole('region', { name: 'Inventory overview', exact: true }),
  ).toBeVisible();
  await expect(
    first.getByRole('group', { name: 'Suggested follow-ups', exact: true }),
  ).toBeVisible();
  expect(await chineseText(assistant)).toEqual([]);

  await composer.fill('Show the options');
  await composer.press('Enter');
  const second = page.getByLabel('Pel result').last();
  await expect(
    second.getByRole('group', { name: 'Organization options', exact: true }),
  ).toBeVisible();
  await expect(second).toContainText('Recommended');
  expect(await chineseText(assistant)).toEqual([]);

  await composer.fill('Add an example site');
  await composer.press('Enter');
  const third = page.getByLabel('Pel result').last();
  await expect(third).toContainText('Confirm and run');
  await expect(third).toContainText('Work');
  expect(await chineseText(assistant)).toEqual([]);
});

async function expectNoHorizontalOverflow(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth + 1,
      ),
    )
    .toBe(true);
}

async function expectNoClippedButtonText(
  root: Page | import('@playwright/test').Locator,
  selector: string,
) {
  const oversized = await root.locator(selector).evaluateAll((nodes) =>
    nodes.flatMap((node) => {
      const element = node as HTMLElement;
      const style = getComputedStyle(element);
      if (style.visibility === 'hidden' || style.display === 'none') return [];
      return element.scrollWidth > element.clientWidth + 1
        ? [
            element.textContent?.trim() ??
              element.getAttribute('aria-label') ??
              '',
          ]
        : [];
    }),
  );
  expect(oversized).toEqual([]);
}

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
]) {
  test(`English layout stays inside ${viewport.width}×${viewport.height} without clipped controls`, async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await page.setViewportSize(viewport);
    await page.addInitScript(() => {
      localStorage.setItem(
        'oripel:preferences:v2',
        JSON.stringify({
          schemaVersion: 2,
          onboardingCompleted: false,
          language: 'en',
          greetingSettings: {
            enabled: true,
            mode: 'custom',
            customText: 'Hello.',
          },
        }),
      );
    });
    await page.goto('/');
    await expectNoHorizontalOverflow(page);
    const welcome = page.locator('[data-onboarding="welcome"]');
    const box = await welcome.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width + 1);
    await expectNoClippedButtonText(
      welcome,
      '[data-onboarding="welcome"] button',
    );
    await welcome.getByRole('button', { name: 'Continue' }).click();
    await expectNoHorizontalOverflow(page);
    await expectNoClippedButtonText(
      welcome,
      '[data-onboarding="welcome"] button',
    );
    await welcome
      .getByRole('button', { name: 'Take the 30-second tour' })
      .click();
    const spotlight = page.locator('[data-onboarding="spotlight"]');
    await expectNoHorizontalOverflow(page);
    await expectNoClippedButtonText(spotlight, 'button');
    await spotlight.getByRole('button', { name: 'Skip' }).click();
    await expectNoHorizontalOverflow(page);
    await expectNoClippedButtonText(
      page.locator('[data-mode-switch]'),
      'button span',
    );

    if (viewport.width < 768) {
      if (
        (await page
          .getByTestId('primary-island')
          .getAttribute('data-expanded')) === 'true'
      ) {
        await page.getByRole('button', { name: 'Back home' }).click();
        await expect(page.getByTestId('primary-island')).toHaveAttribute(
          'data-expanded',
          'false',
        );
      }
      await page
        .getByRole('button', { name: 'Open resource navigation' })
        .click();
    }
    await page
      .locator('[data-mode-switch]')
      .getByRole('button', {
        name: 'Settings',
        exact: true,
      })
      .click();
    await expect(page.getByTestId('primary-island')).toHaveAttribute(
      'data-morphing',
      'false',
    );
    const pages = [
      ['appearance', 'Theme & layout'],
      ['identity', 'Name & icon'],
      ['greeting', 'Greeting'],
      ['general', 'General'],
      ['search', 'Search settings'],
      ['ai', 'Pel'],
      ['sites', 'Sites & categories'],
      ['bookmarks', 'Bookmarks'],
    ] as const;
    for (const [id, name] of pages) {
      await clickSettingsPage(page, id, name);
      await expectNoHorizontalOverflow(page);
      await expectNoClippedButtonText(
        page.locator(`#settings-page-${id}[data-active="true"]`),
        '.appearance-segments [data-slot="toggle-group-item"]',
      );
      await expectNoClippedButtonText(
        page.getByRole('navigation', { name: 'Settings navigation' }),
        'button [data-sidebar="menu-button"] span, button span',
      );
    }
    if (viewport.width < 768) {
      if (
        (await page
          .getByTestId('primary-island')
          .getAttribute('data-expanded')) === 'true'
      ) {
        await page.getByRole('button', { name: 'Back home' }).click();
        await expect(page.getByTestId('primary-island')).toHaveAttribute(
          'data-expanded',
          'false',
        );
      }
      await page
        .getByRole('button', { name: 'Open resource navigation' })
        .click();
    }
    await page
      .locator('[data-mode-switch]')
      .getByRole('button', {
        name: 'Pel',
        exact: true,
      })
      .click();
    await expect(page.locator('[data-ai-assistant]')).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });
}
