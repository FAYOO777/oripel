import { expect, test, type Page, type Route } from '@playwright/test';
import {
  createAiService,
  parseAiIntent,
  previewAiIntent,
  type AiIntent,
  type AiKeyStore,
} from '../packages/core/src/ai';
import {
  parsePreferences,
  PREFERENCES_KEY,
} from '../packages/core/src/preferences';
import {
  compactNavigation,
  useNavigationFixture,
  mockBookmarkSource,
} from './navigation-fixture';
import { BOOKMARK_FOLDERS } from '../packages/core/src/navigation';

const secret = 'test-only-fake-key';
const intent = (patch: Partial<AiIntent> = {}): AiIntent => ({
  action: 'query',
  scope: 'sites',
  target: 'GitHub',
  category: '',
  name: '',
  url: '',
  emptyOnly: false,
  ...patch,
});
const completion = (value: unknown) => ({
  choices: [
    {
      finish_reason: 'tool_calls',
      message: {
        tool_calls: [
          {
            type: 'function',
            function: {
              name: 'interpret_navigation',
              arguments: JSON.stringify(value),
            },
          },
        ],
      },
    },
  ],
});
function keyStore() {
  let key = '';
  const listeners = new Set<() => void>();
  const store: AiKeyStore = {
    read: async () => key,
    save: async (value) => {
      key = value;
      listeners.forEach((fn) => fn());
    },
    remove: async () => {
      key = '';
      listeners.forEach((fn) => fn());
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
  };
  return store;
}

test('AI validates keys, keeps storage failures generic, and honours cancelled preflight', async () => {
  const store = keyStore();
  const service = createAiService(store);
  expect(await service.configured()).toBe(false);
  await expect(service.saveKey('short')).rejects.toThrow('有效');
  await service.saveKey(secret);
  expect(await service.configured()).toBe(true);
  await service.deleteKey();
  expect(await service.configured()).toBe(false);
  await expect(
    service.interpret('GitHub', new AbortController().signal),
  ).rejects.toThrow('先保存');
  const broken = createAiService({
    ...store,
    save: async () => {
      throw new Error(secret);
    },
    remove: async () => {
      throw new Error(secret);
    },
  });
  await expect(broken.saveKey(secret)).rejects.toThrow('保存失败');
  await expect(broken.deleteKey()).rejects.toThrow('删除失败');
  await store.save(secret);
  const controller = new AbortController();
  controller.abort();
  await expect(
    service.interpret('GitHub', controller.signal),
  ).rejects.toThrow();
});

for (const [status, label] of [
  [401, '认证失败'],
  [402, '余额不足'],
  [429, '频繁'],
  [500, '服务异常'],
] as const) {
  test(`AI safely classifies HTTP ${status} without echoing provider errors`, async () => {
    const original = globalThis.fetch;
    globalThis.fetch = async () => new Response(secret, { status });
    try {
      const store = keyStore();
      await store.save(secret);
      await expect(
        createAiService(store).test(new AbortController().signal),
      ).rejects.toThrow(label);
    } finally {
      globalThis.fetch = original;
    }
  });
}

test('AI accepts one tool call only and distinguishes network/invalid responses', async () => {
  const original = globalThis.fetch;
  const store = keyStore();
  await store.save(secret);
  const service = createAiService(store);
  try {
    globalThis.fetch = async () => {
      throw new Error(secret);
    };
    await expect(service.test(new AbortController().signal)).rejects.toThrow(
      '网络',
    );
    await expect(
      service.interpret(secret, new AbortController().signal),
    ).rejects.toThrow('请勿');
    for (const data of [
      {},
      { choices: [] },
      { choices: [{ finish_reason: 'length' }] },
      completion(
        intent({
          name: secret,
          action: 'create_category',
          scope: 'categories',
          target: '',
        }),
      ),
      completion({ ...intent(), execute: 'evil()' }),
      completion({ ...intent(), action: 'run_code' }),
    ]) {
      globalThis.fetch = async () => new Response(JSON.stringify(data));
      await expect(service.test(new AbortController().signal)).rejects.toThrow(
        '结构',
      );
    }
    globalThis.fetch = async (_url, options) => {
      const body = JSON.parse(String(options!.body));
      expect(body.messages).toHaveLength(2);
      expect(body.thinking.type).toBe('disabled');
      expect(body.tools).toHaveLength(1);
      expect(options!.credentials).toBe('omit');
      expect(options!.referrerPolicy).toBe('no-referrer');
      return new Response(JSON.stringify(completion(intent())));
    };
    expect(
      await service.interpret('GitHub在哪', new AbortController().signal),
    ).toEqual(intent());
  } finally {
    globalThis.fetch = original;
  }
});

const navigation = parsePreferences(
  JSON.stringify({
    navigation: {
      catalog: {
        categories: [
          { id: 'dev', name: '开发工具', order: 0 },
          { id: 'empty', name: '空分类', order: 1 },
        ],
        sites: [
          {
            id: 'gh',
            name: 'GitHub',
            url: 'https://github.com',
            category: 'dev',
            order: 0,
          },
        ],
      },
    },
  }),
).navigation;
test('local AI queries and previews never mutate navigation; targets and URLs are validated', () => {
  const before = JSON.stringify(navigation);
  expect(
    previewAiIntent(
      intent({ scope: 'bookmarks', target: 'AI' }),
      navigation,
      [
        {
          kind: 'bookmark',
          id: 'b',
          name: 'AI Test',
          url: 'https://example.invalid/ai',
        },
      ],
      true,
    ).lines.join(),
  ).toContain('AI Test');
  expect(
    previewAiIntent(intent(), navigation, [], true).lines.join(),
  ).toContain('开发工具');
  expect(
    previewAiIntent(
      intent({ target: '', scope: 'categories', emptyOnly: true }),
      navigation,
      [],
      true,
    ).lines,
  ).toEqual(['空分类 · 0 个网站']);
  const plan = previewAiIntent(
    intent({
      action: 'create_category',
      scope: 'categories',
      target: '',
      name: 'AI',
    }),
    navigation,
    [],
    true,
  );
  expect(plan.plan?.intent.name).toBe('AI');
  expect(
    previewAiIntent(
      intent({ action: 'move_site', category: '空分类' }),
      navigation,
      [],
      true,
    ).plan,
  ).toMatchObject({ targetId: 'gh', categoryId: 'empty' });
  expect(
    previewAiIntent(
      intent({ action: 'edit_site', name: 'GitHub New' }),
      navigation,
      [],
      true,
    ).lines.join(),
  ).toContain('https://github.com');
  for (const patch of [
    { action: 'move_site', target: 'absent', category: '空分类' },
    { action: 'move_site', category: 'absent' },
    { action: 'create_category', scope: 'categories', name: '开发工具' },
    { action: 'delete_category', scope: 'categories', target: '开发工具' },
    {
      action: 'create_site',
      target: '',
      name: 'bad',
      category: '空分类',
      url: 'javascript:alert(1)',
    },
  ] as Partial<AiIntent>[])
    expect(() =>
      previewAiIntent(intent(patch), navigation, [], true),
    ).toThrow();
  const duplicate = structuredClone(navigation);
  duplicate.catalog!.sites.push({
    ...duplicate.catalog!.sites[0]!,
    id: 'other',
  });
  expect(() =>
    previewAiIntent(intent({ action: 'delete_site' }), duplicate, [], true),
  ).toThrow('不唯一');
  expect(() =>
    previewAiIntent(intent({ scope: 'bookmarks' }), navigation, [], false),
  ).toThrow('授权');
  expect(() => parseAiIntent({ ...intent(), scope: 'all_data' })).toThrow();
  expect(JSON.stringify(navigation)).toBe(before);
});

async function fixture(page: Page) {
  await useNavigationFixture(page, compactNavigation);
  await page.route('**/src/main.tsx*', async (route) => {
    const response = await route.fetch();
    const source = await response.text();
    const injection = `import {createAiService} from '/@fs/root/fff-start/packages/core/src/ai.ts';
const aiListeners=new Set();
const testAi=createAiService({read:async()=>sessionStorage.getItem('test-only-ai-key')||'',save:async key=>{sessionStorage.setItem('test-only-ai-key',key);aiListeners.forEach(fn=>fn());},remove:async()=>{sessionStorage.removeItem('test-only-ai-key');aiListeners.forEach(fn=>fn());},subscribe:fn=>{aiListeners.add(fn);return()=>aiListeners.delete(fn);}});\n`;
    await route.fulfill({
      response,
      body:
        injection +
        source.replace(
          /suggestionTransport:\s*["']same-origin["']/u,
          (match) =>
            `${match}, aiService:testAi, bookmarkSource:${mockBookmarkSource(BOOKMARK_FOLDERS)}`,
        ),
    });
  });
}
async function open(page: Page) {
  await page.getByRole('button', { name: 'AI 助手', exact: true }).click();
  return page.getByRole('dialog', { name: 'DeepSeek AI 助手' });
}
async function save(page: Page) {
  await page.getByLabel('DeepSeek API Key', { exact: true }).fill(secret);
  await page.getByRole('button', { name: '保存 Key' }).click();
  await expect(
    page.getByText('API Key 已保存在本地扩展中。', { exact: true }),
  ).toBeVisible();
}
async function ask(page: Page, text: string) {
  await page.getByLabel('管理请求', { exact: true }).fill(text);
  await page.getByRole('button', { name: '发送请求' }).click();
}

test('AI UI persists isolated test key, hides saved value, queries locally and previews without writes', async ({
  page,
}) => {
  await fixture(page);
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.addInitScript(
    (key) => localStorage.setItem(key, JSON.stringify({ themeMode: 'system' })),
    PREFERENCES_KEY,
  );
  const bodies: string[] = [];
  let responseIntent = intent();
  await page.route('https://api.deepseek.com/**', (route) => {
    bodies.push(route.request().postData()!);
    return route.fulfill({ json: completion(responseIntent) });
  });
  await page.goto('/');
  await page.locator('input[name=q]').fill('https://example.invalid/keep');
  await open(page);
  await page.getByLabel('DeepSeek API Key', { exact: true }).focus();
  await page.keyboard.press('Control+k');
  await expect(
    page.getByLabel('DeepSeek API Key', { exact: true }),
  ).toBeFocused();
  await save(page);
  await expect(
    page.getByLabel('DeepSeek API Key', { exact: true }),
  ).toHaveValue('');
  await page.reload();
  await open(page);
  await page.locator('summary').click();
  await expect(
    page.getByLabel('DeepSeek API Key', { exact: true }),
  ).toHaveValue('');
  await page.getByRole('button', { name: '测试连接' }).click();
  await expect(page.getByText('连接成功，结构化响应可用。')).toBeVisible();
  const before = await page.evaluate(
    (key) => localStorage.getItem(key),
    PREFERENCES_KEY,
  );
  await ask(page, 'GitHub在哪个分类');
  await expect(page.getByRole('region', { name: 'AI 助手内容' })).toContainText(
    'GitHub · 工作',
  );
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.getByRole('region', { name: 'AI 助手内容' })).toContainText(
    'GitHub · 工作',
  );
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  responseIntent = intent({
    action: 'create_category',
    scope: 'categories',
    target: '',
    name: 'AI工具',
  });
  await ask(page, '新建AI工具分类');
  await expect(page.getByRole('region', { name: 'AI 助手内容' })).toContainText(
    '尚未执行',
  );
  expect(
    await page.evaluate((key) => localStorage.getItem(key), PREFERENCES_KEY),
  ).toBe(before);
  expect(bodies.join()).not.toContain('https://github.com');
  expect(bodies.join()).not.toContain(secret);
  expect(bodies.join()).not.toContain('figma.com');
  await page.getByRole('button', { name: '删除 Key' }).click();
  await expect(page.getByRole('button', { name: '发送请求' })).toBeDisabled();
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(
    secret,
  );
});

for (const theme of ['dark', 'light'] as const) {
  test(`AI narrow ${theme} UI and late responses after close do not affect search`, async ({
    page,
  }) => {
    await fixture(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(
      ({ key, theme }) =>
        localStorage.setItem(key, JSON.stringify({ themeMode: theme })),
      { key: PREFERENCES_KEY, theme },
    );
    let pending: Route | undefined;
    await page.route('https://api.deepseek.com/**', (route) => {
      pending = route;
    });
    await page.goto('/');
    await page
      .getByRole('button', { name: '打开资源导航', exact: true })
      .click();
    await open(page);
    await save(page);
    await ask(page, 'GitHub在哪');
    await expect.poll(() => Boolean(pending)).toBe(true);
    await page.keyboard.press('Escape');
    await pending!.fulfill({ json: completion(intent()) });
    await expect(
      page.getByRole('dialog', { name: 'DeepSeek AI 助手' }),
    ).toBeHidden();
    await expect(page.locator('input[name=q]')).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(390);
    await page
      .getByRole('button', { name: '打开资源导航', exact: true })
      .click();
    await open(page);
    await expect(
      page.getByRole('region', { name: 'AI 助手内容' }),
    ).not.toContainText('本地查询');
    await expect(page.getByLabel('管理请求')).toHaveValue('');
    await page.screenshot({
      path: `.output/ai/narrow-${theme}-${test.info().project.name}.png`,
    });
    await expect(
      page.getByRole('dialog', { name: 'DeepSeek AI 助手' }),
    ).toHaveCSS(
      'color',
      theme === 'dark' ? 'oklch(0.985 0 0)' : 'oklch(0.145 0 0)',
    );
  });
}
