import {
  AI_HISTORY_KEY,
  type HistoryData,
} from '../packages/core/src/ai-history';
import { AI_USAGE_KEY, type AiUsageData } from '../packages/core/src/ai-usage';
import {
  returnToSearch,
  deleteAiKey,
  openAiSettings,
  openAiFromSettings,
} from './ai-ui-actions';
import { expect, test, type Page, type Route } from './app-test';
import { observeContentMotion } from './content-motion-helpers';
import {
  AI_PROMPT_MAX_LENGTH,
  AiAuthenticationError,
  applyAiPlan,
  createAiService,
  parseAiIntent,
  previewAiIntent,
  type AiIntent,
  type AiMultiIntent,
  type AiKeyStore,
} from '../packages/core/src/ai';
import { resolveAiCapabilities } from '../packages/core/src/ai-providers';
import {
  parsePreferences,
  PREFERENCES_KEY,
} from '../packages/core/src/preferences';
import {
  compactNavigation,
  useNavigationFixture,
  mockBookmarkSource,
} from './navigation-fixture';
import {
  BOOKMARK_FOLDERS,
  categorySites,
  orderedCategories,
} from '../packages/core/src/navigation';
import { favoriteCatalog } from '../packages/core/src/favorite-catalog';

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
const discuss = (value: AiIntent): Record<string, unknown> =>
  value.action === 'query'
    ? { message: '已查询。', draft: null, query: value }
    : value.action === 'unsupported'
      ? {
          message: '仅支持导航查询及网站、分类、单条书签操作。',
          draft: {
            status: 'incomplete',
            missing: [],
            unhandled: ['不支持的操作'],
            steps: [],
          },
          query: null,
        }
      : {
          message: '已生成操作草案。',
          draft: {
            status: 'complete',
            missing: [],
            unhandled: [],
            steps: [{ key: 's1', dependsOn: [], intent: value }],
          },
          query: null,
        };
const completion = (value: unknown) => {
  const isDiscussion = Boolean(
    value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    'message' in value &&
    'draft' in value,
  );
  return {
    choices: [
      {
        finish_reason: 'tool_calls',
        message: {
          tool_calls: [
            {
              type: 'function',
              function: {
                name: isDiscussion
                  ? 'discuss_navigation'
                  : 'interpret_navigation',
                arguments: JSON.stringify(value),
              },
            },
          ],
        },
      },
    ],
  };
};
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
    service.discuss('GitHub', new AbortController().signal, '{}'),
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
    service.discuss('GitHub', controller.signal, '{}'),
  ).rejects.toThrow();
});

for (const [status, label] of [
  [401, '认证失败'],
  [403, '访问被拒绝'],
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
      const result = createAiService(store).test(new AbortController().signal);
      await expect(result).rejects.toThrow(label);
      if (status === 401 || status === 403)
        await expect(result).rejects.toBeInstanceOf(AiAuthenticationError);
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
      service.discuss(secret, new AbortController().signal, '{}'),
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
      expect(body.messages).toHaveLength(3);
      expect(body.thinking.type).toBe('enabled');
      expect(body.tools).toHaveLength(1);
      expect(options!.credentials).toBe('omit');
      expect(options!.referrerPolicy).toBe('no-referrer');
      return new Response(
        JSON.stringify({
          choices: [
            {
              finish_reason: 'tool_calls',
              message: {
                tool_calls: [
                  {
                    type: 'function',
                    function: {
                      name: 'discuss_navigation',
                      arguments: JSON.stringify({
                        message: '已查询。',
                        draft: null,
                        query: intent(),
                      }),
                    },
                  },
                ],
              },
            },
          ],
        }),
      );
    };
    expect(
      await service.discuss('GitHub在哪', new AbortController().signal, '{}'),
    ).toEqual({
      message: '已查询。',
      draft: null,
      query: intent(),
      metrics: { durationMs: expect.any(Number) },
    });
  } finally {
    globalThis.fetch = original;
  }
});

test('connection test only exposes a valid response model identifier', async () => {
  const original = globalThis.fetch;
  const store = keyStore();
  await store.save(secret);
  try {
    const service = createAiService(store);
    for (const model of [
      undefined,
      null,
      123,
      'has spaces',
      'model\n',
      'x'.repeat(129),
      secret,
      'deepseek-flash-20261118',
    ]) {
      globalThis.fetch = async () =>
        new Response(JSON.stringify({ ...completion(intent()), model }));
      await expect(service.test(new AbortController().signal)).resolves.toEqual(
        model === 'deepseek-flash-20261118'
          ? { responseModel: model, durationMs: expect.any(Number) }
          : { durationMs: expect.any(Number) },
      );
    }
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
      name: 'Pel',
    }),
    navigation,
    [],
    true,
  );
  expect(plan.plan?.intent.name).toBe('Pel');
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

