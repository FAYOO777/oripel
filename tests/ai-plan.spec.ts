import { test, expect } from '@playwright/test';
import { compileDraft } from '../packages/core/src/ai-plan';
import {
  inspectDraft,
  PlanningConversation,
  type Draft,
} from '../packages/core/src/ai-discussion';
import {
  AI_MULTI_MAX_STEPS,
  applyAiPlan,
  parseAiIntent,
  type AiIntent,
  type AiPlan,
} from '../packages/core/src/ai';
import {
  getAiMultiPlan,
  validateAiMultiPlan,
} from '../packages/core/src/ai-multi';
import { parsePreferences } from '../packages/core/src/preferences';
import { runAiMulti } from '../packages/ui/src/lib/execute-ai-multi';
import { convertBookmarks } from '../packages/core/src/bookmarks';
import { aiBookmarkFixture } from './ai-bookmark-fixture';
const intent = (patch: Partial<AiIntent> = {}): AiIntent => ({
  action: 'create_category',
  scope: 'categories',
  target: '',
  category: '',
  name: 'AI 工具',
  url: '',
  emptyOnly: false,
  ...patch,
});
const draft = (): Draft => ({
  status: 'complete',
  missing: [],
  unhandled: [],
  steps: [
    { key: 's1', dependsOn: [], intent: intent() },
    ...['DeepSeek', 'ChatGPT'].map((target, i) => ({
      key: `s${i + 2}`,
      dependsOn: ['s1'],
      intent: intent({
        action: 'move_site',
        scope: 'sites',
        target,
        name: '',
        category: '@step:s1',
      }),
    })),
  ],
});
const data = () => ({
  navigation: parsePreferences(
    JSON.stringify({
      schemaVersion: 2,
      navigation: {
        catalog: {
          categories: [{ id: 'dev', name: '开发', order: 0 }],
          sites: ['DeepSeek', 'ChatGPT'].map((name, order) => ({
            id: `site${order}`,
            name,
            url: `https://example.com/${order}`,
            category: 'dev',
            order,
          })),
        },
      },
    }),
  ).navigation,
  bookmarks: [],
  ready: false,
});
const compile = (d = draft(), ctx = data()) => compileDraft(d, ctx, new Set());
test('Pel create names recover from target without treating references as names', () => {
  for (const action of [
    'create_bookmark_folder',
    'create_category',
    'create_site',
    'create_bookmark',
  ]) {
    expect(
      parseAiIntent({ action, name: '', target: ' 新名称 ' }),
    ).toMatchObject({
      name: '新名称',
      target: '',
    });
    expect(
      parseAiIntent({ action, name: '', target: '@step:s1' }),
    ).toMatchObject({
      name: '',
      target: '',
    });
    expect(
      parseAiIntent({ action, name: '明确名称', target: '无关名称' }),
    ).toMatchObject({
      name: '明确名称',
      target: '',
    });
    expect(() => parseAiIntent({ action, target: 'a'.repeat(201) })).toThrow();
    expect(() =>
      parseAiIntent({ action, target: '新名称', bookmarkId: '1' }),
    ).toThrow();
  }
});

