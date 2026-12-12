import { test, expect } from '@playwright/test';
import {
  PlanningConversation,
  DISCUSSION_BYTES,
  buildCatalogContext,
  buildBookmarkContext,
  discussionSchema,
  parseDiscussion,
  inspectDraft,
} from '../packages/core/src/ai-discussion';
import {
  DEFAULT_PREFERENCES,
  parsePreferences,
} from '../packages/core/src/preferences';
import { compileDraft } from '../packages/core/src/ai-plan';
import {
  bookmarkEntries,
  convertBookmarks,
} from '../packages/core/src/bookmarks';
import { favoriteCatalog } from '../packages/core/src/favorite-catalog';
import {
  AI_MULTI_MAX_STEPS,
  createAiService,
  parseAiIntent,
} from '../packages/core/src/ai';
import {
  getAiMultiPlan,
  previewAiStructuredSteps,
} from '../packages/core/src/ai-multi';
const intent = (name: string) => ({
  action: 'create_category' as const,
  scope: 'categories' as const,
  target: '',
  category: '',
  name,
  url: '',
  emptyOnly: false,
});
const response = (n = 2) => ({
  message: '这是只读建议。',
  query: null,
  draft: {
    status: 'complete' as const,
    missing: [],
    unhandled: [] as string[],
    steps: Array.from({ length: n }, (_, i) => ({
      key: `s${i + 1}`,
      dependsOn: [] as string[],
      intent: intent(`分类${i}`),
    })),
  },
});
const data = () => ({
  navigation: parsePreferences(
    JSON.stringify({
      schemaVersion: 2,
      navigation: { catalog: { categories: [], sites: [] } },
    }),
  ).navigation,
  bookmarks: [],
  ready: false,
});
test('discussion accepts two failed natural-language cases without mechanical source coverage and never returns executable plans', () => {
  const d = data(),
    before = JSON.stringify(d);
  for (const text of [
    '请创建一个名为 FFF-AI-MULTI-TEST 的网站分类，然后在这个新分类中添加一个名为 Example Test 的网站，网址为 https://example.com。',
    '请生成一个包含以下两个步骤的管理计划：\n第一步：新建分类 FFF-AI-TEST-A。\n第二步：新建分类 FFF-AI-TEST-B。\n只生成这两个步骤，不执行任何操作。',
  ]) {
    const c = new PlanningConversation();
    c.restrict(text);
    const r = parseDiscussion(response());
    c.accept(text, r);
    const checked = inspectDraft(r, d);
    expect(checked.status).toBe('validated');
    expect(checked.preview.lines.join()).toContain('操作：新建分类');
    expect(checked.preview.plan).toBeUndefined();
    expect(getAiMultiPlan(checked.preview)).toBeUndefined();
    expect(JSON.stringify(d)).toBe(before);
  }
  expect(inspectDraft(response(6), d).status).toBe('validated');
});
test('draft revisions replace, missing fields survive, restrictions cannot be cleared by model or cancel, contexts bounded and sessions isolated', () => {
  const c = new PlanningConversation();
  c.restrict('只规划，不执行');
  c.accept('建两个分类', response());
  c.accept('这个不要了', response(1));
  expect(c.version).toBe(2);
  expect(c.draft!.steps).toHaveLength(1);
  expect(c.restricted).toBe(true);
  const missing = response(1);
  missing.draft.steps[0]!.intent.name = '';
  expect(inspectDraft(missing, data()).status).toBe('needs_info');
  c.accept('名称之后补充', missing);
  expect(c.draft!.steps[0]!.intent.name).toBe('');
  c.accept(
    '取消全部草案',
    parseDiscussion({
      ...response(0),
      draft: { ...response(0).draft, status: 'suggestion' },
    }),
  );
  expect(c.draft!.steps).toHaveLength(0);
  expect(c.restricted).toBe(true);
  c.clear();
  expect(c.restricted).toBe(true);
  c.clear(true);
  expect(c.restricted).toBe(false);
  expect(new PlanningConversation().context()).not.toContain('分类0');
  const oversized = response(100);
  oversized.draft.steps.forEach(
    ({ intent }) => (intent.name = '长'.repeat(200)),
  );
  expect(() => c.accept('过长草案', oversized)).toThrow('64 KiB');
  expect(c.draft).toBeNull();
});
test('query tool and schema cannot smuggle writes or IDs; dependency mistakes are not validated', () => {
  expect(() =>
    parseDiscussion({ ...response(), query: intent('禁止写入') }),
  ).toThrow('不能');
  const bad = response();
  Object.assign(bad.draft.steps[0]!.intent, { targetId: 'injected' });
  expect(() => parseDiscussion(bad)).toThrow();
  for (const key of [
    'execute',
    'id',
    'siteId',
    'siteIds',
    'apiKey',
    'token',
    'accessToken',
  ]) {
    const raw = response(1);
    Object.assign(raw.draft.steps[0]!, { [key]: 'injected' });
    expect(() => parseDiscussion(raw)).toThrow();
  }
  expect(() =>
    parseAiIntent({ ...intent(''), sourceFolder: 'a\u0000b' }),
  ).toThrow();
  expect(() =>
    parseAiIntent({ ...intent(''), sourceFolder: 'x'.repeat(201) }),
  ).toThrow();
  const cycle = response();
  cycle.draft.steps[0]!.dependsOn = ['s2'];
  expect(inspectDraft(cycle, data()).status).toBe('needs_info');
  const unhandled = response();
  unhandled.draft.unhandled = ['未知实质要求'];
  expect(inspectDraft(unhandled, data()).status).toBe('needs_info');
});
test('Pel parser normalizes incidental fields, draft status and step aliases', () => {
  const ctx = data();
  const catalog = ctx.navigation.catalog!;
  catalog.categories.push({ id: 'work', name: '工作', order: 0 });
  for (const name of ['One', 'Two', 'Three']) {
    catalog.sites.push({
      id: name,
      name,
      url: `https://${name.toLowerCase()}.example`,
      category: 'work',
      order: catalog.sites.length,
      mark: '',
      tone: 'blue',
      logo: null,
    });
  }
  const discussion = parseDiscussion({
    draft: {
      steps: [
        ...catalog.sites.map((site, index) => ({
          key: index === 0 ? 'step1' : index === 1 ? 2 : undefined,
          description: '删除工作分类下的网站',
          intent: {
            action: 'delete_site',
            target: site.name,
            category: '工作',
            sourceFolder: '工作',
            emptyOnly: true,
          },
        })),
        {
          key: 's4',
          source: '工作分类',
          reason: '先清空网站',
          label: '删除分类',
          dependsOn: ['step1', 2, 's3'],
          intent: {
            action: 'delete_category',
            target: '工作',
            sourceFolder: '',
            emptyOnly: null,
          },
        },
      ],
    },
  });
  expect(discussion.draft?.status).toBe('complete');
  const steps = discussion.draft!.steps;
  expect(steps.map((step) => step.key)).toEqual(['s1', 's2', 's3', 's4']);
  expect(steps[0]?.intent).toMatchObject({
    sourceFolder: '',
    emptyOnly: false,
  });
  expect(steps[3]).toEqual({
    key: 's4',
    dependsOn: ['s1', 's2', 's3'],
    intent: {
      action: 'delete_category',
      scope: 'categories',
      target: '工作',
      category: '',
      name: '',
      url: '',
      sourceFolder: '',
      emptyOnly: false,
    },
  });
  expect(getAiMultiPlan(previewAiStructuredSteps(steps, ctx))).toBeDefined();
  expect(catalog.sites).toHaveLength(3);

  const aliases = parseDiscussion({
    draft: {
      status: 'CoMpLeTe',
      steps: [
        { key: 'step1', intent: intent('技术') },
        {
          key: '2',
          dependsOn: ['step1'],
          intent: {
            action: 'create_site',
            name: '例子',
            category: '@step:step1',
          },
        },
        {
          key: 's3',
          dependsOn: ['2'],
          intent: { action: 'delete_site', target: '@step:2' },
        },
      ],
    },
    query: {
      action: 'query',
      scope: 'bookmarks',
      category: '无关分类',
      sourceFolder: '工作',
    },
  });
  expect(aliases.draft).toMatchObject({
    status: 'complete',
    steps: [
      { key: 's1' },
      { key: 's2', dependsOn: ['s1'], intent: { category: '@step:s1' } },
      { key: 's3', dependsOn: ['s2'], intent: { target: '@step:s2' } },
    ],
  });
  expect(aliases.query).toMatchObject({ category: '', sourceFolder: '工作' });
  expect(
    parseDiscussion({ draft: { settings: { themeMode: 'light' } } }).draft
      ?.status,
  ).toBe('complete');
  expect(
    parseDiscussion({ draft: { steps, missing: ['范围'] } }).draft?.status,
  ).toBe('needs_info');
  expect(parseDiscussion({ draft: {} }).draft?.status).toBe('needs_info');
});
test('Pel accepts a settings-only draft without navigation steps', () => {
  for (const language of ['zh-CN', 'en'] as const) {
    const schema = discussionSchema(language, false).properties.draft.anyOf[1]!;
    expect(schema.required).toEqual(['status', 'missing', 'unhandled']);
    expect(schema.properties?.steps.description).toContain('[]');
  }
  const preferences = parsePreferences(
    JSON.stringify({ schemaVersion: 2, language: 'zh-CN' }),
  );
  const reply = parseDiscussion({
    message: '已准备好设置草案。',
    draft: {
      status: 'complete',
      missing: [],
      unhandled: [],
      settings: {
        language: 'en',
        backgroundPattern: 'grid',
        greetingNickname: 'Sam',
      },
    },
  });
  expect(reply.draft?.steps).toEqual([]);
  const result = compileDraft(
    reply.draft!,
    { ...data(), preferences },
    new Set(),
  );
  expect(result.kind).toBe('plan');
  expect(result.plan).toBeUndefined();
  expect(result.settingsPlan?.patch).toMatchObject({
    language: 'en',
    backgroundPattern: 'grid',
    greetingNickname: 'Sam',
  });
  expect(preferences.language).toBe('zh-CN');
});

