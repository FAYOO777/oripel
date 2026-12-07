import type { HistoryData } from '../packages/core/src/ai-history';
import type { Draft } from '../packages/core/src/ai-discussion';
import { expect, test, type Page } from './app-test';
import {
  parseAiIntent,
  previewAiIntent,
  type AiIntent,
} from '../packages/core/src/ai';
import {
  bookmarkEntries,
  convertBookmarks,
  writeBookmark,
  type BookmarkWritePlan,
} from '../packages/core/src/bookmarks';
import {
  DEFAULT_PREFERENCES,
  PREFERENCES_KEY,
} from '../packages/core/src/preferences';
import { aiBookmarkFixture } from './ai-bookmark-fixture';

const intent = (patch: Partial<AiIntent> = {}): AiIntent => ({
  action: 'edit_bookmark',
  scope: 'bookmarks',
  target: 'GitHub',
  category: '',
  name: '',
  url: '',
  emptyOnly: false,
  ...patch,
});
const cases: { label: string; patch: Partial<AiIntent> }[] = [
  {
    label: 'create',
    patch: {
      action: 'create_bookmark',
      target: '',
      name: 'DeepSeek',
      url: 'https://www.deepseek.com',
      category: 'AI 工具',
    },
  },
  {
    label: 'edit',
    patch: { name: 'GitHub 工作台', url: 'https://github.com/settings' },
  },
  {
    label: 'move',
    patch: {
      action: 'move_bookmark',
      sourceFolder: '工作',
      category: 'AI 工具',
    },
  },
  {
    label: 'delete',
    patch: { action: 'delete_bookmark', sourceFolder: '工作' },
  },
];
function preview(
  f: ReturnType<typeof aiBookmarkFixture>,
  patch: Partial<AiIntent>,
) {
  return previewAiIntent(
    intent(patch),
    DEFAULT_PREFERENCES.navigation,
    convertBookmarks(f.tree),
    true,
  );
}
function plan(
  f: ReturnType<typeof aiBookmarkFixture>,
  patch: Partial<AiIntent>,
): BookmarkWritePlan {
  return preview(f, patch).plan!.bookmark!;
}

test('bookmark schema accepts single-link intents and rejects extra authority or mixed fields', () => {
  for (const c of cases)
    expect(parseAiIntent(intent(c.patch))).toEqual(intent(c.patch));
  for (const patch of [
    { execute: true },
    { id: 'github' },
    { sourceFolder: 1 },
  ])
    expect(() => parseAiIntent({ ...intent(), ...patch })).toThrow();
  // Incidental model fields are normalized away instead of being executed.
  expect(
    parseAiIntent({
      ...intent(),
      action: 'create_site',
      sourceFolder: '工作',
      emptyOnly: true,
    }),
  ).toMatchObject({ sourceFolder: '', emptyOnly: false });
  expect(
    parseAiIntent({ ...intent(), action: 'create_bookmark_folder' }),
  ).toMatchObject({ action: 'create_bookmark_folder', scope: 'bookmarks' });
  expect(
    parseAiIntent({ ...intent(), action: 'edit_bookmark', scope: 'sites' }),
  ).toMatchObject({ action: 'edit_bookmark', scope: 'bookmarks' });
  expect(
    parseAiIntent({ ...intent(), action: 'delete_bookmark', name: 'other' }),
  ).toMatchObject({ action: 'delete_bookmark', name: '' });
  expect(
    parseAiIntent({
      ...intent(),
      action: 'edit_bookmark',
      category: 'AI 工具',
    }),
  ).toMatchObject({ action: 'edit_bookmark', category: '' });
});