async function fixture(
  page: Page,
  history: boolean | string = false,
  sharedKey = false,
  usage = false,
  bookmarkKind: 'mock' | 'extension' = 'mock',
) {
  await useNavigationFixture(page, compactNavigation);
  await page.route('**/src/main.tsx*', async (route) => {
    const response = await route.fetch();
    const source = await response.text();
    const usageSetup = usage
      ? `import {createDevAiUsage as createTestAiUsage} from '/@fs/root/fff-start/apps/web/src/dev-ai-usage.ts';
const testUsage = createTestAiUsage();
`
      : '';
    const injection = `import {createAiService} from '/@fs/root/fff-start/packages/core/src/ai.ts';
import {formatStoredAiKey, parseStoredAiKey} from '/@fs/root/fff-start/packages/core/src/ai-providers.ts';
const aiListeners=new Set();
const testKeyStorage=${sharedKey ? 'localStorage' : 'sessionStorage'};
const notifyKey=()=>aiListeners.forEach(fn=>fn());
const keySlot=p=>p&&p!=='deepseek'?'test-only-ai-key:'+p:'test-only-ai-key';
window.addEventListener('storage',event=>{if(event.storageArea===testKeyStorage&&event.key?.startsWith('test-only-ai-key'))notifyKey();});
const testAi=createAiService({read:async p=>{const raw=testKeyStorage.getItem(keySlot(p));if(!raw)return'';try{return parseStoredAiKey(JSON.parse(raw))||'';}catch{return raw;}},save:async(key,p,baseUrl)=>{if(window.keySaveFailure)throw Error('Save failure');const v=formatStoredAiKey(p||'deepseek',key,baseUrl);testKeyStorage.setItem(keySlot(p),typeof v==='string'?v:JSON.stringify(v));notifyKey();},remove:async p=>{testKeyStorage.removeItem(keySlot(p));notifyKey();},subscribe:fn=>{aiListeners.add(fn);return()=>aiListeners.delete(fn);}}${usage ? ', { usage: testUsage }' : ''});\n`;
    await route.fulfill({
      response,
      body:
        (history
          ? `import {createHistoryRepository} from '/@fs/root/fff-start/packages/core/src/ai-history.ts';
const testHistoryKey=${JSON.stringify(typeof history === 'string' ? history : 'test-only-history')};
const historyListeners=new Set();window.addEventListener('storage',event=>{if(event.key===testHistoryKey)historyListeners.forEach(fn=>fn());});const historyRequest=createHistoryRepository({read:async()=>JSON.parse(localStorage.getItem(testHistoryKey)||'null')??undefined,write:async d=>{if(window.historyFail)throw Error('历史保存失败');if(window.holdVerifiedHistory&&d.sessions.some(s=>s.entries.some(e=>e.state==='saved')))await new Promise(resolve=>{window.releaseVerifiedHistory=resolve;});localStorage.setItem(testHistoryKey,JSON.stringify(d));queueMicrotask(()=>historyListeners.forEach(fn=>fn()));},key:async()=>sessionStorage.getItem('test-only-ai-key')||''});const testHistory={request:historyRequest,subscribe:fn=>{historyListeners.add(fn);return()=>historyListeners.delete(fn);}};
`
          : '') +
        usageSetup +
        injection +
        source.replace(
          /suggestionTransport:\s*["']same-origin["']/u,
          (match) =>
            `${match}, aiService:testAi, ${history ? 'aiHistory:testHistory,' : ''} ${usage ? 'aiUsage:testUsage,' : ''} bookmarkSource:Object.assign(${mockBookmarkSource(BOOKMARK_FOLDERS)},{kind:'${bookmarkKind}',writer:Object.fromEntries(['create','update','remove','removeTree','move'].map(name=>[name,async()=>{window.aiBookmarkWrites=(window.aiBookmarkWrites||0)+1;throw Error('Unexpected bookmark write');}]))})`,
        ),
    });
  });
}
async function open(page: Page) {
  await page
    .locator('[data-mode-switch]')
    .getByRole('button', { name: 'Pel', exact: true })
    .click();
  await expect(page.getByTestId('primary-island')).toHaveAttribute(
    'data-mode',
    'ai',
  );
  await expect(page.getByTestId('primary-island')).toHaveAttribute(
    'data-morphing',
    'false',
  );
  // Reduced motion can settle the island before the navigation Sheet unmounts.
  await expect(
    page.getByRole('dialog', { name: 'Oripel', exact: true }),
  ).toBeHidden();
  return page.locator('[data-ai-assistant]');
}
async function save(page: Page) {
  const area = await openAiSettings(page);
  const field = area.getByLabel('DeepSeek API Key', { exact: true });
  await field.fill(secret);
  await area.getByRole('button', { name: '保存 Key' }).click();
  await expect(area).toContainText('已保存 Key');
  await expect(field).toBeHidden();
  await openAiFromSettings(page);
  if (
    (await page
      .locator('[data-ai-assistant]')
      .getAttribute('data-history-readonly')) !== 'true'
  )
    await expect(page.getByLabel('管理请求', { exact: true })).toBeFocused();
}
async function showHistory(page: Page) {
  const toggle = page.getByRole('button', {
    name: /^(展开会话列表|收起会话列表)$/,
  });
  if ((await toggle.getAttribute('aria-expanded')) !== 'true')
    await toggle.click();
}
async function newSession(page: Page) {
  await showHistory(page);
  await page.getByRole('button', { name: '新建会话', exact: true }).click();
}
async function ask(page: Page, text: string) {
  await page.getByLabel('管理请求', { exact: true }).fill(text);
  await page
    .getByRole('button', { name: /^(发送请求|取消待确认并发送)$/ })
    .click();
}

test('Pel providers UI keeps separate keys and remembers and switches Go models', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1760, height: 960 });
  test.setTimeout(55_000);
  const goKey = 'opencode-go-test-only-key';
  const requests: {
    model: string;
    stream: boolean;
    thinking?: unknown;
    authorization?: string | undefined;
    session?: string | undefined;
  }[] = [];
  let modelRequests = 0;
  await page.route('**/src/main.tsx*', async (route) => {
    const response = await route.fetch();
    const source = await response.text();
    await route.fulfill({
      response,
      body: source.replace(
        /suggestionTransport:\s*["']same-origin["']/u,
        (match) =>
          `${match}, aiService: createDevAiService(createDevAiUsage())`,
      ),
    });
  });
  await page.addInitScript((key) => {
    if (!localStorage.getItem('oripel:dev-deepseek-key:v1'))
      localStorage.setItem('oripel:dev-deepseek-key:v1', key);
  }, secret);
  await page.route('**/__oripel/dev-opencode-go/models', (route) => {
    expect(route.request().method()).toBe('GET');
    expect(route.request().headers().authorization).toBe(`Bearer ${goKey}`);
    modelRequests++;
    return modelRequests === 1
      ? route.fulfill({ status: 503, body: '{}' })
      : route.fulfill({
          json: {
            data: [
              { id: 'local-go-b' },
              { id: 'local-go-a' },
              { id: 'local-go-b' },
            ],
          },
        });
  });
  await page.route('**/__oripel/dev-opencode-go', (route) => {
    const body = route.request().postDataJSON();
    requests.push({
      ...body,
      authorization: route.request().headers().authorization,
      session: route.request().headers()['x-opencode-session'],
    });
    if (!body.stream)
      return route.fulfill({
        json: {
          ...completion(intent({ scope: 'categories', target: '' })),
          model: 'local-go-b',
        },
      });
    return route.fulfill({
      contentType: 'text/event-stream',
      body:
        [
          {
            model: 'local-go-a',
            choices: [{ delta: { reasoning_content: '先比较资料分类。' } }],
          },
          {
            choices: [
              {
                finish_reason: 'stop',
                delta: { content: '建议先按用途整理。' },
              },
            ],
          },
          { choices: [], usage: { prompt_tokens: 4, completion_tokens: 9 } },
        ]
          .map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`)
          .join('') + 'data: [DONE]\n\n',
    });
  });
  await page.goto('/');
  const area = await openAiSettings(page);
  const provider = area.getByRole('combobox', { name: '服务商', exact: true });
  const model = area.getByRole('combobox', { name: '使用模型', exact: true });
  const choose = async (control: typeof provider, value: string) => {
    await control.click();
    await page.getByRole('option', { name: value, exact: true }).click();
  };
  const guide = area.getByRole('complementary', { name: /配置指南/u });
  await expect(guide.getByRole('heading')).toHaveText('DeepSeek 配置指南');
  await expect(guide.locator('li')).toHaveCount(3);
  const form = area.locator('section[aria-labelledby=ai-service-title]');
  await expect
    .poll(async () => {
      const [column, card] = await Promise.all([
        form.boundingBox(),
        guide.boundingBox(),
      ]);
      return Boolean(column && card && card.x >= column.x + column.width + 16);
    })
    .toBe(true);

  await page.setViewportSize({ width: 760, height: 960 });
  await expect
    .poll(async () => {
      const [column, card] = await Promise.all([
        form.boundingBox(),
        guide.boundingBox(),
      ]);
      return Boolean(
        column &&
        card &&
        Math.abs(card.x - column.x) < 2 &&
        card.y > column.y + column.height,
      );
    })
    .toBe(true);
  await page.setViewportSize({ width: 1760, height: 960 });

  await choose(provider, 'Google Gemini');
  await expect(guide.getByRole('heading')).toHaveText('Google Gemini 配置指南');
  await expect(guide.getByRole('link')).toHaveAttribute(
    'href',
    'https://aistudio.google.com/apikey',
  );
  await choose(provider, 'Ollama');
  await expect(guide.getByRole('heading')).toHaveText('Ollama 配置指南');
  await expect(area.getByLabel('接口地址', { exact: true })).toHaveValue(
    'http://localhost:11434/v1',
  );
  await expect(
    area.getByRole('button', { name: '测试连接', exact: true }),
  ).toBeEnabled();
  await expect(
    area.getByRole('button', { name: '刷新模型列表', exact: true }),
  ).toBeEnabled();
  await choose(provider, '自定义 OpenAI 兼容服务');
  await expect(guide.getByRole('heading')).toHaveText(
    '自定义 OpenAI 兼容服务 配置指南',
  );
  await area
    .getByLabel('接口地址', { exact: true })
    .fill('http://insecure.example/v1');
  await area.getByLabel('接口地址', { exact: true }).blur();
  await expect(area.getByLabel('接口地址', { exact: true })).toHaveAttribute(
    'aria-invalid',
    'true',
  );
  await area
    .getByLabel('接口地址', { exact: true })
    .fill('https://compatible.example/v1/models/');
  await area.getByLabel('接口地址', { exact: true }).press('Enter');
  await expect(area.getByLabel('接口地址', { exact: true })).toHaveValue(
    'https://compatible.example/v1',
  );
  await choose(provider, 'DeepSeek');
  await expect(provider).toHaveText('DeepSeek');
  await expect(
    area.getByText('DeepSeek · 已保存 Key', { exact: true }),
  ).toBeVisible();
  await expect(area.getByRole('switch', { name: '深度思考' })).toBeChecked();
  await choose(model, 'deepseek-chat');
  await choose(provider, 'OpenCode Go');
  await expect(area.getByRole('switch', { name: '深度思考' })).toHaveCount(0);
  await expect(model).toHaveText('deepseek-v4.1-flash');
  await openAiFromSettings(page);
  await expect(
    page.getByText('请先配置 OpenCode Go API Key。', { exact: true }),
  ).toBeVisible();
  await openAiSettings(page);
  await area.getByLabel('OpenCode Go API Key', { exact: true }).fill(goKey);
  await area.getByRole('button', { name: '保存 Key', exact: true }).click();
  await expect(
    area.getByText('OpenCode Go · 已保存 Key', { exact: true }),
  ).toBeVisible();
  await expect(area.getByText(/opencode\.ai/)).toBeVisible();

  const refresh = area.getByRole('button', {
    name: '刷新模型列表',
    exact: true,
  });
  await refresh.click();
  await expect(area.getByRole('alert')).toContainText('无法获取模型列表');
  await choose(model, 'glm-5.4');
  await refresh.click();
  await expect(area.getByText('已更新模型列表。')).toBeVisible();
  await choose(model, 'local-go-b');
  await area.getByRole('button', { name: '测试连接', exact: true }).click();
  await expect(
    area.getByText('本次响应模型：local-go-b', { exact: true }),
  ).toBeVisible();
  await area.getByRole('button', { name: '手动输入', exact: true }).click();
  await area
    .getByLabel('模型 ID', { exact: true })
    .fill('custom/local-preview');
  await area.getByRole('button', { name: '保存', exact: true }).click();
  await expect(model).toHaveText('custom/local-preview');
  await choose(provider, 'DeepSeek');
  await expect(model).toHaveText('deepseek-chat');
  await expect(
    area.getByText('DeepSeek · 已保存 Key', { exact: true }),
  ).toBeVisible();
  await choose(provider, 'OpenCode Go');
  await expect(model).toHaveText('custom/local-preview');

  await openAiFromSettings(page);
  await page
    .getByRole('button', {
      name: '切换模型，当前 custom/local-preview',
      exact: true,
    })
    .click();
  await page
    .getByRole('menuitemradio', { name: 'local-go-a', exact: true })
    .click();
  await ask(page, '给我一条整理建议');
  const reply = page.getByLabel('Pel 结果').last();
  await expect(reply).toContainText('建议先按用途整理。');
  await reply.getByRole('button', { name: '思考过程' }).click();
  await expect(reply.getByText('先比较资料分类。')).toBeVisible();
  expect(
    requests.map(({ model, stream, authorization }) => ({
      model,
      stream,
      authorization,
    })),
  ).toEqual([
    { model: 'local-go-b', stream: false, authorization: `Bearer ${goKey}` },
    { model: 'local-go-a', stream: true, authorization: `Bearer ${goKey}` },
  ]);
  expect(requests.every((body) => !Object.hasOwn(body, 'thinking'))).toBe(true);
  expect(
    requests.every((req) => /^ses_[A-Za-z0-9]{32}$/.test(req.session ?? '')),
  ).toBe(true);

  const stored = await page.evaluate(
    (key) => ({
      preferences: localStorage.getItem(key)!,
      deepseek: localStorage.getItem('oripel:dev-deepseek-key:v1'),
      go: localStorage.getItem('oripel:dev-opencode-go-key:v1'),
    }),
    PREFERENCES_KEY,
  );
  expect(stored).toMatchObject({ deepseek: secret, go: goKey });
  expect(JSON.parse(stored.preferences)).toMatchObject({
    aiProvider: 'opencode-go',
    aiModels: { deepseek: 'deepseek-chat', 'opencode-go': 'local-go-a' },
  });
  expect(stored.preferences).not.toContain(secret);
  expect(stored.preferences).not.toContain(goKey);
});

test('Pel slash command menu does not jitter scroll on hover and scrolls on ArrowDown/ArrowUp', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 520 });
  await fixture(page);
  await page.addInitScript((key) => {
    sessionStorage.setItem('test-only-ai-key', key);
  }, secret);
  await page.goto('/');
  await open(page);
  const composer = page.getByLabel('管理请求', { exact: true });
  await composer.fill('/');
  const listbox = page.getByTestId('ai-slash-commands');
  await expect(listbox).toBeVisible();
  const viewport = listbox.locator('[data-slot="scroll-area-viewport"]');
  await expect
    .poll(() => viewport.evaluate((el) => el.scrollHeight > el.clientHeight))
    .toBe(true);
  const initialTop = await viewport.evaluate((el) => el.scrollTop);
  expect(initialTop).toBe(0);

  // Hovering a visible option must not trigger scrollTop changes.
  await page.locator('#ai-slash-option-2').hover();
  await expect(page.locator('#ai-slash-option-2')).toHaveAttribute(
    'data-active',
    'true',
  );
  expect(await viewport.evaluate((el) => el.scrollTop)).toBe(0);

  // Move pointer outside the menu before keyboard navigation so scrolling doesn't slide another item under a stationary cursor.
  await page.mouse.move(10, 10);

  // Keyboard navigation must scroll overflowing options into view inside ScrollArea.
  for (let i = 0; i < 7; i++) await composer.press('ArrowDown');
  await expect(page.locator('#ai-slash-option-9')).toHaveAttribute(
    'data-active',
    'true',
  );
  await expect
    .poll(() => viewport.evaluate((el) => el.scrollTop))
    .toBeGreaterThan(0);
  const scrolledTop = await viewport.evaluate((el) => el.scrollTop);

  // Hovering another visible option while scrolled must not change scrollTop.
  await page.locator('#ai-slash-option-7').hover();
  await expect(page.locator('#ai-slash-option-7')).toHaveAttribute(
    'data-active',
    'true',
  );
  expect(await viewport.evaluate((el) => el.scrollTop)).toBe(scrolledTop);

  await page.mouse.move(10, 10);

  // Wrapping back to top via ArrowDown scrolls back to top cleanly.
  for (let i = 0; i < 3; i++) await composer.press('ArrowDown');
  await expect(page.locator('#ai-slash-option-0')).toHaveAttribute(
    'data-active',
    'true',
  );
  await expect
    .poll(() => viewport.evaluate((el) => el.scrollTop))
    .toBeLessThanOrEqual(6);
});

test('Pel create_site confirmation card supports empty-category fallback and inline icon change', async ({
  page,
}) => {
  await fixture(page);
  await page.addInitScript((key) => {
    sessionStorage.setItem('test-only-ai-key', key);
  }, secret);
  await page.route('https://api.deepseek.com/**', (route) =>
    route.fulfill({
      json: completion({
        message: '已生成 Wallhaven 新增草案。',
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
                category: '',
                name: 'Wallhaven',
                url: 'https://wallhaven.cc',
                icon: 'nonexistent-slug',
                emptyOnly: false,
              },
            },
          ],
        },
      }),
    }),
  );
  await page.goto('/');
  await open(page);
  await ask(page, '帮我添加 Wallhaven https://wallhaven.cc');

  const card = page.getByTestId('ai-site-preview-card');
  await expect(card).toBeVisible();
  await expect(
    page.getByRole('button', { name: '确认并执行', exact: true }),
  ).toBeVisible();
  const iconButton = card.getByTestId('ai-site-preview-icon-button');
  await iconButton.click();

  const dialog = page.getByRole('dialog', {
    name: '选择网站图标',
    exact: true,
  });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('tab', { name: '通用图标', exact: true }).click();
  await dialog
    .getByRole('button', { name: '选择 音乐 图标', exact: true })
    .click();
  await expect(dialog).toBeHidden();

  await page.getByRole('button', { name: '确认并执行', exact: true }).click();
  await expect(page.getByText('改动已保存。').first()).toBeVisible();

  const stored = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)!),
    PREFERENCES_KEY,
  );
  const created = stored.navigation.catalog.sites.find(
    (s: { name: string }) => s.name === 'Wallhaven',
  );
  expect(created).toBeTruthy();
  expect(created.logo).toEqual({ type: 'icon', id: 'music' });
});

test('AI history sidebar starts closed and respects popup duration and reduced motion', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await fixture(page, true);
  await page.goto('/');
  const assistant = await open(page);
  const shell = assistant.locator('.ai-session-sidebar-shell');
  const toggle = assistant.getByRole('button', {
    name: '展开会话列表',
    exact: true,
  });
  const close = assistant.getByRole('button', {
    name: '收起会话列表',
    exact: true,
  });
  const hasPopupTransition = () =>
    shell.evaluate((element) =>
      element
        .getAnimations()
        .some((animation) => animation.effect?.getTiming().duration === 350),
    );
  await expect(assistant).toHaveAttribute('data-sidebar-open', 'false');
  await expect(assistant).not.toHaveAttribute('data-sidebar-animated');
  await expect(shell).toHaveAttribute('inert', '');
  await expect(shell).toHaveCSS('width', '0px');
  await toggle.click();
  await expect(assistant).toHaveAttribute('data-sidebar-animated', 'true');
  await expect(shell).not.toHaveAttribute('inert');
  await expect.poll(hasPopupTransition).toBe(true);
  await expect(shell).toHaveCSS('width', '224px');
  await expect(shell).toContainText('暂无历史会话');
  await close.click();
  await expect(shell).toHaveAttribute('inert', '');
  await expect(toggle).toBeFocused();
  await expect(shell).toHaveCSS('width', '0px');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await toggle.click();
  await expect(shell).toHaveCSS('transition-duration', '0s');
  await expect(shell).toHaveCSS('width', '224px');
  expect(await hasPopupTransition()).toBe(false);
});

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
    const tool = route.request().postDataJSON().tools[0].function.name;
    return route.fulfill({
      json: completion(
        tool === 'discuss_navigation'
          ? discuss(responseIntent)
          : responseIntent,
      ),
    });
  });
  await page.goto('/');
  await page.locator('input[name=q]').fill('https://example.invalid/keep');
  await open(page);
  const composer = page.getByLabel('管理请求', { exact: true });
  await expect(composer).toBeFocused();
  await page.keyboard.press('Control+k');
  await expect(composer).toBeFocused();
  await save(page);
  await page.reload();
  await open(page);
  await openAiSettings(page);
  await page.getByRole('button', { name: '更换 Key' }).click();
  await expect(
    page.getByLabel('DeepSeek API Key', { exact: true }),
  ).toHaveValue('');
  await page.getByLabel('DeepSeek API Key', { exact: true }).fill('short');
  await page.getByRole('button', { name: '保存 Key' }).click();
  await expect(page.getByRole('alert')).toContainText('有效');
  await expect(page.locator('[data-ai-assistant]')).toHaveAttribute(
    'data-configured',
    'true',
  );
  await page.getByRole('button', { name: '取消更换' }).click();
  await page.getByRole('button', { name: '测试连接' }).click();
  await expect(
    page
      .getByRole('region', { name: 'Pel 设置内容', exact: true })
      .getByText('连接成功，结构化响应可用。', { exact: true }),
  ).toBeVisible();
  await openAiFromSettings(page);
  const before = await page.evaluate(
    (key) => localStorage.getItem(key),
    PREFERENCES_KEY,
  );
  await ask(page, 'GitHub在哪个分类');
  await expect(page.getByRole('region', { name: 'Pel 对话' })).toContainText(
    'GitHub · 工作',
  );
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.getByRole('region', { name: 'Pel 对话' })).toContainText(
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
  await expect(page.getByRole('region', { name: 'Pel 对话' })).toContainText(
    '待确认',
  );
  expect(
    await page.evaluate((key) => localStorage.getItem(key), PREFERENCES_KEY),
  ).toBe(before);
  expect(bodies.join()).not.toContain('https://github.com');
  expect(bodies.join()).not.toContain(secret);
  expect(bodies.join()).not.toContain('figma.com');
  await openAiSettings(page);
  await deleteAiKey(page);
  await expect(page.locator('[data-ai-assistant]')).toHaveAttribute(
    'data-configured',
    'false',
  );
  await openAiFromSettings(page);
  await expect(
    page.getByRole('button', { name: /^(发送请求|取消待确认并发送)$/ }),
  ).toBeDisabled();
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
    await pending!.fulfill({ json: completion(discuss(intent())) });
    await expect(page.locator('[data-ai-assistant]')).toBeHidden();
    await expect(page.locator('input[name=q]')).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(390);
    await page
      .getByRole('button', { name: '打开资源导航', exact: true })
      .click();
    await open(page);
    await expect(
      page.getByRole('region', { name: 'Pel 对话' }),
    ).not.toContainText('本地查询');
    await expect(page.getByLabel('管理请求')).toHaveValue('');
    await page.screenshot({
      path: `.output/ai/narrow-${theme}-${test.info().project.name}.png`,
    });
    await expect(page.locator('[data-ai-assistant]')).toHaveCSS(
      'color',
      theme === 'dark' ? 'oklch(0.985 0 0)' : 'oklch(0.145 0 0)',
    );
  });
}

const actionCases: {
  label: string;
  request: string;
  patch: Partial<AiIntent>;
}[] = [
  {
    label: 'create_site',
    request: '在开发工具分类新增 DeepSeek，网址 https://www.deepseek.com',
    patch: {
      action: 'create_site',
      target: '',
      name: 'DeepSeek',
      url: 'https://www.deepseek.com',
      category: '开发工具',
    },
  },
  {
    label: 'edit_site',
    request: '将 GitHub 改名为 GitHub 工作台，网址改成 https://github.com/new',
    patch: {
      action: 'edit_site',
      name: 'GitHub 工作台',
      url: 'https://github.com/new',
    },
  },
  {
    label: 'delete_site',
    request: '删除开发工具分类中的 GitHub',
    patch: { action: 'delete_site', category: '开发工具' },
  },
  {
    label: 'move_site',
    request: '把 GitHub 移到空分类',
    patch: { action: 'move_site', category: '空分类' },
  },
  {
    label: 'create_category',
    request: '新建一个测试分类',
    patch: {
      action: 'create_category',
      scope: 'categories',
      target: '',
      name: '测试分类',
    },
  },
  {
    label: 'rename_category',
    request: '把开发工具分类改名为开发',
    patch: {
      action: 'rename_category',
      scope: 'categories',
      target: '开发工具',
      name: '开发',
    },
  },
  {
    label: 'delete_category',
    request: '删除空分类',
    patch: { action: 'delete_category', scope: 'categories', target: '空分类' },
  },
];

test('AI edit uses the category as a source filter and never relocates a site', () => {
  const duplicate = structuredClone(navigation);
  duplicate.catalog!.sites.push({
    ...duplicate.catalog!.sites[0]!,
    ...duplicate.catalog!.sites[0]!,
    id: 'other',
    category: 'empty',
  });
  const plan = previewAiIntent(
    intent({ action: 'edit_site', category: '开发工具', name: 'New GitHub' }),
    duplicate,
    [],
    true,
  ).plan!;
  const after = applyAiPlan(plan, duplicate);
  expect(after.catalog!.sites.find((site) => site.id === 'gh')).toMatchObject({
    name: 'New GitHub',
    category: 'dev',
  });
  expect(after.catalog!.sites.find((site) => site.id === 'other')).toEqual(
    duplicate.catalog!.sites[1],
  );
  expect(() =>
    previewAiIntent(
      intent({ action: 'edit_site', category: '空分类', name: 'New GitHub' }),
      navigation,
      [],
      true,
    ),
  ).toThrow('不存在');
  expect(() =>
    previewAiIntent(
      intent({ action: 'edit_site', category: '空分类' }),
      navigation,
      [],
      true,
    ),
  ).toThrow();
});

test('AI projections reuse catalog operations, reject expired or invalid targets and preserve unrelated data', () => {
  for (const item of actionCases) {
    const before = structuredClone(navigation);
    const plan = previewAiIntent(intent(item.patch), before, [], true).plan!;
    expect(plan.baseNavigation).toBeTruthy();
    const after = applyAiPlan(plan, before);
    expect(after).not.toEqual(before);
    expect(before).toEqual(navigation);
    expect(() => applyAiPlan(plan, after)).toThrow('过期');
    if (plan.targetId)
      expect(() =>
        applyAiPlan({ ...plan, targetId: 'missing' }, before),
      ).toThrow('失效');
  }
  const fallback = previewAiIntent(
    intent({
      action: 'create_site',
      target: '',
      name: 'Missing category',
      url: 'https://example.com',
    }),
    navigation,
    [],
    true,
  );
  expect(fallback.plan?.categoryId).toBe('dev');
  expect(fallback.plan?.intent.category).toBe('开发工具');
  expect(() =>
    previewAiIntent(
      intent({
        action: 'delete_category',
        scope: 'categories',
        target: '开发工具',
      }),
      navigation,
      [],
      true,
    ),
  ).toThrow('仍有网站');
});

async function actionFixture(page: Page, patch: Partial<AiIntent>) {
  await fixture(page);
  await page.addInitScript(
    ({ key, navigation }) => {
      if (!localStorage.getItem(key))
        localStorage.setItem(
          key,
          JSON.stringify({
            schemaVersion: 2,
            navigation,
            onlineSuggestions: false,
            futureAiTest: { keep: true },
          }),
        );
    },
    { key: PREFERENCES_KEY, navigation },
  );
  await page.route('https://api.deepseek.com/**', (route) =>
    route.fulfill({ json: completion(discuss(intent(patch))) }),
  );
  await page.goto('/');
  await open(page);
  await save(page);
}
async function persistedNavigation(page: Page) {
  return page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)!).navigation,
    PREFERENCES_KEY,
  );
}

for (const item of actionCases) {
  test(`confirmed AI ${item.label} persists exactly once and leaves bookmarks untouched`, async ({
    page,
  }) => {
    await actionFixture(page, item.patch);
    const before = await persistedNavigation(page);
    await ask(page, item.request);
    const confirm = page.getByRole('button', {
      name: '确认并执行',
      exact: true,
    });
    await expect(confirm).toBeEnabled();
    expect(await persistedNavigation(page)).toEqual(before);
    if (item.label === 'edit_site') {
      await expect(page.getByLabel('Pel 结果').last()).toContainText(
        '原网址：https://github.com',
      );
      await expect(page.getByLabel('Pel 结果').last()).toContainText(
        'GitHub → GitHub 工作台',
      );
    }
    // Two synchronous native clicks exercise the ref guard before React can render.
    await confirm.evaluate((button) => {
      (button as HTMLButtonElement).click();
      (button as HTMLButtonElement).click();
    });
    const receipt = page.getByLabel('Pel 结果').last();
    await expect(receipt).toHaveAttribute('data-ai-state', 'saved');
    await expect(
      receipt.getByRole('button', { name: '详情', exact: true }),
    ).toBeVisible();
    const after = await persistedNavigation(page);
    const expected = applyAiPlan(
      previewAiIntent(intent(item.patch), before, [], true).plan!,
      before,
    );
    // Create IDs are random; compare fields and cardinality, not the generated UUID.
    if (item.label === 'create_site') {
      expect(
        after.catalog.sites.filter(
          (site: { name: string }) => site.name === 'DeepSeek',
        ),
      ).toHaveLength(1);
      expect(after.catalog.sites).toHaveLength(before.catalog.sites.length + 1);
      expect(after.catalog.sites.slice(0, -1)).toMatchObject(
        before.catalog.sites,
      );
    } else if (item.label === 'create_category') {
      expect(
        after.catalog.categories.filter(
          (category: { name: string }) => category.name === '测试分类',
        ),
      ).toHaveLength(1);
      expect(after.catalog.sites).toEqual(before.catalog.sites);
    } else expect(after).toEqual(expected);
    expect(
      await page.evaluate(() => Reflect.get(window, 'aiBookmarkWrites') || 0),
    ).toBe(0);
    expect(
      await page.evaluate(
        (key) => JSON.parse(localStorage.getItem(key)!).futureAiTest,
        PREFERENCES_KEY,
      ),
    ).toEqual({ keep: true });
    if (item.label === 'edit_site') {
      await page.keyboard.press('Escape');
      await expect(
        page.getByRole('link', { name: /GitHub 工作台/ }).first(),
      ).toBeVisible();
    }
    await page.reload();
    await page.locator('input[name=q]').waitFor();
    expect(await persistedNavigation(page)).toEqual(after);
    // The navigation uses the same shared snapshot immediately after reload.
    if (item.label === 'edit_site')
      await expect(
        page.getByRole('link', { name: /GitHub 工作台/ }).first(),
      ).toBeVisible();
    if (item.label === 'delete_site')
      await expect(page.getByRole('link', { name: /GitHub/ })).toHaveCount(0);
  });
}

test('cancel and explicit superseding discard confirmation without writes', async ({
  page,
}) => {
  await actionFixture(page, actionCases[4]!.patch);
  const before = await persistedNavigation(page);
  await ask(page, '新建测试分类');
  await page.getByRole('button', { name: '取消', exact: true }).click();
  await expect(page.getByLabel('Pel 结果').last()).toContainText('已取消');
  await expect(
    page.getByRole('button', { name: '确认并执行', exact: true }),
  ).toHaveCount(0);
  await ask(page, '新建测试分类');
  await expect(
    page.getByRole('button', { name: '确认并执行', exact: true }),
  ).toBeEnabled();
  await page.getByLabel('管理请求').fill('改成其他请求');
  await expect(
    page.getByRole('button', { name: '确认并执行', exact: true }),
  ).toBeEnabled();
  const old = page.getByLabel('Pel 结果').last();
  const oldId = await old.locator('..').getAttribute('data-ai-turn');
  await page.getByRole('button', { name: '发送请求', exact: true }).click();
  await expect(page.locator(`[data-ai-turn="${oldId}"]`)).toContainText(
    '已取消',
  );
  await expect(page.getByLabel('Pel 结果').last()).toContainText('待确认');
  await expect(page.getByLabel('Pel 结果')).toHaveCount(3);
  expect(await persistedNavigation(page)).toEqual(before);
});

test('cross-tab updates invalidate a visible AI plan and execution rechecks fresh storage', async ({
  page,
  context,
}) => {
  await actionFixture(page, actionCases[1]!.patch);
  await ask(page, actionCases[1]!.request);
  await expect(page.getByRole('button', { name: '确认并执行' })).toBeEnabled();
  const other = await context.newPage();
  await other.goto('/');
  await other.evaluate((key) => {
    const value = JSON.parse(localStorage.getItem(key)!);
    value.navigation.catalog.sites[0].name = 'Changed elsewhere';
    localStorage.setItem(key, JSON.stringify(value));
  }, PREFERENCES_KEY);
  await expect(page.getByLabel('Pel 结果').last()).toContainText('已过期');
  await expect(page.getByRole('button', { name: '确认并执行' })).toBeDisabled();
  const after = await persistedNavigation(page);
  expect(after.catalog.sites[0].name).toBe('Changed elsewhere');
  await other.close();
});

test('save failure is never success, cannot repeat confirmation, and uses explicit shared save retry', async ({
  page,
}) => {
  await actionFixture(page, actionCases[4]!.patch);
  const before = await persistedNavigation(page);
  await ask(page, '新建测试分类');
  await expect(page.getByRole('button', { name: '确认并执行' })).toBeEnabled();
  await page.evaluate((key) => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (name === key)
        throw new DOMException('Test quota', 'QuotaExceededError');
      return original.call(this, name, value);
    };
    Reflect.set(window, 'restoreAiStorage', () => {
      Storage.prototype.setItem = original;
    });
  }, PREFERENCES_KEY);
  await page.getByRole('button', { name: '确认并执行' }).click();
  await expect(page.getByLabel('Pel 结果').last()).toContainText('保存失败');
  await expect(page.getByLabel('Pel 结果').last()).not.toContainText(
    '执行成功',
  );
  await expect(page.getByRole('button', { name: '确认并执行' })).toHaveCount(0);
  expect(await persistedNavigation(page)).toEqual(before);
  await page.evaluate(() => Reflect.get(window, 'restoreAiStorage')());
  await page
    .getByRole('region', { name: 'Pel', exact: true })
    .getByRole('button', { name: '重试保存' })
    .click();
  await expect(page.getByLabel('Pel 结果').last()).toHaveAttribute(
    'data-ai-state',
    'saved',
  );
  await expect(page.getByLabel('Pel 结果').last()).toContainText(
    '已新建分类「测试分类」',
  );
  expect(
    (await persistedNavigation(page)).catalog.categories.filter(
      (category: { name: string }) => category.name === '测试分类',
    ),
  ).toHaveLength(1);
  const recovered = page.getByLabel('Pel 结果').first();
  await page.route('https://api.deepseek.com/**', (route) =>
    route.fulfill({
      json: completion(
        discuss(
          intent({
            action: 'create_category',
            scope: 'categories',
            target: '',
            name: '后续分类',
          }),
        ),
      ),
    }),
  );
  await ask(page, '新建后续分类');
  await expect(page.getByLabel('Pel 结果').last()).toContainText('待确认');
  await page.evaluate((key) => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (name === key)
        throw new DOMException('Test quota', 'QuotaExceededError');
      return original.call(this, name, value);
    };
  }, PREFERENCES_KEY);
  await page.getByRole('button', { name: '确认并执行' }).click();
  await expect(page.getByLabel('Pel 结果').last()).toContainText('保存失败');
  await expect(recovered).toHaveAttribute('data-ai-state', 'saved');
  await expect(recovered).toContainText('已新建分类「测试分类」');
  await expect(recovered).not.toContainText('保存失败');
  await expect(
    recovered.getByRole('button', { name: '确认并执行' }),
  ).toHaveCount(0);
});

test('queued execution can be cancelled and freshly re-read targets are checked even without a storage event', async ({
  page,
}) => {
  await actionFixture(page, actionCases[4]!.patch);
  await ask(page, '新建测试分类');
  await expect(page.getByRole('button', { name: '确认并执行' })).toBeEnabled();
  const before = await persistedNavigation(page);
  await page.evaluate(() => {
    Reflect.set(window, 'aiLockEntered', false);
    void navigator.locks.request(
      'oripel:ai-navigation',
      () =>
        new Promise<void>((resolve) => {
          Reflect.set(window, 'releaseAiLock', resolve);
          Reflect.set(window, 'aiLockEntered', true);
        }),
    );
  });
  await expect
    .poll(() => page.evaluate(() => Reflect.get(window, 'aiLockEntered')))
    .toBe(true);
  await page.getByRole('button', { name: '确认并执行' }).click();
  await page.getByRole('button', { name: '取消执行' }).click();
  await page.evaluate(() => Reflect.get(window, 'releaseAiLock')());
  await expect(page.getByLabel('Pel 结果').last()).toContainText('已取消');
  expect(await persistedNavigation(page)).toEqual(before);
  await ask(page, '新建测试分类');
  await expect(page.getByRole('button', { name: '确认并执行' })).toBeEnabled();
  // Same-page storage writes do not dispatch storage events to this page.
  await page.evaluate((key) => {
    const value = JSON.parse(localStorage.getItem(key)!);
    value.navigation.catalog.categories[0].name = 'New name';
    localStorage.setItem(key, JSON.stringify(value));
  }, PREFERENCES_KEY);
  await page.getByRole('button', { name: '确认并执行' }).click();
  await expect(page.getByLabel('Pel 结果').last()).toContainText('执行失败');
  expect(
    (await persistedNavigation(page)).catalog.categories.some(
      (category: { name: string }) => category.name === '测试分类',
    ),
  ).toBe(false);
});

test('two confirmed AI plans across tabs serialize and never create duplicate categories', async ({
  page,
  context,
}) => {
  await actionFixture(page, actionCases[4]!.patch);
  const other = await context.newPage();
  await actionFixture(other, actionCases[4]!.patch);
  for (const target of [page, other]) {
    await ask(target, '新建测试分类');
    await expect(
      target.getByRole('button', { name: '确认并执行' }),
    ).toBeEnabled();
  }
  await page.evaluate(() => {
    Reflect.set(window, 'aiLockEntered', false);
    void navigator.locks.request(
      'oripel:ai-navigation',
      () =>
        new Promise<void>((resolve) => {
          Reflect.set(window, 'releaseAiLock', resolve);
          Reflect.set(window, 'aiLockEntered', true);
        }),
    );
  });
  await expect
    .poll(() => page.evaluate(() => Reflect.get(window, 'aiLockEntered')))
    .toBe(true);
  await Promise.all(
    [page, other].map((target) =>
      target.getByRole('button', { name: '确认并执行' }).click(),
    ),
  );
  for (const target of [page, other])
    await expect(target.getByLabel('Pel 结果')).toContainText('正在执行');
  await page.evaluate(() => Reflect.get(window, 'releaseAiLock')());
  await expect
    .poll(async () => {
      const results = await Promise.all(
        [page, other].map((target) =>
          target.getByLabel('Pel 结果').getAttribute('data-ai-state'),
        ),
      );
      return (
        results.filter((result) => result === 'saved').length === 1 &&
        results.filter((result) => result === 'failed').length === 1
      );
    })
    .toBe(true);
  expect(
    (await persistedNavigation(page)).catalog.categories.filter(
      (category: { name: string }) => category.name === '测试分类',
    ),
  ).toHaveLength(1);
  await other.close();
});

for (const theme of ['dark', 'light'] as const) {
  test(`pending AI confirmation remains usable in narrow ${theme} reduced-motion UI`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(
      ({ key, navigation, theme }) =>
        localStorage.setItem(
          key,
          JSON.stringify({
            schemaVersion: 2,
            navigation,
            themeMode: theme,
            onlineSuggestions: false,
          }),
        ),
      { key: PREFERENCES_KEY, navigation, theme },
    );
    // The same isolated source and service as the desktop execution tests.
    await fixture(page);
    await page.route('https://api.deepseek.com/**', (route) =>
      route.fulfill({
        json: completion(discuss(intent(actionCases[1]!.patch))),
      }),
    );
    await page.goto('/');
    await page
      .getByRole('button', { name: '打开资源导航', exact: true })
      .click();
    await open(page);
    await save(page);
    await ask(page, actionCases[1]!.request);
    const confirm = page.getByRole('button', { name: '确认并执行' });
    await confirm.scrollIntoViewIfNeeded();
    await confirm.focus();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Shift+Tab');
    await expect(confirm).toBeFocused();
    expect(
      await confirm.evaluate((node) => getComputedStyle(node).boxShadow),
    ).not.toBe('none');
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(390);
    await page.screenshot({
      path: `.output/ai-actions/confirm-${theme}-${test.info().project.name}.png`,
    });
    const before = await persistedNavigation(page);
    await page.getByRole('button', { name: '取消', exact: true }).click();
    expect(await persistedNavigation(page)).toEqual(before);
  });
}

test('chat keeps independent turns and handles Enter, Shift+Enter and composition without sending history', async ({
  page,
}) => {
  await fixture(page);
  const bodies: { messages: { role: string; content: string }[] }[] = [];
  await page.route('https://api.deepseek.com/**', async (route) => {
    bodies.push(route.request().postDataJSON());
    await route.fulfill({ json: completion(discuss(intent())) });
  });
  await page.goto('/');
  await open(page);
  await save(page);
  const input = page.getByLabel('管理请求', { exact: true });
  await input.fill('第一条独立请求');
  await input.dispatchEvent('compositionstart');
  await input.press('Enter');
  await input.dispatchEvent('compositionend');
  await input.dispatchEvent('keydown', {
    key: 'Enter',
    keyCode: 229,
    bubbles: true,
  });
  await expect(page.getByLabel('用户消息')).toHaveCount(0);
  expect(bodies).toHaveLength(0);
  // A synthetic composition has no native candidate to consume Enter's default.
  // Reset that browser edit before testing ordinary Shift+Enter separately.
  await input.fill('第一条独立请求');
  await input.press('Shift+Enter');
  await expect(input).toHaveValue('第一条独立请求\n');
  await input.press('Enter');
  await expect(page.getByLabel('Pel 结果').last()).toHaveAttribute(
    'data-ai-state',
    'ready',
  );
  await expect(input).toHaveValue('');
  await expect(input).toBeFocused();
  await input.fill('第二条独立请求');
  await input.press('Enter');
  await expect(page.getByLabel('Pel 结果')).toHaveCount(2);
  await expect(page.getByLabel('Pel 结果').last()).toContainText('GitHub');
  await expect(page.getByLabel('用户消息')).toHaveText([
    '你：第一条独立请求',
    '你：第二条独立请求',
  ]);
  expect(bodies).toHaveLength(2);
  for (const [index, body] of bodies.entries()) {
    expect(body.messages.map((m) => m.role)).toEqual([
      'system',
      'system',
      'system',
      'user',
    ]);
    expect(body.messages[2]!.content).toMatch(/^当前设置状态/);
    expect(body.messages[2]!.content).not.toContain('第一条独立请求');
    expect(body.messages[3]!.content).toBe(
      index ? '第二条独立请求' : '第一条独立请求',
    );
    expect(JSON.stringify(body)).not.toContain(secret);
  }
  await expect(
    page.getByRole('region', { name: 'Pel 对话' }),
  ).not.toContainText('连接成功');
  await expect(
    page.getByRole('region', { name: 'Pel 对话' }),
  ).not.toContainText(secret);
  await expect(
    page.getByRole('region', { name: 'Pel 设置内容', exact: true }),
  ).toHaveCount(0);
  await expect(
    page
      .getByRole('region', { name: 'Pel', exact: true })
      .locator('#deepseek-key'),
  ).toHaveCount(0);
  await page.screenshot({
    path: `.output/ai-chat/conversation-${test.info().project.name}.png`,
  });
});

test('chat binds confirmations to their own turn and superseding never writes the old plan', async ({
  page,
}) => {
  await actionFixture(page, {
    action: 'create_category',
    scope: 'categories',
    target: '',
    name: '旧计划分类',
  });
  const before = await persistedNavigation(page);
  await ask(page, '创建旧计划分类');
  const first = page.locator('[data-ai-turn]').first();
  await expect(first).toContainText('待确认');
  await page.getByLabel('管理请求').fill('草稿不取消计划');
  await expect(first.getByRole('button', { name: '确认并执行' })).toBeEnabled();
  await page.route('https://api.deepseek.com/**', (route) =>
    route.fulfill({
      json: completion(
        discuss(
          intent({
            action: 'create_category',
            scope: 'categories',
            target: '',
            name: '新计划分类',
          }),
        ),
      ),
    }),
  );
  await page.getByLabel('管理请求').fill('创建新计划分类');
  await page.getByLabel('管理请求').press('Enter');
  await expect(first).toContainText('已取消');
  await expect(first.getByRole('button', { name: '确认并执行' })).toHaveCount(
    0,
  );
  const last = page.locator('[data-ai-turn]').last();
  await expect(last).toContainText('待确认');
  expect(await persistedNavigation(page)).toEqual(before);
  await last
    .getByRole('button', { name: '确认并执行' })
    .evaluate((button: HTMLButtonElement) => {
      button.click();
      button.click();
    });
  await expect(last.getByLabel('Pel 结果')).toHaveAttribute(
    'data-ai-state',
    'saved',
  );
  await expect(first.getByLabel('Pel 结果')).toHaveAttribute(
    'data-ai-state',
    'cancelled',
  );
  const after = await persistedNavigation(page);
  expect(
    after.catalog.categories.filter(
      (c: { name: string }) => c.name === '新计划分类',
    ),
  ).toHaveLength(1);
  expect(
    after.catalog.categories.some(
      (c: { name: string }) => c.name === '旧计划分类',
    ),
  ).toBe(false);
  await expect(last.getByRole('button', { name: '确认并执行' })).toHaveCount(0);
});

test('chat cancellation keeps the next draft, ignores late results and hides rejected secret instructions', async ({
  page,
}) => {
  await fixture(page);
  let request: Route | undefined;
  await page.route('https://api.deepseek.com/**', (route) => {
    request = route;
  });
  await page.goto('/');
  await open(page);
  await save(page);
  await ask(page, '等待取消的请求');
  await expect.poll(() => Boolean(request)).toBe(true);
  await page.getByLabel('管理请求').fill('保留下一条草稿');
  await page.getByLabel('管理请求').press('Enter');
  await expect(page.getByLabel('用户消息')).toHaveCount(1);
  await expect(
    page.getByRole('button', { name: '更多 Pel 选项', exact: true }),
  ).toBeDisabled();
  await page.getByRole('button', { name: '取消请求', exact: true }).click();
  await expect(page.getByLabel('Pel 结果').last()).toContainText('请求已取消');
  await expect(page.getByLabel('管理请求')).toHaveValue('保留下一条草稿');
  await request!.fulfill({ json: completion(discuss(intent())) });
  await ask(page, `不要发送 ${secret}`);
  await expect(page.getByLabel('Pel 结果').last()).toContainText('请勿');
  await expect(page.getByLabel('用户消息').last()).toContainText(
    '敏感请求已隐藏',
  );
  await expect(
    page.getByRole('region', { name: 'Pel 对话' }),
  ).not.toContainText(secret);
  await expect(page.getByLabel('Pel 结果').first()).not.toContainText('GitHub');
  await returnToSearch(page);
  await open(page);
  await expect(page.getByLabel('用户消息')).toHaveCount(2);
  await expect(
    page.getByRole('region', { name: 'Pel 对话' }),
  ).not.toContainText(secret);
  await expect(page.getByLabel('管理请求')).toHaveValue('');
});

test('opening short history details keeps the latest button hidden without overflow', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1150 });
  await fixture(page, true);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('https://api.deepseek.com/**', (route) =>
    route.fulfill({
      json: completion(
        discuss(
          intent({
            action: 'edit_site',
            target: 'GitHub',
            name: '工作台',
          }),
        ),
      ),
    }),
  );
  await page.goto('/');
  await open(page);
  await save(page);
  await showHistory(page);
  await page.getByRole('button', { name: '新建会话', exact: true }).click();
  await ask(page, '改名 GitHub');
  await page.getByRole('button', { name: '取消', exact: true }).click();
  await returnToSearch(page);
  await page.reload();
  await open(page);
  const history = page.getByRole('region', { name: '聊天历史' });
  const area = page.getByRole('region', { name: 'Pel 对话', exact: true });
  const details = history.getByRole('button', { name: '详情', exact: true });
  await expect(details).toBeVisible();
  expect(
    await area.evaluate((node) => node.scrollHeight - node.clientHeight),
  ).toBe(0);
  await details.click();
  await expect(
    history.getByRole('button', { name: '收起', exact: true }),
  ).toBeVisible();
  expect(
    await area.evaluate((node) => node.scrollHeight - node.clientHeight),
  ).toBe(0);
  await expect(page.getByRole('button', { name: '查看最新' })).toHaveCount(0);
});

test('chat follows the bottom, preserves manual reading and only scrolls its own viewport', async ({
  page,
}) => {
  await fixture(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('https://api.deepseek.com/**', (route) =>
    route.fulfill({ json: completion(discuss(intent({ target: '' }))) }),
  );
  await page.goto('/');
  await open(page);
  await save(page);
  const area = page.getByRole('region', { name: 'Pel 对话', exact: true });
  const distance = () =>
    area.evaluate((n) => n.scrollHeight - n.clientHeight - n.scrollTop);
  const pageScroll = await page.evaluate(() => window.scrollY);
  for (let i = 0; i < 5; i++) {
    await ask(page, `独立查询 ${i}`);
    await expect(page.getByLabel('Pel 结果').last()).toHaveAttribute(
      'data-ai-state',
      'ready',
    );
    await expect.poll(distance).toBeLessThanOrEqual(2);
  }
  expect(await area.evaluate((n) => n.scrollHeight > n.clientHeight)).toBe(
    true,
  );
  await area.evaluate((n) => {
    n.scrollTop = 0;
  });
  const latest = page.getByRole('button', { name: '查看最新' });
  await expect(latest).toBeVisible();
  await expect(latest.locator('svg.lucide-arrow-down')).toHaveCount(1);
  const button = (await latest.boundingBox())!;
  const composer = (await page.locator('.ai-composer-surface').boundingBox())!;
  expect(button.width).toBe(32);
  expect(button.height).toBe(32);
  expect(
    Math.abs(button.x + button.width / 2 - composer.x - composer.width / 2),
  ).toBeLessThan(0.5);
  expect(button.y + button.height).toBeLessThan(composer.y);
  expect(
    await latest.evaluate((node) =>
      parseFloat(getComputedStyle(node).borderTopLeftRadius),
    ),
  ).toBeGreaterThanOrEqual(16);
  await ask(page, '阅读上方时的新请求');
  await expect(page.getByLabel('Pel 结果').last()).toHaveAttribute(
    'data-ai-state',
    'ready',
  );
  expect(await area.evaluate((n) => n.scrollTop)).toBe(0);
  await latest.click();
  await expect.poll(distance).toBeLessThanOrEqual(2);
  await expect(latest).toHaveCount(0);
  expect(await page.evaluate(() => window.scrollY)).toBe(pageScroll);
});

for (const theme of ['dark', 'light'])
  test(`chat stays usable in short narrow ${theme} windows with long drafts and results`, async ({
    page,
  }) => {
    await fixture(page);
    await page.setViewportSize({ width: 390, height: 480 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(
      ({ key, theme }) =>
        localStorage.setItem(
          key,
          JSON.stringify({
            schemaVersion: 2,
            themeMode: theme,
            onlineSuggestions: false,
          }),
        ),
      { key: PREFERENCES_KEY, theme },
    );
    await page.route('https://api.deepseek.com/**', (route) =>
      route.fulfill({ json: completion(discuss(intent())) }),
    );
    await page.goto('/');
    await page
      .getByRole('button', { name: '打开资源导航', exact: true })
      .click();
    await open(page);
    await save(page);
    await ask(page, '查询 GitHub');
    await expect(page.getByLabel('Pel 结果').last()).toHaveAttribute(
      'data-ai-state',
      'ready',
    );
    const input = page.getByLabel('管理请求');
    await input.fill(
      Array(18).fill('长输入 https://example.invalid/longpath').join('\n'),
    );
    expect(await input.evaluate((n) => n.scrollHeight > n.clientHeight)).toBe(
      true,
    );
    const box = await input.boundingBox();
    expect(box!.height).toBeLessThanOrEqual(120);
    const send = await page
      .getByRole('button', { name: '发送请求' })
      .boundingBox();
    const shell = await page.getByTestId('primary-island').boundingBox();
    expect(send!.y + send!.height).toBeLessThanOrEqual(
      shell!.y + shell!.height,
    );
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(390);
    expect(
      await page
        .getByRole('region', { name: 'Pel 对话' })
        .evaluate((n) => n.clientHeight),
    ).toBeGreaterThan(40);
    await page.screenshot({
      path: `.output/ai-chat/short-${theme}-${test.info().project.name}.png`,
    });
  });

test('polish keeps focus after card actions and rejects blank or repeated sends', async ({
  page,
}) => {
  await actionFixture(page, {
    action: 'create_category',
    scope: 'categories',
    target: '',
    name: '焦点测试分类',
  });
  const input = page.getByLabel('管理请求');
  await input.fill('   \n ');
  await expect(page.getByRole('button', { name: '发送请求' })).toBeDisabled();
  await input.press('Enter');
  await expect(page.getByLabel('用户消息')).toHaveCount(0);
  await input.fill('新建焦点测试分类');
  await page
    .getByRole('button', { name: '发送请求' })
    .evaluate((b: HTMLButtonElement) => {
      b.click();
      b.click();
    });
  await expect(page.getByLabel('用户消息')).toHaveCount(1);
  await expect(
    page.getByRole('button', { name: '取消', exact: true }),
  ).toBeEnabled();
  await page.getByRole('button', { name: '取消', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(input).toBeFocused();
  await ask(page, '新建焦点测试分类');
  await page.getByRole('button', { name: '确认并执行' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Pel 结果').last()).toHaveAttribute(
    'data-ai-state',
    'saved',
  );
  await expect(input).toBeFocused();
  await expect(page.getByRole('button', { name: '确认并执行' })).toHaveCount(0);
});

test('Pel settings preserves the model card through page and island exits', async ({
  page,
}) => {
  await fixture(page, true, false, true);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript((key) => {
    sessionStorage.setItem('test-only-ai-key', key);
    const fetch = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const url = String(input);
      if (url.startsWith('https://api.deepseek.com/'))
        init?.signal?.addEventListener('abort', () => {
          document.documentElement.setAttribute(
            url.endsWith('/models')
              ? 'data-models-aborted'
              : 'data-test-aborted',
            '',
          );
        });
      return fetch(input, init);
    };
  }, secret);
  let requests = 0;
  await page.route('https://api.deepseek.com/**', () => {
    requests++;
  });
  await page.goto('/');
  let area = await openAiSettings(page);
  const panel = page.locator('[data-settings-page="ai"]');
  const modelCard = panel.locator('[data-ai-provider-transition="model"]');
  const model = modelCard.locator('#ai-model');
  const modelHeight = async () => (await modelCard.boundingBox())!.height;
  const html = page.locator('html');

  const probe = await observeContentMotion(
    page.locator('.settings-content'),
    '.settings-page',
  );
  await area.getByRole('button', { name: '更换 Key', exact: true }).click();
  await area
    .getByLabel('DeepSeek API Key', { exact: true })
    .fill('unsaved-key');
  await area.getByRole('button', { name: '手动输入', exact: true }).click();
  await area.getByLabel('模型 ID', { exact: true }).fill('unsaved-model');
  await area.getByRole('button', { name: '刷新模型列表', exact: true }).click();
  await expect.poll(() => requests).toBe(1);
  const pageExitHeight = await modelHeight();

  await page.getByRole('button', { name: '通用', exact: true }).click();
  expect(await probe.sample(0, 0.5)).toMatchObject({
    owner: 'ai',
    phase: 'exiting',
    duration: 225,
  });
  await expect(model).toBeVisible();
  expect(await modelHeight()).toBeCloseTo(pageExitHeight, 1);
  await probe.finish(0);
  await probe.sample(1, 0.5);
  await probe.finish(1);
  await expect(model).toHaveCount(0);
  await expect(html).toHaveAttribute('data-models-aborted', '');
  await probe.stop();

  for (const [target, button] of [
    ['home', '搜索'],
    ['ai', 'Pel'],
  ] as const) {
    area = await openAiSettings(page);
    await expect(
      area.getByRole('combobox', { name: '使用模型', exact: true }),
    ).toBeEnabled();
    await expect(area.getByLabel('模型 ID', { exact: true })).toBeHidden();
    await expect(
      area.getByLabel('DeepSeek API Key', { exact: true }),
    ).toBeHidden();
    await area.getByRole('button', { name: '更换 Key', exact: true }).click();
    const key = area.getByLabel('DeepSeek API Key', { exact: true });
    await expect(key).toHaveValue('');
    await key.fill('another-unsaved-key');
    await area.getByRole('button', { name: '测试连接', exact: true }).click();
    const requestCount = target === 'home' ? 2 : 3;
    await expect.poll(() => requests).toBe(requestCount);
    const islandExitHeight = await modelHeight();

    const layer = page.locator('.primary-settings');
    await layer.evaluate((layer) => {
      layer.addEventListener('transitionrun', function pauseExit(event) {
        if (
          !(event instanceof TransitionEvent) ||
          event.target !== layer ||
          event.propertyName !== 'opacity'
        )
          return;
        layer.removeEventListener('transitionrun', pauseExit);
        const fade = layer
          .getAnimations()
          .find(
            (effect) =>
              effect instanceof CSSTransition &&
              effect.transitionProperty === 'opacity',
          )!;
        fade.pause();
        fade.currentTime = Number(fade.effect!.getTiming().duration) / 2;
      });
    });
    await page
      .locator('[data-mode-switch]')
      .getByRole('button', {
        name: button,
        exact: true,
      })
      .click();
    await expect(layer).toHaveCSS('opacity', '0.5');
    await expect(layer).toHaveAttribute('inert', '');
    await expect(model).toBeVisible();
    expect(await modelHeight()).toBeCloseTo(islandExitHeight, 1);
    await layer.evaluate((layer) => {
      layer
        .getAnimations()
        .find(
          (effect) =>
            effect instanceof CSSTransition &&
            effect.transitionProperty === 'opacity',
        )!
        .finish();
    });
    const island = page.getByTestId('primary-island');
    await expect(island).toHaveAttribute('data-mode', target);
    await expect(island).toHaveAttribute('data-morphing', 'false');
    await expect(model).toHaveCount(0);
    await expect(html).toHaveAttribute('data-test-aborted', '');
    await html.evaluate((html) => html.removeAttribute('data-test-aborted'));
    expect(requests).toBe(requestCount);
  }
  area = await openAiSettings(page);
  await expect(
    area.getByRole('button', { name: '测试连接', exact: true }),
  ).toBeEnabled();
  await expect(
    area.getByRole('combobox', { name: '使用模型', exact: true }),
  ).toBeEnabled();
});

test('polish restores configuration focus without stealing it and reports cancelled tests', async ({
  page,
}) => {
  await fixture(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  let pending: Route | undefined;
  await page.route('https://api.deepseek.com/**', (route) => {
    pending = route;
  });
  await page.goto('/');
  await open(page);
  await save(page);
  await page.getByLabel('管理请求').fill('保留草稿');
  await openAiSettings(page);
  const testButton = page.getByRole('button', { name: '测试连接' });
  const key = page.getByLabel('DeepSeek API Key', { exact: true });
  await testButton.focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => Boolean(pending)).toBe(true);
  await page.getByRole('button', { name: '取消请求', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(testButton).toBeFocused();
  await expect(
    page.getByRole('region', { name: 'Pel 设置内容', exact: true }),
  ).toContainText('连接测试已取消');
  await pending!.fulfill({ json: completion(discuss(intent())) });
  pending = undefined;
  await testButton.click();
  await expect.poll(() => Boolean(pending)).toBe(true);
  const configArea = page.getByRole('region', {
    name: 'Pel 设置内容',
    exact: true,
  });
  const details = page.getByRole('button', { name: '查看详情' });
  await details.focus();
  await pending!.fulfill({ json: completion(discuss(intent())) });
  await expect(testButton).toBeEnabled();
  await expect(details).toBeFocused();
  await page.setViewportSize({ width: 320, height: 480 });
  await configArea.evaluate((n) => {
    n.scrollTop = n.scrollHeight;
  });
  await openAiFromSettings(page);
  await expect(page.getByLabel('管理请求')).toHaveValue('保留草稿');
  await openAiSettings(page);
  await expect(key).toBeHidden();
  await expect(configArea.getByText('连接成功，结构化响应可用。')).toBeHidden();
  const replace = page.getByRole('button', { name: '更换 Key' });
  await replace.press('Enter');
  await expect(key).toBeFocused();
  await key.scrollIntoViewIfNeeded();
  const field = await key.boundingBox();
  const area = await configArea.boundingBox();
  expect(field!.y).toBeGreaterThanOrEqual(area!.y);
  expect(field!.y + field!.height).toBeLessThanOrEqual(area!.y + area!.height);
  await expect(key).toHaveValue('');
  await expect(key).toHaveAttribute('type', 'password');
  await page.getByRole('button', { name: '取消更换' }).press('Enter');
  await expect(replace).toBeFocused();
  const more = page.getByRole('button', { name: '更多连接选项' });
  await more.press('Enter');
  const remove = page.getByRole('menuitem', { name: '删除 Key' });
  await expect(remove).toBeFocused();
  await page.keyboard.press('Enter');
  const confirm = page.getByRole('dialog', { name: '删除 Key', exact: true });
  await expect(confirm).toContainText('仅删除本机保存的 DeepSeek API Key');
  expect(
    await page.evaluate(() =>
      Boolean(sessionStorage.getItem('test-only-ai-key')),
    ),
  ).toBe(true);
  await confirm.getByRole('button', { name: '取消', exact: true }).click();
  await expect(more).toBeFocused();
  expect(
    await page.evaluate(() =>
      Boolean(sessionStorage.getItem('test-only-ai-key')),
    ),
  ).toBe(true);
  await deleteAiKey(page);
  await expect(configArea).toContainText('尚未保存 Key');
  await expect(key).toBeFocused();
  await expect(key).toBeInViewport();
});

for (const theme of ['dark', 'light'])
  test(`polish fits pending actions in a 320px ${theme} viewport`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 480 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(
      ({ key, theme }) =>
        localStorage.setItem(
          key,
          JSON.stringify({
            schemaVersion: 2,
            themeMode: theme,
            onlineSuggestions: false,
          }),
        ),
      { key: PREFERENCES_KEY, theme },
    );
    await fixture(page);
    await page.route('https://api.deepseek.com/**', (route) =>
      route.fulfill({
        json: completion(
          discuss(
            intent({
              action: 'create_category',
              scope: 'categories',
              target: '',
              name: '窄窗测试',
            }),
          ),
        ),
      }),
    );
    await page.goto('/');
    await page
      .getByRole('button', { name: '打开资源导航', exact: true })
      .click();
    await open(page);
    await save(page);
    await ask(page, '新建窄窗测试');
    await expect(
      page.getByRole('button', { name: '确认并执行' }),
    ).toBeEnabled();
    await page.getByLabel('管理请求').fill('下一条草稿');
    const send = page.getByRole('button', { name: '发送请求' });
    await send.focus();
    expect(await send.evaluate((n) => getComputedStyle(n).boxShadow)).not.toBe(
      'none',
    );
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(320);
    expect(
      await page
        .locator('form:has(#ai-request)')
        .evaluate((n) => n.scrollWidth <= n.clientWidth),
    ).toBe(true);
    await page.screenshot({
      path: `.output/ai-polish/${theme}-${test.info().project.name}.png`,
    });
  });

test('history restores readonly after close and refresh; sessions can be deleted without changing data', async ({
  page,
}) => {
  await fixture(page, true);
  await page.route('https://api.deepseek.com/**', (r) =>
    r.fulfill({ json: completion(discuss(intent())) }),
  );
  await page.goto('/');
  await open(page);
  await save(page);
  await newSession(page);
  await expect(page.getByLabel('管理请求')).toBeVisible();
  await ask(page, '历史查询 GitHub');
  await expect(page.getByLabel('Pel 结果').last()).toHaveAttribute(
    'data-ai-state',
    'ready',
  );
  await returnToSearch(page);
  await page.reload();
  await open(page);
  await expect(page.getByRole('region', { name: '聊天历史' })).toContainText(
    '历史查询 GitHub',
  );
  await expect(page.getByLabel('管理请求')).toBeVisible();
  await page.reload();
  await open(page);
  await expect(page.getByRole('region', { name: '聊天历史' })).toContainText(
    'GitHub',
  );
  await expect(page.getByRole('button', { name: '确认并执行' })).toHaveCount(0);
  // Seed an interrupted state in isolated history; this does not simulate an OS crash.
  await page.evaluate(() => {
    const d = JSON.parse(localStorage.getItem('test-only-history')!);
    d.sessions[0].entries[0].state = 'running';
    localStorage.setItem('test-only-history', JSON.stringify(d));
  });
  await page.reload();
  await open(page);
  await expect(page.getByRole('region', { name: '聊天历史' })).toContainText(
    '结果未确认',
  );
  await expect(page.getByRole('button', { name: '确认并执行' })).toHaveCount(0);
  await showHistory(page);
  await page
    .getByRole('button', { name: /^会话选项：/ })
    .first()
    .click();
  await page.getByRole('menuitem', { name: '删除会话', exact: true }).click();
  await page.getByRole('button', { name: '取消', exact: true }).click();
  await expect(page.getByRole('button', { name: /^会话选项：/ })).toHaveCount(
    1,
  );
  const settings = await openAiSettings(page);
  await expect(settings).toContainText('历史会话：1 条');
  await clearAllSessions(page);
  await expect(settings).toContainText('历史会话：0 条');
  expect(
    await page.evaluate(() => sessionStorage.getItem('test-only-ai-key')),
  ).toBe(secret);
});

test('Pel history retention saves a 51st image conversation and a subsequent text conversation', async ({
  page,
}) => {
  await fixture(page, AI_HISTORY_KEY);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const sessions: HistoryData['sessions'] = Array.from(
    { length: 50 },
    (_, i) => ({
      id: 'history-' + i,
      owner: 'fixture',
      revision: 1,
      title: '已存会话 ' + i,
      createdAt: i + 1,
      updatedAt: i + 1,
      archived: true,
      entries: [],
    }),
  );
  await page.addInitScript(
    ({ key, sessions, secret }) => {
      localStorage.setItem(
        key,
        JSON.stringify({ version: 1, epoch: 'fixture', sessions, deleted: [] }),
      );
      sessionStorage.setItem('test-only-ai-key', secret);
    },
    { key: AI_HISTORY_KEY, sessions, secret },
  );
  const prompts: unknown[] = [];
  await page.route('https://api.deepseek.com/**', (route) => {
    prompts.push(route.request().postDataJSON().messages.at(-1).content);
    return route.fulfill({
      json: completion({ message: '新会话已回复。', draft: null }),
    });
  });
  const read = () =>
    page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key)!) as HistoryData,
      AI_HISTORY_KEY,
    );
  await page.goto('/');
  const assistant = await open(page);
  await newSession(page);
  const message = '只看图片配色，保留原来的设置';
  const png = await page.evaluate(
    () =>
      document.createElement('canvas').toDataURL('image/png').split(',')[1]!,
  );
  const input = assistant.getByLabel('管理请求', { exact: true });
  await input.fill(message);
  await input.evaluate((node, data) => {
    const files = new DataTransfer();
    files.items.add(
      new File(
        [Uint8Array.from(atob(data), (char) => char.charCodeAt(0))],
        'color.png',
        { type: 'image/png' },
      ),
    );
    const event = new ClipboardEvent('paste', {
      bubbles: true,
      cancelable: true,
    });
    Object.defineProperty(event, 'clipboardData', { value: files });
    node.dispatchEvent(event);
  }, png);
  await expect(assistant.locator('[data-ai-image-preview]')).toBeVisible();
  await expect(input).toHaveValue(message);
  await assistant
    .getByRole('button', { name: '发送请求', exact: true })
    .click();
  await expect(assistant.getByLabel('Pel 结果').last()).toContainText(
    '新会话已回复。',
  );
  await expect
    .poll(async () => (await read()).sessions[0]?.entries[0])
    .toMatchObject({
      text: message,
      hasImage: true,
      state: 'ready',
    });
  expect(prompts[0]).toEqual([
    { type: 'text', text: message },
    {
      type: 'image_url',
      image_url: { url: expect.stringMatching(/^data:image\//u) },
    },
  ]);
  let stored = await read();
  expect(stored.sessions.slice(1).map(({ id }) => id)).toEqual(
    sessions
      .slice(1)
      .reverse()
      .map(({ id }) => id),
  );
  const imageSessionId = stored.sessions[0]!.id;
  expect(JSON.stringify(stored)).not.toContain('data:image/');
  await newSession(page);
  await ask(page, '纯文字新会话');
  await expect(assistant.getByLabel('Pel 结果').last()).toContainText(
    '新会话已回复。',
  );
  await expect
    .poll(async () => (await read()).sessions[0]?.entries[0])
    .toMatchObject({
      text: '纯文字新会话',
      state: 'ready',
    });
  stored = await read();
  expect(stored.sessions.map(({ id }) => id).slice(1)).toEqual([
    imageSessionId,
    ...sessions
      .slice(2)
      .reverse()
      .map(({ id }) => id),
  ]);
  expect(prompts[1]).toBe('纯文字新会话');
  await expect(assistant.getByRole('alert')).toHaveCount(0);
});

for (const [language, link, clear, cancel, confirm, alert] of [
  ['zh-CN', '前往设置清理', '清空全部会话', '取消', '确认清空', /无法读取历史/],
  [
    'en',
    'Open settings to clear history',
    'Clear all conversations',
    'Cancel',
    'Clear all',
    /unavailable|couldn.t/i,
  ],
] as const) {
  test(`Pel damaged history preserves the record and opens the cleanup setting (${language})`, async ({
    page,
  }) => {
    await fixture(page, AI_HISTORY_KEY);
    const broken = JSON.stringify({
      version: 1,
      epoch: 'broken',
      sessions: [null],
      deleted: [],
    });
    await page.addInitScript(
      ({ key, broken, language, preferenceKey, secret }) => {
        localStorage.setItem(key, broken);
        const prefs = JSON.parse(localStorage.getItem(preferenceKey) ?? '{}');
        localStorage.setItem(
          preferenceKey,
          JSON.stringify({ ...prefs, language, onboardingCompleted: true }),
        );
        sessionStorage.setItem('test-only-ai-key', secret);
      },
      {
        key: AI_HISTORY_KEY,
        broken,
        language,
        preferenceKey: PREFERENCES_KEY,
        secret,
      },
    );
    const raw = () =>
      page.evaluate((key) => localStorage.getItem(key), AI_HISTORY_KEY);
    await page.goto('/');
    const assistant = await open(page);
    const banner = assistant.getByRole('alert').filter({ hasText: alert });
    await expect(banner).toBeVisible();
    expect(await raw()).toBe(broken);
    await banner.getByRole('button', { name: link, exact: true }).click();
    const clearButton = page.getByRole('button', { name: clear, exact: true });
    await expect(clearButton).toBeFocused();
    await expect(clearButton).toBeInViewport();
    const dialog = page.getByRole('dialog', { name: clear, exact: true });
    await expect(dialog).toBeHidden();
    expect(await raw()).toBe(broken);
    await clearButton.click();
    await dialog.getByRole('button', { name: cancel, exact: true }).click();
    expect(await raw()).toBe(broken);
    await clearButton.click();
    await dialog.getByRole('button', { name: confirm, exact: true }).click();
    await expect
      .poll(async () => JSON.parse((await raw())!))
      .toMatchObject({
        version: 1,
        sessions: [],
        deleted: [],
      });
    expect(JSON.parse((await raw())!).epoch).not.toBe('broken');
  });
}

test('history failure blocks inference and retry never repeats business or model calls', async ({
  page,
}) => {
  await fixture(page, true);
  let requests = 0;
  await page.route('https://api.deepseek.com/**', (r) => {
    requests++;
    return r.fulfill({
      json: completion(
        discuss(
          intent({
            action: 'create_category',
            scope: 'categories',
            target: '',
            name: '历史分类',
          }),
        ),
      ),
    });
  });
  await page.goto('/');
  await open(page);
  await save(page);
  await newSession(page);
  await page.evaluate(() => Reflect.set(window, 'historyFail', true));
  await ask(page, '新建历史分类');
  await expect(page.getByRole('alert').first()).toContainText('历史');
  await expect(
    page.getByRole('button', { name: '新建会话', exact: true }),
  ).toBeDisabled();
  expect(requests).toBe(0);
  await page.evaluate(() => Reflect.set(window, 'historyFail', false));
  await page.getByRole('button', { name: '重试保存历史' }).click();
  await expect(page.getByRole('button', { name: '重试保存历史' })).toHaveCount(
    0,
  );
  await ask(page, '新建历史分类');
  await expect(page.getByRole('button', { name: '确认并执行' })).toBeEnabled();
  await page.getByRole('button', { name: '取消', exact: true }).click();
  await returnToSearch(page);
  await page.reload();
  await open(page);
  await expect(page.getByRole('region', { name: '聊天历史' })).toContainText(
    '已取消',
  );
  expect(requests).toBe(1);
});

test('history keeps business success separate from history failure and restores operations without executable controls', async ({
  page,
}) => {
  await fixture(page, true);
  let calls = 0;
  await page.route('https://api.deepseek.com/**', (route) => {
    calls++;
    return route.fulfill({
      json: completion(
        discuss(
          intent({
            action: 'create_category',
            scope: 'categories',
            target: '',
            name: '追溯分类',
          }),
        ),
      ),
    });
  });
  await page.goto('/');
  await open(page);
  await save(page);
  await newSession(page);
  await ask(page, '新建追溯分类');
  await expect(page.getByRole('button', { name: '确认并执行' })).toBeEnabled();
  await page.evaluate((prefKey) => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      original.call(this, k, v);
      if (k === prefKey) Reflect.set(window, 'historyFail', true);
    };
  }, PREFERENCES_KEY);
  await page.getByRole('button', { name: '确认并执行' }).click();
  await expect(page.getByLabel('Pel 结果').last()).toHaveAttribute(
    'data-ai-state',
    'saved',
  );
  await expect(page.getByRole('alert').first()).toContainText('历史未保存');
  const before = await page.evaluate(
    (key) => localStorage.getItem(key),
    PREFERENCES_KEY,
  );
  await page.evaluate(() => Reflect.set(window, 'historyFail', false));
  await page.getByRole('button', { name: '重试保存历史' }).click();
  await expect(page.getByRole('button', { name: '重试保存历史' })).toHaveCount(
    0,
  );
  expect(
    await page.evaluate((key) => localStorage.getItem(key), PREFERENCES_KEY),
  ).toBe(before);
  expect(calls).toBe(1);
  await returnToSearch(page);
  await page.reload();
  await open(page);
  await expect(page.getByRole('region', { name: '聊天历史' })).toContainText(
    '已新建分类「追溯分类」',
  );
  await expect(page.getByRole('button', { name: '确认并执行' })).toHaveCount(0);
  await newSession(page);
  await ask(page, '再次新建追溯分类');
  await expect(page.getByLabel('Pel 结果').last()).toContainText(
    '已有同名分类，请换一个名称。',
  );
  await showHistory(page);
  await expect(page.getByRole('button', { name: /^会话选项：/ })).toHaveCount(
    2,
  );
  await page.setViewportSize({ width: 320, height: 480 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  await page.screenshot({
    path: `.output/ai-history/list-${test.info().project.name}.png`,
  });
});

test('context UI references only the live session, confirms edits and never revives archived authority', async ({
  page,
}) => {
  await fixture(page, true);
  await page.addInitScript(
    ({ key, navigation }) => {
      if (!localStorage.getItem(key))
        localStorage.setItem(
          key,
          JSON.stringify({
            schemaVersion: 2,
            navigation,
            onlineSuggestions: false,
          }),
        );
    },
    { key: PREFERENCES_KEY, navigation },
  );
  const payloads: { messages: { role: string; content: string }[] }[] = [];
  await page.route('https://api.deepseek.com/**', (route) => {
    const body = route.request().postDataJSON();
    payloads.push(body);
    const text = body.messages.at(-1).content;
    const reply =
      text === '把它改名为工作台'
        ? discuss(
            intent({ action: 'edit_site', target: 'GitHub', name: '工作台' }),
          )
        : text === '找到刚才那个网站'
          ? discuss(intent({ target: '工作台' }))
          : text === '把它删除'
            ? {
                message: '请明确要删除的网站名称。',
                draft: {
                  status: 'needs_info',
                  missing: ['缺少目标网站'],
                  unhandled: [],
                  steps: [
                    {
                      key: 's1',
                      dependsOn: [],
                      intent: intent({ action: 'delete_site', target: '' }),
                    },
                  ],
                },
                query: null,
              }
            : discuss(intent());
    return route.fulfill({ json: completion(reply) });
  });
  await page.goto('/');
  await open(page);
  await save(page);
  await newSession(page);
  await ask(page, '找到GitHub网站');
  await expect(page.getByLabel('Pel 结果').last()).toHaveAttribute(
    'data-ai-state',
    'ready',
  );
  await ask(page, '把它改名为工作台');
  await expect(page.getByLabel('Pel 结果').last()).toContainText(
    'GitHub → 工作台',
  );
  expect(payloads[0]!.messages).toHaveLength(4);
  expect(payloads[1]!.messages).toHaveLength(4);
  await page.getByRole('button', { name: '确认并执行', exact: true }).click();
  await expect(page.getByLabel('Pel 结果').last()).toHaveAttribute(
    'data-ai-state',
    'saved',
  );
  await ask(page, '找到刚才那个网站');
  await expect(page.getByLabel('Pel 结果').last()).toContainText('工作台');
  await returnToSearch(page);
  await page.reload();
  await open(page);
  await expect(page.getByRole('region', { name: '聊天历史' })).toContainText(
    '工作台',
  );
  await expect(page.getByRole('button', { name: '确认并执行' })).toHaveCount(0);
  await newSession(page);
  await ask(page, '把它删除');
  await expect(page.getByLabel('Pel 结果').last()).toContainText('待补充');
  await expect(page.getByRole('button', { name: '确认并执行' })).toHaveCount(0);
  expect(payloads.at(-1)!.messages[1]!.content).not.toContain('工作台');
  expect((await persistedNavigation(page)).catalog.sites[0].name).toBe(
    '工作台',
  );
  await page.reload();
  await open(page);
  await expect(page.getByRole('region', { name: '聊天历史' })).toBeVisible();
  expect(payloads).toHaveLength(4);
});

test('context UI supplements a duplicate target without replacing the original operation; cancel clears clarification', async ({
  page,
}) => {
  await fixture(page);
  const duplicate = structuredClone(navigation);
  duplicate.catalog!.categories.push({ id: 'life', name: '日常', order: 2 });
  duplicate.catalog!.sites.push({
    ...duplicate.catalog!.sites[0]!,
    id: 'gh2',
    name: 'GitHub',
    url: 'https://github.com/other',
    category: 'life',
    order: 1,
  });
  await page.addInitScript(
    ({ key, nav }) =>
      localStorage.setItem(
        key,
        JSON.stringify({
          schemaVersion: 2,
          navigation: nav,
          onlineSuggestions: false,
        }),
      ),
    { key: PREFERENCES_KEY, nav: duplicate },
  );
  const payloads: { messages: { role: string; content: string }[] }[] = [];
  await page.route('https://api.deepseek.com/**', (route) => {
    const body = route.request().postDataJSON();
    payloads.push(body);
    return route.fulfill({
      json: completion(
        discuss(
          intent({
            action: 'edit_site',
            target:
              body.messages.at(-1).content === '将Missing改名为工作台'
                ? 'Missing'
                : 'GitHub',
            name: '工作台',
            ...(body.messages.at(-1).content === '日常分类里的'
              ? { category: '日常' }
              : {}),
          }),
        ),
      ),
    });
  });
  await page.goto('/');
  await open(page);
  await save(page);
  await ask(page, '将GitHub改名为工作台');
  await expect(page.getByLabel('Pel 结果').last()).toContainText('重名');
  await expect(page.getByRole('button', { name: '确认并执行' })).toHaveCount(0);
  await ask(page, '日常分类里的');
  await expect(page.getByLabel('Pel 结果').last()).toContainText(
    '来源分类：日常',
  );
  expect(payloads[1]!.messages[1]!.content).toContain('"action":"edit_site"');
  expect(payloads[1]!.messages[1]!.content).not.toContain(
    'https://github.com/other',
  );
  await page.getByRole('button', { name: '确认并执行', exact: true }).click();
  await expect(page.getByLabel('Pel 结果').last()).toHaveAttribute(
    'data-ai-state',
    'saved',
  );
  const after = await persistedNavigation(page);
  expect(
    after.catalog.sites.find((s: { id: string }) => s.id === 'gh').name,
  ).toBe('GitHub');
  expect(
    after.catalog.sites.find((s: { id: string }) => s.id === 'gh2').name,
  ).toBe('工作台');
  await ask(page, '将GitHub改名为工作台');
  // The remaining explicit GitHub is unambiguous and still needs confirmation.
  await expect(
    page.getByRole('button', { name: '确认并执行', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: '取消', exact: true }).click();
  await ask(page, '将Missing改名为工作台');
  await expect(page.getByLabel('Pel 结果').last()).toContainText('不存在');
  await expect(
    page.getByRole('button', { name: '确认并执行', exact: true }),
  ).toHaveCount(0);
  expect(await persistedNavigation(page)).toEqual(after);
});

const multiRequest = '新建一个 AI 工具分类，然后把 DeepSeek 和 ChatGPT 移进去';
const multiResult = (): AiMultiIntent => ({
  kind: 'multi_preview',
  complete: true,
  unhandled: [],
  steps: [
    {
      key: 's1',
      source: '新建一个 AI 工具分类',
      dependsOn: [],
      intent: intent({
        action: 'create_category',
        scope: 'categories',
        target: '',
        name: 'AI 工具',
      }),
    },
    {
      key: 's2',
      source: '把 DeepSeek 和 ChatGPT 移进去',
      dependsOn: ['s1'],
      intent: intent({
        action: 'move_site',
        target: 'DeepSeek',
        category: '@step:s1',
      }),
    },
    {
      key: 's3',
      source: '把 DeepSeek 和 ChatGPT 移进去',
      dependsOn: ['s1'],
      intent: intent({
        action: 'move_site',
        target: 'ChatGPT',
        category: '@step:s1',
      }),
    },
  ],
});
async function multiUi(
  page: Page,
  history = false,
  theme: 'dark' | 'light' = 'dark',
) {
  await fixture(page, history);
  const nav = structuredClone(navigation);
  nav.catalog!.sites.push(
    ...['DeepSeek', 'ChatGPT'].map((name, index) => ({
      ...nav.catalog!.sites[0]!,
      id: `multi-${index}`,
      name,
      url: `https://example.com/${index}`,
      order: index + 1,
    })),
  );
  await page.addInitScript(
    ({ key, nav, theme }) => {
      if (!localStorage.getItem(key))
        localStorage.setItem(
          key,
          JSON.stringify({
            schemaVersion: 2,
            themeMode: theme,
            navigation: nav,
            onlineSuggestions: false,
          }),
        );
    },
    { key: PREFERENCES_KEY, nav, theme },
  );
}
function multiCompletion(value: AiMultiIntent) {
  return completion({
    message: '已生成多步骤草案。',
    query: null,
    draft: {
      status: value.complete ? 'complete' : 'incomplete',
      missing: [],
      unhandled: value.unhandled ?? [],
      steps: value.steps.map((s) => ({
        key: s.key,
        dependsOn: s.dependsOn,
        intent: s.intent,
      })),
    },
  });
}
test('multi UI requires explicit confirmation, preserves single-step context and archives only readonly summaries', async ({
  page,
}) => {
  await multiUi(page, true);
  const bodies: {
    messages: { content: string }[];
    tools: { function: { name: string } }[];
  }[] = [];
  await page.route('https://api.deepseek.com/**', (route) => {
    const body = route.request().postDataJSON();
    bodies.push(body);
    const text = body.messages.at(-1).content as string;
    const isMulti = text.includes('AI 工具');
    return route.fulfill({
      json: isMulti
        ? multiCompletion(multiResult())
        : completion(
            discuss(
              intent(
                text.includes('改名')
                  ? { action: 'edit_site', target: 'GitHub', name: '工作台' }
                  : {},
              ),
            ),
          ),
    });
  });
  await page.goto('/');
  await open(page);
  await save(page);
  await newSession(page);
  await ask(page, '找到GitHub网站');
  await expect(page.getByLabel('Pel 结果').last()).toHaveAttribute(
    'data-ai-state',
    'ready',
  );
  const before = await persistedNavigation(page);
  await ask(page, multiRequest);
  const card = page.getByLabel('Pel 结果').last();
  await expect(card).toContainText('待确认操作 · 3 项');
  await expect(card).not.toContainText('草案 v1');
  await expect(card).not.toContainText('临时对象');
  await expect(card).not.toContainText('依赖：无');
  await expect(
    card.getByRole('list', { name: '多步骤计划' }).locator(':scope > li'),
  ).toHaveCount(3);
  await expect(card).toContainText('依赖：步骤 1');
  await expect(card).not.toContainText('@step:s1');
  await expect(
    page.getByRole('button', { name: '确认并执行', exact: true }),
  ).toBeEnabled();
  expect(await persistedNavigation(page)).toEqual(before);
  expect(
    await page.evaluate(() => Reflect.get(window, 'aiBookmarkWrites') || 0),
  ).toBe(0);
  await ask(page, '把它改名为工作台');
  await expect(page.getByLabel('Pel 结果').last()).toContainText(
    '目标网站：GitHub',
  );
  await page.getByRole('button', { name: '取消', exact: true }).click();
  await returnToSearch(page);
  await page.reload();
  await open(page);
  const history = page.getByRole('region', { name: '聊天历史' });
  await expect(history).toContainText('已取消 · 未修改数据');
  await expect(history).not.toContainText('最终计划 v');
  await history
    .getByRole('button', { name: '详情', exact: true })
    .first()
    .click();
  await expect(history).toContainText('移动网站');
  await expect(
    page.getByRole('button', { name: '确认并执行', exact: true }),
  ).toHaveCount(0);
  const stored = await page.evaluate(() =>
    localStorage.getItem('test-only-history')!,
  );
  expect(stored).not.toMatch(/baseNavigation|createdId|targetId|dependsOn/);
  expect(await persistedNavigation(page)).toEqual(before);
  expect(bodies[1]!.messages).toHaveLength(4);
  await page.reload();
  await open(page);
  const reloadedHistory = page.getByRole('region', { name: '聊天历史' });
  await expect(reloadedHistory).toContainText('已取消 · 未修改数据');
  await reloadedHistory
    .getByRole('button', { name: '详情', exact: true })
    .first()
    .click();
  await expect(reloadedHistory).toContainText('移动网站');
});
test('multi UI rejects incomplete and mixed unsupported responses without displaying partial steps or writing data', async ({
  page,
}) => {
  await multiUi(page);
  let response: AiMultiIntent = {
    ...multiResult(),
    complete: false as never,
    unhandled: ['无法识别其余目标'],
  };
  await page.route('https://api.deepseek.com/**', (r) =>
    r.fulfill({ json: multiCompletion(response) }),
  );
  await page.goto('/');
  await open(page);
  await save(page);
  const before = await persistedNavigation(page);
  await ask(page, multiRequest);
  await expect(page.getByLabel('Pel 结果').last()).toContainText('尚未完整');
  await expect(
    page.getByRole('button', { name: '确认并执行', exact: true }),
  ).toHaveCount(0);
  response = {
    ...multiResult(),
    steps: [
      ...multiResult().steps,
      {
        key: 's4',
        source: '然后删除空分类',
        dependsOn: [],
        intent: intent({ action: 'delete_category', scope: 'categories' }),
      },
    ],
  };
  await ask(page, multiRequest + '，然后删除空分类');
  await expect(page.getByLabel('Pel 结果').last()).toContainText('待核对');
  await expect(page.getByRole('button', { name: '确认并执行' })).toHaveCount(0);
  expect(await persistedNavigation(page)).toEqual(before);
});
for (const theme of ['dark', 'light'] as const)
  test(`multi UI fits a short narrow ${theme} reduced-motion island`, async ({
    page,
  }) => {
    await multiUi(page, false, theme);
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 390, height: 480 });
    await page.route('https://api.deepseek.com/**', (r) =>
      r.fulfill({ json: multiCompletion(multiResult()) }),
    );
    await page.goto('/');
    await page
      .getByRole('button', { name: '打开资源导航', exact: true })
      .click();
    await open(page);
    await save(page);
    const input = page.locator('#ai-request');
    await ask(page, multiRequest);
    await expect(page.getByLabel('Pel 结果').last()).toContainText(
      '待确认操作',
    );
    await expect(input).toBeInViewport();
    await expect(page.locator('[data-ai-assistant]')).toHaveCSS(
      'color',
      theme === 'dark' ? 'oklch(0.985 0 0)' : 'oklch(0.145 0 0)',
    );
    expect(
      await page
        .locator('[data-ai-assistant]')
        .evaluate((n) => n.scrollWidth <= n.clientWidth),
    ).toBe(true);
    const confirm = page.getByRole('button', {
      name: '确认并执行',
      exact: true,
    });
    await confirm.scrollIntoViewIfNeeded();
    await expect(confirm).toBeInViewport();
    await expect(confirm).toBeEnabled();
    await page.screenshot({
      path: `.output/ai-multi/${theme}-${test.info().project.name}.png`,
    });
  });