test('Plan conversion covers every step without linguistic sources, binds local IDs and stays pure', () => {
  const ctx = data(),
    before = JSON.stringify(ctx),
    v = draft();
  const p = compile(v, ctx),
    a = getAiMultiPlan(p)!;
  expect(p.total).toBe(v.steps.length);
  expect(a.steps).toHaveLength(3);
  expect(a.steps[1]!.targetId).toBe('site0');
  expect(a.steps[1]!.categoryId).toBe(a.steps[0]!.createdId);
  validateAiMultiPlan(a, ctx.navigation);
  expect(JSON.stringify(ctx)).toBe(before);
  expect(() =>
    validateAiMultiPlan(structuredClone(a), ctx.navigation),
  ).toThrow();
});
test('incomplete, unhandled, oversized, unsafe, cyclic or unsupported drafts cannot partially compile', () => {
  const variants: Draft[] = [];
  for (const status of ['suggestion', 'incomplete', 'needs_info'] as const)
    variants.push({ ...draft(), status });
  variants.push(
    { ...draft(), missing: ['名称'] },
    { ...draft(), unhandled: ['还有一个要求'] },
  );
  variants.push({
    ...draft(),
    steps: Array.from({ length: AI_MULTI_MAX_STEPS + 1 }, (_, i) => ({
      key: `s${i + 1}`,
      dependsOn: [],
      intent: intent({ name: `C${i}` }),
    })),
  });
  const cycle = draft();
  cycle.steps[0]!.dependsOn = ['s2'];
  variants.push(cycle);
  const badId = draft();
  Object.assign(badId.steps[1]!.intent, { targetId: 'evil' });
  variants.push(badId);
  const bookmark = draft();
  bookmark.steps[1]!.intent = intent({
    action: 'delete_bookmark',
    scope: 'bookmarks',
    target: 'GitHub',
    name: '',
  });
  variants.push(bookmark);
  for (const v of variants) expect(() => compile(v)).toThrow();
});
test('Pel no-change parts preserve valid mixed drafts and do not mask invalid targets', () => {
  const initial = data();
  const preferences = parsePreferences(
    JSON.stringify({
      schemaVersion: 2,
      language: 'en',
      navigation: initial.navigation,
    }),
  );
  const ctx = { ...initial, preferences };
  const noopSettings = { ...draft(), settings: { language: 'en' as const } };
  expect(compile(noopSettings, ctx).settingsPlan).toBeUndefined();

  const match = {
    ...draft(),
    settings: { language: 'zh-CN' as const },
    steps: [
      {
        key: 's1',
        dependsOn: [],
        intent: intent({
          action: 'match_site_icons',
          scope: 'sites',
          name: '',
          category: '开发',
        }),
      },
    ],
  };
  const result = compile(match, ctx);
  expect(result.settingsPlan?.patch.language).toBe('zh-CN');
  expect(result.plan).toBeUndefined();

  match.steps[0]!.intent.category = 'Unknown';
  expect(() => compile(match, ctx)).toThrow('不存在');
});
test('ambiguous, missing, conflicting targets and invented URLs remain blocked', () => {
  const ctx = data();
  ctx.navigation.catalog!.sites.push({
    ...ctx.navigation.catalog!.sites[0]!,
    id: 'duplicate',
  });
  expect(() => compile(draft(), ctx)).toThrow('重名');
  const missing = draft();
  missing.steps[1]!.intent.target = '不存在';
  expect(() => compile(missing)).toThrow('不存在');
  const conflict = draft();
  conflict.steps[2]!.intent.target = 'DeepSeek';
  expect(() => compile(conflict)).toThrow();
  const bookmarkUrl = {
    ...draft(),
    steps: [
      {
        key: 's1',
        dependsOn: [],
        intent: intent({
          action: 'create_bookmark',
          scope: 'bookmarks',
          target: '',
          category: '工作',
          name: 'BM',
          url: 'https://new.example.com',
        }),
      },
    ],
  };
  expect(() => compile(bookmarkUrl)).toThrow('网址');
  const siteUrl = {
    ...draft(),
    steps: [
      {
        key: 's1',
        dependsOn: [],
        intent: intent({
          action: 'edit_site',
          scope: 'sites',
          target: 'DeepSeek',
          name: '',
          url: 'https://new.example.com',
        }),
      },
    ],
  };
  const suggested = compile(siteUrl);
  expect(suggested.plan!.targetId).toBe('site0');
  expect(suggested.sitePreview?.suggestedUrl).toBe(true);
  const userProvided = compileDraft(
    siteUrl,
    data(),
    new Set(['https://new.example.com/']),
  );
  expect(userProvided.plan!.targetId).toBe('site0');
  expect(userProvided.sitePreview?.suggestedUrl).toBe(false);
});
test('all existing single operations compile through their existing local validators', () => {
  for (const i of [
    intent(),
    intent({ action: 'rename_category', target: '开发', name: '工具' }),
    intent({
      action: 'create_site',
      scope: 'sites',
      name: 'New',
      category: '开发',
      url: 'https://new.example.com',
    }),
    intent({
      action: 'edit_site',
      scope: 'sites',
      target: 'DeepSeek',
      name: 'DS',
    }),
    intent({
      action: 'delete_site',
      scope: 'sites',
      target: 'DeepSeek',
      name: '',
    }),
  ]) {
    const v: Draft = {
      ...draft(),
      steps: [{ key: 's1', dependsOn: [], intent: i }],
    };
    expect(
      compileDraft(v, data(), new Set(['https://new.example.com/'])).plan,
    ).toBeTruthy();
  }
  const ctx = data();
  ctx.navigation.catalog!.categories.push({
    id: 'empty',
    name: '空',
    order: 1,
  });
  expect(
    compile(
      {
        ...draft(),
        steps: [
          {
            key: 's1',
            dependsOn: [],
            intent: intent({
              action: 'delete_category',
              target: '空',
              name: '',
            }),
          },
        ],
      },
      ctx,
    ).plan,
  ).toBeTruthy();
  const f = aiBookmarkFixture();
  const bctx = { ...data(), bookmarks: convertBookmarks(f.tree), ready: true };
  for (const i of [
    intent({
      action: 'create_bookmark',
      scope: 'bookmarks',
      name: 'New',
      url: 'https://new.example.com',
      category: '工作',
    }),
    intent({
      action: 'edit_bookmark',
      scope: 'bookmarks',
      target: 'GitHub',
      name: 'GH',
      sourceFolder: '工作',
    }),
    intent({
      action: 'move_bookmark',
      scope: 'bookmarks',
      target: 'GitHub',
      name: '',
      category: 'AI 工具',
      sourceFolder: '工作',
    }),
    intent({
      action: 'delete_bookmark',
      scope: 'bookmarks',
      target: 'GitHub',
      name: '',
      sourceFolder: '工作',
    }),
  ]) {
    expect(
      compileDraft(
        { ...draft(), steps: [{ key: 's1', dependsOn: [], intent: i }] },
        bctx,
        new Set(['https://new.example.com/']),
      ).plan!.bookmark,
    ).toBeTruthy();
  }
  expect(f.calls).toHaveLength(0);
});
test('converted multi approval uses existing runner for actual IDs, verification and one attempt', async () => {
  let navigation = data().navigation,
    writes = 0;
  const a = getAiMultiPlan(compile(draft(), { ...data(), navigation }))!;
  const io = {
    read: () => navigation,
    writable: () => true,
    checkpoint: async () => {},
    write: (p: AiPlan) => {
      writes++;
      navigation = applyAiPlan(p, navigation);
      return true;
    },
  };
  const r = await runAiMulti(a, new AbortController().signal, io);
  expect(r.complete).toBe(true);
  expect(writes).toBe(3);
  const c = navigation.catalog!.categories.find((c) => c.name === 'AI 工具')!;
  expect(c.id).not.toBe(a.steps[0]!.createdId);
  expect(navigation.catalog!.sites.every((s) => s.category === c.id)).toBe(
    true,
  );
  await runAiMulti(a, new AbortController().signal, io);
  expect(writes).toBe(3);
});
test('converted plans retain full preflight and stop on the first failed save or history checkpoint', async () => {
  for (const fault of ['stale', 'save', 'history']) {
    let navigation = data().navigation,
      writes = 0,
      checkpoints = 0;
    const a = getAiMultiPlan(compile(draft(), { ...data(), navigation }))!;
    if (fault === 'stale') navigation.catalog!.sites[0]!.name = 'Changed';
    const r = await runAiMulti(a, new AbortController().signal, {
      read: () => navigation,
      writable: () => true,
      checkpoint: async () => {
        if (fault === 'history' && ++checkpoints === 3)
          throw Error('History failed');
      },
      write: (p) => {
        if (fault === 'save' && ++writes === 2) return false;
        if (fault !== 'save') writes++;
        navigation = applyAiPlan(p, navigation);
        return true;
      },
    });
    expect(r.complete).toBe(false);
    expect(writes).toBe(fault === 'stale' ? 0 : fault === 'save' ? 2 : 1);
    expect(navigation.catalog!.sites.every((s) => s.category === 'dev')).toBe(
      true,
    );
  }
});
test('only explicit local release removes restriction; actual outcomes replace the draft without rearming it', () => {
  const c = new PlanningConversation();
  c.restrict('只规划，不执行');
  c.accept('建分类', { message: '建议', draft: draft(), query: null });
  const v = c.version;
  c.accept('执行吧', { message: '聊天无授权', draft: null, query: null });
  expect(c.restricted).toBe(true);
  c.allowConfirmation();
  expect(c.restricted).toBe(false);
  c.settle(v, '已完成第一步，第二步失败，第三步未执行。');
  expect(c.draft).toBeNull();
  expect(c.context()).toContain('第二步失败');
  expect(c.context()).not.toContain('baseline');
  c.clear(true);
  expect(c.context()).not.toContain('失败');
});