for (const c of cases)
  test(`bookmark ${c.label} preview is read-only; verified write touches only one native ID`, async () => {
    const f = aiBookmarkFixture();
    const before = structuredClone(f.tree);
    const audit = structuredClone(f.find('audit'));
    const p = plan(f, c.patch);
    expect(f.tree).toEqual(before);
    expect(f.calls).toHaveLength(0);
    if (c.label === 'delete')
      expect(preview(f, c.patch).lines.join()).toContain('其他设备');
    await writeBookmark(f.source, p.command, p);
    expect(f.calls).toHaveLength(1);
    expect(f.find('audit')).toEqual(audit);
    if (c.label === 'create')
      expect(f.find('created-1')).toMatchObject({
        parentId: 'ai',
        title: 'DeepSeek',
        url: 'https://www.deepseek.com/',
      });
    if (c.label === 'edit')
      expect(f.find('github')).toMatchObject({
        parentId: 'work',
        title: 'GitHub 工作台',
        url: 'https://github.com/settings',
      });
    if (c.label === 'move')
      expect(f.find('github')).toMatchObject({
        parentId: 'ai',
        title: 'GitHub',
        url: 'https://github.com/',
      });
    if (c.label === 'delete') expect(f.find('github')).toBeUndefined();
  });

test('exact name/URL and full folder paths resolve duplicates locally; missing and unsafe input never writes', () => {
  const f = aiBookmarkFixture();
  f.find('ai').children!.push({
    id: 'duplicate',
    parentId: 'ai',
    title: 'GitHub',
    url: 'https://example.invalid/other',
  });
  expect(() => plan(f, { name: 'new' })).toThrow('不唯一');
  expect(plan(f, { name: 'new', sourceFolder: '工作' }).command).toMatchObject({
    id: 'github',
  });
  expect(
    plan(f, { name: 'new', target: 'https://github.com/' }).command,
  ).toMatchObject({ id: 'github' });
  expect(
    plan(f, { name: 'new', target: 'https://GITHUB.com' }).command,
  ).toMatchObject({ id: 'github' });
  f.find('empty-title').url = 'https://example.invalid/CaseSensitive';
  expect(() =>
    plan(f, { name: 'new', target: 'https://example.invalid/casesensitive' }),
  ).toThrow('不存在');
  f.find('ai').children!.push({
    id: 'work2',
    parentId: 'ai',
    title: '工作',
    children: [],
  });
  expect(() => plan(f, { name: 'new', sourceFolder: '工作' })).toThrow(
    '文件夹不唯一',
  );
  expect(
    plan(f, { name: 'new', sourceFolder: '书签工具栏 / 工作' }).command,
  ).toMatchObject({ id: 'github' });
  for (const patch of [
    { target: '不存在', name: 'new' },
    { target: '工作', action: 'delete_bookmark' as const },
    { target: '锁定', name: 'new' },
    {
      action: 'create_bookmark' as const,
      target: '',
      name: 'new',
      url: 'https://example.invalid/',
      category: '不存在',
    },
    {
      action: 'create_bookmark' as const,
      target: '',
      name: 'new',
      url: 'javascript:alert(1)',
      category: 'AI 工具',
    },
    {
      action: 'create_bookmark' as const,
      target: '',
      name: 'new',
      category: 'AI 工具',
    },
    {
      action: 'create_bookmark' as const,
      target: '',
      url: 'https://example.invalid/',
      category: 'AI 工具',
    },
    { name: 'new', sourceFolder: '不存在' },
    {},
  ])
    expect(() => plan(f, patch)).toThrow();
  expect(f.calls).toHaveLength(0);
});

test('execution re-reads native IDs, types, original fields and folder ancestry before writing', async () => {
  const changes = [
    (f: ReturnType<typeof aiBookmarkFixture>) => {
      f.find('github').title = 'Changed';
    },
    (f: ReturnType<typeof aiBookmarkFixture>) => {
      f.find('github').url = 'https://example.invalid/new';
    },
    (f: ReturnType<typeof aiBookmarkFixture>) => {
      f.find('github').parentId = 'ai';
    },
    (f: ReturnType<typeof aiBookmarkFixture>) => {
      delete f.find('github').url;
      f.find('github').children = [];
    },
    (f: ReturnType<typeof aiBookmarkFixture>) => {
      f.find('github').id = 'removed';
    },
    (f: ReturnType<typeof aiBookmarkFixture>) => {
      f.find('work').title = 'Changed';
    },
    (f: ReturnType<typeof aiBookmarkFixture>) => {
      f.find('ai').title = 'Changed';
    },
    (f: ReturnType<typeof aiBookmarkFixture>) => {
      f.find('ai').parentId = 'work';
    },
    (f: ReturnType<typeof aiBookmarkFixture>) => {
      f.find('ai').id = 'removed';
    },
    (f: ReturnType<typeof aiBookmarkFixture>) => {
      f.find('ai').unmodifiable = 'managed';
    },
  ];
  for (const change of changes) {
    const f = aiBookmarkFixture();
    const p = plan(f, cases[2]!.patch);
    change(f);
    await expect(writeBookmark(f.source, p.command, p)).rejects.toThrow();
    expect(f.calls).toHaveLength(0);
  }
  const f = aiBookmarkFixture();
  const p = plan(f, cases[0]!.patch);
  f.find('ai').children!.push({
    id: 'external',
    parentId: 'ai',
    title: 'External',
    url: 'https://example.invalid/',
  });
  await expect(writeBookmark(f.source, p.command, p)).rejects.toThrow('过期');
  expect(f.calls).toHaveLength(0);
});