for (const theme of ['dark', 'light'])
  test(`Plan discussion stays read-only in a short narrow ${theme} island with IME and manual scrolling`, async ({
    page,
  }) => {
    await fixture(page, true);
    await page.addInitScript(
      ({ key, theme }) =>
        localStorage.setItem(
          key,
          JSON.stringify({
            schemaVersion: 2,
            themeMode: theme,
            onlineSuggestions: false,
          }),
        ),
      { key: PREFERENCES_KEY, theme },
    );
    await page.setViewportSize({ width: 390, height: 480 });
    await page.emulateMedia({
      reducedMotion: 'reduce',
      colorScheme: theme as 'dark' | 'light',
    });
    let requests = 0;
    await page.route('https://api.deepseek.com/**', (route) => {
      requests++;
      const body = route.request().postDataJSON();
      expect(body.tools[0].function.name).toBe('discuss_navigation');
      expect(body.thinking.type).toBe('enabled');
      return route.fulfill({
        json: {
          choices: [
            {
              finish_reason: 'tool_calls',
              message: {
                tool_calls: [
                  {
                    type: 'function',
                    function: {
                      name: 'discuss_navigation',
                      arguments: JSON.stringify({
                        message:
                          '可以继续讨论。' +
                          '长路径 https://example.com/very-long-path '.repeat(
                            12,
                          ),
                        draft: null,
                        query: null,
                      }),
                    },
                  },
                ],
              },
            },
          ],
        },
      });
    });
    await page.goto('/');
    const bytes = await page.evaluate(
      (key) => localStorage.getItem(key),
      PREFERENCES_KEY,
    );
    await page
      .getByRole('button', { name: '打开资源导航', exact: true })
      .click();
    await open(page);
    await save(page);
    await newSession(page);
    await expect(page.locator('[data-ai-assistant]')).toHaveAttribute(
      'data-history-readonly',
      'false',
    );
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    const input = page.getByLabel('管理请求', { exact: true });
    await expect(input).toBeFocused();
    await input.fill('讨论整理方案');
    await input.dispatchEvent('compositionstart');
    await input.press('Enter');
    expect(requests).toBe(0);
    await input.dispatchEvent('compositionend');
    await input.press('Shift+Enter');
    expect(await input.inputValue()).toContain('\n');
    await input.press('Enter');
    await expect(page.getByLabel('Pel 结果').last()).toContainText(
      '可以继续讨论',
    );
    await expect(input).toBeFocused();
    const area = page.getByRole('region', { name: 'Pel 对话', exact: true });
    await expect
      .poll(() =>
        area.evaluate((n) => n.scrollHeight - n.clientHeight - n.scrollTop),
      )
      .toBeLessThanOrEqual(2);
    await area.evaluate((n) => {
      n.scrollTop = 0;
    });
    await expect(page.getByRole('button', { name: '查看最新' })).toBeVisible();
    await ask(page, '继续讨论，不执行');
    await expect(page.getByLabel('Pel 结果')).toHaveCount(2);
    await expect(page.getByLabel('Pel 结果').last()).toContainText(
      '可以继续讨论',
    );
    expect(await area.evaluate((n) => n.scrollTop)).toBe(0);
    await expect(
      page.getByRole('button', { name: '确认并执行', exact: true }),
    ).toHaveCount(0);
    const shell = await page.getByTestId('primary-island').boundingBox();
    for (const control of [
      input,
      page.getByRole('button', { name: '更多 Pel 选项' }),
      page.getByRole('button', { name: '发送请求', exact: true }),
    ]) {
      const box = await control.boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(shell!.x);
      expect(box!.x + box!.width).toBeLessThanOrEqual(
        shell!.x + shell!.width + 1,
      );
      expect(box!.y + box!.height).toBeLessThanOrEqual(
        shell!.y + shell!.height + 1,
      );
    }
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(390);
    expect(
      await page.evaluate((key) => localStorage.getItem(key), PREFERENCES_KEY),
    ).toBe(bytes);
    await page.screenshot({
      path: `.output/plan-mode/narrow-${theme}-${test.info().project.name}.png`,
    });
  });