test('all supported Plan sizes 2 through 5 execute the exact full structured draft', async () => {
  for (const count of [2, 3, 4, 5]) {
    let navigation = data().navigation,
      writes = 0;
    const v: Draft = {
      ...draft(),
      steps: Array.from({ length: count }, (_, i) => ({
        key: `s${i + 1}`,
        dependsOn: [],
        intent: intent({ name: `Range ${count}-${i}` }),
      })),
    };
    const a = getAiMultiPlan(compile(v, { ...data(), navigation }))!;
    const r = await runAiMulti(a, new AbortController().signal, {
      read: () => navigation,
      writable: () => true,
      checkpoint: async () => {},
      write: (p) => {
        writes++;
        navigation = applyAiPlan(p, navigation);
        return true;
      },
    });
    expect(r.complete).toBe(true);
    expect(writes).toBe(count);
    expect(
      navigation.catalog!.categories.filter((c) => c.name.startsWith('Range ')),
    ).toHaveLength(count);
  }
});

test('Plan supports deleting multiple sites, emptying then deleting a category, and 8-step plans', async () => {
  const ctx = data();
  const devId = ctx.navigation.catalog!.categories[0]!.id;
  const devSites = ctx.navigation.catalog!.sites.filter(
    (s) => s.category === devId,
  );
  const delDraft: Draft = {
    ...draft(),
    steps: [
      ...devSites.map((s, i) => ({
        key: `s${i + 1}`,
        dependsOn: [] as string[],
        intent: intent({
          action: 'delete_site',
          scope: 'sites',
          target: s.name,
          category: '开发',
          name: '',
        }),
      })),
      {
        key: `s${devSites.length + 1}`,
        dependsOn: devSites.map((_, i) => `s${i + 1}`),
        intent: intent({
          action: 'delete_category',
          scope: 'categories',
          target: '开发',
          name: '',
        }),
      },
    ],
  };
  const compiled = compile(delDraft, ctx);
  expect(compiled.kind).toBe('multi');
  expect(compiled.steps).toHaveLength(devSites.length + 1);
  let navigation = ctx.navigation;
  const r = await runAiMulti(
    getAiMultiPlan(compiled)!,
    new AbortController().signal,
    {
      read: () => navigation,
      writable: () => true,
      checkpoint: async () => {},
      write: (p) => {
        navigation = applyAiPlan(p, navigation);
        return true;
      },
    },
  );
  expect(r.complete).toBe(true);
  for (const s of devSites) {
    expect(navigation.catalog!.sites.some((item) => item.id === s.id)).toBe(
      false,
    );
  }
  expect(navigation.catalog!.categories.some((c) => c.id === devId)).toBe(
    false,
  );

  const eight: Draft = {
    ...draft(),
    steps: Array.from({ length: 8 }, (_, i) => ({
      key: `s${i + 1}`,
      dependsOn: [],
      intent: intent({ name: `Batch-${i + 1}` }),
    })),
  };
  expect(compile(eight, ctx).steps).toHaveLength(8);
});