test('unrelated updates do not expire plans; unnamed native title and untouched URL are preserved', async () => {
  const f = aiBookmarkFixture();
  const p = plan(f, {
    target: 'https://example.invalid/untitled',
    url: 'https://example.invalid/new',
  });
  f.find('audit').title = 'Other tab';
  await writeBookmark(f.source, p.command, p);
  expect(f.find('empty-title').title).toBe('');
  const rename = plan(f, { name: 'Renamed' });
  await writeBookmark(f.source, rename.command, rename);
  expect(f.find('github').url).toBe('https://github.com/');
});

test('permission, Web preview, native API errors and unverified effects cannot report success or retry writes', async () => {
  for (const c of cases) {
    const f = aiBookmarkFixture();
    const p = plan(f, c.patch);
    f.noop();
    await expect(writeBookmark(f.source, p.command, p)).rejects.toThrow(
      /确认|移动结果/,
    );
    expect(f.calls).toHaveLength(1);
    const broken = aiBookmarkFixture();
    const b = plan(broken, c.patch);
    broken.fail();
    await expect(writeBookmark(broken.source, b.command, b)).rejects.toThrow(
      'API 写入失败',
    );
    expect(broken.calls).toHaveLength(1);
  }
  const f = aiBookmarkFixture();
  const p = plan(f, { name: 'new' });
  f.revoke();
  await expect(writeBookmark(f.source, p.command, p)).rejects.toThrow('权限');
  await expect(
    writeBookmark({ ...f.source, kind: 'mock' }, p.command, p),
  ).rejects.toThrow('不支持');
  expect(f.calls).toHaveLength(0);
});