for (const theme of ['dark', 'light'])
  test(`Plan final confirmation fits a short narrow ${theme} island and remains explicit`, async ({
    page,
  }) => {
    await fixture(page, true);
    await page.addInitScript(
      ({ key, theme }) =>
        localStorage.setItem(
          key,
          JSON.stringify({
            schemaVersion: 2,
            themeMode: theme,
            onlineSuggestions: false,
          }),
        ),
      { key: PREFERENCES_KEY, theme },
    );
    await page.setViewportSize({ width: 390, height: 480 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    let draft: object | null = {
      status: 'complete',
      missing: [],
      unhandled: [],
      steps: [
        {
          key: 's1',
          dependsOn: [],
          intent: intent({
            action: 'create_category',
            scope: 'categories',
            target: '',
            name: 'Plan 确认测试',
          }),
        },
      ],
    };
    await page.route('https://api.deepseek.com/**', (route) => {
      expect(route.request().postDataJSON().tools[0].function.name).toBe(
        'discuss_navigation',
      );
      const json = completion({
        message: '请核对最终计划。',
        query: null,
        draft,
      });
      json.choices[0]!.message.tool_calls[0]!.function.name =
        'discuss_navigation';
      return route.fulfill({ json });
    });
    await page.goto('/');
    await page
      .getByRole('button', { name: '打开资源导航', exact: true })
      .click();
    await open(page);
    await save(page);
    await newSession(page);
    const before = await page.evaluate(
      (key) => localStorage.getItem(key),
      PREFERENCES_KEY,
    );
    await ask(page, '新建一个 Plan 确认测试分类。');
    const confirm = page.getByRole('button', {
      name: '确认并执行',
      exact: true,
    });
    await expect(confirm).toBeEnabled();
    expect(
      await page.evaluate((key) => localStorage.getItem(key), PREFERENCES_KEY),
    ).toBe(before);
    draft = null;
    await ask(page, '执行吧，确认。');
    await expect(page.getByLabel('Pel 结果')).toHaveCount(2);
    await expect(page.getByLabel('Pel 结果').last()).toHaveAttribute(
      'data-ai-state',
      'ready',
    );
    await expect(page.getByLabel('Pel 结果').last()).toContainText(
      '请核对最终计划。',
    );
    await expect(confirm).toBeEnabled();
    expect(
      await page.evaluate((key) => localStorage.getItem(key), PREFERENCES_KEY),
    ).toBe(before);
    await page.getByLabel('管理请求', { exact: true }).focus();
    // The optional latest-message control participates in the real Tab order.
    for (let step = 0; step < 6; step++) {
      await page.keyboard.press('Shift+Tab');
      if (await confirm.evaluate((n) => n === document.activeElement)) break;
    }
    await expect(confirm).toBeFocused();
    expect(
      await confirm.evaluate((n) => getComputedStyle(n).boxShadow),
    ).not.toBe('none');
    const box = await confirm.boundingBox(),
      shell = await page.getByTestId('primary-island').boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(shell!.x);
    expect(box!.x + box!.width).toBeLessThanOrEqual(shell!.x + shell!.width);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(390);
    await page.screenshot({
      path: `.output/plan-execution/narrow-${theme}-${test.info().project.name}.png`,
    });
    await confirm.press('Enter');
    await expect(page.getByLabel('Pel 结果').first()).toHaveAttribute(
      'data-ai-state',
      'saved',
    );
    await expect(confirm).toHaveCount(0);
    const saved = await page.evaluate(
      (key) =>
        JSON.parse(localStorage.getItem(key)!).navigation.catalog.categories,
      PREFERENCES_KEY,
    );
    expect(
      saved.filter((c: { name: string }) => c.name === 'Plan 确认测试'),
    ).toHaveLength(1);
    await returnToSearch(page);
    await page.reload();
    await page
      .getByRole('button', { name: '打开资源导航', exact: true })
      .click();
    await open(page);
    await expect(
      page.getByRole('region', { name: '聊天历史', exact: true }),
    ).toContainText('已新建分类「Plan 确认测试」');
    await expect(confirm).toHaveCount(0);
  });

test('chat polish menu preserves draft, focus and zero writes', async ({
  page,
}) => {
  await fixture(page, true);
  await page.goto('/');
  await open(page);
  await save(page);
  await newSession(page);
  const before = await page.evaluate(
    (key) => localStorage.getItem(key),
    PREFERENCES_KEY,
  );
  let requests = 0;
  await page.route('https://api.deepseek.com/**', (route) => {
    requests++;
    return route.abort();
  });
  await page.getByLabel('管理请求').fill('我有哪些开发工具网站？');
  await expect(page.getByLabel('管理请求')).toBeFocused();
  expect(requests).toBe(0);
  await expect(
    page.getByRole('region', { name: 'Pel 对话', exact: true }),
  ).not.toContainText('64 KiB');
  const more = page.getByRole('button', { name: '更多 Pel 选项', exact: true });
  await more.focus();
  await more.press('Enter');
  await expect(
    page.getByRole('menuitem', { name: '切换到单次操作', exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('menuitem', { name: '切换到 Plan 对话', exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('menuitem', { name: 'API 配置', exact: true }),
  ).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(more).toBeFocused();
  await expect(page.getByTestId('primary-island')).toHaveAttribute(
    'data-mode',
    'ai',
  );
  const settingsArea = await openAiSettings(page);
  await expect(
    settingsArea.getByRole('heading', { name: '数据与隐私' }),
  ).toBeVisible();
  await expect(settingsArea.getByText('Pel 会等你确认后再修改。')).toBeHidden();
  await settingsArea.getByRole('button', { name: '查看详情' }).click();
  await expect(settingsArea).toContainText('Pel 会等你确认后再修改。');
  await openAiFromSettings(page);
  await expect(page.getByLabel('管理请求')).toHaveValue(
    '我有哪些开发工具网站？',
  );
  await expect(page.getByLabel('管理请求')).toBeFocused();
  expect(requests).toBe(0);
  expect(
    await page.evaluate((key) => localStorage.getItem(key), PREFERENCES_KEY),
  ).toBe(before);
});

test('chat polish folds old Plan cards without restoring execution controls', async ({
  page,
}) => {
  await fixture(page, true);
  let value: unknown;
  await page.route('https://api.deepseek.com/**', (route) =>
    route.fulfill({
      json: {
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
      },
    }),
  );
  await page.goto('/');
  await open(page);
  await save(page);
  await newSession(page);
  const before = await page.evaluate(
    (key) => localStorage.getItem(key),
    PREFERENCES_KEY,
  );
  const result = (name: string) => ({
    message: '整理好了，可以继续修改。',
    query: null,
    draft: {
      status: 'complete',
      missing: [],
      unhandled: [],
      steps: [
        {
          key: 's1',
          dependsOn: [],
          intent: intent({
            action: 'create_category',
            scope: 'categories',
            target: '',
            name,
          }),
        },
      ],
    },
  });
  const first = result('旧草案分类');
  first.draft.steps = Array.from({ length: 5 }, (_, i) => ({
    key: `s${i + 1}`,
    dependsOn: [],
    intent: intent({
      action: 'create_category',
      scope: 'categories',
      target: '',
      name: `旧草案分类${i}`,
    }),
  }));
  value = first;
  await ask(page, '规划五个旧草案分类');
  await expect(
    page.getByRole('button', { name: '确认并执行', exact: true }),
  ).toBeEnabled();
  value = result('当前草案分类');
  await ask(page, '改为当前草案分类');
  await expect(page.getByLabel('Pel 结果')).toHaveCount(2);
  await expect(page.getByLabel('Pel 结果').last()).toContainText(
    '当前草案分类',
  );
  const old = page.getByLabel('Pel 结果').first();
  const reveal = old.getByRole('button');
  await expect(reveal).toHaveAttribute('aria-expanded', 'false');
  expect((await reveal.boundingBox())!.height).toBeGreaterThanOrEqual(24);
  await expect(old.getByRole('heading')).toHaveCount(0);
  await page.screenshot({
    path: `.output/chat-polish/plan-${test.info().project.name}.png`,
  });
  const area = page.getByRole('region', { name: 'Pel 对话', exact: true });
  const reading = await area.evaluate((n) => n.scrollTop);
  await reveal.click();
  await expect.poll(() => area.evaluate((n) => n.scrollTop)).toBe(reading);
  await expect(
    page.getByRole('button', { name: '查看最新', exact: true }),
  ).toBeVisible();
  await expect(reveal).toHaveAttribute('aria-expanded', 'true');
  await expect(old).toContainText('旧草案分类');
  await expect(
    old.getByRole('button', { name: '确认并执行', exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: '确认并执行', exact: true }),
  ).toHaveCount(1);
  expect(
    await page.evaluate((key) => localStorage.getItem(key), PREFERENCES_KEY),
  ).toBe(before);
  value = { message: '当然，可以继续聊整理方式。', draft: null, query: null };
  await ask(page, '先聊一下');
  await expect(page.getByLabel('Pel 结果').last()).toContainText(
    '当然，可以继续聊整理方式。',
  );
  await expect(
    page.getByLabel('Pel 结果').last().getByRole('heading'),
  ).toHaveCount(0);
  await expect(page.getByLabel('Pel 结果').last()).not.toContainText(
    '讨论回复',
  );
  value = {
    ...result(''),
    message: '步骤 1：先讨论分类名称。',
    draft: { ...result('').draft, status: 'needs_info', missing: ['分类名称'] },
  };
  await ask(page, '名称还没想好');
  await expect(page.getByLabel('Pel 结果').last()).toContainText(
    '步骤 1：先讨论分类名称。',
  );
  await expect(
    page.getByRole('button', { name: '确认并执行', exact: true }),
  ).toHaveCount(0);
  await returnToSearch(page);
  await page.reload();
  await open(page);
  const history = page.getByRole('region', { name: '聊天历史', exact: true });
  await expect(history).toContainText('旧草案分类');
  await expect(history).toContainText('当前草案分类');
  await expect(page.getByLabel('管理请求', { exact: true })).toBeVisible();
  await expect(
    page.getByRole('button', { name: '确认并执行', exact: true }),
  ).toHaveCount(0);
});

for (const theme of ['dark', 'light'])
  for (const width of [320, 390, 1440])
    test(`chat polish keeps ${theme} ${width}px header and compact composer usable`, async ({
      page,
    }) => {
      await fixture(page, true);
      await page.addInitScript(
        ({ key, theme }) =>
          localStorage.setItem(
            key,
            JSON.stringify({
              schemaVersion: 2,
              themeMode: theme,
              onlineSuggestions: false,
            }),
          ),
        { key: PREFERENCES_KEY, theme },
      );
      await page.setViewportSize({ width, height: width === 1440 ? 900 : 480 });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto('/');
      if (width < 768)
        await page
          .getByRole('button', { name: '打开资源导航', exact: true })
          .click();
      await open(page);
      await save(page);
      await newSession(page);
      await expect(page.getByLabel('管理请求')).toBeVisible();
      const title = page
        .locator('[data-ai-assistant]')
        .getByRole('heading', { name: 'Pel', exact: true });
      expect(await title.evaluate((n) => n.scrollWidth <= n.clientWidth)).toBe(
        true,
      );
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(width);
      const form = page.locator('[data-ai-assistant] form');
      expect((await form.boundingBox())!.height).toBeLessThanOrEqual(150);
      await expect(form.getByLabel('管理请求')).toBeVisible();
      await expect(
        form.getByRole('button', { name: '发送请求', exact: true }),
      ).toBeVisible();
      const before = await page.getByTestId('primary-island').boundingBox();
      await page
        .getByRole('button', { name: '更多 Pel 选项', exact: true })
        .click();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('menu')).toBeHidden();
      await expect(
        page
          .getByRole('region', { name: 'Pel 对话', exact: true })
          .getByRole('heading', { name: '想整理什么？' }),
      ).toBeInViewport();
      expect(await page.getByTestId('primary-island').boundingBox()).toEqual(
        before,
      );
      await page.screenshot({
        path: `.output/chat-polish/${theme}-${width}-${test.info().project.name}.png`,
      });
    });

async function mockDiscussion(page: Page, getValue: () => unknown) {
  await page.route('https://api.deepseek.com/**', (route) =>
    route.fulfill({
      json: {
        choices: [
          {
            finish_reason: 'tool_calls',
            message: {
              tool_calls: [
                {
                  type: 'function',
                  function: {
                    name: 'discuss_navigation',
                    arguments: JSON.stringify(getValue()),
                  },
                },
              ],
            },
          },
        ],
      },
    }),
  );
}
const layoutDraft = (count = 3) => ({
  message: '请核对以下计划，确认前不会修改数据。',
  query: null,
  draft: {
    status: 'complete',
    missing: [],
    unhandled: [],
    steps: Array.from({ length: count }, (_, i) => ({
      key: `s${i + 1}`,
      dependsOn: [],
      intent: intent({
        action: 'create_category',
        scope: 'categories',
        target: '',
        name: `布局核对分类${i + 1}`,
      }),
    })),
  },
});

test('AI Phase 0 completes first setup and starts a conversation with the saved Key after reload', async ({
  page,
}, info) => {
  await fixture(page, true);
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' });
  const calls: string[] = [];
  await page.route('https://api.deepseek.com/**', (route) => {
    const tool = route.request().postDataJSON().tools[0].function.name;
    calls.push(tool);
    const json = completion(
      tool === 'discuss_navigation'
        ? calls.length === 2
          ? layoutDraft(1)
          : { message: '可以继续整理。', draft: null, query: null }
        : intent(),
    );
    json.choices[0]!.message.tool_calls[0]!.function.name = tool;
    return route.fulfill({ json: { ...json, model: 'deepseek-fixture' } });
  });
  await page.goto('/');
  const assistant = await open(page);
  const composer = assistant.getByLabel('管理请求', { exact: true });
  const originalForm = await assistant
    .locator('form.ai-composer')
    .elementHandle();
  const request = '新建布局核对分类1';
  await composer.fill(request);
  await expect(
    assistant.getByRole('button', { name: '发送请求' }),
  ).toBeDisabled();
  await expect(
    assistant.getByRole('button', { name: '前往 Pel 设置' }),
  ).toBeVisible();
  const area = await openAiSettings(page);
  const key = area.getByLabel('DeepSeek API Key');
  await key.fill(secret);
  await area.getByRole('button', { name: '保存 Key' }).click();
  await expect(key).toBeHidden();
  await expect(area.getByText('DeepSeek · 已保存 Key')).toBeVisible();
  expect(calls).toEqual([]);
  await area.getByRole('button', { name: '测试连接' }).click();
  await expect(area.getByText('本次响应模型：deepseek-fixture')).toBeVisible();
  await page.screenshot({
    path: info.outputPath('settings-tested.png'),
  });
  await openAiFromSettings(page);
  await expect(composer).toHaveValue(request);
  const before = await page.evaluate(
    (key) => localStorage.getItem(key),
    PREFERENCES_KEY,
  );
  await assistant.getByRole('button', { name: '发送请求' }).click();
  const confirm = assistant.getByRole('button', { name: '确认并执行' });
  await expect(confirm).toBeEnabled();
  await expect(assistant.locator('form.ai-composer')).toHaveCount(1);
  expect(
    await originalForm?.evaluate(
      (form) => form === document.querySelector('.ai-composer'),
    ),
  ).toBe(true);
  expect(
    await page.evaluate((key) => localStorage.getItem(key), PREFERENCES_KEY),
  ).toBe(before);
  await page.screenshot({
    path: info.outputPath('plan-pending.png'),
  });
  await confirm.click();
  await expect(assistant.getByLabel('Pel 结果').last()).toHaveAttribute(
    'data-ai-state',
    'saved',
  );
  const saved = await persistedNavigation(page);
  expect(saved.catalog.categories).toEqual([
    ...compactNavigation.categories,
    expect.objectContaining({ name: '布局核对分类1' }),
  ]);
  expect(saved.catalog.sites).toEqual(compactNavigation.sites);
  expect(calls).toEqual(['interpret_navigation', 'discuss_navigation']);
  await page.screenshot({
    path: info.outputPath('result-verified.png'),
  });
  await page.reload();
  await open(page);
  await expect(
    assistant.getByRole('button', { name: '确认并执行' }),
  ).toHaveCount(0);
  await expect(
    assistant.getByRole('radiogroup', { name: '对话模式' }),
  ).toHaveCount(0);
  await ask(page, '接着讨论我的网站');
  await expect(assistant.getByLabel('Pel 结果').last()).toContainText(
    '可以继续整理。',
  );
  expect(calls.at(-1)).toBe('discuss_navigation');
  await composer.fill('GitHub在哪个分类');
  await expect(composer).toHaveValue('GitHub在哪个分类');
  await assistant.getByRole('button', { name: '发送请求' }).click();
  await expect(assistant.getByLabel('Pel 结果').last()).toContainText(
    '可以继续整理。',
  );
  expect(calls.at(-1)).toBe('discuss_navigation');
  expect(await persistedNavigation(page)).toEqual(saved);
});

test('AI single write keeps its verified result while history persistence finishes', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await fixture(page, true);
  await page.route('https://api.deepseek.com/**', (route) =>
    route.fulfill({
      json: completion(
        discuss(
          intent({
            action: 'create_category',
            scope: 'categories',
            target: '',
            name: '保存核验分类',
          }),
        ),
      ),
    }),
  );
  await page.goto('/');
  await open(page);
  await save(page);
  await page.evaluate(() => Reflect.set(window, 'holdVerifiedHistory', true));
  await ask(page, '新建保存核验分类');
  await page.getByRole('button', { name: '确认并执行', exact: true }).click();
  const result = page.getByLabel('Pel 结果').last();
  await expect(result).toHaveAttribute('data-ai-state', 'saved');
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          typeof Reflect.get(window, 'releaseVerifiedHistory') === 'function',
      ),
    )
    .toBe(true);
  const leave = page.getByRole('button', { name: '搜索', exact: true });
  await expect(
    page.getByRole('button', { name: '正在保存核验记录', exact: true }),
  ).toBeDisabled();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await expect(page.getByTestId('primary-island')).toHaveAttribute(
    'data-mode',
    'ai',
  );
  await expect(leave).toBeEnabled();
  await leave.click();
  await expect(page.getByTestId('primary-island')).toHaveAttribute(
    'data-mode',
    'ai',
  );
  await expect(leave).toHaveAttribute('aria-pressed', 'false');
  await expect(result).toHaveAttribute('data-ai-state', 'saved');
  await page.evaluate(() => {
    Reflect.set(window, 'holdVerifiedHistory', false);
    Reflect.get(window, 'releaseVerifiedHistory')();
  });
  await expect(leave).toBeEnabled();
  await expect(
    result.getByRole('button', { name: '详情', exact: true }),
  ).toBeVisible();
  expect(
    (await persistedNavigation(page)).catalog.categories.filter(
      (category: { name: string }) => category.name === '保存核验分类',
    ),
  ).toHaveLength(1);
  await leave.click();
  await expect(leave).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await open(page);
  const history = page.getByRole('region', { name: '聊天历史' });
  await expect(history).toContainText('已新建分类「保存核验分类」');
  await expect(history.getByRole('button', { name: '确认并执行' })).toHaveCount(
    0,
  );
});

test('AI layout keeps config actions and failed connection feedback visible', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 480 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await fixture(page, true);
  await page.goto('/');
  await page.getByRole('button', { name: '打开资源导航', exact: true }).click();
  await open(page);
  await save(page);
  await openAiSettings(page);
  const area = page.getByRole('region', { name: 'Pel 设置内容', exact: true });
  const testButton = page.getByRole('button', {
    name: '测试连接',
    exact: true,
  });
  const within = async (locator: ReturnType<Page['locator']>) => {
    const bounds = (await area.boundingBox())!;
    const box = (await locator.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(bounds.y);
    expect(box.y + box.height).toBeLessThanOrEqual(bounds.y + bounds.height);
  };
  await testButton.scrollIntoViewIfNeeded();
  await within(testButton);
  await page.route('https://api.deepseek.com/**', (r) =>
    r.fulfill({
      status: 401,
      json: { error: { message: 'test-only failure' } },
    }),
  );
  await testButton.click();
  await expect(area.getByRole('alert')).toContainText('认证失败');
  await within(area.getByRole('alert'));
  await expect(testButton).toBeFocused();
  await expect(area).toContainText('已保存 Key');
  await expect(area.getByText('Pel 会等你确认后再修改。')).toBeHidden();
  await area.getByRole('button', { name: '查看详情' }).click();
  await expect(area).toContainText('Pel 会等你确认后再修改。');
  await expect(area.getByRole('button', { name: '查看详情' })).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  await page.screenshot({
    path: `.output/ai-layout-fixes/config-${test.info().project.name}.png`,
  });
});

test('AI layout warns about length and rejects oversized paste without losing draft', async ({
  page,
}) => {
  await fixture(page, true);
  await page.goto('/');
  await open(page);
  await save(page);
  await newSession(page);
  let calls = 0;
  await page.route('https://api.deepseek.com/**', (r) => {
    calls++;
    return r.abort();
  });
  const field = page.getByLabel('管理请求', { exact: true });
  await field.fill('保留原有草稿');
  await field.evaluate((n, limit) => {
    const clip = new DataTransfer();
    clip.setData('text/plain', '测'.repeat(limit + 1));
    // Firefox clears clipboardData on constructed ClipboardEvents. Supply an
    // explicit UI event fixture; this does not claim an OS clipboard paste.
    const event = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', { value: clip });
    n.dispatchEvent(event);
  }, AI_PROMPT_MAX_LENGTH);
  await expect(field).toHaveValue('保留原有草稿');
  await expect(
    page.getByRole('status').filter({ hasText: '本次粘贴未加入' }),
  ).toBeVisible();
  await field.fill('测'.repeat(AI_PROMPT_MAX_LENGTH - 1));
  await field.press('End');
  await page.keyboard.insertText('试验');
  expect((await field.inputValue()).length).toBe(AI_PROMPT_MAX_LENGTH);
  await expect(page.locator('[data-ai-assistant] form')).toContainText(
    `${AI_PROMPT_MAX_LENGTH}/${AI_PROMPT_MAX_LENGTH} · 已达上限`,
  );
  await field.fill('正常长度');
  await expect(page.locator('[data-ai-assistant] form')).not.toContainText(
    '已达上限',
  );
  expect(calls).toBe(0);
});

test('AI layout reviews new long plans without stealing manual reading and restores latest focus', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 480 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await fixture(page, true);
  let value = layoutDraft();
  await mockDiscussion(page, () => value);
  await page.goto('/');
  await page.getByRole('button', { name: '打开资源导航', exact: true }).click();
  await open(page);
  await save(page);
  await newSession(page);
  const before = await page.evaluate(
    (k) => localStorage.getItem(k),
    PREFERENCES_KEY,
  );
  await ask(page, '规划三个布局核对分类');
  const area = page.getByRole('region', { name: 'Pel 对话', exact: true });
  const card = page.getByLabel('Pel 结果').last();
  await expect(card).toHaveAttribute('data-ai-state', 'pending');
  const bounds = (await area.boundingBox())!;
  const version = (await card.locator('[data-draft-version]').boundingBox())!;
  expect(version.y).toBeGreaterThanOrEqual(bounds.y);
  expect(version.y + version.height).toBeLessThanOrEqual(
    bounds.y + bounds.height,
  );
  await area.evaluate((n) => {
    n.scrollTop = 0;
  });
  await expect.poll(() => area.evaluate((n) => n.scrollTop)).toBe(0);
  value = layoutDraft(2);
  await ask(page, '改为两个布局核对分类');
  await expect(page.getByLabel('Pel 结果').last()).toHaveAttribute(
    'data-ai-state',
    'pending',
  );
  await expect.poll(() => area.evaluate((n) => n.scrollTop)).toBe(0);
  const latest = page.getByRole('button', { name: '查看最新', exact: true });
  await latest.focus();
  await latest.press('Enter');
  await expect(area).toBeFocused();
  await expect
    .poll(() =>
      area.evaluate((n) => n.scrollHeight - n.clientHeight - n.scrollTop),
    )
    .toBeLessThanOrEqual(1);
  expect(
    await page.evaluate((k) => localStorage.getItem(k), PREFERENCES_KEY),
  ).toBe(before);
});

test('AI layout handles empty history, confirmation return and compact empty scroll', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 480 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await fixture(page, true);
  await mockDiscussion(page, () => layoutDraft(1));
  await page.goto('/');
  await page.getByRole('button', { name: '打开资源导航', exact: true }).click();
  await open(page);
  await save(page);
  await showHistory(page);
  await page.getByRole('button', { name: '新建会话', exact: true }).click();
  const area = page.getByRole('region', { name: 'Pel 对话', exact: true });
  expect(await area.evaluate((n) => n.scrollHeight - n.clientHeight)).toBe(0);
  await showHistory(page);
  await expect(
    page.getByRole('complementary', { name: '会话列表', exact: true }),
  ).toContainText('暂无历史会话');
  await expect(
    page.getByRole('button', { name: '清空历史', exact: true }),
  ).toHaveCount(0);
  await page.getByRole('button', { name: '关闭会话列表', exact: true }).click();
  await ask(page, '规划一个布局核对分类');
  await expect(
    page.getByRole('button', { name: '确认并执行', exact: true }),
  ).toBeEnabled();
  await showHistory(page);
  const trigger = page.getByRole('button', { name: '新建会话', exact: true });
  await trigger.click();
  await expect(
    page.getByText('放弃待确认计划并切换会话？旧计划将不可执行。'),
  ).toBeVisible();
  await page.getByRole('button', { name: '返回', exact: true }).click();
  await expect(
    page.getByRole('button', { name: '展开会话列表', exact: true }),
  ).toBeFocused();
  await expect(
    page.getByRole('button', { name: '确认并执行', exact: true }),
  ).toBeEnabled();
});

test('AI layout retains usable controls with large text and a long narrow URL', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 480 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await fixture(page, true);
  const url =
    'https://example.com/development/documentation/project/very-long-path?filter=tooling';
  await mockDiscussion(page, () => ({
    message: '请核对网址。',
    query: null,
    draft: {
      status: 'complete',
      missing: [],
      unhandled: [],
      steps: [
        {
          key: 's1',
          dependsOn: [],
          intent: intent({
            action: 'create_site',
            target: '',
            name: 'Example Test',
            url,
            category: '工作',
          }),
        },
      ],
    },
  }));
  await page.goto('/');
  await page.getByRole('button', { name: '打开资源导航', exact: true }).click();
  await open(page);
  await save(page);
  await showHistory(page);
  await page.getByRole('button', { name: '新建会话', exact: true }).click();
  await ask(page, `在工作分类新增 Example Test，网址 ${url}`);
  await expect(page.getByLabel('Pel 结果').last()).toContainText(url);
  await expect(
    page.getByRole('button', { name: '确认并执行', exact: true }),
  ).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  await page
    .getByLabel('管理请求', { exact: true })
    .fill('多行草稿\n'.repeat(20));
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '32px';
  });
  await expect
    .poll(() =>
      page
        .locator('[data-ai-assistant]')
        .evaluate((n) => Math.round(n.getBoundingClientRect().width)),
    )
    .toBe(358);
  await expect(page.getByTestId('primary-island')).toHaveAttribute(
    'data-morphing',
    'false',
  );
  const root = (await page.locator('[data-ai-assistant]').boundingBox())!;
  const header = (await page.locator('.ai-header').boundingBox())!;
  const form = (await page.locator('.ai-composer').boundingBox())!;
  expect(form.y).toBeGreaterThanOrEqual(header.y + header.height);
  expect(form.y + form.height).toBeLessThanOrEqual(root.y + root.height + 1);
  expect(
    await page
      .locator('[data-ai-assistant]')
      .getByRole('heading', { name: 'Pel', exact: true })
      .evaluate((n) => n.scrollWidth <= n.clientWidth),
  ).toBe(true);
  await page
    .getByRole('button', { name: '更多 Pel 选项', exact: true })
    .click();
  await expect(
    page.getByRole('menuitem', { name: 'Pel 设置', exact: true }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await page
    .locator('[data-slot=dropdown-menu-content]')
    .waitFor({ state: 'detached' });
  await page.screenshot({
    path: `.output/ai-layout-fixes/large-text-${test.info().project.name}.png`,
  });
});

test('chat sidebar continues the same history without reviving old cards or uploading full history', async ({
  page,
}) => {
  await fixture(page, true);
  const bodies: { messages: { content: string }[] }[] = [];
  let value: unknown = layoutDraft(1);
  await page.route('https://api.deepseek.com/**', (route) => {
    bodies.push(route.request().postDataJSON());
    const c = completion(value);
    c.choices[0]!.message.tool_calls[0]!.function.name = 'discuss_navigation';
    return route.fulfill({ json: c });
  });
  await page.goto('/');
  await open(page);
  await save(page);
  await ask(page, '规划一个布局核对分类');
  await expect(
    page.getByRole('button', { name: '确认并执行', exact: true }),
  ).toBeVisible();
  const before = await page.evaluate(
    (k) => localStorage.getItem(k),
    PREFERENCES_KEY,
  );
  await returnToSearch(page);
  await page.reload();
  await open(page);
  await expect(page.getByRole('region', { name: '聊天历史' })).toContainText(
    '规划一个布局核对分类',
  );
  await expect(page.getByLabel('管理请求', { exact: true })).toBeVisible();
  await expect(
    page.getByRole('button', { name: '确认并执行', exact: true }),
  ).toHaveCount(0);
  value = {
    message: '可以继续讨论；旧操作不会执行。',
    query: null,
    draft: null,
  };
  await ask(page, '先解释一下，不要修改');
  await expect(page.getByLabel('Pel 结果').last()).toContainText(
    '可以继续讨论',
  );
  const sessions = await page.evaluate(
    () => JSON.parse(localStorage.getItem('test-only-history')!).sessions,
  );
  expect(sessions).toHaveLength(1);
  expect(sessions[0].entries).toHaveLength(2);
  expect(bodies).toHaveLength(2);
  expect(bodies[1]!.messages).toHaveLength(4);
  expect(JSON.stringify(bodies[1])).not.toContain('"entries"');
  expect(JSON.stringify(bodies[1])).toContain('聊天无执行权限');
  expect(
    await page.evaluate((k) => localStorage.getItem(k), PREFERENCES_KEY),
  ).toBe(before);
  await page.reload();
  await open(page);
  await expect(page.getByRole('region', { name: '聊天历史' })).toContainText(
    '先解释一下',
  );
  await expect(
    page.getByRole('button', { name: '确认并执行', exact: true }),
  ).toHaveCount(0);
  await newSession(page);
  await expect(page.getByRole('region', { name: '聊天历史' })).toHaveCount(0);
  await expect(
    page.getByRole('complementary', { name: '会话列表' }),
  ).toBeVisible();
  await page
    .getByRole('navigation', { name: '历史会话' })
    .getByRole('button', { name: '规划一个布局核对分类', exact: true })
    .click();
  await expect(page.getByRole('region', { name: '聊天历史' })).toContainText(
    '先解释一下',
  );
  await page.getByLabel('管理请求', { exact: true }).fill('保留新草稿');
  await page.setViewportSize({ width: 390, height: 620 });
  await expect(
    page.getByRole('button', { name: '展开会话列表' }),
  ).toBeVisible();
  await showHistory(page);
  await page.getByRole('button', { name: '关闭会话列表', exact: true }).click();
  await expect(
    page.getByRole('complementary', { name: '会话列表' }),
  ).toBeHidden();
  await expect(page.getByLabel('管理请求', { exact: true })).toHaveValue(
    '保留新草稿',
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
});

test('AI settings shortcut handles provider authentication and preserves the pending plan and draft', async ({
  page,
}) => {
  await fixture(page, true);
  let outcome: 'plan' | 'network' | 'authentication' = 'plan';
  await page.route('https://api.deepseek.com/**', (route) => {
    if (outcome === 'network') return route.abort();
    if (outcome === 'authentication') return route.fulfill({ status: 401 });
    const json = completion(layoutDraft(1));
    json.choices[0]!.message.tool_calls[0]!.function.name =
      'discuss_navigation';
    return route.fulfill({ json });
  });
  await page.goto('/');
  await open(page);
  await save(page);
  await newSession(page);
  const before = await persistedNavigation(page);
  await ask(page, '准备建立一个分类');
  const confirm = page.getByRole('button', { name: '确认并执行', exact: true });
  await expect(confirm).toBeEnabled();
  outcome = 'network';
  await ask(page, '继续讨论分类');
  await expect(page.getByLabel('Pel 结果').last()).toContainText(
    '网络连接失败',
  );
  const shortcut = page.getByRole('button', {
    name: '前往 Pel 设置',
    exact: true,
  });
  await expect(shortcut).toBeHidden();
  outcome = 'authentication';
  await ask(page, '再讨论一下分类');
  await expect(shortcut).toBeVisible();
  await expect(confirm).toBeEnabled();
  const draft = page.getByLabel('管理请求', { exact: true });
  await draft.fill('稍后继续');
  const area = await openAiSettings(page);
  await expect(area).toContainText('已保存 Key');
  await openAiFromSettings(page);
  await expect(draft).toHaveValue('稍后继续');
  await expect(confirm).toBeEnabled();
  await expect(page.getByLabel('Pel 结果').first()).toContainText(
    '请核对以下计划',
  );
  expect(await persistedNavigation(page)).toEqual(before);
});

test('AI settings sync Key replacement and removal across tabs and invalidate an old plan and request', async ({
  page,
  context,
}) => {
  const other = await context.newPage();
  await fixture(page, false, true);
  await fixture(other, false, true);
  await page.goto('/');
  await other.goto('/');
  const area = await openAiSettings(page);
  const field = area.getByLabel('DeepSeek API Key', { exact: true });
  const saveKey = area.getByRole('button', { name: '保存 Key' });
  const testButton = area.getByRole('button', { name: '测试连接' });
  const replace = area.getByRole('button', { name: '更换 Key' });
  await open(other);
  const shortcut = other
    .locator('form.ai-composer')
    .getByRole('button', { name: '前往 Pel 设置', exact: true });
  await expect(shortcut).toBeVisible();
  await page.evaluate(() => Reflect.set(window, 'keySaveFailure', true));
  await field.fill(secret);
  await saveKey.click();
  await expect(area.getByRole('alert')).toContainText('API Key 保存失败');
  await expect(area).toContainText('尚未保存 Key');
  await expect(field).toHaveValue(secret);
  await page.evaluate(() => Reflect.set(window, 'keySaveFailure', false));
  await saveKey.click();
  await expect(area).toContainText('已保存 Key');
  await expect(field).toBeHidden();
  await expect(shortcut).toBeHidden();

  let testCalls = 0;
  let heldTest: Route | undefined;
  let holdTest = false;
  let model = 'deepseek-provider-version';
  await page.route('https://api.deepseek.com/**', (route) => {
    testCalls++;
    expect(route.request().headers().authorization === 'Bearer ' + secret).toBe(
      true,
    );
    const body = route.request().postDataJSON();
    expect(body.model).toBe('deepseek-flash');
    expect(body.thinking).toEqual({ type: 'disabled' });
    if (holdTest) {
      heldTest = route;
      return;
    }
    return route.fulfill({
      json: {
        ...completion(intent()),
        ...(model
          ? { model, usage: { prompt_tokens: 37, completion_tokens: 0 } }
          : {}),
      },
    });
  });
  const replacement = 'replacement-test-only-key';
  await expect(area.getByRole('region', { name: '模型与行为' })).toContainText(
    'deepseek-flash',
  );
  await expect(area.getByRole('region', { name: '模型与行为' })).toContainText(
    '关闭',
  );
  await replace.click();
  await expect(field).toBeFocused();
  await field.fill(replacement);
  expect(testCalls).toBe(0);
  await testButton.click();
  await expect(area).toContainText('连接成功，结构化响应可用。');
  await expect(area).toContainText('已保存 Key');
  await expect(
    area.getByText('本次响应模型：deepseek-provider-version', { exact: true }),
  ).toBeVisible();
  await expect(area.getByText(/测试耗时：\d+ ms/)).toBeVisible();
  await expect(area.getByText('输入 token：37')).toBeVisible();
  await expect(area.getByText('输出 token：0')).toBeVisible();
  expect(testCalls).toBe(1);
  model = '';
  await testButton.click();
  await expect(area).toContainText('连接成功，结构化响应可用。');
  await expect(
    area.getByText(/本次响应模型|输入 token|输出 token/),
  ).toHaveCount(0);
  await area.getByRole('button', { name: '取消更换' }).click();
  await expect(field).toBeHidden();
  await expect(replace).toBeFocused();
  await replace.click();
  await expect(field).toHaveValue('');
  await field.fill(replacement);
  await page.evaluate(() => Reflect.set(window, 'keySaveFailure', true));
  await saveKey.click();
  await expect(area.getByRole('alert')).toContainText('API Key 保存失败');
  await expect(field).toHaveValue(replacement);
  await expect(field).toBeFocused();
  expect(
    await page.evaluate(
      (original) => localStorage.getItem('test-only-ai-key') === original,
      secret,
    ),
  ).toBe(true);
  await page.evaluate(() => Reflect.set(window, 'keySaveFailure', false));

  let heldRequest: Route | undefined;
  await other.route('https://api.deepseek.com/**', (route) => {
    if (
      route.request().postDataJSON().messages.at(-1).content === '继续查询分类'
    ) {
      expect(
        route.request().headers().authorization === 'Bearer ' + replacement,
      ).toBe(true);
      heldRequest = route;
      return;
    }
    return route.fulfill({
      json: completion(
        discuss(
          intent({
            action: 'create_category',
            scope: 'categories',
            target: '',
            name: '跨标签计划',
          }),
        ),
      ),
    });
  });
  const before = await persistedNavigation(other);
  await ask(other, '新建跨标签计划分类');
  const confirm = other.getByRole('button', { name: '确认并执行' });
  await expect(confirm).toBeEnabled();
  await saveKey.click();
  await expect(area).not.toContainText('连接成功');
  await expect(field).toBeHidden();
  await expect(other.getByLabel('Pel 结果').last()).toContainText('已取消');
  await expect(confirm).toHaveCount(0);

  await ask(other, '继续查询分类');
  await expect.poll(() => Boolean(heldRequest)).toBe(true);
  await deleteAiKey(page);
  await expect(area).toContainText('尚未保存 Key');
  await expect(shortcut).toBeVisible();
  await expect(other.getByLabel('Pel 结果').last()).toContainText('已取消');
  await heldRequest!.fulfill({ json: completion(intent()) });
  await expect(confirm).toHaveCount(0);
  expect(await persistedNavigation(other)).toEqual(before);

  const otherArea = await openAiSettings(other);
  await expect(otherArea).toContainText('尚未保存 Key');
  await otherArea.getByLabel('DeepSeek API Key', { exact: true }).fill(secret);
  await otherArea.getByRole('button', { name: '保存 Key' }).click();
  await expect(area).toContainText('已保存 Key');
  holdTest = true;
  await testButton.click();
  await expect.poll(() => Boolean(heldTest)).toBe(true);
  await deleteAiKey(other);
  await expect(area).toContainText('尚未保存 Key');
  await heldTest!.fulfill({
    json: { ...completion(intent()), model: 'stale-model-version' },
  });
  await otherArea
    .getByLabel('DeepSeek API Key', { exact: true })
    .fill(replacement);
  await otherArea.getByRole('button', { name: '保存 Key' }).click();
  await expect(area).toContainText('已保存 Key');
  await expect(area.getByText(/本次响应模型|连接成功/)).toBeHidden();
  expect(testCalls).toBe(3);
});

async function clearAllSessions(page: Page) {
  await page.getByRole('button', { name: '清空全部会话', exact: true }).click();
  await page
    .getByRole('dialog', { name: '清空全部会话', exact: true })
    .getByRole('button', { name: '确认清空', exact: true })
    .click();
}

test('AI catalog share preference defaults off, syncs across tabs, and legacy aiDefaultMode is preserved without UI', async ({
  page,
  context,
}, info) => {
  const other = await context.newPage();
  for (const tab of [page, other]) {
    await tab.emulateMedia({ reducedMotion: 'reduce' });
    await fixture(tab, true, true);
    await tab.addInitScript((key) => {
      const existing = JSON.parse(localStorage.getItem(key) || '{}');
      localStorage.setItem(
        key,
        JSON.stringify({
          ...existing,
          schemaVersion: 2,
          aiDefaultMode: 'single',
        }),
      );
    }, PREFERENCES_KEY);
    await tab.goto('/');
  }
  const settings = await openAiSettings(other);
  await expect(settings.getByRole('radio', { name: 'Plan 对话' })).toHaveCount(
    0,
  );
  await expect(settings.getByRole('radio', { name: '单次操作' })).toHaveCount(
    0,
  );
  const shareSwitch = settings.getByRole('switch', {
    name: '允许 Pel 读取分类与网站',
  });
  await expect(shareSwitch).not.toBeChecked();
  await shareSwitch.click();
  await expect(shareSwitch).toBeChecked();
  await settings.getByLabel('DeepSeek API Key').fill(secret);
  await settings.getByRole('button', { name: '保存 Key' }).click();
  await expect(settings.getByText('DeepSeek · 已保存 Key')).toBeVisible();
  await settings.scrollIntoViewIfNeeded();
  await other.screenshot({
    path: `.output/ai-settings-next/${info.project.name}-ai-settings.png`,
  });

  await open(page);
  const tools: string[] = [];
  await page.route('https://api.deepseek.com/**', (route) => {
    const name = route.request().postDataJSON().tools[0].function.name;
    tools.push(name);
    const json = completion(layoutDraft(1));
    return route.fulfill({ json });
  });
  await ask(page, '查询现有网站');
  const confirm = page.getByRole('button', { name: '确认并执行' });
  await expect(confirm).toBeEnabled();
  expect(tools).toEqual(['discuss_navigation']);
  const stored = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key) || '{}'),
    PREFERENCES_KEY,
  );
  expect(stored.aiDefaultMode).toBe('single');
  expect(stored.aiShareCatalog).toBe(true);
});

test('AI history clears in settings, reports failures and preserves an execution checkpoint across tabs', async ({
  page,
  context,
}) => {
  const other = await context.newPage();
  for (const tab of [page, other]) {
    await tab.emulateMedia({ reducedMotion: 'reduce' });
    await fixture(tab, true, true);
    await tab.goto('/');
  }
  await other.route('https://api.deepseek.com/**', (route) =>
    route.fulfill({
      json: completion(
        discuss(
          intent({
            action: 'create_category',
            scope: 'categories',
            target: '',
            name: '核验隔离分类',
          }),
        ),
      ),
    }),
  );
  const settings = await openAiSettings(page);
  await settings.getByLabel('DeepSeek API Key').fill(secret);
  await settings.getByRole('button', { name: '保存 Key' }).click();
  await expect(settings.getByText('DeepSeek · 已保存 Key')).toBeVisible();
  await open(other);
  await ask(other, '新建核验隔离分类');
  const confirm = other.getByRole('button', {
    name: '确认并执行',
    exact: true,
  });
  await expect(confirm).toBeEnabled();
  await expect(settings).toContainText('历史会话：1 条');
  await page.getByRole('button', { name: '清空全部会话', exact: true }).click();
  await page
    .getByRole('dialog', { name: '清空全部会话' })
    .getByRole('button', { name: '取消' })
    .click();
  await expect(settings).toContainText('历史会话：1 条');
  await page.evaluate(() => Reflect.set(window, 'historyFail', true));
  await clearAllSessions(page);
  await expect(settings.getByRole('alert')).toContainText('未能清空');
  await expect(settings).toContainText('历史会话：1 条');
  await page.evaluate(() => Reflect.set(window, 'historyFail', false));

  await other.evaluate(() => {
    void navigator.locks.request(
      'oripel:ai-navigation',
      () =>
        new Promise<void>((resolve) => {
          Reflect.set(window, 'releaseHistoryCheck', resolve);
        }),
    );
  });
  await expect
    .poll(() =>
      other.evaluate(() => Boolean(Reflect.get(window, 'releaseHistoryCheck'))),
    )
    .toBe(true);
  await confirm.click();
  await expect(other.getByLabel('Pel 结果').last()).toHaveAttribute(
    'data-ai-state',
    'running',
  );
  await clearAllSessions(page);
  await expect(settings.getByRole('alert')).toContainText('正在执行或等待核验');
  await expect(settings).toContainText('历史会话：1 条');
  await other.evaluate(() => Reflect.get(window, 'releaseHistoryCheck')());
  await expect(other.getByLabel('Pel 结果').last()).toHaveAttribute(
    'data-ai-state',
    'saved',
  );

  await expect
    .poll(() =>
      other.evaluate(
        async () =>
          (await navigator.locks.query()).held?.some(
            ({ name }) => name === 'oripel:ai-history-execution',
          ) ?? false,
      ),
    )
    .toBe(false);
  const updated = await persistedNavigation(other);
  await clearAllSessions(page);
  await expect(settings).toContainText('历史会话：0 条');
  await expect(settings).toContainText('已清空本地会话');
  await expect(other.getByLabel('Pel 结果')).toHaveCount(0);
  await expect(confirm).toHaveCount(0);
  expect(await persistedNavigation(other)).toEqual(updated);
  await expect(settings).toContainText('DeepSeek · 已保存 Key');
});

test('Pel tolerates harmless JSON deviations while strictly rejecting unsafe fields and URLs', async () => {
  const { parseDiscussion } =
    await import('../packages/core/src/ai-discussion');
  const parsed = parseDiscussion({
    message: '  已为你整理草案。  ',
    draft: {
      status: ' complete ',
      steps: [
        {
          key: ' s1 ',
          intent: {
            action: ' create_site ',
            scope: ' sites ',
            name: ' DeepSeek ',
            category: ' 开发 ',
            url: ' https://chat.deepseek.com ',
            target: null,
            sourceFolder: null,
          },
        },
      ],
    },
  });
  expect(parsed.query).toBeNull();
  expect(parsed.draft?.status).toBe('complete');
  expect(parsed.draft?.missing).toEqual([]);
  expect(parsed.draft?.unhandled).toEqual([]);
  expect(parsed.draft?.steps[0]?.dependsOn).toEqual([]);
  expect(parsed.draft?.steps[0]?.intent.emptyOnly).toBe(false);
  expect(parsed.draft?.steps[0]?.intent.name).toBe('DeepSeek');

  expect(() =>
    parseDiscussion({
      message: 'bad',
      draft: {
        status: 'complete',
        steps: [
          {
            key: 's1',
            intent: {
              ...intent({ action: 'create_site', name: 'X', category: '开发' }),
              createdId: 'forged-id',
            },
          },
        ],
      },
    }),
  ).toThrow();
  expect(() =>
    parseAiIntent({ ...intent(), action: 'exec_shell' as never }),
  ).toThrow();
  expect(() =>
    previewAiIntent(
      intent({
        action: 'create_site',
        target: '',
        name: 'XSS',
        category: '开发工具',
        url: 'javascript:alert(1)',
      }),
      navigation,
      [],
      true,
    ),
  ).toThrow('有效的 HTTP 或 HTTPS');
});