test('Plan allows trusted local bookmark/site URLs without chat repetition and compiles mixed cross-space plans', async () => {
  const { convertBookmarks } = await import('../packages/core/src/bookmarks');
  const ctx = {
    ...data(),
    ready: true,
    bookmarks: convertBookmarks([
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
                id: 'b1',
                parentId: 'bar',
                title: 'Docs',
                url: 'https://docs.example.com/',
              },
            ],
          },
        ],
      },
    ]),
  };

  const site = ctx.navigation.catalog!.sites[0]!;
  // Empty userUrls: URL from bookmarks tree + URL from site catalog are both trusted
  const mixedDraft: Draft = {
    ...draft(),
    steps: [
      {
        key: 's1',
        dependsOn: [],
        intent: intent({
          action: 'create_site',
          scope: 'sites',
          target: '',
          category: '开发',
          name: 'Docs',
          url: 'https://docs.example.com/',
        }),
      },
      {
        key: 's2',
        dependsOn: [],
        intent: intent({
          action: 'create_bookmark',
          scope: 'bookmarks',
          target: '',
          category: '书签工具栏',
          name: site.name,
          url: site.url,
        }),
      },
    ],
  };
  const compiled = compileDraft(mixedDraft, ctx, new Set());
  expect(compiled.kind).toBe('multi');
  expect(compiled.steps).toHaveLength(2);
});