test('Pel planning instructs both languages to describe pending changes as drafts', async () => {
  const previous = globalThis.fetch;
  const prompts: string[] = [];
  const tools: string[] = [];
  const service = createAiService({
    read: async () => 'fake-discussion-key',
    save: async () => {},
    remove: async () => {},
    subscribe: () => () => {},
  });
  globalThis.fetch = async (_url, init) => {
    const body = JSON.parse(String(init!.body));
    prompts.push(body.messages[0].content);
    tools.push(JSON.stringify(body.tools));
    return Response.json({
      choices: [{ finish_reason: 'stop', message: { content: '准备好了。' } }],
    });
  };
  try {
    for (const language of ['zh-CN', 'en'] as const) {
      const reply = await service.discuss!(
        'Prepare a site',
        new AbortController().signal,
        '',
        undefined,
        undefined,
        language,
        undefined,
        { autoLearnHabits: false, habits: ['Use short names'] },
      );
      expect(reply).toMatchObject({ message: '准备好了。', draft: null });
    }
    expect(tools.every((schema) => !schema.includes('learnedHabit'))).toBe(
      true,
    );
    expect(prompts[0]).toContain('自动学习习惯已关闭');
    expect(prompts[0]).toContain('先跳过该项');
    expect(prompts[0]).toContain('网站分类名称必须唯一');
    expect(prompts[1]).toContain('Automatic habit learning is off');
    expect(prompts[1]).toContain('Settings → Pel');
    expect(prompts[1]).toContain('Website category names must be unique');
    expect(prompts[1]).toContain('Skip the missing sites');
    expect(prompts[1]).toContain('Use short names');
    expect(prompts[0]).toContain('必须调用 discuss_navigation 返回 draft');
    expect(prompts[0]).toContain('draft.steps 可省略或为 []');
    expect(prompts[1]).toContain('call discuss_navigation with a draft');
    expect(prompts[1]).toContain('omit draft.steps or set it to []');
    expect(prompts[0]).toContain('用户确认前不得声称「已建好」或「已完成」');
    expect(prompts[1]).toContain(
      'never claim the changes were created or completed before the user confirms',
    );
  } finally {
    globalThis.fetch = previous;
  }
});