const completion = (value: AiIntent) => ({
  choices: [
    {
      finish_reason: 'tool_calls',
      message: {
        tool_calls: [
          {
            type: 'function',
            function: {
              name: 'discuss_navigation',
              arguments: JSON.stringify(
                value.action === 'query'
                  ? { message: '已查询。', draft: null, query: value }
                  : {
                      message: '已生成操作草案。',
                      draft: {
                        status: 'complete',
                        missing: [],
                        unhandled: [],
                        steps: [{ key: 's1', dependsOn: [], intent: value }],
                      },
                      query: null,
                    },
              ),
            },
          },
        ],
      },
    },
  ],
});
async function fixture(
  page: Page,
  patch: Partial<AiIntent>,
  steps?: Draft['steps'],
  options?: { text: string; history?: boolean },
) {
  await page.route('**/src/main.tsx*', async (route) => {
    const response = await route.fetch();
    const source = await response.text();
    await route.fulfill({
      response,
      body:
        (options?.history
          ? `import {createHistoryRepository} from '/@fs/root/fff-start/packages/core/src/ai-history.ts';
const testHistoryKey='test-bulk-pel-history';
const testHistory={request:createHistoryRepository({read:async()=>JSON.parse(localStorage.getItem(testHistoryKey)||'null')??undefined,write:async data=>localStorage.setItem(testHistoryKey,JSON.stringify(data)),key:async()=> 'test-only-fake-key'}),subscribe:()=>()=>{}};
`
          : '') +
        `import {createAiService} from '/@fs/root/fff-start/packages/core/src/ai.ts';
import {aiBookmarkFixture} from '/@fs/root/fff-start/tests/ai-bookmark-fixture.ts';
window.bookmarkTest=aiBookmarkFixture();
const aiListeners=new Set();let key='test-only-fake-key';window.aiKeyChange=()=>{key='';aiListeners.forEach(fn=>fn());};
const testAi=createAiService({read:async()=>key,save:async()=>{},remove:async()=>{},subscribe:fn=>{aiListeners.add(fn);return()=>aiListeners.delete(fn);}});
` +
        source.replace(
          /suggestionTransport:\s*["']same-origin["']/u,
          (m) =>
            `${m},aiService:testAi,bookmarkSource:window.bookmarkTest.source${options?.history ? ',aiHistory:testHistory' : ''}`,
        ),
    });
  });
  const requests: object[] = [];
  await page.route('https://api.deepseek.com/**', async (route) => {
    requests.push(route.request().postDataJSON());
    const json = completion(intent(patch));
    if (steps) {
      json.choices[0]!.message.tool_calls[0]!.function.arguments =
        JSON.stringify({
          message: '已整理书签计划。',
          draft: { status: 'complete', steps },
        });
    }
    await route.fulfill({ json });
  });
  await page.goto('/');
  const trigger = page
    .locator('[data-mode-switch]')
    .getByRole('button', { name: 'Pel', exact: true });
  if (!(await trigger.isVisible()))
    await page
      .getByRole('button', { name: '打开资源导航', exact: true })
      .click();
  await trigger.click();
  await expect(page.getByTestId('primary-island')).toHaveAttribute(
    'data-mode',
    'ai',
  );
  await expect(page.getByTestId('primary-island')).toHaveAttribute(
    'data-morphing',
    'false',
  );
  await page
    .getByLabel('管理请求', { exact: true })
    .fill(
      options?.text ??
        (patch.url
          ? `仅处理我指定的一条书签，网址为 ${patch.url}`
          : '仅处理我指定的一条书签'),
    );
  await page.getByRole('button', { name: '发送请求' }).click();
  const result = page.getByLabel('Pel 结果').last();
  if (steps) await expect(result).toHaveAttribute('data-ai-state', 'pending');
  else await expect(result).toContainText('尚未执行');
  return requests;
}
async function state(page: Page) {
  return page.evaluate(() => {
    const f = (
      window as unknown as {
        bookmarkTest: ReturnType<typeof aiBookmarkFixture>;
      }
    ).bookmarkTest;
    return {
      tree: f.tree,
      calls: f.calls,
      prefs: localStorage.getItem('oripel:preferences:v2'),
    };
  });
}
for (const c of cases)
  test(`UI explicit ${c.label} confirmation executes once, verifies and syncs local tree`, async ({
    page,
  }) => {
    const requests = await fixture(page, c.patch);
    const before = await state(page);
    expect(before.calls).toHaveLength(0);
    await page
      .locator('[data-mode-switch]')
      .getByRole('button', { name: 'Pel', exact: true })
      .click();
    await expect(page.getByLabel('Pel 结果').last()).toContainText('尚未执行');
    expect(requests).toHaveLength(1);
    const content = JSON.stringify(requests);
    expect(content).not.toContain('example.invalid/audit');
    const request = requests[0] as {
      messages: { role: string; content: string }[];
    };
    expect(
      request.messages
        .filter(({ role }) => role !== 'user')
        .map(({ content }) => content)
        .join(),
    ).not.toContain('github.com');
    if (c.patch.url)
      expect(request.messages.at(-1)?.content).toContain(c.patch.url);
    await page
      .getByRole('button', { name: '确认并执行' })
      .evaluate((b: HTMLButtonElement) => {
        b.click();
        b.click();
      });
    await expect(page.getByLabel('Pel 结果').last()).toContainText('执行成功');
    const after = await state(page);
    expect(after.calls).toHaveLength(1);
    expect(after.tree).not.toEqual(before.tree);
    expect(after.prefs).toEqual(before.prefs);
    const nodes = bookmarkEntries(convertBookmarks(after.tree));
    if (c.label === 'edit')
      expect(nodes.find((e) => e.node.id === 'github')?.node.name).toBe(
        'GitHub 工作台',
      );
  });

test('UI cancellation leaves native fixture untouched; events expire stale plan before confirmation', async ({
  page,
}) => {
  await fixture(page, cases[2]!.patch);
  const before = await state(page);
  await page.getByRole('button', { name: '取消', exact: true }).click();
  await expect(page.getByLabel('Pel 结果').last()).toContainText('已取消');
  expect(await state(page)).toEqual(before);
  await page
    .getByLabel('管理请求')
    .fill(`再次处理指定的一条书签，网址为 ${cases[0]!.patch.url}`);
  await page.getByRole('button', { name: '发送请求' }).click();
  await expect(page.getByRole('button', { name: '确认并执行' })).toBeEnabled();
  await page.evaluate(() => {
    const f = (
      window as unknown as {
        bookmarkTest: ReturnType<typeof aiBookmarkFixture>;
      }
    ).bookmarkTest;
    f.find('github').title = '外部修改';
    f.emit();
  });
  await expect(page.getByLabel('Pel 结果').last()).toContainText('过期');
  await expect(page.getByRole('button', { name: '确认并执行' })).toBeDisabled();
  expect((await state(page)).calls).toHaveLength(0);
});

test('UI surfaces failed native writes and revoked permission without success feedback', async ({
  page,
}) => {
  await fixture(page, cases[0]!.patch);
  const before = await state(page);
  await page.evaluate(() => {
    (
      window as unknown as {
        bookmarkTest: ReturnType<typeof aiBookmarkFixture>;
      }
    ).bookmarkTest.fail();
  });
  await page.getByRole('button', { name: '确认并执行' }).click();
  await expect(page.getByLabel('Pel 结果').last()).toContainText('执行失败');
  await expect(page.getByRole('alert')).toContainText('API 写入失败');
  expect((await state(page)).tree).toEqual(before.tree);
  await page
    .getByLabel('管理请求')
    .fill(`再次处理指定的一条书签，网址为 ${cases[0]!.patch.url}`);
  await page.getByRole('button', { name: '发送请求' }).click();
  await expect(page.getByRole('button', { name: '确认并执行' })).toBeEnabled();
  await page.evaluate(() => {
    (
      window as unknown as {
        bookmarkTest: ReturnType<typeof aiBookmarkFixture>;
      }
    ).bookmarkTest.revoke();
  });
  await expect(page.getByRole('button', { name: '确认并执行' })).toBeDisabled();
  expect((await state(page)).calls).toHaveLength(1);
});

test('issued native write waits for verification; Escape and key changes cannot misreport cancellation', async ({
  page,
}) => {
  await fixture(page, cases[1]!.patch);
  await page.evaluate(() => {
    const w = window as unknown as {
      bookmarkTest: ReturnType<typeof aiBookmarkFixture>;
      releaseNative: () => void;
    };
    const update = w.bookmarkTest.source.writer!.update;
    w.bookmarkTest.source.writer!.update = async (...args) => {
      await new Promise<void>((resolve) => {
        w.releaseNative = resolve;
      });
      return update(...args);
    };
  });
  await page.getByRole('button', { name: '确认并执行' }).click();
  await expect(
    page.getByRole('button', { name: '正在核对书签结果' }),
  ).toBeDisabled();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await expect(page.getByTestId('primary-island')).toHaveAttribute(
    'data-mode',
    'ai',
  );
  await page.getByRole('button', { name: '搜索', exact: true }).click();
  await expect(page.getByTestId('primary-island')).toHaveAttribute(
    'data-mode',
    'ai',
  );
  await expect(
    page.locator(
      '[data-sidebar=sidebar] [data-mode-switch] [aria-pressed=true]',
    ),
  ).toHaveCount(1);
  await expect(
    page
      .locator('[data-mode-switch]')
      .getByRole('button', { name: 'Pel', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(
    page.getByRole('region', { name: 'Pel', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: '搜索', exact: true }),
  ).toHaveAttribute('aria-pressed', 'false');
  await page.evaluate(() => {
    (window as unknown as { aiKeyChange: () => void }).aiKeyChange();
  });
  const settingsShortcut = page.getByRole('button', {
    name: '前往 Pel 设置',
    exact: true,
  });
  await expect(settingsShortcut).toBeDisabled();
  await expect(page.getByLabel('Pel 结果').last()).toContainText('正在执行');
  expect((await state(page)).calls).toHaveLength(0);
  await page.evaluate(() => {
    (window as unknown as { releaseNative: () => void }).releaseNative();
  });
  await expect(page.getByLabel('Pel 结果').last()).toContainText('执行成功');
  expect((await state(page)).calls).toHaveLength(1);
  await settingsShortcut.click();
  await expect(
    page.getByRole('heading', { name: 'Pel', exact: true }),
  ).toBeFocused();
});

for (const theme of ['dark', 'light'])
  test(`bookmark preview fits narrow ${theme} reduced-motion UI with long URLs`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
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
    await fixture(page, {
      ...cases[0]!.patch,
      url: `https://example.invalid/${'longpath'.repeat(80)}`,
    });
    const confirm = page.getByRole('button', { name: '确认并执行' });
    await confirm.scrollIntoViewIfNeeded();
    await confirm.focus();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Shift+Tab');
    await expect(confirm).toBeFocused();
    expect(
      await confirm.evaluate((n) => getComputedStyle(n).boxShadow),
    ).not.toBe('none');
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(390);
    expect(
      await page
        .getByRole('region', { name: 'Pel 对话' })
        .evaluate((n) => n.scrollWidth <= n.clientWidth),
    ).toBe(true);
    await page.screenshot({
      path: `.output/ai-bookmarks/confirm-${theme}-${test.info().project.name}.png`,
    });
    const before = await state(page);
    await page.getByRole('button', { name: '取消', exact: true }).click();
    expect(await state(page)).toEqual(before);
  });

test('bookmark folder ops (create, rename, move with cycle guard, delete empty) protect root folders and never call removeTree', async () => {
  const rawTree = [
    {
      id: 'root',
      title: '',
      children: [
        {
          id: 'bar',
          parentId: 'root',
          title: '书签工具栏',
          folderType: 'bookmarks-bar',
          children: [
            {
              id: 'work',
              parentId: 'bar',
              title: '工作',
              children: [
                {
                  id: 'sub',
                  parentId: 'work',
                  title: '子夹',
                  children: [],
                },
                {
                  id: 'bm1',
                  parentId: 'work',
                  title: 'GitHub',
                  url: 'https://github.com/',
                },
              ],
            },
            {
              id: 'empty',
              parentId: 'bar',
              title: '空夹',
              children: [],
            },
          ],
        },
      ],
    },
  ];
  const nodes = convertBookmarks(rawTree);

  // Create folder
  const createPlan = previewAiIntent(
    intent({
      action: 'create_bookmark_folder',
      target: '',
      category: '书签工具栏',
      name: '新资料',
    }),
    DEFAULT_PREFERENCES.navigation,
    nodes,
    true,
  );
  expect(createPlan.plan?.bookmark?.command).toEqual({
    type: 'create',
    parentId: 'bar',
    title: '新资料',
  });

  // Rename folder
  const renamePlan = previewAiIntent(
    intent({
      action: 'rename_bookmark_folder',
      target: '书签工具栏 / 工作',
      name: '工作区',
    }),
    DEFAULT_PREFERENCES.navigation,
    nodes,
    true,
  );
  expect(renamePlan.plan?.bookmark?.command).toEqual({
    type: 'update',
    id: 'work',
    title: '工作区',
  });

  // Move folder cycle guard (into self or descendant)
  expect(() =>
    previewAiIntent(
      intent({
        action: 'move_bookmark_folder',
        target: '书签工具栏 / 工作',
        category: '书签工具栏 / 工作 / 子夹',
      }),
      DEFAULT_PREFERENCES.navigation,
      nodes,
      true,
    ),
  ).toThrow('自身或其子文件夹');

  // Protected root folder cannot be renamed or deleted
  expect(() =>
    previewAiIntent(
      intent({
        action: 'rename_bookmark_folder',
        target: '书签工具栏',
        name: '改名',
      }),
      DEFAULT_PREFERENCES.navigation,
      nodes,
      true,
    ),
  ).toThrow('受保护');

  // Non-empty folder delete rejected
  expect(() =>
    previewAiIntent(
      intent({
        action: 'delete_bookmark_folder',
        target: '书签工具栏 / 工作',
      }),
      DEFAULT_PREFERENCES.navigation,
      nodes,
      true,
    ),
  ).toThrow('非空');

  // Empty folder delete uses writer.remove, NEVER writer.removeTree
  const deletePlan = previewAiIntent(
    intent({
      action: 'delete_bookmark_folder',
      target: '书签工具栏 / 空夹',
    }),
    DEFAULT_PREFERENCES.navigation,
    nodes,
    true,
  );
  let removeCalled = '';
  let removeTreeCalled = false;
  const currentRaw = structuredClone(rawTree);
  await writeBookmark(
    {
      kind: 'extension',
      getScope: async () => 'test',
      hasPermission: async () => true,
      requestPermission: async () => true,
      getTree: async () => currentRaw,
      onPermissionChange: () => () => {},
      onChange: () => () => {},
      writer: {
        create: async () => ({}),
        update: async () => ({}),
        remove: async (id) => {
          removeCalled = id;
          currentRaw[0]!.children![0]!.children =
            currentRaw[0]!.children![0]!.children!.filter((c) => c.id !== id);
        },
        removeTree: async () => {
          removeTreeCalled = true;
        },
      },
    },
    deletePlan.plan!.bookmark!.command,
    deletePlan.plan!.bookmark!,
  );
  expect(removeCalled).toBe('empty');
  expect(removeTreeCalled).toBe(false);
});

test('Pel native sibling order applies after create and move with aligned wrapped titles', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 680, height: 960 });
  const newTitle = '用来验证折行的超长书签标题'.repeat(12);
  const steps: Draft['steps'] = [
    {
      key: 's1',
      dependsOn: [],
      intent: intent({ target: '保持不变', name: newTitle }),
    },
    {
      key: 's2',
      dependsOn: [],
      intent: intent({
        action: 'create_bookmark_folder',
        category: 'AI 工具',
        name: '收纳',
      }),
    },
    {
      key: 's3',
      dependsOn: [],
      intent: intent({ action: 'move_bookmark', category: '收纳' }),
    },
    {
      key: 's4',
      dependsOn: [],
      intent: intent({
        action: 'create_bookmark_folder',
        category: '收纳',
        name: '资料',
      }),
    },
    {
      key: 's5',
      dependsOn: [],
      intent: intent({
        action: 'reorder_bookmark_folder',
        category: '收纳',
        order: ['资料', 'GitHub'],
      }),
    },
  ];
  await fixture(page, {}, steps);
  const result = page.getByLabel('Pel 结果').last();
  const confirm = result.getByRole('button', { name: '确认并执行' });
  await expect(confirm).toBeEnabled();
  const order = result.getByRole('list', { name: '新顺序' });
  await expect(order.getByRole('listitem')).toHaveText(['资料', 'GitHub']);
  expect((await state(page)).calls).toHaveLength(0);
  const row = result.locator('[data-ai-compact-step]').first();
  const checkbox = row.getByRole('checkbox');
  const content = row.locator('[data-ai-step-content]');
  const title = content.getByText(newTitle, { exact: true });
  const url = content.getByText('https://example.invalid/audit', {
    exact: true,
  });
  const [checkBox, contentBox, titleBox, urlBox] = await Promise.all([
    checkbox.boundingBox(),
    content.boundingBox(),
    title.boundingBox(),
    url.boundingBox(),
  ]);
  expect(contentBox!.x).toBeGreaterThan(checkBox!.x + checkBox!.width);
  expect(titleBox!.height).toBeGreaterThan(24);
  expect(titleBox!.x).toBeCloseTo(contentBox!.x, 0);
  expect(urlBox!.x).toBeCloseTo(contentBox!.x, 0);

  const create = result.getByRole('checkbox', { name: /4.*新建书签文件夹/ });
  const sort = result.getByRole('checkbox', { name: /5.*重排书签与文件夹/ });
  await create.uncheck();
  await expect(sort).toBeDisabled();
  await expect(sort).not.toBeChecked();
  await create.check();
  await sort.check();
  await expect(order.getByRole('listitem')).toHaveText(['资料', 'GitHub']);
  await confirm.click();
  await expect(result).toHaveAttribute('data-ai-state', 'saved');
  await expect(result).toContainText('已完成 5 项修改并保存。');
  const { tree, calls } = await state(page);
  const { node } = bookmarkEntries(convertBookmarks(tree)).find(
    (entry) => entry.node.name === '收纳',
  )!;
  expect(
    node.kind === 'folder' && node.children.map((child) => child.name),
  ).toEqual(['资料', 'GitHub']);
  expect(calls.map(({ type }) => type)).toEqual([
    'update',
    'create',
    'move',
    'create',
    'move',
  ]);
});