test('Pel Stage 1: catalog privacy toggle, gentle guidance, protocol-less URLs, suggested URL badge and brand icon match', async ({
  page,
}) => {
  await fixture(page, true);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const payloads: { messages: { role: string; content: string }[] }[] = [];
  await page.route('https://api.deepseek.com/**', (route) => {
    const body = route.request().postDataJSON();
    payloads.push(body);
    const text = body.messages.at(-1).content as string;
    if (text.includes('未匹配')) {
      return route.fulfill({
        json: completion({
          message: '找不到该分类，请提供已有分类名称。',
          draft: {
            status: 'needs_info',
            missing: ['请提供目标分类'],
            unhandled: [],
            steps: [
              {
                key: 's1',
                dependsOn: [],
                intent: intent({
                  action: 'create_site',
                  target: '',
                  name: 'DeepSeek',
                  category: '不存在分类',
                  url: 'https://chat.deepseek.com',
                }),
              },
            ],
          },
          query: null,
        }),
      });
    }
    if (text.includes('github.com/org/repo')) {
      return route.fulfill({
        json: completion(
          discuss(
            intent({
              action: 'create_site',
              target: '',
              name: 'Org Repo',
              category: '工作',
              url: 'github.com/org/repo',
              icon: 'github',
            }),
          ),
        ),
      });
    }
    return route.fulfill({
      json: completion(
        discuss(
          intent({
            action: 'create_site',
            target: '',
            name: 'DeepSeek',
            category: '工作',
            url: 'https://chat.deepseek.com',
            icon: 'deepseek',
          }),
        ),
      ),
    });
  });

  await page.goto('/');
  const assistant = await open(page);
  await save(page);

  await expect(
    assistant.getByText(/开启目录共享后可自动归类与查重/),
  ).toBeVisible();
  await expect(
    assistant.getByRole('button', { name: '前往 Pel 设置' }),
  ).toBeVisible();

  await ask(page, '把 DeepSeek 加到未匹配分类');
  await expect(assistant.getByLabel('Pel 结果').last()).toContainText(
    '未向模型共享本地目录',
  );
  expect(JSON.stringify(payloads[0])).not.toContain('工作');

  await assistant
    .getByRole('button', { name: '前往 Pel 设置' })
    .first()
    .click();
  const settings = page.getByRole('region', {
    name: 'Pel 设置内容',
    exact: true,
  });
  const shareSwitch = settings.getByRole('switch', {
    name: '允许 Pel 读取分类与网站',
  });
  await expect(shareSwitch).not.toBeChecked();
  await shareSwitch.click();
  await expect(shareSwitch).toBeChecked();

  await openAiFromSettings(page);
  await ask(page, '添加 Org Repo 网址 github.com/org/repo 到工作分类');
  const bareCard = assistant.getByLabel('Pel 结果').last();
  await expect(bareCard).toContainText('https://github.com/org/repo');
  await expect(bareCard).not.toContainText('Pel 建议网址 · 请核对');
  await expect(
    bareCard.locator('[data-website-logo="brand:github"]'),
  ).toBeVisible();

  await ask(page, '帮我加一个 DeepSeek 网站到工作分类');
  const lastPayload = JSON.stringify(payloads.at(-1));
  expect(lastPayload).toContain('用户已允许共享的本地分类与网站目录');
  expect(lastPayload).toContain('工作');
  expect(lastPayload).not.toContain(secret);
  expect(lastPayload).not.toContain('"id":');
  const dsCard = assistant.getByLabel('Pel 结果').last();
  await expect(dsCard).toContainText('Pel 建议网址 · 请核对');
  const link = dsCard.locator('a[href="https://chat.deepseek.com"]');
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(
    dsCard.locator('[data-website-logo="brand:deepseek"]'),
  ).toBeVisible();

  await dsCard.getByRole('button', { name: '确认并执行', exact: true }).click();
  await expect(dsCard).toHaveAttribute('data-ai-state', 'saved');
  const saved = await persistedNavigation(page);
  const added = saved.catalog.sites.find(
    (s: { name: string }) => s.name === 'DeepSeek',
  );
  expect(added).toMatchObject({
    name: 'DeepSeek',
    url: 'https://chat.deepseek.com',
    logo: { type: 'brand', id: 'deepseek' },
  });
});

test('Pel Stage 4: interactive previews and cold-start slash commands', async ({
  page,
}) => {
  await fixture(page, true);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript((key) => {
    localStorage.setItem(
      key,
      JSON.stringify({
        schemaVersion: 2,
        themeMode: 'dark',
        layout: { searchWidth: 'standard', navigationWidth: 'standard' },
        navigation: {
          categoryOrder: ['work', 'ai'],
          siteOrder: { work: [], ai: [] },
          catalog: {
            categories: [
              { id: 'work', name: '工作', order: 0 },
              { id: 'ai', name: 'AI 工具', order: 1 },
            ],
            sites: [],
          },
        },
      }),
    );
  }, PREFERENCES_KEY);

  let requests = 0;
  await page.route('https://api.deepseek.com/**', (route) => {
    requests++;
    const body = route.request().postDataJSON();
    const text = String(body?.messages?.at(-1)?.content ?? '');
    if (text.includes('GitHub')) {
      return route.fulfill({
        json: completion(
          discuss(
            intent({
              action: 'create_site',
              target: '',
              name: 'GitHub',
              category: '工作',
              url: 'https://github.com',
            }),
          ),
        ),
      });
    }
    if (text.includes('最大')) {
      return route.fulfill({
        json: completion({
          message: '已准备将 Pel 窗口调到最大。',
          draft: {
            status: 'complete',
            missing: [],
            unhandled: [],
            steps: [],
            settings: { aiSize: 'max' },
          },
        }),
      });
    }
    if (text.includes('大一点')) {
      return route.fulfill({
        json: completion({
          message: '已准备将 Pel 窗口调到大号。',
          draft: {
            status: 'complete',
            missing: [],
            unhandled: [],
            steps: [],
            settings: { aiSize: 'large' },
          },
        }),
      });
    }
    if (text.includes('批量删除')) {
      return route.fulfill({
        json: completion({
          message: '不支持批量删除所有书签文件夹。',
          draft: {
            status: 'incomplete',
            missing: [],
            unhandled: ['批量删除所有书签文件夹'],
            steps: [],
          },
        }),
      });
    }
    return route.fulfill({
      json: completion({
        message: '已生成设置调整草案。',
        draft: {
          status: 'complete',
          missing: [],
          unhandled: [],
          steps: [],
          settings: {
            themeMode: 'light',
            searchWidth: 'spacious',
          },
        },
      }),
    });
  });

  await page.goto('/');
  const assistant = await open(page);
  await save(page);

  // 1. Selecting a cold-start shortcut prepares the request without sending it.
  const input = page.getByLabel('管理请求');
  await input.fill('/新增网站');
  const option = assistant.getByTestId('ai-slash-commands').getByRole('option');
  await expect(option).toHaveCount(1);
  await option.click();
  const chip = assistant.getByTestId('ai-slash-chip');
  await expect(chip).toContainText('/新增网站');
  await expect(input).toHaveValue('');
  await expect(input).toBeFocused();
  expect(requests).toBe(0);
  await input.press('Backspace');
  await expect(chip).toHaveCount(0);

  // 2. Interactive create_site category switching in preview card
  await ask(page, '加一个 GitHub 网站');
  const siteCard = assistant.getByLabel('Pel 结果').last();
  await expect(siteCard.getByTestId('ai-site-preview-card')).toBeVisible();
  const categorySelect = siteCard.getByRole('combobox', {
    name: '目标分类',
  });
  await categorySelect.click();
  await page.getByRole('option', { name: 'AI 工具', exact: true }).click();
  await siteCard
    .getByRole('button', { name: '确认并执行', exact: true })
    .click();
  await expect(siteCard).toHaveAttribute('data-ai-state', 'saved');
  await expect(siteCard).toContainText(
    '已在「AI 工具」分类新增网站「GitHub」。',
  );
  await expect(siteCard).not.toContainText('草案 v1');
  await expect(siteCard.getByTestId('ai-site-preview-card')).toBeHidden();
  await siteCard.getByRole('button', { name: '详情', exact: true }).click();
  await expect(siteCard.getByTestId('ai-site-preview-card')).toBeVisible();
  await siteCard.getByRole('button', { name: '收起', exact: true }).click();
  await expect(siteCard.getByTestId('ai-site-preview-card')).toBeHidden();
  const savedNav = await persistedNavigation(page);
  const githubSite = savedNav.catalog.sites.find(
    (s: { name: string }) => s.name === 'GitHub',
  );
  expect(githubSite?.category).toBe('ai');

  // 3. Interactive settings checkbox toggling in preview card
  await ask(page, '换浅色模式并调宽搜索岛');
  const settingsCard = assistant.getByLabel('Pel 结果').last();
  await expect(
    settingsCard.getByTestId('ai-settings-preview-card'),
  ).toBeVisible();
  await expect(settingsCard).toContainText('待确认');
  await expect(settingsCard).not.toContainText('请核对改动，再确认执行。');
  await expect(settingsCard).not.toContainText('查询完成。');
  const searchWidthBox = settingsCard.getByRole('checkbox', {
    name: '启用 搜索岛宽度',
  });
  await expect(searchWidthBox).toBeChecked();
  await searchWidthBox.uncheck();
  await expect(searchWidthBox).not.toBeChecked();
  await expect(
    settingsCard.getByRole('checkbox', { name: '启用 主题' }),
  ).toBeDisabled();
  await settingsCard
    .getByRole('button', { name: '确认并执行', exact: true })
    .click();
  await expect(settingsCard).toHaveAttribute('data-ai-state', 'saved');
  await expect(settingsCard).toContainText('已更新设置：主题改为浅色。');
  await expect(settingsCard).not.toContainText('待确认操作');
  const prefs = await page.evaluate((key) => {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  }, PREFERENCES_KEY);
  expect(prefs?.themeMode).toBe('light');
  expect(prefs?.layout?.searchWidth).toBe('standard');

  // 4. Zero-op rejection renders lightly without heavy draft card shell
  await ask(page, '批量删除所有书签文件夹');
  const zeroOpResult = assistant.getByLabel('Pel 结果').last();
  await expect(zeroOpResult).toContainText('不支持批量删除所有书签文件夹。');
  await expect(zeroOpResult).not.toContainText('操作数量：0');
  await expect(zeroOpResult).not.toHaveClass(/settings-group/);

  // 5. Pel island size (medium -> large -> max) syncs documentElement.dataset.aiSize
  await expect(page.locator('html')).toHaveAttribute('data-ai-size', 'medium');
  await ask(page, '把 Pel 窗口调大一点');
  const largeCard = assistant.getByLabel('Pel 结果').last();
  await largeCard
    .getByRole('button', { name: '确认并执行', exact: true })
    .click();
  await expect(largeCard).toHaveAttribute('data-ai-state', 'saved');
  await expect(largeCard).toContainText('已更新设置：Pel 岛大小改为大。');
  await expect(page.locator('html')).toHaveAttribute('data-ai-size', 'large');

  await ask(page, '把 Pel 窗口调到最大');
  const maxCard = assistant.getByLabel('Pel 结果').last();
  await maxCard
    .getByRole('button', { name: '确认并执行', exact: true })
    .click();
  await expect(maxCard).toHaveAttribute('data-ai-state', 'saved');
  await expect(maxCard).toContainText('已更新设置：Pel 岛大小改为最大。');
  await expect(page.locator('html')).toHaveAttribute('data-ai-size', 'max');
});

test('focus ring modality and Pel island size live preview in appearance settings', async ({
  page,
}) => {
  await fixture(page, true);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.route('https://api.deepseek.com/**', (route) =>
    route.fulfill({
      json: completion({
        message: '已生成设置调整草案。',
        draft: {
          status: 'complete',
          missing: [],
          unhandled: [],
          steps: [],
          settings: { themeMode: 'light' },
        },
      }),
    }),
  );

  await page.goto('/');
  const assistant = await open(page);
  await save(page);

  // 1. Typing + Enter then mouse click sets pointer-modality (no lingering focus ring),
  //    while Tab restores keyboard navigation modality.
  await ask(page, '换浅色模式');
  const card = assistant.getByLabel('Pel 结果').last();
  await card.getByRole('button', { name: '确认并执行', exact: true }).click();
  await expect(card).toHaveAttribute('data-ai-state', 'saved');
  const detailsBtn = card.getByRole('button', { name: '详情', exact: true });
  await detailsBtn.click();
  await expect(page.locator('html')).toHaveAttribute(
    'data-pointer-modality',
    'true',
  );
  await expect(
    card.getByRole('button', { name: '收起', exact: true }),
  ).toBeVisible();

  await page.keyboard.press('Tab');
  await expect(page.locator('html')).not.toHaveAttribute(
    'data-pointer-modality',
    'true',
  );

  // 2. Appearance settings: Pel island size live preview (medium < large < max)
  await page
    .locator('[data-mode-switch]')
    .getByRole('button', { name: '设置', exact: true })
    .click();
  await page.getByRole('button', { name: '主题与布局', exact: true }).click();
  const preview = page.getByTestId('home-preview');
  await expect(preview).toBeVisible();
  await expect(preview.getByLabel('预览模式')).toHaveCount(0);
  const pelPreview = preview.getByTestId('home-preview-pel');
  await expect(pelPreview).toBeHidden();

  await page.getByRole('tab', { name: '布局', exact: true }).click();
  const aiSizeGroup = page.getByRole('region', { name: 'Pel 岛大小' });
  await aiSizeGroup.getByRole('radio', { name: '大', exact: true }).click();
  await expect(pelPreview).toBeVisible();
  await expect(pelPreview).toHaveAttribute('data-preview-ai-size', 'large');
  await expect(preview.getByTestId('home-preview-island')).toHaveCSS(
    'transform',
    'none',
  );
  const largeBox = (await pelPreview.boundingBox())!;

  await aiSizeGroup.getByRole('radio', { name: '中', exact: true }).click();
  await expect(pelPreview).toHaveAttribute('data-preview-ai-size', 'medium');
  const mediumBox = (await pelPreview.boundingBox())!;
  expect(largeBox.width).toBeGreaterThan(mediumBox.width);
  expect(largeBox.height).toBeGreaterThan(mediumBox.height);

  await aiSizeGroup.getByRole('radio', { name: '最大', exact: true }).click();
  await expect(pelPreview).toHaveAttribute('data-preview-ai-size', 'max');
  const maxBox = (await pelPreview.boundingBox())!;
  expect(maxBox.width).toBeGreaterThan(largeBox.width);
  expect(maxBox.height).toBeGreaterThan(largeBox.height);

  // Clicking home-related layout option switches preview back to home
  await page
    .getByRole('region', { name: '搜索岛宽度' })
    .getByRole('radio', { name: '宽敞', exact: true })
    .click();
  await expect(pelPreview).toBeHidden();

  // Switching back to theme tab also returns preview to home
  await aiSizeGroup.getByRole('radio', { name: '大', exact: true }).click();
  await expect(pelPreview).toBeVisible();
  await page.getByRole('tab', { name: '主题', exact: true }).click();
  await expect(pelPreview).toBeHidden();
});

test('Pel auto session title summary and slash command picker', async ({
  page,
}) => {
  await fixture(page, true);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1280, height: 800 });

  let turnCount = 0;
  await page.route('https://api.deepseek.com/**', (route) => {
    turnCount += 1;
    const body =
      turnCount === 1
        ? completion({
            message: '已为你生成设置调整草案。',
            title: '切换浅色主题',
            draft: {
              status: 'complete',
              missing: [],
              unhandled: [],
              steps: [],
              settings: { themeMode: 'light' },
            },
          })
        : completion({
            message: '好的，你可以继续补充需求。',
          });
    return route.fulfill({ json: body });
  });

  await page.goto('/');
  const assistant = await open(page);
  await save(page);

  // 1. Slash command picker: open, filter, Esc dismisses without closing Pel,
  //    ArrowDown + Enter / click inserts template without auto-sending.
  const input = assistant.getByLabel('管理请求');
  await input.fill('/');
  const slashMenu = assistant.getByTestId('ai-slash-commands');
  await expect(slashMenu).toBeVisible();
  const options = slashMenu.getByRole('option');
  await expect(options).toHaveCount(10);
  const slashViewport = slashMenu.locator('[data-slot="scroll-area-viewport"]');
  const fitsChatBounds = () =>
    slashMenu.evaluate((menu) => {
      const pane = menu.closest('.ai-chat-pane')!;
      const header = pane.querySelector('.ai-header')!.getBoundingClientRect();
      const contents = pane.getBoundingClientRect();
      const rect = menu.getBoundingClientRect();
      return (
        rect.top >= header.bottom &&
        rect.bottom <= contents.bottom &&
        rect.height <= 352
      );
    });
  await expect.poll(fitsChatBounds).toBe(true);
  await expect(options.first()).toBeInViewport({ ratio: 1 });
  await input.press('ArrowUp');
  await expect(options.last()).toHaveAttribute('aria-selected', 'true');
  await expect(options.last()).toBeInViewport({ ratio: 1 });
  await expect
    .poll(() => slashViewport.evaluate((node) => node.scrollTop))
    .toBeGreaterThan(0);
  await input.press('ArrowDown');
  await expect(options.first()).toHaveAttribute('aria-selected', 'true');
  await expect(options.first()).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 700, height: 480 });
  await expect.poll(fitsChatBounds).toBe(true);
  await expect(options.first()).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 1280, height: 800 });

  await input.press('Escape');
  await expect(slashMenu).toBeHidden();
  await expect(assistant).toBeVisible();

  await input.fill('/新增');
  await expect(slashMenu).toBeVisible();
  await expect(slashMenu.getByRole('option')).toHaveCount(2);
  await input.press('ArrowDown');
  await input.press('Enter');
  const slashChip = assistant.getByTestId('ai-slash-chip');
  await expect(slashChip).toBeVisible();
  await expect(slashChip).toContainText('/新增分类');
  await expect(input).toHaveValue('');
  await expect(input).toBeFocused();
  await expect(slashMenu).toBeHidden();
  expect(turnCount).toBe(0);

  // Backspace on empty input removes the command chip
  await input.press('Backspace');
  await expect(slashChip).toHaveCount(0);

  await input.fill('/theme');
  await expect(slashMenu.getByRole('option')).toHaveCount(1);
  await slashMenu.getByRole('option').first().click();
  await expect(slashChip).toContainText('/调设置');
  await expect(input).toHaveValue('');
  await expect(input).toBeFocused();
  expect(turnCount).toBe(0);

  // Clicking the chip remove button clears it
  await slashChip.getByRole('button').click();
  await expect(slashChip).toHaveCount(0);

  // Clicking the `/` trigger button opens the slash menu
  await assistant
    .getByRole('button', { name: '快捷指令', exact: true })
    .click();
  await expect(slashMenu).toBeVisible();
  await expect(input).toHaveValue('/');
  await expect(input).toBeFocused();
  await input.press('Escape');
  await expect(slashMenu).toBeHidden();
  await input.fill('');

  // 2. First turn returns summarized title; second turn keeps it without overwriting.
  await ask(page, '请帮我把起始页改成浅色主题，顺便把文字写得更长一点方便验证');
  await expect(assistant.locator('nav[aria-label="历史会话"]')).toContainText(
    '切换浅色主题',
  );

  await ask(page, '再聊聊别的');
  await expect(assistant.locator('nav[aria-label="历史会话"]')).toContainText(
    '切换浅色主题',
  );
  await expect(
    assistant.locator('nav[aria-label="历史会话"]'),
  ).not.toContainText('再聊聊别的');
});

test('Pel batch 2 UX polish: theme reveal, clean header menu, and delete dialog', async ({
  page,
}) => {
  await fixture(page, true);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.route('https://api.deepseek.com/**', (route) =>
    route.fulfill({
      json: completion({
        message: '已准备切换到浅色主题。',
        title: '切换浅色主题',
        draft: {
          status: 'complete',
          missing: [],
          unhandled: [],
          steps: [],
          settings: { themeMode: 'light' },
        },
      }),
    }),
  );
  await page.addInitScript(() => {
    let calls = 0;
    const orig = document.startViewTransition?.bind(document);
    (
      window as unknown as { __themeTransitionCalls?: number }
    ).__themeTransitionCalls = 0;
    document.startViewTransition = ((cb: () => void | Promise<void>) => {
      calls += 1;
      (
        window as unknown as { __themeTransitionCalls?: number }
      ).__themeTransitionCalls = calls;
      if (orig) return orig(cb);
      const done = Promise.resolve(cb());
      return {
        ready: done,
        finished: done,
        updateCallbackDone: done,
        skipTransition() {},
      } as unknown as ViewTransition;
    }) as typeof document.startViewTransition;
  });

  await page.goto('/');
  const assistant = await open(page);
  await save(page);

  // 1. Desktop `···` menu has `Pel 设置` and no duplicate `历史会话` / `新建会话`
  await assistant.getByRole('button', { name: '更多 Pel 选项' }).click();
  const menu = page.getByRole('menu');
  await expect(menu.getByRole('menuitem', { name: 'Pel 设置' })).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: '历史会话' })).toHaveCount(0);
  await expect(menu.getByRole('menuitem', { name: '新建会话' })).toHaveCount(0);
  await page.keyboard.press('Escape');

  // 2. Confirming a theme change invokes Circle Reveal (`startViewTransition`)
  await ask(page, '换浅色主题');
  const card = assistant.getByLabel('Pel 结果').last();
  await card.getByRole('button', { name: '确认并执行', exact: true }).click();
  await expect(card).toHaveAttribute('data-ai-state', 'saved');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  const revealCalls = await page.evaluate(
    () =>
      (window as unknown as { __themeTransitionCalls?: number })
        .__themeTransitionCalls ?? 0,
  );
  expect(revealCalls).toBeGreaterThanOrEqual(1);

  // 3. Deleting a session opens centered Dialog; Cancel keeps, Confirm removes
  await showHistory(page);
  const sessionRow = assistant
    .locator('nav[aria-label="历史会话"] > div')
    .first();
  await sessionRow
    .getByRole('button', { name: '会话选项：切换浅色主题' })
    .click();
  await page.getByRole('menuitem', { name: '删除会话' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('删除会话');
  await expect(dialog).toContainText('确定删除「切换浅色主题」吗？');
  await dialog.getByRole('button', { name: '取消', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(assistant.locator('nav[aria-label="历史会话"]')).toContainText(
    '切换浅色主题',
  );

  await sessionRow
    .getByRole('button', { name: '会话选项：切换浅色主题' })
    .click();
  await page.getByRole('menuitem', { name: '删除会话' }).click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: '确认删除', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(
    assistant.locator('nav[aria-label="历史会话"]'),
  ).not.toContainText('切换浅色主题');
});

test('Pel English no-change and incomplete drafts use localized guidance', async ({
  page,
}) => {
  await fixture(page);
  await page.addInitScript(
    ({ key, value }) => {
      localStorage.setItem(key, JSON.stringify(value));
      sessionStorage.setItem('test-only-ai-key', 'test-only-fake-key');
    },
    {
      key: PREFERENCES_KEY,
      value: {
        schemaVersion: 2,
        onboardingCompleted: true,
        language: 'en',
        navigation: {
          catalog: {
            categories: [{ id: 'work', name: 'Research', order: 0 }],
            sites: [
              {
                id: 'github',
                name: 'GitHub',
                url: 'https://github.com/',
                category: 'work',
                order: 0,
                logo: { type: 'brand', id: 'github' },
              },
            ],
          },
        },
      },
    },
  );
  const replies = [
    {
      message: 'I checked the Research category.',
      draft: discuss(
        intent({
          action: 'match_site_icons',
          target: '',
          category: 'Research',
        }),
      ).draft,
    },
    {
      message: 'I checked the current language.',
      draft: {
        status: 'complete',
        missing: [],
        unhandled: [],
        settings: { language: 'en' },
      },
    },
    {
      message: 'I need one detail before proceeding.',
      draft: {
        status: 'incomplete',
        missing: ['Which category should I use?'],
        unhandled: ['Fetch titles from the web'],
      },
    },
  ];
  await mockDiscussion(page, () => replies.shift());
  await page.goto('/');
  const assistant = await open(page);
  const read = () =>
    page.evaluate((key) => localStorage.getItem(key), PREFERENCES_KEY);
  const before = await read();
  const result = assistant.getByLabel('Pel result').last();
  const submit = async (text: string) => {
    await assistant.getByLabel('Manage request', { exact: true }).fill(text);
    await assistant
      .getByRole('button', { name: 'Send request', exact: true })
      .click();
    await expect(result).toHaveAttribute('data-ai-state', 'ready');
    await expect(result.getByRole('alert')).toHaveCount(0);
    await expect(
      result.getByRole('button', { name: 'Confirm and run', exact: true }),
    ).toHaveCount(0);
    await expect(result).not.toContainText('Operation failed. Try again.');
  };
  await submit('Match brand icons for Research');
  await expect(result).toContainText(
    'These sites already have icons. Nothing changed.',
  );
  await submit('Keep the interface in English');
  await expect(result).toContainText('These settings are already in use.');
  await submit('Add the site and fetch its title from the web');
  await expect(result).toContainText(
    'Information needed: Which category should I use?',
  );
  await expect(result).toContainText(
    'Unhandled request: Fetch titles from the web',
  );
  await expect(result).not.toContainText(
    /待补充：|未处理要求：|草案操作数量：/u,
  );
  expect(await read()).toBe(before);
});

test('Pel match_site_icons previews matches with checkboxes, skips existing logos, and applies atomically', async ({
  page,
}) => {
  await fixture(page, false);
  await page.addInitScript((key) => {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : { version: 2 };
    parsed.navigation = {
      ...(parsed.navigation ?? {}),
      categoryOrder: ['work'],
      siteOrder: { work: ['gh', 'vc', 'nt', 'unk'] },
      catalog: {
        categories: [{ id: 'work', name: '工作', order: 0 }],
        sites: [
          {
            id: 'gh',
            name: 'GitHub',
            url: 'https://github.com',
            category: 'work',
            order: 0,
            mark: 'G',
            tone: 'neutral',
          },
          {
            id: 'vc',
            name: 'Vercel',
            url: 'https://vercel.com',
            category: 'work',
            order: 1,
            mark: 'V',
            tone: 'neutral',
          },
          {
            id: 'nt',
            name: 'Notion',
            url: 'https://www.notion.so',
            category: 'work',
            order: 2,
            mark: 'N',
            tone: 'neutral',
            logo: { type: 'lucide', id: 'star' },
          },
          {
            id: 'unk',
            name: 'Unknown',
            url: 'https://unknown-example-site.invalid',
            category: 'work',
            order: 3,
            mark: 'U',
            tone: 'neutral',
          },
        ],
      },
    };
    localStorage.setItem(key, JSON.stringify(parsed));
  }, PREFERENCES_KEY);

  await mockDiscussion(page, () => ({
    message: '已为你从本地品牌图标库扫描匹配结果，确认后将应用。',
    title: '匹配网站品牌图标',
    draft: {
      status: 'complete',
      missing: [],
      unhandled: [],
      steps: [
        {
          key: 's1',
          dependsOn: [],
          intent: {
            action: 'match_site_icons',
            scope: 'sites',
            target: '',
            category: '',
            name: '',
            url: '',
            emptyOnly: false,
          },
        },
      ],
    },
  }));

  await page.goto('/');
  const assistant = await open(page);
  await save(page);
  await ask(page, '帮我给现有网站匹配图标');

  const card = assistant.getByLabel('Pel 结果').last();
  await expect(card).toHaveAttribute('data-ai-state', 'pending');
  const previewCard = card.getByTestId('ai-icon-match-preview-card');
  await expect(previewCard.locator('[data-slot="scroll-area"]')).toHaveCount(1);
  await expect(previewCard.locator('ul')).not.toHaveClass(/overflow-y-auto/);
  await expect(previewCard).toContainText(
    '匹配到 2 个，其余 1 个本地库未收录保持不变（已设图标的 1 个已跳过）',
  );
  const ghBox = previewCard.getByRole('checkbox', { name: '应用 GitHub 图标' });
  const vcBox = previewCard.getByRole('checkbox', { name: '应用 Vercel 图标' });
  await expect(ghBox).toBeChecked();
  await expect(vcBox).toBeChecked();
  await vcBox.uncheck();

  await card.getByRole('button', { name: '确认并执行', exact: true }).click();
  await expect(card).toHaveAttribute('data-ai-state', 'saved');

  const stored = await page.evaluate((key) => {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  }, PREFERENCES_KEY);
  const sitesById = new Map(
    stored.navigation.catalog.sites.map((s: { id: string; logo?: unknown }) => [
      s.id,
      s,
    ]),
  );
  expect((sitesById.get('gh') as { logo?: unknown }).logo).toEqual({
    type: 'brand',
    id: 'github',
  });
  expect((sitesById.get('vc') as { logo?: unknown }).logo).toBeUndefined();
  expect((sitesById.get('nt') as { logo?: unknown }).logo).toEqual({
    type: 'lucide',
    id: 'star',
  });
});

test('Pel first-message send keeps history closed and animates composer FLIP when motion is enabled', async ({
  page,
}) => {
  await fixture(page, true);
  await mockDiscussion(page, () => ({
    message: '已收到。',
    title: '首次对话测试',
  }));

  await page.goto('/');
  const assistant = await open(page);
  await save(page);

  await expect(assistant).not.toHaveAttribute('data-sidebar-animated', 'true');
  await expect(assistant).toHaveAttribute('data-sidebar-open', 'false');

  await page.evaluate(() => {
    const orig = Element.prototype.animate;
    (window as unknown as { __composerFlips?: number }).__composerFlips = 0;
    Element.prototype.animate = function (...args) {
      if (
        this instanceof HTMLElement &&
        this.classList.contains('ai-composer')
      ) {
        (window as unknown as { __composerFlips?: number }).__composerFlips =
          ((window as unknown as { __composerFlips?: number })
            .__composerFlips ?? 0) + 1;
      }
      return orig.apply(this, args);
    };
  });

  await ask(page, '你好 Pel');

  await expect(assistant).toHaveAttribute('data-sidebar-open', 'false');
  await expect(assistant).not.toHaveAttribute('data-sidebar-animated');
  const flips = await page.evaluate(
    () =>
      (window as unknown as { __composerFlips?: number }).__composerFlips ?? 0,
  );
  expect(flips).toBeGreaterThanOrEqual(1);
});

test('session switch animates message flow and empty state smoothly without replaying on follow-up messages or reduced motion', async ({
  page,
}) => {
  await fixture(page, true);
  await mockDiscussion(page, () => ({
    message: '已收到。',
    title: '会话动效测试',
  }));

  await page.goto('/');
  const assistant = await open(page);
  await save(page);

  await page.evaluate(() => {
    const orig = Element.prototype.animate;
    const log: Array<{ target: string; duration: number | undefined }> = [];
    (window as unknown as { __sessionAnims?: typeof log }).__sessionAnims = log;
    Element.prototype.animate = function (keyframes, options) {
      if (this instanceof HTMLElement) {
        const duration =
          typeof options === 'number'
            ? options
            : typeof options?.duration === 'number'
              ? options.duration
              : undefined;
        if (this.hasAttribute('data-ai-message-flow'))
          log.push({ target: 'message-flow', duration });
        else if (this.classList.contains('ai-empty'))
          log.push({ target: 'empty', duration });
      }
      return orig.call(this, keyframes, options);
    };
  });

  // 1. Empty -> first message animates message flow (240ms) without residual styles.
  await ask(page, '第一条消息');
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (
            window as unknown as {
              __sessionAnims?: Array<{ target: string }>;
            }
          ).__sessionAnims?.filter((a) => a.target === 'message-flow').length ??
          0,
      ),
    )
    .toBe(1);
  await expect
    .poll(() =>
      page.evaluate(() => {
        const flow = document.querySelector<HTMLElement>(
          '[data-ai-message-flow]',
        )!;
        return (
          flow.getAnimations().length === 0 &&
          flow.style.opacity === '' &&
          flow.style.transform === ''
        );
      }),
    )
    .toBe(true);

  // 2. Follow-up message in the same session must not replay message-flow entrance.
  await ask(page, '第二条消息');
  const countAfterFollowUp = await page.evaluate(
    () =>
      (
        window as unknown as {
          __sessionAnims?: Array<{ target: string }>;
        }
      ).__sessionAnims?.filter((a) => a.target === 'message-flow').length ?? 0,
  );
  expect(countAfterFollowUp).toBe(1);

  // 3. History -> New session animates empty heading (220ms).
  await page.getByRole('button', { name: '新建会话', exact: true }).click();
  await expect(assistant.getByText('想整理什么？')).toBeVisible();
  const emptyLog = await page.evaluate(
    () =>
      (
        window as unknown as {
          __sessionAnims?: Array<{ target: string; duration?: number }>;
        }
      ).__sessionAnims ?? [],
  );
  expect(
    emptyLog.filter((a) => a.target === 'empty' && a.duration === 220),
  ).toHaveLength(1);
  await expect
    .poll(() =>
      page.evaluate(() => {
        const empty = document.querySelector<HTMLElement>('.ai-empty')!;
        return (
          empty.getAnimations().length === 0 &&
          empty.style.opacity === '' &&
          empty.style.transform === ''
        );
      }),
    )
    .toBe(true);

  await showHistory(page);
  // 4. New session -> saved history conversation animates message-flow (240ms).
  await assistant
    .getByRole('button', { name: '会话动效测试', exact: true })
    .click();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (
            window as unknown as {
              __sessionAnims?: Array<{ target: string }>;
            }
          ).__sessionAnims?.filter((a) => a.target === 'message-flow').length ??
          0,
      ),
    )
    .toBe(2);

  // 5. Reduced motion skips entrance animations.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const beforeReduced = await page.evaluate(
    () =>
      (window as unknown as { __sessionAnims?: unknown[] }).__sessionAnims
        ?.length ?? 0,
  );
  await page.getByRole('button', { name: '新建会话', exact: true }).click();
  await assistant
    .getByRole('button', { name: '会话动效测试', exact: true })
    .click();
  const afterReduced = await page.evaluate(
    () =>
      (window as unknown as { __sessionAnims?: unknown[] }).__sessionAnims
        ?.length ?? 0,
  );
  expect(afterReduced).toBe(beforeReduced);
});

test('Pel UI supports multi-step local deletes with destructive warning, dependency-aware unchecking, and chat-text non-execution', async ({
  page,
}) => {
  await fixture(page);
  const workNav = structuredClone(navigation);
  workNav.catalog!.categories = [{ id: 'work', name: '工作', order: 0 }];
  workNav.catalog!.sites = [
    {
      ...navigation.catalog!.sites[0]!,
      id: 'w1',
      name: 'GitHub',
      url: 'https://github.com',
      category: 'work',
      order: 0,
    },
    {
      ...navigation.catalog!.sites[0]!,
      id: 'w2',
      name: 'Figma',
      url: 'https://figma.com',
      category: 'work',
      order: 1,
    },
    {
      ...navigation.catalog!.sites[0]!,
      id: 'w3',
      name: 'Notion',
      url: 'https://notion.so',
      category: 'work',
      order: 2,
    },
  ];
  await page.addInitScript(
    ({ key, nav }) => {
      if (!localStorage.getItem(key))
        localStorage.setItem(
          key,
          JSON.stringify({
            schemaVersion: 2,
            navigation: nav,
            onlineSuggestions: false,
          }),
        );
    },
    { key: PREFERENCES_KEY, nav: workNav },
  );
  await page.goto('/');
  await open(page);
  await save(page);
  const initialNav = await persistedNavigation(page);
  const workCat = initialNav.catalog!.categories.find(
    (c: { name: string }) => c.name === '工作',
  )!;
  const workSites = initialNav.catalog!.sites.filter(
    (s: { category: string }) => s.category === workCat.id,
  );
  expect(workSites).toHaveLength(3);
  const targetSites = workSites;

  await mockDiscussion(page, () => ({
    message: '已整理删除工作分类及内部网站的计划，请确认。',
    query: null,
    draft: {
      status: 'complete',
      missing: [],
      unhandled: [],
      steps: [
        ...targetSites.map((s: { name: string }, i: number) => ({
          key: `s${i + 1}`,
          dependsOn: [],
          intent: intent({
            action: 'delete_site',
            scope: 'sites',
            target: s.name,
            category: '工作',
            name: '',
            url: '',
          }),
        })),
        {
          key: `s${targetSites.length + 1}`,
          dependsOn: targetSites.map((_: unknown, i: number) => `s${i + 1}`),
          intent: intent({
            action: 'delete_category',
            scope: 'categories',
            target: '工作',
            category: '',
            name: '',
            url: '',
          }),
        },
      ],
    },
  }));

  await ask(page, '删除工作分类下的所有网站并删除工作分类');
  const assistant = page.getByRole('region', { name: 'Pel 对话' });
  const warning = assistant.getByTestId('ai-delete-warning');
  await expect(warning).toBeVisible();
  await expect(warning).toContainText('3 个网站');
  await expect(warning).toContainText('1 个分类');
  await expect(warning).toContainText('无法撤销');

  const confirmBtn = assistant.getByRole('button', { name: '确认并执行' });
  await expect(confirmBtn).toBeEnabled();
  await expect(confirmBtn).toHaveAttribute('data-variant', 'destructive');

  // Typing "确认删除" in chat never executes any write.
  await page.getByLabel('管理请求').fill('确认删除');
  const afterTypingNav = await persistedNavigation(page);
  expect(
    afterTypingNav.catalog!.sites.filter(
      (s: { category: string }) => s.category === workCat.id,
    ).length,
  ).toBe(workSites.length);
  await page.getByLabel('管理请求').fill('');

  const checkboxes = assistant
    .getByRole('list', { name: '多步骤计划' })
    .locator('input[type="checkbox"]');
  await expect(checkboxes).toHaveCount(targetSites.length + 1);

  // Unchecking the 3rd delete_site step automatically unchecks & disables delete_category.
  await checkboxes.nth(2).uncheck();
  await expect(checkboxes.nth(3)).not.toBeChecked();
  await expect(checkboxes.nth(3)).toBeDisabled();
  await expect(assistant).toContainText('依赖已取消：步骤 3');
  await expect(warning).toContainText('2 个网站');
  await expect(warning).not.toContainText('1 个分类');

  // Unchecking all remaining steps disables the Confirm button.
  await checkboxes.nth(0).uncheck();
  await checkboxes.nth(1).uncheck();
  await expect(confirmBtn).toBeDisabled();
  await expect(assistant).toContainText('请至少保留 1 个操作步骤');

  // Re-check first 2 delete_site steps and confirm execution.
  await checkboxes.nth(0).check();
  await checkboxes.nth(1).check();
  await expect(confirmBtn).toBeEnabled();
  await confirmBtn.click();

  await expect(assistant).toContainText('改动已保存');
  const finalNav = await persistedNavigation(page);
  expect(
    finalNav.catalog!.sites.some(
      (s: { id: string }) => s.id === targetSites[0].id,
    ),
  ).toBe(false);
  expect(
    finalNav.catalog!.sites.some(
      (s: { id: string }) => s.id === targetSites[1].id,
    ),
  ).toBe(false);
  expect(
    finalNav.catalog!.sites.some(
      (s: { id: string }) => s.id === targetSites[2].id,
    ),
  ).toBe(true);
  expect(
    finalNav.catalog!.categories.some(
      (c: { id: string }) => c.id === workCat.id,
    ),
  ).toBe(true);
});