test('discussion transport sends only current task summary and uses separate read-only tool', async () => {
  const old = globalThis.fetch;
  const c = new PlanningConversation();
  c.accept('建两个分类', response());
  let calls = 0;
  const service = createAiService({
    read: async () => 'fake-discussion-key',
    save: async () => {},
    remove: async () => {},
    subscribe: () => () => {},
  });
  globalThis.fetch = async (_url, init) => {
    calls++;
    const body = JSON.parse(String(init!.body));
    expect(body.tools[0].function.name).toBe('discuss_navigation');
    expect(body.thinking.type).toBe('enabled');
    expect(body.messages).toHaveLength(3);
    expect(body.messages[2].content).toBe('这个不要了');
    expect(JSON.stringify(body)).not.toContain('baseNavigation');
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
                    arguments: JSON.stringify(response(1)),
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
    expect(
      (
        await service.discuss!(
          '这个不要了',
          new AbortController().signal,
          c.context(),
        )
      ).draft!.steps,
    ).toHaveLength(1);
    await expect(
      service.discuss!('hello', new AbortController().signal, 'x'.repeat(8193)),
    ).rejects.toThrow();
    expect(calls).toBe(1);
  } finally {
    globalThis.fetch = old;
  }
});

test('bookmark URL provenance cannot be invented, site URLs are suggested/normalized, and local query context is limited to ten rows', () => {
  const r = response(1);
  r.draft.steps[0]!.intent = {
    ...intent('Site'),
    action: 'create_bookmark',
    scope: 'bookmarks',
    category: 'Unresolved',
    url: 'https://invented.invalid',
  } as never;
  expect(inspectDraft(r, data(), new Set()).preview.lines.join()).toContain(
    '未在当前任务',
  );
  const siteReply = response(1);
  siteReply.draft.steps[0]!.intent = {
    ...intent('DeepSeek'),
    action: 'create_site',
    scope: 'sites',
    category: '开发',
    url: 'https://chat.deepseek.com',
  } as never;
  const siteData = data();
  siteData.navigation.catalog!.categories.push({
    id: 'dev',
    name: '开发',
    order: 0,
  });
  const inspected = inspectDraft(siteReply, siteData, new Set());
  expect(inspected.preview.steps![0]!.sitePreview?.suggestedUrl).toBe(true);
  const c = new PlanningConversation();
  c.restrict('网址为 https://example.com，以及 deepseek.com。');
  expect(c.urls.has('https://example.com/')).toBe(true);
  expect(c.urls.has('https://deepseek.com/')).toBe(true);
  const d = data();
  d.navigation.catalog!.categories = Array.from({ length: 20 }, (_, i) => ({
    id: String(i),
    name: `C${i}`,
    order: i,
  }));
  const q = inspectDraft(
    { message: '查询', draft: null, query: { ...intent(''), action: 'query' } },
    d,
  );
  expect(q.local).toHaveLength(10);
  expect(q.preview.lines).toHaveLength(2);
  expect(q.preview.lines.join()).toContain('C19');
});