test('Pel bulk bookmark plan sends 2500+ characters, saves and confirms 27 changes without a redundant sort', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const bookmarks = Array.from({ length: 26 }, (_, index) => ({
    title: `资料 ${index + 1} · ${'项目归档记录'.repeat(13)}`,
    url: `https://example.invalid/archive/${index + 1}/${'reference-'.repeat(6)}`,
  }));
  const text = [
    '在 AI 工具下创建「批量归档」文件夹，按顺序加入以下网址：',
    ...bookmarks.map(({ url }, index) => `第 ${index + 1} 条资料：${url}`),
  ].join('\n');
  const steps: Draft['steps'] = [
    {
      key: 's1',
      dependsOn: [],
      intent: intent({
        action: 'create_bookmark_folder',
        name: '批量归档',
        category: 'AI 工具',
      }),
    },
    ...bookmarks.map(({ title, url }, index) => ({
      key: `s${index + 2}`,
      dependsOn: ['s1'],
      intent: intent({
        action: 'create_bookmark',
        category: '@step:s1',
        name: title,
        url,
      }),
    })),
    {
      key: 's28',
      dependsOn: ['s1', 's27'],
      intent: intent({
        action: 'reorder_bookmark_folder',
        category: '@step:s1',
        order: bookmarks.map(({ url }) => url),
      }),
    },
  ];
  expect(text.length).toBeGreaterThan(2500);
  expect(Buffer.byteLength(JSON.stringify(steps))).toBeGreaterThan(8192);
  const requests = (await fixture(page, {}, steps, {
    text,
    history: true,
  })) as {
    messages: { role: string; content: string }[];
  }[];
  expect(requests).toHaveLength(1);
  expect(requests[0]!.messages.at(-1)).toEqual({ role: 'user', content: text });
  const result = page.getByLabel('Pel 结果').last();
  const list = result.getByRole('list', { name: '多步骤计划' });
  await expect(list.getByRole('listitem')).toHaveCount(27);
  await expect(list.getByRole('checkbox')).toHaveCount(27);
  await expect(list.getByText('重排书签与文件夹')).toHaveCount(0);
  expect((await state(page)).calls).toHaveLength(0);
  await result.getByRole('button', { name: '确认并执行' }).click();
  await expect(result).toHaveAttribute('data-ai-state', 'saved', {
    timeout: 25_000,
  });
  const { calls, tree } = await state(page);
  expect(calls.map(({ type }) => type)).toEqual(
    Array<string>(27).fill('create'),
  );
  const folder = bookmarkEntries(convertBookmarks(tree)).find(
    ({ node }) => node.name === '批量归档',
  )?.node;
  expect(
    folder?.kind === 'folder' && folder.children.map(({ name }) => name),
  ).toEqual(bookmarks.map(({ title }) => title));
  const savedEntry = () =>
    page.evaluate(() => {
      const data = JSON.parse(
        localStorage.getItem('test-bulk-pel-history') ?? 'null',
      ) as HistoryData | null;
      return data?.sessions[0]?.entries.at(-1);
    });
  await expect.poll(savedEntry).toMatchObject({
    state: 'saved',
    text,
  });
  expect((await savedEntry())?.steps).toHaveLength(27);
});
