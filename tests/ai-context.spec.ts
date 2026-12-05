import { test, expect } from '@playwright/test';
import {
  AiConversation,
  type AiContextData,
} from '../packages/core/src/ai-context';
import {
  applyAiPlan,
  createAiService,
  previewAiIntent,
  type AiIntent,
} from '../packages/core/src/ai';
import { parsePreferences } from '../packages/core/src/preferences';
import {
  bookmarkEntries,
  convertBookmarks,
} from '../packages/core/src/bookmarks';
import { aiBookmarkFixture } from './ai-bookmark-fixture';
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
function data(): AiContextData {
  return {
    navigation: parsePreferences(
      JSON.stringify({
        navigation: {
          catalog: {
            categories: [
              { id: 'dev', name: '开发工具', order: 0 },
              { id: 'life', name: '日常', order: 1 },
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
    ).navigation,
    bookmarks: convertBookmarks(aiBookmarkFixture().tree),
    ready: true,
  };
}
function round(
  c: AiConversation,
  text: string,
  patch: Partial<AiIntent>,
  d: AiContextData,
) {
  c.prepare(text, d);
  return c.resolve(intent(patch), text, d);
}
test('context binds sites by ID, revalidates successful edits and never replays writes', () => {
  const c = new AiConversation(),
    d = data();
  round(c, '找到GitHub网站', {}, d);
  const context = c.prepare('把它改名为GitHub工作台', d);
  expect(context).toEqual({ target: { scope: 'sites', selector: '@current' } });
  expect(JSON.stringify(context)).not.toContain('gh');
  const p = c.resolve(
    intent({ action: 'edit_site', target: '@current', name: 'GitHub工作台' }),
    '把它改名为GitHub工作台',
    d,
  ).plan!;
  expect(p.targetId).toBe('gh');
  const next = { ...d, navigation: applyAiPlan(p, d.navigation) };
  c.committed(p, next);
  expect(
    round(c, '找到刚才那个网站', { target: '@current' }, next).lines.join(),
  ).toContain('GitHub工作台');
  expect(() => c.prepare('再来一次', next)).toThrow('不会重放');
  c.clear();
  expect(
    round(c, '把它删除', { action: 'delete_site', target: 'GitHub' }, next)
      .title,
  ).toBe('需要补充信息');
});
test('context distinguishes categories and uses latest children for inside queries', () => {
  const c = new AiConversation(),
    d = data();
  round(c, '找到开发工具分类', { scope: 'categories', target: '开发工具' }, d);
  expect(
    round(
      c,
      '这个分类里面有多少个网站',
      { scope: 'sites', target: '', category: '@current' },
      d,
    ).total,
  ).toBe(1);
  // Explicit new target replaces the category reference.
  round(c, '找到GitHub网站', {}, d);
  expect(
    round(
      c,
      '把这个书签删除',
      { action: 'delete_bookmark', scope: 'bookmarks', target: 'GitHub' },
      d,
    ).title,
  ).toBe('需要补充信息');
});
test('bookmark references and destination folders stay local, support move-there and reject stale references', () => {
  const c = new AiConversation(),
    d = data();
  round(c, '找到GitHub书签', { scope: 'bookmarks' }, d);
  round(c, '查看AI 工具文件夹', { scope: 'bookmarks', target: 'AI 工具' }, d);
  const p = round(
    c,
    '把它移动过去',
    {
      action: 'move_bookmark',
      scope: 'bookmarks',
      target: '@current',
      category: '@destination',
    },
    d,
  ).plan!;
  expect(p.bookmark!.command).toEqual({
    type: 'move',
    id: 'github',
    parentId: 'ai',
    fromParentId: 'work',
  });
  const changed = structuredClone(d);
  bookmarkEntries(changed.bookmarks).find(
    (e) => e.node.id === 'github',
  )!.node.name = 'changed';
  expect(() => c.prepare('把它删除', changed)).toThrow('变化');
});
test('ambiguous site and bookmark clarification preserves the original operation and safe IDs', () => {
  const c = new AiConversation(),
    d = data();
  d.navigation.catalog!.sites.push({
    ...d.navigation.catalog!.sites[0]!,
    id: 'gh2',
    name: 'GitHub',
    url: 'https://github.com/other',
    category: 'life',
    order: 1,
  });
  const first = round(
    c,
    '将GitHub改名为工作台',
    { action: 'edit_site', name: '工作台' },
    d,
  );
  expect(first.title).toBe('需要补充信息');
  expect(c.prepare('日常分类里的', d)?.pending?.name).toBe('工作台');
  const p = c.resolve(
    intent({ action: 'edit_site', name: '工作台', category: '日常' }),
    '日常分类里的',
    d,
  ).plan!;
  expect(p.targetId).toBe('gh2');
  expect(
    applyAiPlan(p, d.navigation).catalog!.sites.find((s) => s.id === 'gh')!
      .name,
  ).toBe('GitHub');
  const tree = aiBookmarkFixture().tree;
  tree[0]!.children![0]!.children![1]!.children!.push({
    id: 'other-gh',
    parentId: 'ai',
    title: 'GitHub',
    url: 'https://github.com/',
  });
  d.bookmarks = convertBookmarks(tree);
  c.clear();
  expect(
    round(
      c,
      '删除GitHub书签',
      { action: 'delete_bookmark', scope: 'bookmarks' },
      d,
    ).title,
  ).toBe('需要补充信息');
  c.prepare('工作文件夹里的', d);
  expect(
    c.resolve(
      intent({
        action: 'delete_bookmark',
        scope: 'bookmarks',
        sourceFolder: '工作',
      }),
      '工作文件夹里的',
      d,
    ).plan!.bookmark!.command,
  ).toEqual({ type: 'delete', id: 'github', confirmedDescendants: [] });
});
test('clarification rejects changed actions, stale IDs, and explicit instructions cannot borrow hidden references', () => {
  const c = new AiConversation(),
    d = data();
  round(c, '找到GitHub网站', {}, d);
  const changed = structuredClone(d);
  changed.navigation.catalog!.sites[0]!.name = 'new';
  expect(() => c.prepare('把它删除', changed)).toThrow('变化');
  round(c, '将GitHub改名', { action: 'edit_site' }, d);
  c.prepare('新名称', d);
  expect(() =>
    c.resolve(intent({ action: 'delete_site' }), '新名称', d),
  ).toThrow('原请求');
  c.clear();
  round(c, '找到GitHub网站', {}, d);
  expect(
    round(c, '删除Notion网站', { action: 'delete_site', target: '@current' }, d)
      .title,
  ).toBe('需要补充信息');
});
test('model context is a bounded whitelist and secrets cannot enter it', async () => {
  const old = globalThis.fetch;
  const bodies: Record<string, unknown>[] = [];
  const service = createAiService({
    read: async () => 'fake-test-secret',
    save: async () => {},
    remove: async () => {},
    subscribe: () => () => {},
  });
  globalThis.fetch = async (_url, options) => {
    bodies.push(JSON.parse(String(options!.body)));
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
  try {
    await service.discuss(
      '它在哪',
      new AbortController().signal,
      JSON.stringify({ target: { scope: 'sites', selector: '@current' } }),
    );
    const messages = bodies[0]!.messages as { content: string }[];
    expect(messages).toHaveLength(3);
    expect(messages[1]!.content).toContain('@current');
    expect(messages[1]!.content).not.toContain('https://github');
    await service.discuss('找到GitHub', new AbortController().signal, '{}');
    expect(bodies[1]!.messages).toHaveLength(3);
    await expect(
      service.discuss(
        '补充',
        new AbortController().signal,
        JSON.stringify({ target: 'fake-test-secret' }),
      ),
    ).rejects.toThrow('请勿在管理请求中包含 API Key。');
    await expect(
      service.discuss(
        '补充',
        new AbortController().signal,
        JSON.stringify({ text: '长'.repeat(9000) }),
      ),
    ).rejects.toThrow('过长');
    expect(bodies).toHaveLength(2);
  } finally {
    globalThis.fetch = old;
  }
});

test('duplicate folder paths refine the original destination without choosing a different bookmark', () => {
  const c = new AiConversation(),
    d = data();
  const f = aiBookmarkFixture();
  f.tree[0]!.children![0]!.children!.push({
    id: 'other',
    parentId: 'bar',
    title: '其他',
    children: [
      { id: 'ai2', parentId: 'other', title: 'AI 工具', children: [] },
    ],
  });
  d.bookmarks = convertBookmarks(f.tree);
  expect(
    round(
      c,
      '把GitHub移动到AI 工具文件夹',
      { action: 'move_bookmark', scope: 'bookmarks', category: 'AI 工具' },
      d,
    ).title,
  ).toBe('需要补充信息');
  c.prepare('书签工具栏 / 其他 / AI 工具', d);
  const p = c.resolve(
    intent({
      action: 'move_bookmark',
      scope: 'bookmarks',
      category: '书签工具栏 / 其他 / AI 工具',
    }),
    '书签工具栏 / 其他 / AI 工具',
    d,
  ).plan!;
  expect(p.bookmark!.command).toEqual({
    type: 'move',
    id: 'github',
    parentId: 'ai2',
    fromParentId: 'work',
  });
});

test('verified native edits wait for the refreshed tree rather than retaining the pre-write reference', () => {
  const c = new AiConversation(),
    d = data();
  const p = round(
    c,
    '将GitHub书签改名为工作台',
    { action: 'edit_bookmark', scope: 'bookmarks', name: '工作台' },
    d,
  ).plan!;
  c.committed(p, d); // Simulate the old React render immediately after verified API success.
  const next = structuredClone(d);
  const n = bookmarkEntries(next.bookmarks).find(
    (e) => e.node.id === 'github',
  )!.node;
  n.name = '工作台';
  expect(
    round(
      c,
      '把它移动到AI 工具文件夹',
      {
        action: 'move_bookmark',
        scope: 'bookmarks',
        target: '@current',
        category: 'AI 工具',
      },
      next,
    ).plan!.bookmark!.command,
  ).toEqual({
    type: 'move',
    id: 'github',
    parentId: 'ai',
    fromParentId: 'work',
  });
});

test('bookmark query source filtering also works without conversation bindings', () => {
  const d = data();
  expect(
    previewAiIntent(
      intent({ scope: 'bookmarks', sourceFolder: '工作' }),
      d.navigation,
      d.bookmarks,
      true,
    ).total,
  ).toBe(1);
  expect(
    previewAiIntent(
      intent({ scope: 'bookmarks', sourceFolder: 'AI 工具' }),
      d.navigation,
      d.bookmarks,
      true,
    ).total,
  ).toBe(0);
});

test('an invented URL is never retained as a supplied value across clarification', () => {
  const context = new AiConversation();
  const local = data();
  const patch: Partial<AiIntent> = {
    action: 'create_site',
    target: '',
    name: '观测站',
    category: '开发工具',
  };
  const first = round(
    context,
    '在开发工具新增观测站',
    {
      ...patch,
      url: 'https://guessed.example.invalid/',
    },
    local,
  );
  expect(first.title).toBe('需要补充信息');
  expect(first.plan).toBeUndefined();
  const url = 'https://supplied.example.invalid/';
  const supplement = context.prepare(`网址为 ${url}`, local);
  expect(supplement?.pending?.url).toBe('');
  const result = context.resolve(
    intent({ ...patch, url }),
    `网址为 ${url}`,
    local,
  );
  expect(result.plan?.intent.url).toBe(url);
});