test('model lookup cannot authorize uploading unrelated bookmark results', async () => {
  const { mayShareQuery } = await import('../packages/core/src/ai-discussion');
  const q = {
    ...intent(''),
    action: 'query' as const,
    scope: 'bookmarks' as const,
    target: '',
  };
  expect(mayShareQuery('讨论网站分类', q)).toBe(false);
  expect(mayShareQuery('有哪些书签', q)).toBe(true);
  expect(mayShareQuery('列出 GitHub 书签', { ...q, target: 'Other' })).toBe(
    false,
  );
});

test('continued discussion restores only bounded summaries and never an executable draft', () => {
  const c = new PlanningConversation();
  const entries = Array.from({ length: 30 }, (_, i) => ({
    id: `entry-${i}`,
    at: 1,
    updatedAt: 1,
    executionAt: null,
    text: i === 0 ? '只规划，不执行' : `历史指令${i}`,
    state: 'pending' as const,
    title: '计划',
    lines: ['分类详情'.repeat(500)],
    operation: true,
    error: '',
    note: '尚未执行',
  }));
  c.restore(entries);
  expect(c.draft).toBeNull();
  expect(c.version).toBe(0);
  expect(c.restricted).toBe(true);
  expect(c.recent).toHaveLength(2);
  expect(c.context()).toContain('仅用户界面可撤销');
  expect(c.context()).toContain('"draft":null');
  expect(c.context()).not.toContain('历史指令10');
  expect(new TextEncoder().encode(c.context()).length).toBeLessThanOrEqual(
    DISCUSSION_BYTES,
  );
});