test('Pel category plans explain the reserved name in both languages', () => {
  for (const [language, name, error] of [
    ['zh-CN', '全部', /「全部」.*系统保留名称/u],
    ['en', 'all', /“All” is reserved/u],
  ] as const) {
    for (const action of ['create_category', 'rename_category'] as const) {
      expect(() =>
        compileDraft(
          {
            ...draft(),
            steps: [
              {
                key: 's1',
                dependsOn: [],
                intent: intent({ action, name, target: '开发' }),
              },
            ],
          },
          data(),
          new Set(),
          { language },
        ),
      ).toThrow(error);
    }
  }
  expect(() =>
    compileDraft(
      {
        ...draft(),
        steps: [{ key: 's1', dependsOn: [], intent: intent({ name: '开发' }) }],
      },
      data(),
      new Set(),
    ),
  ).toThrow('已有同名分类');
});

test('Pel site icon plans prioritize brand matches and protect batch custom icons', () => {
  const brandIndex = [
    { id: 'opencode', title: 'OpenCode' },
    { id: 'hermesagent', title: 'Hermes Agent' },
    { id: 'antigravity', title: 'Antigravity' },
  ];
  const source = data();
  const compile = (patch: Partial<AiIntent>) =>
    compileDraft(
      {
        ...draft(),
        steps: [
          {
            key: 's1',
            dependsOn: [],
            intent: intent({ scope: 'sites', ...patch }),
          },
        ],
      },
      source,
      new Set(),
      { brandIndex },
    );
  for (const [name, url, id] of [
    ['OpenCode', 'https://opencode.ai/', 'opencode'],
    ['Hermes Agent', 'https://hermesagent.com/', 'hermesagent'],
    ['Antigravity', 'https://antigravity.google.com/', 'antigravity'],
  ] as const) {
    const preview = compile({
      action: 'create_site',
      name,
      url,
      icon: 'terminal',
      category: '开发',
    });
    const logo = { type: 'brand', id };
    expect(preview.sitePreview?.logo).toEqual(logo);
    source.navigation = applyAiPlan(preview.plan!, source.navigation);
    expect(
      source.navigation.catalog!.sites.find((site) => site.name === name)?.logo,
    ).toEqual(logo);
  }
  expect(
    compile({
      action: 'create_site',
      name: 'Other',
      url: 'https://other.test',
      icon: 'sparkles',
    }).plan?.logo,
  ).toEqual({ type: 'icon', id: 'sparkles' });
  expect(
    compile({
      action: 'create_site',
      name: 'Unmatched',
      url: 'https://unmatched.test',
    }).plan?.logo,
  ).toBeNull();
  expect(
    compile({
      action: 'create_site',
      name: 'OpenCode docs',
      url: 'https://opencode.ai/docs',
      icon: 'antigravity',
    }).plan?.logo,
  ).toEqual({ type: 'brand', id: 'antigravity' });

  const edit = compile({
    action: 'edit_site',
    target: 'OpenCode',
    name: '',
    icon: 'terminal',
  });
  expect(edit.plan?.logo).toEqual({ type: 'icon', id: 'terminal' });
  source.navigation = applyAiPlan(edit.plan!, source.navigation);
  const match = { action: 'match_site_icons', name: '' } as const;
  expect(() => compile(match)).toThrow();
  expect(
    source.navigation.catalog!.sites.find((site) => site.name === 'OpenCode')
      ?.logo,
  ).toEqual({ type: 'icon', id: 'terminal' });
  const restore = compile({ ...match, target: 'OpenCode' });
  expect(restore.iconMatchPreview?.matches.map(({ logo }) => logo)).toEqual([
    { type: 'brand', id: 'opencode' },
  ]);
  source.navigation = applyAiPlan(restore.plan!, source.navigation);
  expect(() => compile({ ...match, target: 'OpenCode' })).toThrow(
    '已经在使用对应的品牌图标',
  );
});