test('Pel UI supports 6-step plans in ScrollArea and executes single-step when only 1 step remains checked', async ({
  page,
}) => {
  await fixture(page);
  await page.addInitScript(
    ({ key, nav }) => {
      if (!localStorage.getItem(key))
        localStorage.setItem(
          key,
          JSON.stringify({
            schemaVersion: 2,
            navigation: nav,
            onlineSuggestions: false,
          }),
        );
    },
    { key: PREFERENCES_KEY, nav: navigation },
  );
  await page.goto('/');
  await open(page);
  await save(page);
  await mockDiscussion(page, () => ({
    message: '已生成 6 步新建分类计划。',
    query: null,
    draft: {
      status: 'complete',
      missing: [],
      unhandled: [],
      steps: Array.from({ length: 6 }, (_, i) => ({
        key: `s${i + 1}`,
        dependsOn: [],
        intent: intent({
          action: 'create_category',
          scope: 'categories',
          target: '',
          category: '',
          name: `批量分类${i + 1}`,
        }),
      })),
    },
  }));

  await ask(page, '新建 6 个分类');
  const assistant = page.getByRole('region', { name: 'Pel 对话' });
  const list = assistant.getByRole('list', { name: '多步骤计划' });
  await expect(
    list.locator('xpath=ancestor::*[@data-slot="scroll-area"][1]'),
  ).toBeVisible();
  const checkboxes = list.locator('input[type="checkbox"]');
  await expect(checkboxes).toHaveCount(6);

  for (let i = 1; i < 6; i++) {
    await checkboxes.nth(i).uncheck();
  }
  const confirmBtn = assistant.getByRole('button', { name: '确认并执行' });
  await expect(confirmBtn).toBeEnabled();
  await expect(confirmBtn).toHaveAttribute('data-variant', 'default');
  await confirmBtn.click();

  await expect(assistant).toContainText('改动已保存');
  const finalNav = await persistedNavigation(page);
  expect(
    finalNav.catalog!.categories.some(
      (c: { name: string }) => c.name === '批量分类1',
    ),
  ).toBe(true);
  expect(
    finalNav.catalog!.categories.some(
      (c: { name: string }) => c.name === '批量分类2',
    ),
  ).toBe(false);
});

test('Pel Phase 2: aiShareBookmarks defaults off, sends bookmark context when enabled, shows rename diffs, and exposes 4 new slash commands', async ({
  page,
}) => {
  await fixture(page);
  await page.addInitScript(
    ({ key, nav }) => {
      if (!localStorage.getItem(key))
        localStorage.setItem(
          key,
          JSON.stringify({
            schemaVersion: 2,
            navigation: nav,
            onlineSuggestions: false,
          }),
        );
    },
    { key: PREFERENCES_KEY, nav: navigation },
  );
  const seenBodies: string[] = [];
  await page.route('https://api.deepseek.com/**', async (route) => {
    const body = route.request().postData() ?? '';
    seenBodies.push(body);
    await route.fulfill({
      json: {
        choices: [
          {
            finish_reason: 'tool_calls',
            message: {
              tool_calls: [
                {
                  type: 'function',
                  function: {
                    name: 'discuss_navigation',
                    arguments: JSON.stringify({
                      message: '已生成 AI 优化重命名与文件夹整理计划。',
                      query: null,
                      draft: {
                        status: 'complete',
                        missing: [],
                        unhandled: [],
                        steps: [
                          {
                            key: 's1',
                            dependsOn: [],
                            intent: intent({
                              action: 'create_bookmark_folder',
                              scope: 'bookmarks',
                              target: '',
                              category: '书签工具栏',
                              name: '精选开发',
                            }),
                          },
                          {
                            key: 's2',
                            dependsOn: ['s1'],
                            intent: intent({
                              action: 'move_bookmark',
                              scope: 'bookmarks',
                              target: 'React',
                              category: '@step:s1',
                            }),
                          },
                          {
                            key: 's3',
                            dependsOn: [],
                            intent: intent({
                              action: 'edit_bookmark',
                              scope: 'bookmarks',
                              target: 'MDN Web Docs',
                              name: 'MDN 文档',
                            }),
                          },
                        ],
                      },
                    }),
                  },
                },
              ],
            },
          },
        ],
      },
    });
  });

  await page.goto('/');
  await open(page);
  await save(page);

  // 1. Verify 4 new slash commands appear in composer picker
  const composer = page.getByLabel('管理请求');
  await composer.fill('/');
  const slashMenu = page.getByTestId('ai-slash-commands');
  await expect(slashMenu).toBeVisible();
  for (const cmd of ['/整理书签', '/精简名称', '/查找重复', '/导入书签']) {
    await expect(slashMenu).toContainText(cmd);
  }
  await composer.fill('');

  // 2. With aiShareBookmarks off (default), request does NOT carry bookmark catalog
  await ask(page, '整理并精简我的书签名称');
  expect(seenBodies[0]).not.toContain('共享的原生书签目录摘要');

  // Verify rename diff ("MDN Web Docs → MDN 文档") in draft preview
  const assistant = page.getByRole('region', { name: 'Pel 对话' });
  await expect(assistant).toContainText('MDN Web Docs');
  await expect(assistant).toContainText('MDN 文档');

  // 3. Enable aiShareBookmarks in Pel Settings and verify bookmark context is sent
  await page.getByRole('button', { name: '更多 Pel 选项' }).click();
  await page.getByRole('menuitem', { name: 'Pel 设置' }).click();
  const shareBmSwitch = page.getByRole('switch', {
    name: '共享书签目录给 Pel',
  });
  await expect(shareBmSwitch).not.toBeChecked();
  await shareBmSwitch.click();
  await expect(shareBmSwitch).toBeChecked();

  await open(page);
  await ask(page, '再次整理书签');
  expect(seenBodies[1]).toContain('共享的原生书签目录摘要');
  expect(seenBodies[1]).toContain('MDN Web Docs');
});

test('Pel 20-step bookmark plan saves history cleanly and prevents right-edge dependency badge clipping in ScrollArea', async ({
  page,
}) => {
  await fixture(page, true);
  await page.addInitScript(
    ({ key, nav }) => {
      if (!localStorage.getItem(key))
        localStorage.setItem(
          key,
          JSON.stringify({
            schemaVersion: 2,
            navigation: nav,
            onlineSuggestions: false,
          }),
        );
    },
    { key: PREFERENCES_KEY, nav: navigation },
  );
  await mockDiscussion(page, () => ({
    message: '已生成 20 步归档与分类计划。',
    query: null,
    draft: {
      status: 'complete',
      missing: [],
      unhandled: [],
      steps: [
        {
          key: 's1',
          dependsOn: [],
          intent: intent({
            action: 'create_bookmark_folder',
            scope: 'bookmarks',
            target: '',
            category: '工作空间',
            name: '浪潮内部系统与研发常用资源归档目录',
          }),
        },
        {
          key: 's2',
          dependsOn: ['s1'],
          intent: intent({
            action: 'move_bookmark',
            scope: 'bookmarks',
            target: 'React',
            category: '@step:s1',
          }),
        },
        ...Array.from({ length: 18 }, (_, i) => ({
          key: `s${i + 3}`,
          dependsOn: ['s1'],
          intent: intent({
            action: 'create_category',
            scope: 'categories',
            target: '',
            category: '',
            name: `归档分类-${i + 1}`,
          }),
        })),
      ],
    },
  }));

  await page.goto('/');
  await open(page);
  await save(page);
  await ask(page, '新建浪潮内部系统目录并整理 20 步');

  const assistant = page.getByRole('region', { name: 'Pel 对话' });
  const list = assistant.getByRole('list', { name: '多步骤计划' });
  await expect(list.locator('li')).toHaveCount(20);
  await expect(page.getByText('历史数据无法识别')).toHaveCount(0);
  await expect(page.getByText('历史未保存')).toHaveCount(0);

  const viewport = list.locator(
    'xpath=ancestor::*[@data-slot="scroll-area-viewport"][1]',
  );
  await expect(viewport).toBeVisible();
  const secondItem = list.locator('li').nth(1);
  const depBadge = secondItem.getByText('依赖：步骤 1');
  await expect(depBadge).toBeVisible();

  const [viewportBox, badgeBox] = await Promise.all([
    viewport.boundingBox(),
    depBadge.boundingBox(),
  ]);
  expect(viewportBox).not.toBeNull();
  expect(badgeBox).not.toBeNull();
  expect(badgeBox!.x + badgeBox!.width).toBeLessThanOrEqual(
    viewportBox!.x + viewportBox!.width + 1,
  );
});

test('Pel upgrade streams thinking without DONE and renders a Markdown discussion', async ({
  page,
}) => {
  await fixture(page);
  await page.addInitScript(
    ({ body, secret }) => {
      sessionStorage.setItem('test-only-ai-key', secret);
      const original = window.fetch.bind(window);
      window.fetch = async (input, init) => {
        if (input !== 'https://api.deepseek.com/chat/completions')
          return original(input, init);
        Reflect.set(window, 'pelRequest', JSON.parse(String(init?.body)));
        const enc = new TextEncoder();
        const chunk = (delta: unknown, finish_reason: string | null = null) =>
          'data: ' +
          JSON.stringify({ choices: [{ delta, finish_reason }] }) +
          '\r\n\r\n';
        const response = new ReadableStream<Uint8Array>({
          start(controller) {
            const first = enc.encode(
              ': keep-alive\r\n\r\n' +
                chunk({
                  reasoning_content: '先比较两种归类方式。',
                  extra: true,
                }),
            );
            controller.enqueue(first.slice(0, first.length - 11));
            controller.enqueue(first.slice(first.length - 11));
            Reflect.set(window, 'finishPelResponse', () => {
              const tool = (fn: Record<string, string>, type?: string) =>
                chunk({ tool_calls: [{ index: 0, type, function: fn }] });
              controller.enqueue(
                enc.encode(
                  tool(
                    {
                      name: 'discuss_navigation',
                      arguments: body.slice(0, 25),
                    },
                    'function',
                  ) +
                    tool({ arguments: body.slice(25) }) +
                    chunk({}, 'tool_calls') +
                    'data: {"choices":[],"usage":{"completion_tokens":20,"extra":7}}\n\n',
                ),
              );
              controller.close();
            });
          },
        });
        return new Response(response, {
          headers: { 'Content-Type': 'text/event-stream' },
        });
      };
    },
    {
      secret,
      body: JSON.stringify({
        message:
          '## 整理思路\n\n- **按用途**归类\n- 阅读时用 \x60稍后阅读\x60\n\n1. 先整理一组\n2. 再处理其余\n\n[示例](https://example.com) [无效链接](javascript:alert%281%29) <img src=x>',
      }),
    },
  );
  await page.goto('/');
  const settings = await openAiSettings(page);
  await expect(
    settings.getByRole('switch', { name: '深度思考' }),
  ).toBeChecked();
  await openAiFromSettings(page);

  await ask(page, '书签太乱了，怎么整理？');
  const result = page.getByLabel('Pel 结果').last();
  const reasoning = result.getByRole('button', { name: '思考过程' });
  await expect(result.getByText('思考中…')).toBeVisible();
  await expect(reasoning).toHaveAttribute('aria-expanded', 'false');
  await reasoning.click();
  await expect(result.getByText('先比较两种归类方式。')).toBeVisible();
  expect(
    await page.evaluate(() => Reflect.get(window, 'pelRequest')),
  ).toMatchObject({
    stream: true,
    thinking: { type: 'enabled' },
    max_tokens: 24000,
  });
  expect(
    await page.evaluate(() => Reflect.get(window, 'pelRequest').temperature),
  ).toBeUndefined();
  await page.evaluate(() => Reflect.get(window, 'finishPelResponse')());

  await expect(result).toHaveAttribute('data-ai-state', 'ready');
  await expect(reasoning).toHaveAttribute('aria-expanded', 'false');
  await expect(reasoning).toBeFocused();
  await expect(result.getByRole('heading', { name: '整理思路' })).toBeVisible();
  await expect(result.locator('ul li strong')).toHaveText('按用途');
  await expect(result.locator('ul li code')).toHaveText('稍后阅读');
  await expect(result.locator('ol li')).toHaveCount(2);
  await expect(result.getByRole('link')).toHaveCount(1);
  await expect(result.getByRole('link', { name: '示例' })).toHaveAttribute(
    'href',
    'https://example.com/',
  );
  await expect(result.locator('img')).toHaveCount(0);
  await expect(result.getByRole('button', { name: '确认并执行' })).toHaveCount(
    0,
  );
});

test('Pel upgrade restores the reply and readonly compact steps after saving', async ({
  page,
}) => {
  await fixture(page, true);
  await page.addInitScript(
    (key) => sessionStorage.setItem('test-only-ai-key', key),
    secret,
  );
  const reply = {
    message: '我会这样整理：\n\n- **新建归档分类**\n- 加入示例网站',
    draft: {
      status: 'complete',
      steps: [
        {
          key: 's1',
          dependsOn: [],
          intent: intent({
            action: 'create_category',
            scope: 'categories',
            target: '',
            name: '新归档分类',
          }),
        },
        {
          key: 's2',
          dependsOn: ['s1'],
          intent: intent({
            action: 'create_site',
            target: '',
            name: '示例网站',
            category: '@step:s1',
            url: 'https://example.com/',
          }),
        },
      ],
    },
  };
  await page.route('https://api.deepseek.com/**', async (route) => {
    expect(route.request().postDataJSON()).toMatchObject({
      stream: true,
      thinking: { type: 'disabled' },
      max_tokens: 12000,
      temperature: 0,
    });
    await route.fulfill({ json: completion(reply) });
  });
  await page.goto('/');
  const settings = await openAiSettings(page);
  const thinking = settings.getByRole('switch', { name: '深度思考' });
  await thinking.click();
  await expect(thinking).not.toBeChecked();
  await openAiFromSettings(page);
  await ask(page, '新建新归档分类，加入示例网站 https://example.com/');
  const result = page.getByLabel('Pel 结果').last();
  await expect(result).toHaveAttribute('data-ai-state', 'pending');
  await expect(result.locator('li strong')).toHaveText('新建归档分类');
  await expect(result).not.toContainText('@step:s1');
  await result.getByRole('button', { name: '确认并执行' }).click();
  await expect(result).toHaveAttribute('data-ai-state', 'saved');
  await returnToSearch(page);
  await page.reload();
  await open(page);

  const history = page.getByRole('region', { name: '聊天历史' });
  await expect(history.locator('li strong')).toHaveText('新建归档分类');
  await history.getByRole('button', { name: '详情', exact: true }).click();
  const rows = history.locator('[data-ai-compact-step]');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(1)).toContainText('新归档分类');
  await expect(rows.nth(1)).toContainText('https://example.com/');
  await expect(rows.nth(1)).toContainText('已核验保存');
  await expect(history).not.toContainText(/@step:s1|依赖：s1|预计影响/u);
  await expect(history.getByRole('checkbox')).toHaveCount(0);
  await expect(history.getByRole('button', { name: '确认并执行' })).toHaveCount(
    0,
  );
  const reopenedSettings = await openAiSettings(page);
  await expect(
    reopenedSettings.getByRole('switch', { name: '深度思考' }),
  ).not.toBeChecked();
});

test('Pel rich UI and usage stats preserves the live session and continues restored quick replies', async ({
  page,
}) => {
  await fixture(page, true, false, true);
  const longTitle = '开发文档与接口说明'.repeat(24);
  const siteName = '接口指南'.repeat(29);
  const categoryName = '技术文档'.repeat(15);
  const siteUrl = 'https://docs.example.com/' + 'documentation-'.repeat(40);
  await page.setViewportSize({ width: 1600, height: 790 });
  await page.addInitScript(
    ({ secret, key }) => {
      sessionStorage.setItem('test-only-ai-key', secret);
      if (!localStorage.getItem(key))
        localStorage.setItem(
          key,
          JSON.stringify({
            schemaVersion: 2,
            onboardingCompleted: true,
            layout: { aiSize: 'max' },
          }),
        );
    },
    { secret, key: PREFERENCES_KEY },
  );
  const sent: string[] = [];
  let releaseFollowUp!: () => void;
  const followUp = new Promise<void>((resolve) => {
    releaseFollowUp = resolve;
  });
  await page.route('https://api.deepseek.com/**', async (route) => {
    const body = route.request().postDataJSON();
    expect(body).toMatchObject({
      stream: true,
      stream_options: { include_usage: true },
    });
    sent.push(body.messages.at(-1).content);
    if (sent.length === 1) {
      await route.fulfill({
        json: {
          ...completion({
            message: '这些网站适合按用途归类。',
            draft: null,
            overview: {
              metrics: [
                { label: '网站', value: '26' },
                { label: '长标题', value: '4' },
                { label: '重复', value: '0' },
                { label: '其他网站', value: '0' },
              ],
              groups: [
                {
                  title: '工作',
                  items: [
                    '文档',
                    '设计',
                    '代码',
                    '项目',
                    '参考',
                    longTitle,
                    ...Array.from({ length: 19 }, (_, i) => '资料 ' + (i + 1)),
                  ].map((name) => ({
                    name,
                    url: 'https://oripel.example/path',
                    ...(name === longTitle ? { badge: '标题过长' } : {}),
                  })),
                },
                {
                  title: '学习',
                  items: [{ name: '课程目录' }],
                },
              ],
            },
            options: [
              {
                title: '按用途整理',
                summary: '先把相同用途放在一起。',
                prompt: '我选按用途整理',
                recommended: true,
              },
            ],
            suggestions: [{ label: '查看网址', prompt: '列出网址' }],
          }),
          usage: {
            prompt_tokens: 1000,
            completion_tokens: 240,
            total_tokens: 1240,
            completion_tokens_details: { reasoning_tokens: 40 },
            prompt_tokens_details: { cached_tokens: 100 },
          },
        },
      });
    } else if (sent.length === 2) {
      await followUp;
      const argumentsText = JSON.stringify({
        suggestions: [{ label: '从文档开始', prompt: '先说说文档如何归类' }],
      });
      const chunks = [
        {
          choices: [
            {
              delta: {
                content: '  可以从文档和开发工具开始。  ',
                tool_calls: [
                  {
                    index: 0,
                    function: {
                      name: 'discuss_navigation',
                      arguments: argumentsText,
                    },
                  },
                ],
              },
            },
          ],
        },
        {
          choices: [{ delta: {}, finish_reason: 'stop' }],
          usage: {
            prompt_tokens: 43,
            completion_tokens: 17,
            total_tokens: 60,
          },
        },
      ];
      await route.fulfill({
        contentType: 'text/event-stream',
        body:
          chunks
            .map((chunk) => 'data: ' + JSON.stringify(chunk) + '\n\n')
            .join('') + 'data: [DONE]\n\n',
      });
    } else if (sent.length === 3) {
      await route.fulfill({
        json: completion({
          message: '可以先区分产品文档和开发文档。',
          draft: null,
          options: [
            {
              title: '按文档用途',
              summary: '区分产品文档和开发文档。',
              prompt: '按文档用途继续',
            },
          ],
          suggestions: [{ label: '查看两类文档', prompt: '对比两类文档' }],
        }),
      });
    } else if (sent.length === 6) {
      await route.fulfill({
        json: completion({
          message: '可以把接口指南加入技术文档。',
          draft: {
            status: 'complete',
            steps: [
              {
                key: 's1',
                intent: intent({
                  action: 'create_category',
                  name: categoryName,
                }),
              },
              {
                key: 's2',
                intent: intent({
                  action: 'create_site',
                  name: siteName,
                  category: categoryName,
                  url: siteUrl,
                }),
              },
            ],
          },
        }),
      });
    } else {
      await route.fulfill({
        json: completion({
          message:
            sent.length === 4
              ? '先看开发文档的例子。'
              : '开发文档包括接口说明。',
          draft: null,
          ...(sent.length === 4
            ? {
                suggestions: [
                  { label: '举一个开发文档例子', prompt: '举例说明开发文档' },
                ],
              }
            : {}),
        }),
      });
    }
  });
  await page.goto('/');
  await open(page);
  await ask(page, '帮我盘点网站');
  const first = page.getByLabel('Pel 结果').first();
  const overview = first.getByRole('region', { name: '盘点概览' });
  await expect(overview.locator('dt')).toHaveText(['网站', '长标题', '重复']);
  const checkColumn = async (wide: boolean) => {
    await expect
      .poll(() =>
        first.evaluate((result, wide) => {
          const pane = result.closest('.ai-chat-pane')!;
          const rect = (selector: string) =>
            pane.querySelector(selector)!.getBoundingClientRect();
          const flow = rect('[data-ai-message-flow]');
          const viewport = result.closest(
            '[data-slot="scroll-area-viewport"]',
          )!;
          const bounds = viewport.getBoundingClientRect();
          const gutter = parseFloat(getComputedStyle(viewport).paddingLeft);
          const cap =
            48 *
            parseFloat(getComputedStyle(document.documentElement).fontSize);
          const available = bounds.width - 2 * gutter;
          return (
            (wide ? available > cap + 20 : available < cap) &&
            Math.abs(flow.width - Math.min(cap, available)) < 1 &&
            Math.abs(flow.left + flow.right - bounds.left - bounds.right) < 1 &&
            Math.abs(bounds.right - pane.getBoundingClientRect().right) < 1 &&
            [
              'section[aria-label="盘点概览"]',
              'p.whitespace-pre-wrap',
              '[role="group"][aria-label="整理方案"] button',
              '.ai-composer-surface',
            ].every((selector) => {
              const box = rect(selector);
              return (
                Math.abs(box.left - flow.left) < 1 &&
                Math.abs(box.right - flow.right) < 1
              );
            })
          );
        }, wide),
      )
      .toBe(true);
  };
  await checkColumn(true);
  await page.setViewportSize({ width: 650, height: 790 });
  await checkColumn(false);
  await page.setViewportSize({ width: 1600, height: 790 });
  await checkColumn(true);
  await expect(overview.getByRole('listitem')).toHaveCount(0);
  await expect(
    overview.locator('details, dl > .rounded-full, dl > .border'),
  ).toHaveCount(0);
  await expect(overview.locator('[data-slot="separator"]')).toBeVisible();
  const expand = overview.getByRole('button', { name: '工作 25', exact: true });
  const learning = overview.getByRole('button', {
    name: '学习 1',
    exact: true,
  });
  await expect(expand).toHaveAttribute('aria-expanded', 'false');
  await expect(learning).toHaveAttribute('aria-expanded', 'false');
  await learning.click();
  await expect(overview.getByText('课程目录')).toBeVisible();
  await expect(overview.getByText('文档', { exact: true })).toBeHidden();
  await learning.click();
  await expect(overview.getByRole('listitem')).toHaveCount(0);
  await expand.press('Enter');
  await expect(expand).toHaveAttribute('aria-expanded', 'true');
  await expect(overview.getByRole('listitem')).toHaveCount(25);
  await expect(overview).toContainText('oripel.example');
  await expect(overview.getByText('文档', { exact: true })).toBeVisible();
  await expect(overview.getByText('参考')).toBeVisible();
  const longRow = overview.getByRole('listitem').filter({ hasText: longTitle });
  await expect(longRow.getByText('标题过长')).toBeVisible();
  expect(
    await longRow.evaluate((row) => {
      const name = row.querySelector('span[title]')!;
      const right = row.querySelector('div')!;
      const style = getComputedStyle(name);
      const midpoints = Array.from(right.children, (node) => {
        const box = node.getBoundingClientRect();
        return box.top + box.height / 2;
      });
      const nameBox = name.getBoundingClientRect();
      return (
        name.scrollWidth > name.clientWidth &&
        style.textOverflow === 'ellipsis' &&
        style.whiteSpace === 'nowrap' &&
        row.scrollWidth === row.clientWidth &&
        midpoints.length === 2 &&
        midpoints.every(
          (midpoint) =>
            Math.abs(midpoint - nameBox.top - nameBox.height / 2) < 1,
        )
      );
    }),
  ).toBe(true);
  await expect(first.locator('p[title]')).toContainText(
    /\d+(?:\.\d+)? 秒 · 1,240 tokens/u,
  );
  await expect(first.locator('p[title]')).toHaveAttribute(
    'title',
    '输入 1,000 · 输出 240 · 思考 40 · 缓存命中 100',
  );
  const option = first.getByRole('button', { name: /按用途整理/u });
  await expect(option).toContainText('推荐');
  await expect(first.getByRole('button', { name: '查看网址' })).toHaveCount(0);
  expect(
    await option.evaluate((button) => {
      const usage = button.closest('section')?.querySelector('p[title]');
      return (
        !!usage &&
        Boolean(
          button.compareDocumentPosition(usage) &
          Node.DOCUMENT_POSITION_FOLLOWING,
        )
      );
    }),
  ).toBe(true);
  const composer = page.getByLabel('管理请求', { exact: true });
  await composer.fill('我的草稿');
  const conversation = page
    .getByRole('region', { name: 'Pel 对话', exact: true })
    .and(page.locator('[data-slot="scroll-area-viewport"]'));
  await conversation.evaluate((node) => {
    node.scrollTop = 80;
  });
  await expect
    .poll(() => conversation.evaluate((node) => node.scrollTop))
    .toBe(80);
  const settings = await openAiSettings(page);
  const bars = settings
    .getByRole('region', { name: '用量统计' })
    .locator('[data-ai-usage-bucket]');
  await expect(bars).toHaveCount(7);
  const lastBar = bars.last();
  await lastBar.hover();
  await expect(lastBar.locator('rect').first()).toHaveAttribute(
    'opacity',
    '0.45',
  );
  expect(
    (await lastBar.locator('rect.usage-focus').boundingBox())!.width,
  ).toBeLessThan(30);
  await openAiFromSettings(page);
  await expect(first).toContainText('这些网站适合按用途归类。');
  await expect(overview.getByText('参考')).toBeVisible();
  await expect(composer).toHaveValue('我的草稿');
  await expect
    .poll(() => conversation.evaluate((node) => node.scrollTop))
    .toBe(80);
  await expect(page.getByText('以上为历史记录', { exact: true })).toHaveCount(
    0,
  );
  await option.click();
  await expect(option).toBeDisabled();
  await expect(first.getByRole('button', { name: '查看网址' })).toHaveCount(0);
  releaseFollowUp();

  const second = page.getByLabel('Pel 结果').nth(1);
  await expect(second).toContainText('可以从文档和开发工具开始。');
  await expect(second.locator('p[title]')).toContainText('60 tokens');
  expect(
    await second
      .getByRole('button', { name: '从文档开始' })
      .evaluate((button) => {
        const usage = button.closest('section')?.querySelector('p[title]');
        return (
          !!usage &&
          Boolean(
            button.compareDocumentPosition(usage) &
            Node.DOCUMENT_POSITION_FOLLOWING,
          )
        );
      }),
  ).toBe(true);
  await second.getByRole('button', { name: '从文档开始' }).click();
  await expect(page.getByLabel('Pel 结果').nth(2)).toContainText(
    '可以先区分产品文档和开发文档。',
  );
  await expect(page.getByLabel('Pel 结果').nth(2)).toContainText(
    /\d+(?:\.\d+)? 秒/u,
  );
  await expect(page.getByLabel('Pel 结果').nth(2)).not.toContainText('tokens');
  expect(sent).toEqual([
    '帮我盘点网站',
    '我选按用途整理',
    '先说说文档如何归类',
  ]);
  await expect(page.getByLabel('管理请求', { exact: true })).toHaveValue(
    '我的草稿',
  );
  await expect
    .poll(async () =>
      page.evaluate((key) => {
        const stored = JSON.parse(
          localStorage.getItem(key) ?? '{}',
        ) as AiUsageData;
        return Object.values(stored)[0];
      }, AI_USAGE_KEY),
    )
    .toMatchObject({ requests: 3, totalTokens: 1300, reasoningTokens: 40 });

  await returnToSearch(page);
  await page.reload();
  await open(page);
  const history = page.getByRole('region', { name: '聊天历史' });
  const restoredOverview = history.getByRole('region', { name: '盘点概览' });
  await expect(restoredOverview.locator('dt')).toHaveText([
    '网站',
    '长标题',
    '重复',
  ]);
  await expect(restoredOverview.getByRole('listitem')).toHaveCount(0);
  await restoredOverview.getByRole('button', { name: '工作 25' }).click();
  await expect(restoredOverview.getByRole('listitem')).toHaveCount(25);
  await expect(restoredOverview).toContainText('oripel.example');
  await expect(history.locator('p[title]').first()).toContainText(
    '1,240 tokens',
  );
  await expect(
    history.getByRole('button', { name: /按用途整理|从文档开始/u }),
  ).toHaveCount(0);
  const boundary = page.getByText('以上为历史记录', { exact: true });
  await expect(boundary).toHaveCount(0);
  await expect(
    history.getByRole('button', { name: '查看两类文档' }),
  ).toHaveCount(0);
  await history.getByRole('button', { name: /按文档用途/u }).click();
  await expect(page.getByLabel('Pel 结果').last()).toContainText(
    '先看开发文档的例子。',
  );
  await expect(boundary).toBeVisible();
  await expect(
    history.getByRole('button', { name: '查看两类文档' }),
  ).toHaveCount(0);

  await page.reload();
  await open(page);
  await expect(boundary).toHaveCount(0);
  await history.getByRole('button', { name: '举一个开发文档例子' }).click();
  await expect(page.getByLabel('Pel 结果').last()).toContainText(
    '开发文档包括接口说明。',
  );
  expect(sent.slice(-2)).toEqual(['按文档用途继续', '举例说明开发文档']);
  await expect
    .poll(() =>
      page.evaluate(() => {
        const sessions = JSON.parse(
          localStorage.getItem('test-only-history') ?? '{}',
        ).sessions;
        return sessions.map(
          (session: { entries: unknown[] }) => session.entries.length,
        );
      }),
    )
    .toEqual([5]);

  await ask(
    page,
    `先看看新建技术文档分类，再把接口指南 ${siteUrl} 加进去的方案`,
  );
  const plan = page.getByLabel('Pel 结果').last();
  const row = plan.getByRole('listitem').nth(1);
  await expect(row.getByText(siteName, { exact: true })).toHaveCount(1);
  await plan.getByRole('button', { name: '解除只规划限制（不执行）' }).click();
  await expect(plan).toHaveAttribute('data-ai-state', 'pending');
  await expect(plan).not.toContainText('@step:');
  const checkboxes = plan.getByRole('checkbox');
  await expect(checkboxes.nth(1)).toBeChecked();
  await checkboxes.first().uncheck();
  await expect(checkboxes.nth(1)).not.toBeChecked();
  await expect(checkboxes.nth(1)).toBeDisabled();
  await expect(plan.getByRole('button', { name: '确认并执行' })).toBeDisabled();
  await checkboxes.first().check();
  await expect(checkboxes.nth(1)).toBeEnabled();
  await checkboxes.nth(1).check();
  await page.setViewportSize({ width: 420, height: 790 });
  await expect
    .poll(() =>
      row.evaluate(
        (item, { siteName, categoryName }) => {
          const fields = [...item.querySelectorAll('span')];
          const field = (text: string) =>
            fields.find((element) => element.textContent === text)!;
          const title = field(siteName);
          const category = field(categoryName);
          const action = field('新增网站');
          const dependency = field('依赖：步骤 1');
          const url = item.querySelector('a')!;
          const centerY = (element: Element) => {
            const { top, height } = element.getBoundingClientRect();
            return top + height / 2;
          };
          return {
            sameRow: [category, action, dependency].every(
              (element) => Math.abs(centerY(element) - centerY(title)) < 1,
            ),
            titleTruncated:
              title.scrollWidth > title.clientWidth &&
              getComputedStyle(title).textOverflow === 'ellipsis',
            categoryTruncated: category.scrollWidth > category.clientWidth,
            noOverflow:
              item.scrollWidth === item.clientWidth &&
              url.getBoundingClientRect().right <=
                item.getBoundingClientRect().right,
          };
        },
        { siteName, categoryName },
      ),
    )
    .toEqual({
      sameRow: true,
      titleTruncated: true,
      categoryTruncated: true,
      noOverflow: true,
    });
});

test('Pel rich UI and usage stats switches chart ranges, inspects a bar, and clears usage', async ({
  page,
}) => {
  await fixture(page, false, false, true);
  const today = new Date(2026, 7, 31, 12);
  await page.clock.setFixedTime(today);
  await page.addInitScript(
    ({ secret, key }) => {
      sessionStorage.setItem('test-only-ai-key', secret);
      localStorage.setItem(
        key,
        JSON.stringify({
          '2026-08-31': {
            requests: 2,
            durationMs: 3400,
            promptTokens: 1000,
            completionTokens: 240,
            reasoningTokens: 40,
            totalTokens: 1240,
          },
        }),
      );
    },
    { secret, key: AI_USAGE_KEY },
  );
  await page.route('https://api.deepseek.com/**', async (route) => {
    const body = route.request().postDataJSON();
    expect(body.stream).toBe(false);
    expect(body).not.toHaveProperty('stream_options');
    await route.fulfill({
      json: {
        ...completion(intent({ scope: 'categories', target: '' })),
        model: 'deepseek-flash',
        usage: { prompt_tokens: 42, completion_tokens: 8, total_tokens: 50 },
      },
    });
  });
  await page.goto('/');
  const settings = await openAiSettings(page);
  const section = settings.getByRole('region', { name: '用量统计' });
  const bars = section.locator('[data-ai-usage-bucket]');
  await expect(bars).toHaveCount(7);
  await expect(section).toContainText('1.7 秒');
  await settings.getByRole('button', { name: '测试连接' }).click();
  await expect(settings).toContainText('连接成功，结构化响应可用。');
  await expect(bars.last()).toHaveAttribute(
    'aria-label',
    /对话 2 次.*1,240 tokens/u,
  );

  await section.getByText('近 1 个月', { exact: true }).click();
  await expect(bars).toHaveCount(30);
  await bars.last().hover();
  await expect(
    section.getByText(/对话 2 次.*输入 1,000.*输出 240.*思考 40/u),
  ).toBeVisible();
  await section.getByText('近半年', { exact: true }).click();
  await expect(bars).toHaveCount(27);
  await bars.last().focus();
  await page.keyboard.press('ArrowLeft');
  await expect(bars.nth(25)).toBeFocused();
  await expect(section.getByText(/对话 0 次.*平均耗时 —/u)).toBeVisible();
  await page.setViewportSize({ width: 420, height: 900 });
  await expect(section.locator('[data-ai-usage-axis]')).toBeVisible();
  expect(
    await section.locator('[data-ai-usage-axis]').evaluate((axis) => {
      const labels = Array.from(axis.children, (label) => {
        const range = document.createRange();
        range.selectNodeContents(label);
        return range.getBoundingClientRect();
      });
      return labels.every(
        (label, index) => index === 0 || labels[index - 1]!.right < label.left,
      );
    }),
  ).toBe(true);
  await section.getByRole('button', { name: '清空统计' }).click();
  await page
    .getByRole('dialog', { name: '清空统计' })
    .getByRole('button', { name: '清空统计' })
    .click();
  await expect(section.getByText('还没有用量记录')).toBeVisible();
  await expect(bars).toHaveCount(0);
  expect(
    await page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key) ?? 'null'),
      AI_USAGE_KEY,
    ),
  ).toEqual({});
});