test('inspectDraft validates multi-step delete drafts and 6-60 step drafts without 5-step cap warning', () => {
  const ctx = data();
  const baseSite = {
    order: 0,
    mark: '',
    tone: 'blue' as const,
    logo: null,
  };
  ctx.navigation.catalog!.categories.push({
    id: 'dev',
    name: '开发',
    order: 0,
  });
  ctx.navigation.catalog!.sites.push(
    {
      ...baseSite,
      id: 'ds',
      name: 'DeepSeek',
      url: 'https://chat.deepseek.com',
      category: 'dev',
      order: 0,
    },
    {
      ...baseSite,
      id: 'gh',
      name: 'GitHub',
      url: 'https://github.com',
      category: 'dev',
      order: 1,
    },
  );
  const delInspect = inspectDraft(
    {
      message: '已生成删除计划',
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
              ...intent(''),
              action: 'delete_site',
              scope: 'sites',
              target: 'DeepSeek',
              category: '开发',
            },
          },
          {
            key: 's2',
            dependsOn: [],
            intent: {
              ...intent(''),
              action: 'delete_site',
              scope: 'sites',
              target: 'GitHub',
              category: '开发',
            },
          },
          {
            key: 's3',
            dependsOn: ['s1', 's2'],
            intent: {
              ...intent(''),
              action: 'delete_category',
              scope: 'categories',
              target: '开发',
            },
          },
        ],
      },
    },
    ctx,
  );
  expect(delInspect.status).toBe('validated');
  expect(delInspect.feedback).toEqual([]);

  const eightInspect = inspectDraft(
    {
      message: '已生成 8 步计划',
      query: null,
      draft: {
        status: 'complete',
        missing: [],
        unhandled: [],
        steps: Array.from({ length: 8 }, (_, i) => ({
          key: `s${i + 1}`,
          dependsOn: [],
          intent: intent(`分组${i + 1}`),
        })),
      },
    },
    ctx,
  );
  expect(eightInspect.status).toBe('validated');
  expect(eightInspect.preview.lines.join('\n')).not.toContain('5 步');

  const overLimit = inspectDraft(
    {
      message: '61 步',
      query: null,
      draft: {
        status: 'complete',
        missing: [],
        unhandled: [],
        steps: Array.from({ length: AI_MULTI_MAX_STEPS + 1 }, (_, i) => ({
          key: `s${i + 1}`,
          dependsOn: [],
          intent: intent(`超限${i + 1}`),
        })),
      },
    },
    ctx,
  );
  expect(overLimit.preview.lines.join('\n')).toContain('60 步');
});