test('Pel binds projected nested bookmark folders by workspace path or unique name', () => {
  const ctx = {
    ...data(),
    ready: true,
    bookmarkWorkspaceId: 'oripel',
    bookmarks: convertBookmarks([
      {
        id: 'root',
        title: '',
        children: [
          {
            id: 'other',
            title: '其他书签',
            parentId: 'root',
            children: [
              {
                id: 'oripel',
                title: 'Oripel',
                parentId: 'other',
                children: [
                  {
                    id: 'projects',
                    title: '项目',
                    parentId: 'oripel',
                    children: [
                      {
                        id: 'existing',
                        title: '已有工具',
                        parentId: 'projects',
                        children: [],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    ]),
  };
  const steps = (destination: string, name = 'AI工具'): Draft['steps'] => [
    {
      key: 's1',
      dependsOn: [],
      intent: intent({
        action: 'create_bookmark_folder',
        name: '归档',
        category: 'Oripel',
      }),
    },
    {
      key: 's2',
      dependsOn: [],
      intent: intent({
        action: 'create_bookmark_folder',
        name,
        category: '归档',
      }),
    },
    {
      key: 's3',
      dependsOn: destination === '@step:s2' ? ['s2'] : [],
      intent: intent({
        action: 'create_bookmark',
        name: 'Imported',
        url: 'https://example.com/0',
        category: destination,
      }),
    },
  ];
  for (const selector of [
    '归档/AI工具',
    'Oripel / 归档 / AI工具',
    '其他书签/Oripel / 归档/ AI工具',
    'AI工具',
    '@step:s2',
  ]) {
    const nested = { ...draft(), steps: steps(selector) };
    expect(
      inspectDraft({ message: '', query: null, draft: nested }, ctx).status,
    ).toBe('validated');
    const result = compileDraft(nested, ctx, new Set());
    expect(result.steps?.map((step) => step.dependsOn)).toEqual([
      [],
      ['s1'],
      ['s2'],
    ]);
    const multi = getAiMultiPlan(result)!;
    const [archive, tools, link] = multi.steps;
    expect(tools?.bookmark?.command).toMatchObject({
      parentId: archive?.createdId,
    });
    expect(link?.bookmark?.command).toMatchObject({
      parentId: tools?.createdId,
    });
    expect(() =>
      validateAiMultiPlan(multi, ctx.navigation, ctx.bookmarks),
    ).not.toThrow();
  }
  expect(() =>
    compileDraft(
      { ...draft(), steps: steps('已有工具', '已有工具') },
      ctx,
      new Set(),
    ),
  ).toThrow('不唯一');
  expect(
    compileDraft(
      { ...draft(), steps: steps('归档 / 已有工具', '已有工具') },
      ctx,
      new Set(),
    ).steps?.[2]?.dependsOn,
  ).toEqual(['s2']);
});

test('Pel disambiguates duplicate site names by source category and canonical URL', () => {
  const ctx = data();
  const catalog = ctx.navigation.catalog!;
  catalog.categories.push({ id: 'home', name: 'Home', order: 1 });
  for (const [id, category, url] of [
    ['first', 'dev', 'https://first.example/'],
    ['second', 'dev', 'https://second.example/Path'],
    ['third', 'home', 'https://third.example/'],
  ] as const)
    catalog.sites.push({
      id,
      category,
      url,
      name: 'Docs',
      mark: 'D',
      tone: 'blue',
      order: catalog.sites.length,
    });

  const target = (patch: Partial<AiIntent>, multi = true) => {
    const step = {
      key: 's1',
      dependsOn: [],
      intent: intent({ target: 'Docs', name: '', ...patch }),
    };
    const result = compileDraft(
      {
        ...draft(),
        steps: multi
          ? [
              step,
              { key: 's2', dependsOn: [], intent: intent({ name: 'Archive' }) },
            ]
          : [step],
      },
      ctx,
      new Set(),
    );
    const plan = multi ? getAiMultiPlan(result)!.steps[0]! : result.plan!;
    applyAiPlan(plan, ctx.navigation);
    return plan.targetId;
  };
  expect(target({ action: 'delete_site', category: 'Home' })).toBe('third');
  expect(
    target({ action: 'delete_site', url: 'https://FIRST.example:443' }),
  ).toBe('first');
  expect(
    target({ action: 'edit_site', category: 'home', name: 'Renamed' }),
  ).toBe('third');
  expect(
    target({
      action: 'edit_site',
      category: 'dev',
      url: 'https://SECOND.example:443/Path',
      name: 'Renamed',
    }),
  ).toBe('second');
  expect(
    target({
      action: 'move_site',
      category: 'Home',
      url: 'https://FIRST.example',
    }),
  ).toBe('first');
  expect(target({ action: 'delete_site', category: 'home' }, false)).toBe(
    'third',
  );
  expect(
    target(
      {
        action: 'edit_site',
        target: 'https://SECOND.example:443/Path',
        name: 'Renamed',
      },
      false,
    ),
  ).toBe('second');
  expect(() => target({ action: 'delete_site' })).toThrow('有重名');
  expect(() =>
    target({
      action: 'delete_site',
      category: 'Home',
      url: 'https://first.example/',
    }),
  ).toThrow('不存在');
  expect(() =>
    target({ action: 'edit_site', url: 'https://new.example/' }),
  ).toThrow('有重名');
  expect(() =>
    target({ action: 'edit_site', category: 'dev', name: 'Renamed' }),
  ).toThrow('有重名');
});