test('Pel vision and provider motion respect the provider swap and reduced motion', async ({
  page,
}) => {
  await fixture(page);
  await page.goto('/');
  const settings = await openAiSettings(page);
  const provider = settings.getByRole('combobox', {
    name: '服务商',
    exact: true,
  });
  const guideTitle = settings.getByRole('heading', { name: /配置指南$/u });
  await expect(guideTitle).toHaveText('DeepSeek 配置指南');

  async function switchProvider(name: string) {
    await page.evaluate((name) => {
      const heading = document.getElementById('ai-guide-title')!;
      const observer = new MutationObserver(() => {
        if (!heading.textContent?.includes(name)) return;
        const durations = Array.from(
          document.querySelectorAll('[data-ai-provider-transition]'),
          (node) =>
            node
              .getAnimations()
              .map((animation) => animation.effect!.getTiming().duration),
        );
        document.body.dataset.pelSwap = JSON.stringify(durations);
        observer.disconnect();
      });
      delete document.body.dataset.pelSwap;
      observer.observe(heading, {
        childList: true,
        characterData: true,
        subtree: true,
      });
    }, name);
    await provider.click();
    await page.getByRole('option', { name, exact: true }).click();
    await expect(guideTitle).toHaveText(`${name} 配置指南`);
  }

  await switchProvider('OpenCode Go');
  await expect(page.locator('body')).toHaveAttribute(
    'data-pel-swap',
    '[[180],[180],[180]]',
  );
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await switchProvider('Google Gemini');
  await expect(page.locator('body')).toHaveAttribute(
    'data-pel-swap',
    '[[],[],[]]',
  );
  await expect(
    settings.getByRole('combobox', { name: '使用模型', exact: true }),
  ).toHaveText('gemini-2.5-flash');
});

test('Pel vision and provider motion send one compressed image and restore only its history marker', async ({
  page,
}) => {
  await fixture(page, true);
  await page.addInitScript(
    (key) => sessionStorage.setItem('test-only-ai-key', key),
    secret,
  );
  const requests: { role: string; content: unknown }[][] = [];
  await page.route('https://api.deepseek.com/**', (route) => {
    const { messages } = route.request().postDataJSON() as {
      messages: (typeof requests)[number];
    };
    requests.push(messages);
    if (requests.length > 1)
      return route.fulfill({
        json: completion({ message: '可以继续整理。', draft: null }),
      });

    const parts = messages.at(-1)?.content as { image_url?: { url: string } }[];
    const echoedImage = parts[1]?.image_url?.url ?? '';
    return route.fulfill({
      json: {
        choices: [
          {
            finish_reason: 'tool_calls',
            message: {
              reasoning_content: `已读图 ${echoedImage}`,
              tool_calls: [
                {
                  type: 'function',
                  function: {
                    name: 'discuss_navigation',
                    arguments: JSON.stringify({
                      message: '已整理截图中的网站和配色建议。',
                      draft: {
                        status: 'complete',
                        missing: [],
                        unhandled: [],
                        steps: [
                          {
                            key: 's1',
                            dependsOn: [],
                            intent: intent({
                              action: 'create_category',
                              scope: 'categories',
                              name: '截图收藏',
                              target: '',
                            }),
                          },
                          {
                            key: 's2',
                            dependsOn: ['s1'],
                            intent: intent({
                              action: 'create_site',
                              name: '视觉资料站',
                              target: '',
                              url: 'https://vision.example/',
                              category: '截图收藏',
                            }),
                          },
                        ],
                        settings: { themeMode: 'dark' },
                      },
                    }),
                  },
                },
              ],
            },
          },
        ],
      },
    });
  });
  await page.goto('/');
  const assistant = await open(page);
  const field = assistant.getByLabel('管理请求', { exact: true });
  const preview = assistant.locator('[data-ai-image-preview]');
  const buffer = Buffer.from(
    await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 1600;
      canvas.height = 800;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#27415b';
      ctx.fillRect(0, 0, 1600, 800);
      ctx.fillStyle = '#f8e7bf';
      ctx.fillText('vision.example', 80, 100);
      return canvas.toDataURL('image/png').split(',')[1]!;
    }),
    'base64',
  );

  await field.evaluate((node, base64) => {
    const data = new DataTransfer();
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    data.items.add(new File([bytes], 'clipboard.png', { type: 'image/png' }));
    const event = new ClipboardEvent('paste', {
      bubbles: true,
      cancelable: true,
    });
    // Firefox ignores ClipboardEventInit.clipboardData; define the payload explicitly.
    Object.defineProperty(event, 'clipboardData', { value: data });
    node.dispatchEvent(event);
  }, buffer.toString('base64'));
  await expect(preview.getByRole('img', { name: '已附图片' })).toHaveAttribute(
    'width',
    '1280',
  );
  await expect(
    assistant.getByText('想整理什么？', { exact: true }),
  ).toBeVisible();
  await expect(
    assistant.getByRole('button', { name: '查看最新', exact: true }),
  ).toHaveCount(0);
  for (const name of [
    '我有哪些开发工具网站？',
    '加一个 GitHub 网站',
    '换浅色模式并调宽搜索岛',
  ])
    await expect(
      assistant.getByRole('button', { name, exact: true }),
    ).toHaveCount(0);
  await expect(preview).toContainText('clipboard.png');
  await expect(field).toHaveValue('');
  const chooser = page.waitForEvent('filechooser');
  await assistant
    .getByRole('button', { name: '上传图片', exact: true })
    .click();
  await (
    await chooser
  ).setFiles({ name: 'upload.png', mimeType: 'image/png', buffer });
  await expect(preview).toContainText('upload.png');
  await expect(preview.getByRole('img')).toHaveCount(1);
  await preview.getByRole('button', { name: '移除图片', exact: true }).click();
  await expect(preview).toHaveCount(0);

  await assistant
    .locator('input[type=file][accept*="image/png"]')
    .setInputFiles({
      name: 'send.png',
      mimeType: 'image/png',
      buffer,
    });
  await expect(preview).toContainText('send.png');
  await expect(field).toHaveValue('');
  await assistant
    .getByRole('button', { name: '发送请求', exact: true })
    .click();
  await expect(assistant.getByRole('img', { name: '已附图片' })).toBeVisible();
  await expect(preview).toHaveCount(0);
  await expect(assistant.getByLabel('Pel 结果').last()).toContainText(
    '已整理截图中的网站和配色建议。',
  );
  await expect(
    assistant.getByText('Pel 建议网址 · 请核对').first(),
  ).toBeVisible();
  expect(requests[0]?.at(-1)).toEqual({
    role: 'user',
    content: [
      { type: 'text', text: expect.stringContaining('请识别这张图片') },
      {
        type: 'image_url',
        image_url: {
          url: expect.stringMatching(/^data:image\/(webp|jpeg);base64,/u),
        },
      },
    ],
  });

  await ask(page, '继续聊聊这个配色');
  await expect(assistant.getByLabel('Pel 结果').last()).toContainText(
    '可以继续整理。',
  );
  expect(requests[1]?.at(-1)).toEqual({
    role: 'user',
    content: '继续聊聊这个配色',
  });
  expect(JSON.stringify(requests[1])).not.toContain('data:image/');
  const customPrompt = '只提取设计参考色，不要添加网站';
  await field.fill(customPrompt);
  await assistant
    .locator('input[type=file][accept*="image/png"]')
    .setInputFiles({
      name: 'with-text.png',
      mimeType: 'image/png',
      buffer,
    });
  await expect(preview).toContainText('with-text.png');
  await expect(field).toHaveValue(customPrompt);
  await assistant
    .getByRole('button', { name: '发送请求', exact: true })
    .click();
  await expect.poll(() => requests.length).toBe(3);
  expect(requests[2]?.at(-1)).toEqual({
    role: 'user',
    content: [
      { type: 'text', text: customPrompt },
      {
        type: 'image_url',
        image_url: { url: expect.stringMatching(/^data:image\//u) },
      },
    ],
  });
  await expect(assistant.getByLabel('Pel 结果').last()).toContainText(
    '可以继续整理。',
  );

  const readHistory = () =>
    page.evaluate(() => localStorage.getItem('test-only-history') ?? '');
  await expect.poll(readHistory).toContain('"hasImage":true');
  const history = await readHistory();
  expect(history).not.toContain('data:image/');
  expect(history).not.toContain('upload.png');
  await returnToSearch(page);
  await page.reload();
  await open(page);
  const markers = page
    .getByRole('region', { name: '聊天历史' })
    .getByText('已附图片', { exact: true });
  await expect(markers).toHaveCount(2);
  await expect(markers.first()).toBeVisible();
  await expect(markers.last()).toBeVisible();
  await expect(page.getByRole('img', { name: '已附图片' })).toHaveCount(0);
});

test('Pel sibling order stays confirmed across sidebar view changes and persists both local orders', async ({
  page,
  context,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await fixture(page);
  const initial = {
    ...parsePreferences(null).navigation,
    catalog: compactNavigation,
  };
  await page.addInitScript(
    ({ key, navigation }) => {
      sessionStorage.setItem('test-only-ai-key', 'test-only-fake-key');
      localStorage.setItem(
        key,
        JSON.stringify({
          schemaVersion: 2,
          onboardingCompleted: true,
          navigation,
        }),
      );
    },
    { key: PREFERENCES_KEY, navigation: initial },
  );
  await page.goto('/');
  const catalog = favoriteCatalog(initial);
  const categories = orderedCategories(
    initial.categoryOrder,
    catalog.categories,
  );
  const work = categories.find((category) => category.name === '工作')!;
  const sites = categorySites(
    work.id,
    initial.siteOrder[work.id],
    catalog.sites,
  );
  const categoryOrder = [...categories]
    .reverse()
    .map((category) => category.name);
  const siteOrder = [...sites].reverse().map((site) => site.name);
  await page.route('https://api.deepseek.com/**', (route) =>
    route.fulfill({
      json: completion({
        message: '已整理分类及工作分类的网站顺序。',
        draft: {
          status: 'complete',
          steps: [
            {
              key: 's1',
              intent: intent({
                action: 'reorder_category',
                order: categoryOrder,
              }),
            },
            {
              key: 's2',
              intent: intent({
                action: 'reorder_site',
                category: work.name,
                order: siteOrder,
              }),
            },
          ],
        },
      }),
    }),
  );
  await open(page);
  await ask(page, '反转分类顺序，再反转工作分类的网站顺序');
  const card = page.getByLabel('Pel 结果').last();
  const confirm = card.getByRole('button', { name: '确认并执行' });
  await expect(confirm).toBeEnabled();
  const orders = card.getByRole('list', { name: '新顺序', exact: true });
  await expect(orders.nth(0).getByRole('listitem')).toHaveText(categoryOrder);
  await expect(orders.nth(1).getByRole('listitem')).toHaveText(siteOrder);
  const folder = page.getByRole('button', { name: '工作空间', exact: true });
  const expanded = (await folder.getAttribute('aria-expanded')) === 'true';
  for (const state of [!expanded, expanded]) {
    await folder.click();
    await expect(folder).toHaveAttribute('aria-expanded', String(state));
    await expect(confirm).toBeEnabled();
  }
  // A distinct page updates the same storage, as an independent settings tab would.
  const peer = await context.newPage();
  await peer.goto('/');
  const change = (title: string, favoritesPercent: number) =>
    peer.evaluate(
      ({ key, title, favoritesPercent }) => {
        const prefs = JSON.parse(localStorage.getItem(key)!);
        const entry = prefs.navigation.catalog.sites.find(
          (site: { id: string }) => site.id === 'github',
        );
        entry.name = title;
        prefs.navigation.favoritesPercent = favoritesPercent;
        prefs.navigation.futureSortField = 'keep';
        localStorage.setItem(key, JSON.stringify(prefs));
      },
      { key: PREFERENCES_KEY, title, favoritesPercent },
    );
  // Unknown fields participate in the baseline. Replan with one present.
  await change('GitHub', 55);
  await expect(confirm).toBeDisabled();
  await ask(page, '按同样顺序重新生成');
  await expect(confirm).toBeEnabled();
  await change('GitHub', 65);
  await expect
    .poll(() =>
      page.evaluate(
        (key) =>
          JSON.parse(localStorage.getItem(key)!).navigation.favoritesPercent,
        PREFERENCES_KEY,
      ),
    )
    .toBe(65);
  await expect(confirm).toBeEnabled();
  await change('GitHub 已修改', 65);
  await expect(confirm).toBeDisabled();
  await change('GitHub', 65);
  await expect(confirm).toBeEnabled();
  await confirm.click();
  await expect(card).toHaveAttribute('data-ai-state', 'saved');
  await expect(card).toContainText('已完成 2 项修改并保存。');
  const saved = parsePreferences(
    await page.evaluate((key) => localStorage.getItem(key), PREFERENCES_KEY),
  ).navigation;
  expect(
    orderedCategories(saved.categoryOrder, catalog.categories).map(
      ({ name }) => name,
    ),
  ).toEqual(categoryOrder);
  expect(
    categorySites(work.id, saved.siteOrder[work.id], catalog.sites).map(
      ({ name }) => name,
    ),
  ).toEqual(siteOrder);
  expect(saved.favoritesPercent).toBe(65);
  expect(saved).toHaveProperty('futureSortField', 'keep');
});

test('Pel habits are learned on replies, synchronized and editable beside responsive margin notes', async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await fixture(page);
  await page.addInitScript(() =>
    sessionStorage.setItem('test-only-ai-key', 'test-only-fake-key'),
  );
  const habit = '书签标题用简短中文';
  const requests: string[] = [];
  const outputs = [
    habit,
    habit,
    '以后把 https://example.invalid 归到工作',
    '默认将 10.0.0.1 归类为工作',
    '这次把书签标题改短',
    '回复优先用列表',
  ];
  await page.route('https://api.deepseek.com/**', (route) => {
    const learnedHabit = outputs[requests.length];
    requests.push(route.request().postDataJSON().messages[0].content);
    return route.fulfill({
      json: completion({ message: '了解。', draft: null, learnedHabit }),
    });
  });
  await page.goto('/');
  const island = await open(page);
  const notes = island.getByText(/^已记住习惯：/);
  await ask(page, '以后书签标题都用简短中文。');
  await expect(notes).toHaveText(`已记住习惯：${habit}`);
  expect(requests[0]).not.toContain('历史习惯：');
  for (const text of [
    '保持这个风格',
    '顺便整理分类',
    '整理内网地址',
    '只改这次的标题',
  ]) {
    await ask(page, text);
    await expect(island.getByLabel('Pel 结果').last()).toContainText('了解。');
    await expect(notes).toHaveCount(1);
  }
  expect(requests).toHaveLength(5);
  expect(requests[4]).not.toContain('10.0.0.1');
  expect(requests[1]).toContain('当前对话中用户的明确要求始终优先');
  expect(requests[1]).toContain(habit);

  await island.getByRole('button', { name: '管理', exact: true }).click();
  const settings = page.locator('#settings-page-ai');
  const section = settings.getByRole('region', { name: '习惯与偏好' });
  await expect(section.getByRole('heading')).toBeFocused();
  await expect(section.getByText(habit, { exact: true })).toBeVisible();
  const aside = section.getByRole('complementary');
  expect((await aside.boundingBox())!.x).toBeGreaterThan(
    (await section.boundingBox())!.x,
  );
  const guide = settings.locator('[data-ai-provider-transition=guide]');
  const serviceCard = settings.locator('[data-ai-service-card]');
  expect(
    Math.abs(
      (await guide.boundingBox())!.y - (await serviceCard.boundingBox())!.y,
    ),
  ).toBeLessThan(12);
  const auto = section.getByRole('switch', { name: '自动总结习惯' });
  await expect(auto).toBeChecked();
  await auto.click();
  await expect(auto).not.toBeChecked();
  await section.getByLabel('新习惯').fill('默认使用浅色主题');
  await section.getByRole('button', { name: '新增', exact: true }).click();
  const row = section.getByRole('listitem').filter({ hasText: habit });
  await row.getByRole('button', { name: '编辑', exact: true }).click();
  await section
    .getByLabel('编辑习惯', { exact: true })
    .fill('书签标题保留专有名词');
  await section.getByRole('button', { name: '保存', exact: true }).click();
  await expect(section.getByRole('listitem')).toHaveText([
    '书签标题保留专有名词编辑删除',
    '默认使用浅色主题编辑删除',
  ]);
  const peer = await context.newPage();
  await peer.goto('/');
  const peerHabits = () =>
    peer.evaluate(
      (key) => JSON.parse(localStorage.getItem(key)!).habits,
      PREFERENCES_KEY,
    );
  expect(await peerHabits()).toEqual([
    '书签标题保留专有名词',
    '默认使用浅色主题',
  ]);
  await section
    .getByRole('listitem')
    .filter({ hasText: '默认使用浅色主题' })
    .getByRole('button', { name: '删除', exact: true })
    .click();
  await expect.poll(peerHabits).toEqual(['书签标题保留专有名词']);
  await section.getByRole('button', { name: '清空习惯' }).click();
  await expect.poll(peerHabits).toEqual([]);

  await openAiFromSettings(page);
  await ask(page, '安排一下回复结构');
  await expect(island.getByLabel('Pel 结果').last()).toContainText('了解。');
  expect(await peerHabits()).toEqual([]);
  expect(requests).toHaveLength(6);
  expect(requests[5]).not.toContain('历史习惯：');
  await openAiSettings(page);
  await page.setViewportSize({ width: 680, height: 900 });
  const habitCard = section.locator('.settings-group');
  await expect
    .poll(async () => {
      const card = (await habitCard.boundingBox())!;
      return (await aside.boundingBox())!.y - (card.y + card.height);
    })
    .toBeGreaterThanOrEqual(0);
});

test('Pel applies custom hex background, pattern, and navigationSide with swatch preview', async ({
  page,
}) => {
  await fixture(page, true);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('https://api.deepseek.com/**', (route) =>
    route.fulfill({
      json: completion({
        message: '已为你搭配自定义纯色背景、点阵底纹与右侧导航岛。',
        draft: {
          status: 'complete',
          missing: [],
          unhandled: [],
          steps: [],
          settings: {
            backgroundCustomColor: '#369',
            backgroundPattern: 'dots',
            navigationSide: 'right',
          },
        },
      }),
    }),
  );

  await page.goto('/');
  const assistant = await open(page);
  await save(page);

  await ask(page, '把背景改成 #369 并加上点阵底纹，导航岛放右边');
  const card = assistant.getByLabel('Pel 结果').last();
  const preview = card.getByTestId('ai-settings-preview-card');
  await expect(preview).toBeVisible();
  await expect(preview).toContainText('自定义背景色');
  await expect(preview).toContainText('#336699');
  await expect(preview).toContainText('画布底纹');
  await expect(preview).toContainText('点阵');
  await expect(preview).toContainText('导航岛位置');
  await expect(preview).toContainText('右侧');
  const swatch = preview.locator('[style*="background-color"]').last();
  await expect(swatch).toHaveCSS('background-color', 'rgb(51, 102, 153)');

  await card.getByRole('button', { name: '确认并执行', exact: true }).click();
  await expect(card).toHaveAttribute('data-ai-state', 'saved');
  await expect(page.locator('html')).toHaveAttribute(
    'data-navigation-side',
    'right',
  );

  const prefs = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)!),
    PREFERENCES_KEY,
  );
  expect(prefs.backgroundSettings.mode).toBe('solid');
  expect(prefs.backgroundSettings.followTheme).toBe(false);
  expect(prefs.backgroundSettings.color).toBe('#336699');
  expect(prefs.backgroundSettings.pattern).toBe('dots');
  expect(prefs.layout.navigationSide).toBe('right');
});

test('Pel English settings completion summaries cover pure and mixed plans', async ({
  page,
}) => {
  await fixture(page, true);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript((key) => {
    localStorage.setItem(
      key,
      JSON.stringify({
        schemaVersion: 2,
        onboardingCompleted: true,
        language: 'en',
      }),
    );
    sessionStorage.setItem('test-only-ai-key', 'test-only-fake-key');
  }, PREFERENCES_KEY);
  const drafts = [
    { status: 'complete', settings: { greetingNickname: 'Sam' } },
    {
      status: 'complete',
      settings: { backgroundPattern: 'grid' },
      steps: ['Reading', 'Reference'].map((name, i) => ({
        key: `s${i + 1}`,
        intent: intent({
          action: 'create_category',
          scope: 'categories',
          name,
          target: '',
        }),
      })),
    },
  ];
  await mockDiscussion(page, () => ({
    message: 'The draft is ready.',
    draft: drafts.shift(),
  }));
  await page.goto('/');
  const assistant = await open(page);
  const card = assistant.getByLabel('Pel result').last();
  for (const [prompt, summary] of [
    ['Set my nickname to Sam', 'Settings updated and saved (1).'],
    [
      'Use the grid pattern and add Reading and Reference categories',
      'Settings updated and saved (1). Navigation operations completed (2).',
    ],
  ] as const) {
    await page.getByLabel('Manage request', { exact: true }).fill(prompt);
    await page
      .getByRole('button', { name: 'Send request', exact: true })
      .click();
    await expect(card).toHaveAttribute('data-ai-state', 'pending');
    await card
      .getByRole('button', { name: 'Confirm and run', exact: true })
      .click();
    await expect(card).toHaveAttribute('data-ai-state', 'saved');
    const completion = card.getByText(summary, { exact: true });
    await expect(completion).toBeVisible();
    await expect(completion).not.toContainText(/\p{Script=Han}/u);
    await expect
      .poll(async () => {
        const state = await page.evaluate(() =>
          JSON.parse(localStorage.getItem('test-only-history') || '{}'),
        );
        return state.sessions
          ?.flatMap((session: { entries: { note?: string }[] }) =>
            session.entries.map((entry) => entry.note),
          )
          .at(-1);
      })
      .toBe(summary);
  }
});

test('Pel English mixed confirmation cards localize sections and bookmark fields', async ({
  page,
}) => {
  await fixture(page, true, false, false, 'extension');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript((key) => {
    localStorage.setItem(
      key,
      JSON.stringify({
        schemaVersion: 2,
        onboardingCompleted: true,
        language: 'en',
      }),
    );
    sessionStorage.setItem('test-only-ai-key', 'test-only-fake-key');
  }, PREFERENCES_KEY);
  const operations = [
    intent({
      action: 'create_bookmark_folder',
      name: 'Archive',
      category: '工作空间',
    }),
    intent({ action: 'create_category', name: 'Reference' }),
  ];
  await mockDiscussion(page, () => ({
    message: 'Review these changes.',
    draft: {
      status: 'complete',
      settings: { greetingNickname: 'Sam' },
      steps: [{ key: 's1', intent: operations.shift() }],
    },
  }));
  await page.goto('/');
  const assistant = await open(page);
  for (const [kind, labels] of [
    [
      'bookmarks',
      [
        'Settings changes:',
        'Bookmark actions:',
        'Folder name:',
        'Target folder:',
      ],
    ],
    [
      'navigation',
      ['Settings changes:', 'Navigation actions:', 'Category name:'],
    ],
  ] as const) {
    await assistant
      .getByLabel('Manage request', { exact: true })
      .fill('Update my settings and ' + kind);
    await assistant
      .getByRole('button', { name: 'Send request', exact: true })
      .click();
    const card = assistant.getByLabel('Pel result').last();
    await expect(card).toHaveAttribute('data-ai-state', 'pending');
    await expect(
      card.getByRole('heading', {
        name: 'Combined changes (settings and ' + kind + ')',
      }),
    ).toBeVisible();
    for (const label of labels)
      await expect(card.getByText(label, { exact: true })).toBeVisible();
    // The bookmark path itself is stored user data and is displayed verbatim.
    await expect(card).not.toContainText(
      /组合调整|设置调整|书签操作|导航操作|文件夹名称|目标文件夹|分类名称/u,
    );
    await card.getByRole('button', { name: 'Cancel', exact: true }).click();
  }
});

test('Pel validates wordmark and applies identity and language settings', async ({
  page,
}) => {
  await fixture(page, true);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  let turn = 0;
  await page.route('https://api.deepseek.com/**', (route) => {
    turn += 1;
    if (turn === 1) {
      return route.fulfill({
        json: completion({
          message: '尝试修改字标。',
          draft: {
            status: 'complete',
            missing: [],
            unhandled: [],
            steps: [],
            settings: { wordmark: '我的主页' },
          },
        }),
      });
    }
    return route.fulfill({
      json: completion({
        message: '已生成标题、字标与语言调整草案。',
        draft: {
          status: 'complete',
          missing: [],
          unhandled: [],
          steps: [],
          settings: {
            tabTitle: 'My Studio',
            wordmark: 'Studio Tab',
            wordmarkFont: 'orbitron',
            wordmarkColor: '#e06c75',
            language: 'en',
          },
        },
      }),
    });
  });

  await page.goto('/');
  const assistant = await open(page);
  await save(page);

  await ask(page, '把字标改成中文我的主页');
  const rejected = assistant.getByLabel('Pel 结果').last();
  await expect(rejected).toContainText('仅支持英文字母和空格');
  await expect(rejected.getByTestId('ai-settings-preview-card')).toHaveCount(0);

  await ask(page, '改成英文界面，标签页标题 My Studio，字标 Studio Tab');
  const card = assistant.getByLabel('Pel 结果').last();
  const preview = card.getByTestId('ai-settings-preview-card');
  await expect(preview).toBeVisible();
  await expect(preview).toContainText('My Studio');
  await expect(preview).toContainText('Studio Tab');
  await expect(preview).toContainText('Orbitron');
  await expect(preview).toContainText('#e06c75');
  await expect(preview).toContainText('English');

  await card.getByRole('button', { name: '确认并执行', exact: true }).click();
  const savedCard = assistant.getByLabel('Pel result').last();
  await expect(savedCard).toHaveAttribute('data-ai-state', 'saved');
  await expect(savedCard).toContainText('Settings updated and saved (5).');
  await expect.poll(() => page.title()).toBe('My Studio');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');

  const prefs = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)!),
    PREFERENCES_KEY,
  );
  expect(prefs.language).toBe('en');
  expect(prefs.identity.tabTitle).toBe('My Studio');
  expect(prefs.identity.wordmark).toBe('Studio Tab');
  expect(prefs.identity.wordmarkFont).toBe('orbitron');
  expect(prefs.identity.wordmarkColor).toBe('#e06c75');
});

test('Pel manages custom search engines, toggling items, and safe default fallback on delete', async ({
  page,
}) => {
  await fixture(page, true);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  let turn = 0;
  await page.route('https://api.deepseek.com/**', (route) => {
    turn += 1;
    if (turn === 1) {
      return route.fulfill({
        json: completion({
          message: '新增引擎。',
          draft: {
            status: 'complete',
            missing: [],
            unhandled: [],
            steps: [],
            settings: {
              addCustomSearchEngines: [
                {
                  name: 'BadEngine',
                  urlTemplate: 'https://example.com/search',
                },
              ],
            },
          },
        }),
      });
    }
    if (turn === 2) {
      return route.fulfill({
        json: completion({
          message: '已整理自定义与内置搜索引擎。',
          draft: {
            status: 'complete',
            missing: [],
            unhandled: [],
            steps: [],
            settings: {
              addCustomSearchEngines: [
                {
                  name: 'MDN',
                  urlTemplate: 'https://developer.mozilla.org/search?q=%s',
                  setAsDefault: true,
                },
                {
                  name: 'NPM',
                  urlTemplate: 'https://www.npmjs.com/search?q=%s',
                },
              ],
              disableSearchEngines: ['bing'],
              enableSearchEngines: ['github'],
            },
          },
        }),
      });
    }
    return route.fulfill({
      json: completion({
        message: '将删除自定义搜索引擎 MDN。',
        draft: {
          status: 'complete',
          missing: [],
          unhandled: [],
          steps: [],
          settings: {
            deleteCustomSearchEngines: ['MDN'],
          },
        },
      }),
    });
  });

  await page.goto('/');
  const assistant = await open(page);
  await save(page);

  await ask(page, '加一个没有 %s 的搜索引擎');
  const invalidCard = assistant.getByLabel('Pel 结果').last();
  await expect(invalidCard).toContainText('包含 %s 占位符');

  await ask(page, '新增 MDN（设为默认）和 NPM，停用 Bing，启用 GitHub');
  const addCard = assistant.getByLabel('Pel 结果').last();
  const addPreview = addCard.getByTestId('ai-settings-preview-card');
  await expect(addPreview).toBeVisible();
  await expect(addPreview).toContainText('MDN（设为默认）');
  await expect(addPreview).toContainText(
    'https://developer.mozilla.org/search?q=%s',
  );
  await expect(addPreview).toContainText('NPM');

  const npmBox = addPreview.getByRole('checkbox', {
    name: '启用 新增自定义引擎 NPM',
  });
  await npmBox.uncheck();
  await expect(npmBox).not.toBeChecked();

  await addCard
    .getByRole('button', { name: '确认并执行', exact: true })
    .click();
  await expect(addCard).toHaveAttribute('data-ai-state', 'saved');

  const afterAdd = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)!),
    PREFERENCES_KEY,
  );
  expect(afterAdd.customSearchEngines).toHaveLength(1);
  expect(afterAdd.customSearchEngines[0].name).toBe('MDN');
  const mdnId = afterAdd.customSearchEngines[0].id;
  expect(afterAdd.engine).toBe(mdnId);
  expect(afterAdd.enabledEngineIds).toContain(mdnId);
  expect(afterAdd.enabledEngineIds).toContain('github');
  expect(afterAdd.enabledEngineIds).not.toContain('bing');

  await ask(page, '删除自定义搜索引擎 MDN');
  const deleteCard = assistant.getByLabel('Pel 结果').last();
  const deletePreview = deleteCard.getByTestId('ai-settings-preview-card');
  await expect(deletePreview).toBeVisible();
  await expect(deletePreview).toContainText('此操作无法撤销');
  await expect(deletePreview).toContainText('默认将切回 Google');

  await deleteCard
    .getByRole('button', { name: '确认并执行', exact: true })
    .click();
  await expect(deleteCard).toHaveAttribute('data-ai-state', 'saved');

  const afterDelete = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)!),
    PREFERENCES_KEY,
  );
  expect(afterDelete.customSearchEngines).toEqual([]);
  expect(afterDelete.engine).toBe('google');
  expect(afterDelete.enabledEngineIds).not.toContain(mdnId);
});

test('Pel auto-explores local data in 1 hop before producing an executable confirmation card', async ({
  page,
}) => {
  await fixture(page, true);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const payloads: string[] = [];
  await page.route('https://api.deepseek.com/**', async (route) => {
    const body = route.request().postData() ?? '';
    payloads.push(body);
    if (payloads.length === 1) {
      return route.fulfill({
        json: {
          ...completion({
            message: '我先查看一下常用分类里的网站。',
            query: {
              action: 'query',
              scope: 'sites',
              category: '工作',
              target: '',
              name: '',
              url: '',
              emptyOnly: false,
            },
            continueAfterQuery: true,
            draft: null,
          }),
          usage: {
            prompt_tokens: 100,
            completion_tokens: 40,
            total_tokens: 140,
          },
        },
      });
    }
    return route.fulfill({
      json: {
        ...completion({
          message: '已确认「工作」分类现状，建议将其重命名为「日常工作」。',
          draft: {
            status: 'complete',
            missing: [],
            unhandled: [],
            steps: [
              {
                key: 's1',
                dependsOn: [],
                intent: {
                  action: 'rename_category',
                  scope: 'categories',
                  category: '',
                  target: '工作',
                  name: '日常工作',
                  url: '',
                  emptyOnly: false,
                },
              },
            ],
          },
        }),
        usage: {
          prompt_tokens: 120,
          completion_tokens: 60,
          total_tokens: 180,
        },
      },
    });
  });

  await page.goto('/');
  const assistant = await open(page);
  await save(page);

  await ask(page, '看看我有哪些工作网站再帮我把工作改名为日常工作');
  const card = assistant.getByLabel('Pel 结果').last();
  await expect(card).toHaveAttribute('data-ai-state', 'pending');
  expect(payloads).toHaveLength(2);
  expect(payloads[1]).toContain('local');
  const exploredBtn = card.getByRole('button', {
    name: '已查看本地数据（1 次）',
  });
  await expect(exploredBtn).toBeVisible();
  await exploredBtn.click();
  await expect(card).toContainText('命中');

  await card.getByRole('button', { name: '确认并执行', exact: true }).click();
  await expect(card).toHaveAttribute('data-ai-state', 'saved');
  const nav = await persistedNavigation(page);
  expect(
    nav.catalog.categories.some((c: { name: string }) => c.name === '日常工作'),
  ).toBe(true);
});

test('Pel plain query without continueAfterQuery does not auto-continue', async ({
  page,
}) => {
  await fixture(page, true);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  let requests = 0;
  await page.route('https://api.deepseek.com/**', (route) => {
    requests += 1;
    return route.fulfill({
      json: completion({
        message: '已为你查询常用分类下的网站。',
        query: {
          action: 'query',
          scope: 'sites',
          category: '常用',
          target: '',
          name: '',
          url: '',
          emptyOnly: false,
        },
        draft: null,
      }),
    });
  });

  await page.goto('/');
  const assistant = await open(page);
  await save(page);

  await ask(page, '我有哪些常用网站？');
  const card = assistant.getByLabel('Pel 结果').last();
  await expect(card).toHaveAttribute('data-ai-state', 'ready');
  await expect(card).toContainText('本地查询');
  await expect(
    card.getByRole('button', { name: /已查看本地数据/ }),
  ).toHaveCount(0);
  expect(requests).toBe(1);
});

test('Pel multi-hop exploration enforces max 2 hops and deduplicates repeated queries', async ({
  page,
}) => {
  await fixture(page, true);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  let phase: 'max-hops' | 'dedup' = 'max-hops';
  let maxHopCalls = 0;
  let dedupCalls = 0;
  await page.route('https://api.deepseek.com/**', (route) => {
    if (phase === 'max-hops') {
      maxHopCalls += 1;
      const targets = ['alpha', 'beta', 'gamma', 'delta'];
      return route.fulfill({
        json: completion({
          message: `第 ${maxHopCalls} 轮探索。`,
          query: {
            action: 'query',
            scope: 'sites',
            category: '',
            target: targets[maxHopCalls - 1] ?? 'extra',
            name: '',
            url: '',
            emptyOnly: false,
          },
          continueAfterQuery: true,
          draft: null,
        }),
      });
    }
    dedupCalls += 1;
    return route.fulfill({
      json: completion({
        message: `重复查询第 ${dedupCalls} 轮。`,
        query: {
          action: 'query',
          scope: 'sites',
          category: '',
          target: 'SameTarget',
          name: '',
          url: '',
          emptyOnly: false,
        },
        continueAfterQuery: true,
        draft: null,
      }),
    });
  });

  await page.goto('/');
  const assistant = await open(page);
  await save(page);

  await ask(page, '连续查一下');
  const maxCard = assistant.getByLabel('Pel 结果').last();
  await expect(maxCard).toHaveAttribute('data-ai-state', 'ready');
  await expect(
    maxCard.getByRole('button', { name: '已查看本地数据（2 次）' }),
  ).toBeVisible();
  expect(maxHopCalls).toBe(3);

  phase = 'dedup';
  await ask(page, '再查一次重复目标');
  const dedupCard = assistant.getByLabel('Pel 结果').last();
  await expect(dedupCard).toHaveAttribute('data-ai-state', 'ready');
  await expect(
    dedupCard.getByRole('button', { name: '已查看本地数据（1 次）' }),
  ).toBeVisible();
  expect(dedupCalls).toBe(2);
});