test('buildBookmarkContext caps at 600 items / 48 KiB, filters separators, and inspectDraft validates bookmark @step:sN plans', async () => {
  const { buildBookmarkContext } =
    await import('../packages/core/src/ai-discussion');
  const { convertBookmarks } = await import('../packages/core/src/bookmarks');
  const manyChildren = Array.from({ length: 610 }, (_, i) => ({
    id: `bm-${i}`,
    parentId: 'bar',
    title: `书签 ${i}`,
    url: `https://example-${i}.com/path`,
  }));
  manyChildren.splice(2, 0, {
    id: 'sep-1',
    parentId: 'bar',
    type: 'separator',
    title: '',
    url: '',
  } as (typeof manyChildren)[number]);
  const nodes = convertBookmarks([
    {
      id: 'root',
      title: '',
      children: [
        {
          id: 'bar',
          parentId: 'root',
          title: '书签工具栏',
          folderType: 'bookmarks-bar',
          children: manyChildren,
        },
      ],
    },
  ]);
  const summary = buildBookmarkContext(nodes);
  expect(summary.truncated).toBe(true);
  expect(summary.totalBookmarks).toBe(610);
  expect(summary.includedBookmarks).toBeGreaterThan(250);
  expect(summary.includedBookmarks).toBeLessThanOrEqual(600);
  expect(new TextEncoder().encode(summary.json).length).toBeLessThanOrEqual(
    48 * 1024,
  );
  expect(summary.json).not.toContain('sep-1');

  const inspected = inspectDraft(
    {
      message: '创建文件夹并移动书签',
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
              ...intent(''),
              action: 'create_bookmark_folder',
              scope: 'bookmarks',
              category: '书签工具栏',
              name: '归档',
            },
          },
          {
            key: 's2',
            dependsOn: ['s1'],
            intent: {
              ...intent(''),
              action: 'move_bookmark',
              scope: 'bookmarks',
              target: '书签 0',
              category: '@step:s1',
            },
          },
        ],
      },
    },
    { ...data(), bookmarks: nodes, ready: true },
  );
  expect(inspected.status).toBe('validated');
  expect(inspected.feedback).toEqual([]);
});

test('v1.3.0 polish: buildCatalogContext exposes icon state, inspectDraft avoids duplicate query prefix, falls back empty create_site category, and reports unknown icon fallback', () => {
  const baseData = {
    ...data(),
    navigation: structuredClone(DEFAULT_PREFERENCES.navigation),
  };
  const catalog = favoriteCatalog(baseData.navigation);
  catalog.sites[0] = {
    ...catalog.sites[0]!,
    logo: { type: 'brand', id: 'github' },
  };
  catalog.sites[1] = { ...catalog.sites[1]!, logo: { type: 'default' } };
  baseData.navigation = { ...baseData.navigation, catalog };
  const catalogJson = JSON.parse(
    buildCatalogContext(baseData.navigation).json,
  ) as {
    sites: { name: string; icon: string }[];
  };
  expect(
    catalogJson.sites.find((s) => s.name === catalog.sites[0]!.name)?.icon,
  ).toBe('brand');
  expect(catalogJson.sites.some((s) => s.icon === 'none')).toBe(true);

  const queryInspected = inspectDraft(
    {
      message: '已查询。',
      query: {
        ...intent(''),
        action: 'query',
        scope: 'sites',
        target: 'GitHub',
      },
      draft: null,
    },
    baseData,
  );
  const queryLine = queryInspected.preview.lines.find((line) =>
    line.startsWith('本地查询：'),
  );
  expect(queryLine).toBeDefined();
  expect(queryLine).not.toContain('本地查询：本地查询：');

  const fallbackInspected = inspectDraft(
    {
      message: '添加新站',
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
              ...intent('Wallhaven'),
              action: 'create_site',
              scope: 'sites',
              target: '',
              category: '',
              url: 'https://wallhaven.cc',
              icon: 'nonexistent-icon-slug',
            },
          },
        ],
      },
    },
    baseData,
    new Set(['https://wallhaven.cc']),
    {
      brandIndex: [{ id: 'github', title: 'GitHub' }],
      defaultCategoryId: baseData.navigation.catalog!.categories[0]!.id,
    },
  );
  expect(fallbackInspected.status).toBe('validated');
  expect(fallbackInspected.feedback).toEqual([
    '步骤 1：本地图标库未收录 "nonexistent-icon-slug"，已回退为默认首字徽章',
  ]);
  expect(fallbackInspected.preview.lines.join('\n')).toContain(
    `分类／文件夹：${baseData.navigation.catalog!.categories[0]!.name}`,
  );
});

test('Pel compiles 60 steps, drops only unchanged reorder steps and keeps the remaining plan executable', () => {
  const ctx = data();
  ctx.navigation.catalog!.categories.push(
    { id: 'a', name: '现有 A', order: 0 },
    { id: 'b', name: '现有 B', order: 1 },
  );
  const raw = response(AI_MULTI_MAX_STEPS);
  raw.draft.steps.at(-1)!.dependsOn = ['s59'];
  const full = compileDraft(raw.draft, ctx, new Set());
  expect(getAiMultiPlan(full)?.steps).toHaveLength(60);
  expect(full.steps?.at(-1)).toMatchObject({ key: 's60', dependsOn: ['s59'] });

  const reorder = {
    ...intent(''),
    action: 'reorder_category' as const,
    order: ['现有 A', '现有 B', '分类0'],
  };
  const steps: NonNullable<
    ReturnType<typeof parseDiscussion>['draft']
  >['steps'] = [
    raw.draft.steps[0]!,
    { key: 's2', dependsOn: ['s1'], intent: reorder },
    { ...raw.draft.steps[1]!, key: 's3', dependsOn: ['s2'] },
  ];
  const draft = { ...raw.draft, steps };
  const partial = compileDraft(draft, ctx, new Set());
  expect(getAiMultiPlan(partial)?.steps).toHaveLength(2);
  expect(partial.steps?.map(({ key, dependsOn }) => [key, dependsOn])).toEqual([
    ['s1', []],
    ['s3', []],
  ]);
  expect(
    compileDraft({ ...draft, steps: steps.slice(0, 2) }, ctx, new Set()),
  ).toMatchObject({
    kind: 'plan',
    total: 1,
    plan: { intent: { name: '分类0' } },
  });

  const noop = {
    key: 's1',
    dependsOn: [],
    intent: { ...reorder, order: ['现有 A', '现有 B'] },
  };
  expect(() =>
    compileDraft(
      { ...draft, steps: [noop, { ...noop, key: 's2' }] },
      ctx,
      new Set(),
    ),
  ).toThrow('项目已经按此顺序排列');
  expect(() =>
    compileDraft(
      {
        ...draft,
        steps: [
          steps[0]!,
          {
            ...steps[1]!,
            intent: { ...reorder, order: ['现有 B', '分类0'] },
          },
        ],
      },
      ctx,
      new Set(),
    ),
  ).toThrow('全部可排序项目');
});

test('Pel shared catalog sends up to 500 compact sites within 48 KiB', () => {
  const { navigation } = data();
  const catalog = navigation.catalog!;
  catalog.categories.push({ id: 'c', name: 'C', order: 0 });
  catalog.sites = Array.from({ length: 510 }, (_, index) => ({
    id: `s${index}`,
    category: 'c',
    order: index,
    name: `S${index}`,
    url: `https://e.co/${index}`,
    tone: 'blue',
    mark: '',
    logo: null,
  }));
  const context = buildCatalogContext(navigation);
  expect(context).toMatchObject({
    totalSites: 510,
    includedSites: 500,
    truncated: true,
  });
  expect(Buffer.byteLength(context.json)).toBeGreaterThan(16 * 1024);
  expect(Buffer.byteLength(context.json)).toBeLessThanOrEqual(48 * 1024);
});

test('untitled native bookmark folders keep an empty title and use the current Pel language', () => {
  const nodes = convertBookmarks([
    {
      id: 'root',
      title: '',
      children: [
        {
          id: 'other',
          parentId: 'root',
          title: 'Other',
          children: [
            { id: 'untitled', parentId: 'other', title: '', children: [] },
          ],
        },
      ],
    },
  ]);
  const raw = bookmarkEntries(nodes).find(
    ({ node }) => node.id === 'untitled',
  )!;
  expect(raw.node.name).toBe('');
  expect(buildBookmarkContext(nodes, undefined, 'en').json).toContain(
    'Other / Untitled folder',
  );
  expect(buildBookmarkContext(nodes, undefined, 'zh-CN').json).toContain(
    'Other / 未命名文件夹',
  );
  const draft = parseDiscussion({
    message: 'Rename the folder.',
    draft: {
      status: 'complete',
      steps: [
        {
          key: 's1',
          intent: {
            action: 'rename_bookmark_folder',
            target: 'Other / Untitled folder',
            name: 'Reference',
          },
        },
      ],
    },
  });
  const preview = compileDraft(
    draft.draft!,
    { ...data(), bookmarks: nodes, ready: true, language: 'en' },
    new Set(),
  );
  expect(preview.plan?.bookmark?.command).toEqual({
    type: 'update',
    id: 'untitled',
    title: 'Reference',
  });
});