test('Pel multi-hop exploration aborts cleanly when user clicks Stop mid-flight', async ({
  page,
}) => {
  await fixture(page, true);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  let calls = 0;
  let releaseSecondHop!: () => void;
  const secondHopReached = new Promise<void>((resolve) => {
    releaseSecondHop = resolve;
  });
  await page.route('https://api.deepseek.com/**', async (route) => {
    calls += 1;
    if (calls === 1) {
      return route.fulfill({
        json: completion({
          message: '先查一下网站。',
          query: {
            action: 'query',
            scope: 'sites',
            category: '工作',
            target: '',
            name: '',
            url: '',
            emptyOnly: false,
          },
          continueAfterQuery: true,
          draft: null,
        }),
      });
    }
    releaseSecondHop();
    await new Promise<void>((resolve) => setTimeout(resolve, 10_000));
    await route.abort().catch(() => {});
  });

  await page.goto('/');
  const assistant = await open(page);
  await save(page);

  await ask(page, '帮我查看并整理常用网站');
  await secondHopReached;

  await page.getByRole('button', { name: '取消请求', exact: true }).click();
  const card = assistant.getByLabel('Pel 结果').last();
  await expect(card).toHaveAttribute('data-ai-state', 'cancelled');
  await expect(
    page.getByRole('button', { name: '取消请求', exact: true }),
  ).toBeHidden();
  expect(calls).toBe(2);
});

test('Pel local icon priority applies real brands and restores one site without touching other sites', async ({
  page,
}) => {
  await fixture(page, true);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(
    (key) => sessionStorage.setItem('test-only-ai-key', key),
    secret,
  );
  const sites = [
    ['OpenCode', 'https://opencode.ai/', 'opencode'],
    ['Hermes Agent', 'https://hermesagent.com/', 'hermesagent'],
    ['Antigravity', 'https://antigravity.google.com/', 'antigravity'],
  ] as const;
  const match = intent({ action: 'match_site_icons', target: 'OpenCode' });
  const replies = [
    ...sites.map(([name, url]) =>
      discuss(
        intent({
          action: 'create_site',
          target: '',
          name,
          url,
          icon: 'terminal',
          category: '工作',
        }),
      ),
    ),
    discuss(match),
    discuss(match),
    { message: '图标整理完成。' },
  ];
  await mockDiscussion(page, () => replies.shift());
  await page.goto('/');
  const assistant = await open(page);
  const result = assistant.getByLabel('Pel 结果').last();
  const confirm = result.getByRole('button', {
    name: '确认并执行',
    exact: true,
  });
  for (const [name, url, id] of sites) {
    await ask(page, `添加 ${name} ${url} 到工作分类`);
    await expect(result).toHaveAttribute('data-ai-state', 'pending');
    await expect(
      result.locator(`[data-website-logo="brand:${id}"]`),
    ).toBeVisible();
    if (id === 'opencode') {
      await result.getByTestId('ai-site-preview-icon-button').click();
      const dialog = page.getByRole('dialog', {
        name: '选择网站图标',
        exact: true,
      });
      await dialog.getByRole('tab', { name: '通用图标', exact: true }).click();
      await dialog
        .getByRole('button', { name: '选择 音乐 图标', exact: true })
        .click();
      await expect(
        result.locator('[data-website-logo="icon:music"]'),
      ).toBeVisible();
    }
    await confirm.click();
    await expect(result).toHaveAttribute('data-ai-state', 'saved');
  }
  const logos = async () =>
    (await persistedNavigation(page)).catalog.sites
      .filter((site: { name: string }) =>
        sites.some(([name]) => name === site.name),
      )
      .map((site: { logo: unknown }) => site.logo);
  expect(await logos()).toEqual([
    { type: 'icon', id: 'music' },
    { type: 'brand', id: 'hermesagent' },
    { type: 'brand', id: 'antigravity' },
  ]);
  await ask(page, '将 OpenCode 恢复为品牌图标');
  await expect(
    result.getByRole('checkbox', { name: '应用 OpenCode 图标' }),
  ).toBeChecked();
  await confirm.click();
  await expect(result).toHaveAttribute('data-ai-state', 'saved');
  expect(await logos()).toEqual(
    sites.map(([, , id]) => ({ type: 'brand', id })),
  );

  await ask(page, '检查 OpenCode 的品牌图标');
  await expect(result).toHaveAttribute('data-ai-state', 'ready');
  await expect(result).toContainText('这个网站已经在使用对应的品牌图标');
  await expect(confirm).toHaveCount(0);
  await ask(page, '先继续讨论图标');
  await expect(result).toContainText('图标整理完成。');
  await returnToSearch(page);
  await page.reload();
  await open(page);
  const history = page.getByLabel('历史消息').filter({
    hasText: '检查 OpenCode 的品牌图标',
  });
  await expect(history).toContainText('这个网站已经在使用对应的品牌图标');
  await expect(history).not.toContainText('执行失败');
});

test('Pel quick replies stay usable over an old pending card and read-only history stays neutral', async ({
  page,
}) => {
  await fixture(page, true);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(
    (key) => sessionStorage.setItem('test-only-ai-key', key),
    secret,
  );
  const replies = [
    discuss(
      intent({
        action: 'create_category',
        scope: 'categories',
        name: '方案测试',
      }),
    ),
    {
      message: '可以先整理工作分组。',
      options: [
        {
          title: '按用途整理',
          summary: '保留工作分组。',
          prompt: '按用途整理工作分组。',
        },
      ],
    },
    {
      message: '也可以先跳过缺少网址的网站。',
      suggestions: [{ label: '先跳过该项', prompt: '先跳过缺少网址的网站。' }],
    },
    {
      message: '还缺一个网址。',
      draft: {
        status: 'incomplete',
        missing: ['补充网站网址'],
        steps: [
          {
            key: 's1',
            intent: intent({
              action: 'create_site',
              name: '待核对网站',
              category: '工作',
              target: '',
            }),
          },
        ],
      },
    },
    { message: '已了解。' },
  ];
  await mockDiscussion(page, () => replies.shift());
  await page.goto('/');
  const assistant = await open(page);
  const results = assistant.getByLabel('Pel 结果');
  const before = await persistedNavigation(page);
  await ask(page, '新建方案测试分类');
  await expect(results.last()).toHaveAttribute('data-ai-state', 'pending');
  await ask(page, '还有哪些整理方案？');
  const option = results.last().getByRole('button', { name: /按用途整理/u });
  await expect(option).toBeEnabled();
  await expect(results.first()).toHaveAttribute('data-ai-state', 'pending');
  await option.click();
  const suggestion = results
    .last()
    .getByRole('button', { name: '先跳过该项', exact: true });
  await expect(suggestion).toBeEnabled();
  await expect(results.first()).toHaveAttribute('data-ai-state', 'pending');
  await expect(
    assistant.getByRole('button', { name: /按用途整理/u }),
  ).toBeDisabled();
  await suggestion.click();
  await expect(results.last()).toHaveAttribute('data-ai-state', 'ready');
  await expect(results.last()).toContainText('补充网站网址');
  await ask(page, '先继续讨论');
  await expect(results.last()).toContainText('已了解。');
  await expect(results).toHaveCount(5);
  await expect(results.nth(3)).toHaveAttribute('data-ai-state', 'ready');
  await expect(results.nth(3)).not.toContainText('执行失败');
  expect(await persistedNavigation(page)).toEqual(before);
  await expect
    .poll(() =>
      page.evaluate(() => {
        const data = JSON.parse(
          localStorage.getItem('test-only-history') ?? 'null',
        );
        return data?.sessions
          .flatMap(
            (session: { entries: { message?: string }[] }) => session.entries,
          )
          .find(
            (entry: { message?: string }) => entry.message === '还缺一个网址。',
          );
      }),
    )
    .toMatchObject({ state: 'ready', operation: false });

  await returnToSearch(page);
  await page.reload();
  await open(page);
  const history = page
    .getByLabel('历史消息')
    .filter({ hasText: '还缺一个网址。' });
  await expect(history).toBeVisible();
  await expect(history).not.toContainText('执行失败');
  await expect(
    history.getByRole('button', { name: '确认并执行', exact: true }),
  ).toHaveCount(0);
});

test('Pel English custom engine checkboxes name the engine being added', async ({
  page,
}) => {
  await fixture(page, true);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript((key) => {
    localStorage.setItem(
      key,
      JSON.stringify({
        schemaVersion: 2,
        onboardingCompleted: true,
        language: 'en',
      }),
    );
    sessionStorage.setItem('test-only-ai-key', 'test-only-fake-key');
  }, PREFERENCES_KEY);
  await mockDiscussion(page, () => ({
    message: 'Add MDN as a search engine.',
    draft: {
      status: 'complete',
      settings: {
        greetingNickname: 'Sam',
        addCustomSearchEngines: [
          {
            name: 'MDN',
            urlTemplate: 'https://developer.mozilla.org/search?q=%s',
          },
        ],
      },
    },
  }));
  await page.goto('/');
  const assistant = await open(page);
  await assistant
    .getByLabel('Manage request', { exact: true })
    .fill('Add MDN at https://developer.mozilla.org/search?q=%s');
  await assistant
    .getByRole('button', { name: 'Send request', exact: true })
    .click();
  const card = assistant.getByTestId('ai-settings-preview-card');
  await expect(
    card.getByRole('checkbox', {
      name: 'Enable Add custom engine MDN',
      exact: true,
    }),
  ).toBeChecked();
});

test('Pel English navigation summaries, exploration and v1 history use localized labels', async ({
  page,
}) => {
  await fixture(page, true);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript((key) => {
    if (sessionStorage.getItem('test-only-ai-key')) return;
    sessionStorage.setItem('test-only-ai-key', 'test-only-fake-key');
    localStorage.setItem(
      key,
      JSON.stringify({
        schemaVersion: 2,
        language: 'en',
        onboardingCompleted: true,
      }),
    );
    localStorage.setItem(
      'test-only-history',
      JSON.stringify({
        version: 1,
        epoch: 'english',
        deleted: [],
        sessions: [
          {
            id: 'legacy',
            owner: 'old',
            revision: 1,
            archived: true,
            createdAt: 1,
            updatedAt: 2,
            title: '新会话',
            entries: [
              {
                id: 'legacy-multi',
                at: 1,
                updatedAt: 2,
                executionAt: 2,
                text: 'Add two sites',
                state: 'saved',
                operation: true,
                title: '多步骤计划 · 2 项',
                lines: [
                  '总操作数量：2',
                  '步骤 1：新增网站',
                  '已读取并核验实际保存结果。',
                  '目标分类：工作',
                  '状态：已完成（已核验保存）',
                  '步骤 2：编辑原生书签',
                  '状态：已完成（已核验保存）',
                ],
                note: '已完成 2 项修改并保存。',
                error: '',
              },
            ],
          },
        ],
      }),
    );
  }, PREFERENCES_KEY);
  const plan = (...names: string[]) => ({
    message: 'Ready.',
    draft: {
      status: 'complete',
      steps: names.map((name, index) => ({
        key: 's' + (index + 1),
        intent: intent({
          action: 'create_site',
          target: '',
          category: '工作',
          name,
          url: 'https://' + name.toLowerCase() + '.example/',
        }),
      })),
    },
  });
  const responses = [
    {
      message: 'Checking.',
      query: intent(),
      continueAfterQuery: true,
      draft: null,
    },
    plan('Alpha'),
    plan('Beta', 'Gamma'),
  ];
  await mockDiscussion(page, () => responses.shift());
  await page.goto('/');
  const assistant = await open(page);
  await assistant
    .getByRole('button', { name: 'Expand conversation list' })
    .click();
  const legacy = assistant.getByLabel('History messages').first();
  await expect(
    assistant
      .getByRole('navigation', { name: 'Session history' })
      .getByTitle('New session'),
  ).toBeAttached();
  await legacy.getByRole('button', { name: 'Details' }).click();
  await expect(legacy).toContainText('Step 2: Edit bookmark');
  await expect(legacy).toContainText('Saved changes verified.');
  await expect(legacy).toContainText('Status: Completed and verified');
  await expect(legacy).not.toContainText(/\p{Script=Han}/u);
  await assistant
    .getByRole('button', { name: 'New session', exact: true })
    .first()
    .click();
  const card = assistant.getByLabel('Pel result').last();
  for (const prompt of ['Add Alpha', 'Add Beta and Gamma']) {
    await page.getByLabel('Manage request', { exact: true }).fill(prompt);
    await page
      .getByRole('button', { name: 'Send request', exact: true })
      .click();
    await expect(card).toHaveAttribute('data-ai-state', 'pending');
    if (prompt === 'Add Alpha') {
      await card
        .getByRole('button', { name: 'Checked local data (1)' })
        .click();
      await expect(card).toContainText('Sites · Results: 1');
    }
    await expect(card).toContainText('Work');
    await expect(card).not.toContainText(/\p{Script=Han}/u);
    await card
      .getByRole('button', { name: 'Confirm and run', exact: true })
      .click();
    await expect(card).toHaveAttribute('data-ai-state', 'saved');
    await card.getByRole('button', { name: 'Details', exact: true }).click();
    await expect(card).not.toContainText(/\p{Script=Han}/u);
  }
  await expect(card.locator('[data-step-state=completed]')).toHaveCount(2);
  await expect(card).toContainText('Saved');
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          JSON.parse(localStorage.getItem('test-only-history')!).sessions[0]
            .entries[1]?.state,
      ),
    )
    .toBe('saved');
  await page.reload();
  await open(page);
  const restored = assistant.getByLabel('History messages');
  await expect(restored).toHaveCount(2);
  for (const entry of await restored.all()) {
    await entry.getByRole('button', { name: 'Details', exact: true }).click();
    await expect(entry).not.toContainText(/\p{Script=Han}/u);
  }
  await expect(restored.last()).toContainText('Operation details · 2');
});

test('Pel session entry protects drafts and remembers only desktop toggles', async ({
  page,
}) => {
  await fixture(page, true);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(
    ({ secret, key }) => {
      sessionStorage.setItem('test-only-ai-key', secret);
      if (!localStorage.getItem(key))
        localStorage.setItem(
          key,
          JSON.stringify({
            schemaVersion: 2,
            onboardingCompleted: true,
            habits: ['偏好简短回复'],
          }),
        );
    },
    { secret, key: PREFERENCES_KEY },
  );
  let release!: () => void;
  const wait = new Promise<void>((r) => {
    release = r;
  });
  await page.route('https://api.deepseek.com/**', async (route) => {
    await wait;
    await route.fulfill({
      json: completion({ message: '你好。', draft: null }),
    });
  });
  await page.goto('/');
  const a = await open(page);
  const field = a.locator('#ai-request');
  const fresh = a.getByRole('button', { name: '新建会话', exact: true });
  const shortcut = a.locator('header').getByTitle('新建会话');
  const confirm = a.getByRole('button', { name: '确认', exact: true });
  const discard = a.getByText('放弃未发送的草稿并新建会话？');
  await expect(shortcut.locator('svg.lucide-square-pen')).toBeVisible();
  await fresh.click();
  await expect(field).toBeFocused();
  await field.fill('保留');
  await fresh.click();
  await expect(discard).toBeVisible();
  await a.getByRole('button', { name: '返回', exact: true }).click();
  await expect(field).toHaveValue('保留');
  await fresh.click();
  await confirm.click();
  await expect(field).toHaveValue('');
  await expect(field).toBeFocused();
  await a.locator('input[type=file][accept*="image/png"]').setInputFiles({
    name: 'draft.png',
    mimeType: 'image/png',
    buffer: await field.screenshot(),
  });
  await expect(a.locator('[data-ai-image-preview]')).toBeVisible();
  await fresh.click();
  await expect(discard).toBeVisible();
  await confirm.click();
  await expect(a.locator('[data-ai-image-preview]')).toHaveCount(0);
  expect(
    await page.evaluate(
      () =>
        JSON.parse(localStorage.getItem('test-only-history') || 'null')
          ?.sessions.length ?? 0,
    ),
  ).toBe(0);
  await ask(page, '你好');
  await expect(fresh).toBeDisabled();
  release();
  await expect(a.getByLabel('Pel 结果').last()).toContainText('你好。');
  await page.reload();
  await open(page);
  await expect(shortcut).toBeVisible();
  await expect(a.getByRole('region', { name: '聊天历史' })).toBeVisible();
  await showHistory(page);
  await expect(shortcut).toHaveCount(0);
  await expect(fresh).toHaveCount(1);
  await field.fill('下一轮');
  await fresh.click();
  await expect(discard).toBeVisible();
  await confirm.click();
  await expect(field).toBeFocused();
  await expect(a).toHaveAttribute('data-sidebar-open', 'true');
  await ask(page, '再次你好');
  await expect(a.getByLabel('Pel 结果').last()).toContainText('你好。');
  await fresh.click();
  await expect(field).toBeFocused();
  await expect(a.getByText('想整理什么？')).toBeVisible();
  expect(
    await page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key)!).habits,
      PREFERENCES_KEY,
    ),
  ).toContain('偏好简短回复');
  await page.reload();
  await open(page);
  await expect(a).toHaveAttribute('data-sidebar-open', 'true');
  for (const [width, size] of [
    [360, 'max'],
    [390, 'large'],
    [480, 'medium'],
  ] as const) {
    await page.setViewportSize({ width, height: 740 });
    await page.evaluate(
      ({ key, size }) => {
        const data = JSON.parse(localStorage.getItem(key)!);
        localStorage.setItem(
          key,
          JSON.stringify({ ...data, layout: { ...data.layout, aiSize: size } }),
        );
      },
      { key: PREFERENCES_KEY, size },
    );
    await page.reload();
    await page
      .getByRole('button', { name: '打开资源导航', exact: true })
      .click();
    await open(page);
    await expect(page.locator('html')).toHaveAttribute('data-ai-size', size);
    await expect(shortcut).toBeVisible();
    expect(
      await a
        .locator('.ai-header')
        .evaluate(
          (el) =>
            el.scrollWidth <= el.clientWidth &&
            [...el.children].every(
              (child) =>
                child.getBoundingClientRect().right <=
                el.getBoundingClientRect().right + 1,
            ),
        ),
    ).toBe(true);
    await showHistory(page);
    await expect(shortcut).toHaveCount(0);
    await a.getByRole('button', { name: '关闭会话列表' }).click();
  }
  await page.setViewportSize({ width: 1440, height: 960 });
  await a.getByRole('button', { name: '收起会话列表' }).click();
  await page.reload();
  await open(page);
  await expect(shortcut).toBeVisible();
  await expect(a).toHaveAttribute('data-sidebar-open', 'false');
});

test('resolveAiCapabilities preserves behavioral equivalence for all providers and unknown models', async () => {
  expect(resolveAiCapabilities('deepseek', 'deepseek-flash')).toEqual({
    supportsThinkingToggle: true,
    thinkingParam: 'deepseek',
    autoToolWithoutThinking: false,
    maxTokensField: 'max_tokens',
    planningMaxTokens: 12_000,
    thinkingMaxTokens: 24_000,
    singleMaxTokens: 1200,
    planningTimeoutMs: 90_000,
    defaultTimeoutMs: 30_000,
    allowStopOnToolCall: false,
  });
  expect(resolveAiCapabilities('deepseek', 'unknown-model')).toEqual(
    resolveAiCapabilities('deepseek', 'deepseek-chat'),
  );
  expect(resolveAiCapabilities('openai', 'gpt-4.1-mini')).toEqual({
    supportsThinkingToggle: false,
    thinkingParam: 'none',
    autoToolWithoutThinking: true,
    maxTokensField: 'max_completion_tokens',
    planningMaxTokens: 12_000,
    thinkingMaxTokens: 24_000,
    singleMaxTokens: 1200,
    planningTimeoutMs: 90_000,
    defaultTimeoutMs: 30_000,
    allowStopOnToolCall: true,
  });
  expect(resolveAiCapabilities('opencode-go', 'deepseek-v4.1-flash')).toEqual({
    supportsThinkingToggle: false,
    thinkingParam: 'none',
    autoToolWithoutThinking: true,
    maxTokensField: 'max_tokens',
    planningMaxTokens: 12_000,
    thinkingMaxTokens: 24_000,
    singleMaxTokens: 1200,
    planningTimeoutMs: 90_000,
    defaultTimeoutMs: 30_000,
    allowStopOnToolCall: true,
    sessionHeader: 'x-opencode-session',
  });
  for (const id of ['gemini', 'openrouter', 'ollama', 'custom', 'unknown']) {
    expect(resolveAiCapabilities(id, 'mystery-model')).toEqual({
      supportsThinkingToggle: false,
      thinkingParam: 'none',
      autoToolWithoutThinking: true,
      maxTokensField: 'max_tokens',
      planningMaxTokens: 12_000,
      thinkingMaxTokens: 24_000,
      singleMaxTokens: 1200,
      planningTimeoutMs: 90_000,
      defaultTimeoutMs: 30_000,
      allowStopOnToolCall: true,
    });
  }

  const seenBodies: Array<{
    url: string;
    headers: Record<string, string>;
    body: Record<string, unknown>;
  }> = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input.toString();
    const headers = Object.fromEntries(new Headers(init?.headers).entries());
    const body = JSON.parse(String(init?.body ?? '{}')) as Record<
      string,
      unknown
    >;
    seenBodies.push({ url, headers, body });
    return Response.json({
      choices: [
        {
          finish_reason: 'tool_calls',
          message: {
            tool_calls: [
              {
                type: 'function',
                function: {
                  name: 'discuss_navigation',
                  arguments: JSON.stringify({ message: 'OK' }),
                },
              },
            ],
          },
        },
      ],
    });
  };
  try {
    const service = createAiService({
      read: async () => 'sk-test-12345678',
      save: async () => {},
      remove: async () => {},
      subscribe: () => () => {},
    });
    await service.discuss(
      '你好',
      new AbortController().signal,
      '{}',
      undefined,
      undefined,
      'zh-CN',
      undefined,
      { provider: 'deepseek', model: 'deepseek-flash', thinking: false },
    );
    await service.discuss(
      '你好',
      new AbortController().signal,
      '{}',
      undefined,
      undefined,
      'zh-CN',
      undefined,
      { provider: 'openai', model: 'gpt-4.1-mini' },
    );
    await service.discuss(
      '你好',
      new AbortController().signal,
      '{}',
      undefined,
      undefined,
      'zh-CN',
      undefined,
      { provider: 'opencode-go', model: 'deepseek-v4.1-flash' },
    );
    expect(seenBodies[0]?.body.thinking).toEqual({ type: 'disabled' });
    expect(seenBodies[0]?.body.temperature).toBe(0);
    expect(seenBodies[0]?.body.tool_choice).toBeDefined();
    expect(seenBodies[0]?.body.max_tokens).toBe(12_000);
    expect(seenBodies[1]?.body.thinking).toBeUndefined();
    expect(seenBodies[1]?.body.max_completion_tokens).toBe(12_000);
    expect(seenBodies[1]?.body.tool_choice).toBeUndefined();
    expect(seenBodies[2]?.headers['x-opencode-session']).toMatch(/^ses_/);
    expect(seenBodies[2]?.body.thinking).toBeUndefined();
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Pel history reading is deferred until entering Pel or Pel settings and stays subscribed across tabs', async ({
  page,
}) => {
  await page.addInitScript((historyKey) => {
    const originalGetItem = Storage.prototype.getItem;
    (window as unknown as { __historyReadCount: number }).__historyReadCount =
      0;
    Storage.prototype.getItem = function (key: string) {
      if (this === window.localStorage && key === historyKey) {
        (
          window as unknown as { __historyReadCount: number }
        ).__historyReadCount += 1;
      }
      return originalGetItem.call(this, key);
    };
  }, AI_HISTORY_KEY);
  await fixture(page, AI_HISTORY_KEY);
  const seeded: HistoryData = {
    version: 1,
    epoch: 'epoch-lazy-1',
    deleted: [],
    sessions: [
      {
        id: 'session-lazy-1',
        owner: 'owner-1',
        revision: 1,
        title: '已有会话',
        createdAt: 100,
        updatedAt: 100,
        archived: false,
        entries: [
          {
            id: 'entry-1',
            at: 100,
            updatedAt: 100,
            executionAt: null,
            text: '你好',
            state: 'saved',
            title: '你好',
            lines: ['你好'],
            operation: false,
            error: '',
            note: '',
          },
        ],
      },
    ],
  };
  await page.addInitScript(
    ({ key, value }) => {
      localStorage.setItem(key, JSON.stringify(value));
    },
    { key: AI_HISTORY_KEY, value: seeded },
  );

  // 1. Cold start on Home does not read aiHistory
  await page.goto('/');
  await expect(page.getByTestId('primary-island')).toHaveAttribute(
    'data-mode',
    'home',
  );
  expect(
    await page.evaluate(
      () =>
        (window as unknown as { __historyReadCount: number })
          .__historyReadCount,
    ),
  ).toBe(0);

  // 2. Opening Settings -> Pel triggers the history read
  await openAiSettings(page);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as unknown as { __historyReadCount: number })
            .__historyReadCount,
      ),
    )
    .toBeGreaterThan(0);
  await expect(
    page.getByRole('button', { name: '清空全部会话' }),
  ).toBeEnabled();

  // 3. On a fresh page, opening Pel triggers read and latches cross-tab subscription
  await page.goto('/');
  expect(
    await page.evaluate(
      () =>
        (window as unknown as { __historyReadCount: number })
          .__historyReadCount,
    ),
  ).toBe(0);
  const a = await open(page);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as unknown as { __historyReadCount: number })
            .__historyReadCount,
      ),
    )
    .toBeGreaterThan(0);
  await a.getByRole('button', { name: '展开会话列表' }).click();
  await expect(a.getByText('已有会话')).toBeVisible();

  // Return home, simulate another tab adding a session via storage event, and verify latched sync
  await returnToSearch(page);
  await page.evaluate(
    ({ key, seededData }) => {
      const updated: HistoryData = {
        ...seededData,
        sessions: [
          {
            ...seededData.sessions[0]!,
            id: 'session-lazy-2',
            title: '跨标签新会话',
            updatedAt: 200,
          },
          ...seededData.sessions,
        ],
      };
      localStorage.setItem(key, JSON.stringify(updated));
      window.dispatchEvent(new StorageEvent('storage', { key }));
    },
    { key: AI_HISTORY_KEY, seededData: seeded },
  );
  await open(page);
  await expect(a.getByText('跨标签新会话')).toBeVisible();
});

test('custom provider key binding blocks mismatched baseUrl in settings until explicitly rebound', async ({
  page,
}) => {
  await fixture(page);
  const requests: Array<{ url: string; auth: string | null }> = [];
  await page.route('https://one.example/**', async (route) => {
    requests.push({
      url: route.request().url(),
      auth: route.request().headers().authorization ?? null,
    });
    await route.fulfill({
      json: {
        model: 'custom-m1',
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
                      scope: 'categories',
                    }),
                  },
                },
              ],
            },
          },
        ],
      },
    });
  });
  await page.route('https://two.example/**', async (route) => {
    requests.push({
      url: route.request().url(),
      auth: route.request().headers().authorization ?? null,
    });
    await route.fulfill({
      json: {
        model: 'custom-m1',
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
                      scope: 'categories',
                    }),
                  },
                },
              ],
            },
          },
        ],
      },
    });
  });

  await page.goto('/');
  const area = await openAiSettings(page);
  await area.getByRole('combobox', { name: '服务商', exact: true }).click();
  await page.getByRole('option', { name: '自定义 OpenAI 兼容服务' }).click();

  const baseUrlInput = area.getByLabel('接口地址', { exact: true });
  await baseUrlInput.fill('https://one.example/v1');
  await area.getByRole('button', { name: '保存', exact: true }).click();

  await area.getByLabel(/API Key/).fill('sk-custom-bound-12345678');
  await area.getByRole('button', { name: '保存 Key', exact: true }).click();
  await expect(area.getByText('已就绪')).toBeVisible();

  await area.getByRole('button', { name: '手动输入', exact: true }).click();
  await area.getByLabel('模型 ID', { exact: true }).fill('custom-m1');
  await area.getByLabel('模型 ID', { exact: true }).press('Enter');

  // Switch baseUrl to two.example: key must be marked mismatched and test blocked
  await baseUrlInput.fill('https://two.example/v1');
  await area.getByRole('button', { name: '保存', exact: true }).click();
  await expect(area.getByText('未绑定当前地址')).toBeVisible();
  await expect(
    area.getByText(
      '已保存的密钥绑定于 https://one.example/v1，不会自动发送到当前地址。',
    ),
  ).toBeVisible();
  await expect(area.getByRole('button', { name: '测试连接' })).toHaveCount(0);
  expect(requests).toHaveLength(0);

  // Explicitly rebind to current URL
  await area.getByRole('button', { name: '绑定到当前地址' }).click();
  await expect(area.getByText('已就绪')).toBeVisible();
  await area.getByRole('button', { name: '测试连接' }).click();
  await expect(area.getByText('连接成功')).toBeVisible();
  expect(requests.at(-1)).toEqual({
    url: 'https://two.example/v1/chat/completions',
    auth: 'Bearer sk-custom-bound-12345678',
  });
});

test('OpenAI gpt-5.1 thinking capability, reasoning_effort request body, and reasoning fallback extraction', async () => {
  expect(resolveAiCapabilities('openai', 'gpt-5.1')).toEqual({
    supportsThinkingToggle: true,
    thinkingParam: 'openai-reasoning-effort',
    autoToolWithoutThinking: true,
    maxTokensField: 'max_completion_tokens',
    planningMaxTokens: 12_000,
    thinkingMaxTokens: 24_000,
    singleMaxTokens: 1200,
    planningTimeoutMs: 90_000,
    defaultTimeoutMs: 30_000,
    allowStopOnToolCall: true,
  });
  expect(resolveAiCapabilities('openai', ' gpt-5.1 ')).toEqual(
    resolveAiCapabilities('openai', 'gpt-5.1'),
  );
  for (const model of ['gpt-4.1-mini', 'gpt-4o', 'o4-mini']) {
    expect(resolveAiCapabilities('openai', model)).toMatchObject({
      supportsThinkingToggle: false,
      thinkingParam: 'none',
      maxTokensField: 'max_completion_tokens',
    });
  }

  const secretKey = 'sk-openai-secret-key-12345678';
  const bodies: Record<string, unknown>[] = [];
  let mode: 'sse-reasoning' | 'sse-both' | 'json-reasoning' | 'json-both' =
    'sse-reasoning';

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as Record<
      string,
      unknown
    >;
    bodies.push(body);
    const toolArgs = JSON.stringify({ message: '你好，已完成检查。' });

    if (mode === 'sse-reasoning' || mode === 'sse-both') {
      const deltaReasoning =
        mode === 'sse-reasoning'
          ? { reasoning: `thinking with ${secretKey}` }
          : {
              reasoning_content: `primary ${secretKey}`,
              reasoning: `duplicate ${secretKey}`,
            };
      const sse = [
        `data: ${JSON.stringify({
          choices: [{ delta: deltaReasoning }],
        })}\n\n`,
        `data: ${JSON.stringify({
          choices: [
            {
              finish_reason: 'tool_calls',
              delta: {
                tool_calls: [
                  {
                    index: 0,
                    type: 'function',
                    function: {
                      name: 'discuss_navigation',
                      arguments: toolArgs,
                    },
                  },
                ],
              },
            },
          ],
        })}\n\n`,
        'data: [DONE]\n\n',
      ].join('');
      return new Response(sse, {
        status: 200,
        headers: { 'content-type': 'text/event-stream' },
      });
    }

    const msgReasoning =
      mode === 'json-reasoning'
        ? { reasoning: `nonstream ${secretKey}` }
        : {
            reasoning_content: `primary-nonstream ${secretKey}`,
            reasoning: `duplicate-nonstream ${secretKey}`,
          };
    return Response.json({
      choices: [
        {
          finish_reason: 'tool_calls',
          message: {
            ...msgReasoning,
            tool_calls: [
              {
                type: 'function',
                function: {
                  name: 'discuss_navigation',
                  arguments: toolArgs,
                },
              },
            ],
          },
        },
      ],
    });
  };

  try {
    const service = createAiService({
      read: async () => secretKey,
      save: async () => {},
      remove: async () => {},
      subscribe: () => () => {},
    });

    const controller = new AbortController();
    const progressLog: Array<{ reasoning: string; thinking: boolean }> = [];
    await service.discuss(
      '查看一下',
      controller.signal,
      '{}',
      undefined,
      undefined,
      'zh-CN',
      undefined,
      {
        provider: 'openai',
        model: 'gpt-5.1',
        thinking: true,
        onProgress: (reasoning, thinking) =>
          progressLog.push({ reasoning, thinking }),
      },
    );
    expect(bodies[0]).toMatchObject({
      model: 'gpt-5.1',
      reasoning_effort: 'medium',
      max_completion_tokens: 24_000,
    });
    expect(bodies[0]).not.toHaveProperty('thinking');
    expect(progressLog.at(-1)?.reasoning).toContain('thinking with');
    expect(progressLog.at(-1)?.reasoning).not.toContain(secretKey);

    mode = 'sse-both';
    progressLog.length = 0;
    await service.discuss(
      '查看一下',
      controller.signal,
      '{}',
      undefined,
      undefined,
      'zh-CN',
      undefined,
      {
        provider: 'openai',
        model: 'gpt-5.1',
        thinking: false,
        onProgress: (reasoning, thinking) =>
          progressLog.push({ reasoning, thinking }),
      },
    );
    expect(bodies[1]).toMatchObject({
      model: 'gpt-5.1',
      reasoning_effort: 'none',
      max_completion_tokens: 12_000,
    });
    expect(progressLog.at(-1)?.reasoning).toContain('primary');
    expect(progressLog.at(-1)?.reasoning).not.toContain('duplicate');
    expect(progressLog.at(-1)?.reasoning).not.toContain(secretKey);

    await service.discuss(
      '查看一下',
      controller.signal,
      '{}',
      undefined,
      undefined,
      'zh-CN',
      undefined,
      {
        provider: 'openai',
        model: 'gpt-4.1-mini',
        thinking: true,
      },
    );
    expect(bodies[2]).toMatchObject({
      model: 'gpt-4.1-mini',
      max_completion_tokens: 12_000,
    });
    expect(bodies[2]).not.toHaveProperty('reasoning_effort');
    expect(bodies[2]).not.toHaveProperty('thinking');

    // Non-streaming reasoning fallback & no duplicate concatenation
    mode = 'json-reasoning';
    progressLog.length = 0;
    await service.discuss(
      '查看一下',
      controller.signal,
      '{}',
      undefined,
      undefined,
      'zh-CN',
      undefined,
      {
        provider: 'openai',
        model: 'gpt-5.1',
        thinking: true,
        onProgress: (reasoning, thinking) =>
          progressLog.push({ reasoning, thinking }),
      },
    );
    expect(progressLog.at(-1)?.reasoning).toContain('nonstream');
    expect(progressLog.at(-1)?.reasoning).not.toContain(secretKey);

    mode = 'json-both';
    progressLog.length = 0;
    await service.discuss(
      '查看一下',
      controller.signal,
      '{}',
      undefined,
      undefined,
      'zh-CN',
      undefined,
      {
        provider: 'openai',
        model: 'gpt-5.1',
        thinking: true,
        onProgress: (reasoning, thinking) =>
          progressLog.push({ reasoning, thinking }),
      },
    );
    expect(progressLog.at(-1)?.reasoning).toContain('primary-nonstream');
    expect(progressLog.at(-1)?.reasoning).not.toContain('duplicate-nonstream');
    expect(progressLog.at(-1)?.reasoning).not.toContain(secretKey);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Settings UI toggles thinking switch for OpenAI gpt-5.1 without resetting aiThinking', async ({
  page,
}) => {
  await fixture(page);
  await page.addInitScript((key) => {
    localStorage.setItem(
      key,
      JSON.stringify({
        schemaVersion: 2,
        onboardingCompleted: true,
        aiThinking: false,
      }),
    );
  }, PREFERENCES_KEY);

  await page.goto('/');
  const area = await openAiSettings(page);
  await area.getByRole('combobox', { name: '服务商', exact: true }).click();
  await page.getByRole('option', { name: 'OpenAI', exact: true }).click();

  // Default gpt-4.1-mini hides thinking toggle
  const thinkingSwitch = area.getByRole('switch', { name: '深度思考' });
  await expect(thinkingSwitch).toHaveCount(0);

  // Switch to gpt-5.1: thinking switch appears and preserves aiThinking=false
  await area.getByRole('combobox', { name: '使用模型', exact: true }).click();
  await page.getByRole('option', { name: 'gpt-5.1' }).click();
  await expect(thinkingSwitch).toBeVisible();
  await expect(thinkingSwitch).not.toBeChecked();

  // Enable thinking, switch to gpt-4.1-mini and back to gpt-5.1: preference preserved
  await thinkingSwitch.click();
  await expect(thinkingSwitch).toBeChecked();
  await area.getByRole('combobox', { name: '使用模型', exact: true }).click();
  await page.getByRole('option', { name: 'gpt-4.1-mini' }).click();
  await expect(thinkingSwitch).toHaveCount(0);

  await area.getByRole('combobox', { name: '使用模型', exact: true }).click();
  await page.getByRole('option', { name: 'gpt-5.1' }).click();
  await expect(thinkingSwitch).toBeChecked();
});
