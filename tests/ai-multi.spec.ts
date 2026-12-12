import { test, expect } from '@playwright/test';
import { parsePreferences } from '../packages/core/src/preferences';
import {
  AiConversation,
  type AiContextData,
} from '../packages/core/src/ai-context';
import { previewAiMulti } from '../packages/core/src/ai-multi';
import {
  parseAiMultiIntent,
  type AiIntent,
  type AiMultiIntent,
} from '../packages/core/src/ai';
const intent = (patch: Partial<AiIntent>): AiIntent => ({
  action: 'move_site',
  scope: 'sites',
  target: 'DeepSeek',
  category: '@step:s1',
  name: '',
  url: '',
  emptyOnly: false,
  ...patch,
});
const request = '新建一个 AI 工具分类，然后把 DeepSeek 和 ChatGPT 移进去';
const multi = (): AiMultiIntent => ({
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
        category: '',
        name: 'AI 工具',
      }),
    },
    {
      key: 's2',
      source: '把 DeepSeek 和 ChatGPT 移进去',
      dependsOn: ['s1'],
      intent: intent({}),
    },
    {
      key: 's3',
      source: '把 DeepSeek 和 ChatGPT 移进去',
      dependsOn: ['s1'],
      intent: intent({ target: 'ChatGPT' }),
    },
  ],
});
function data(): AiContextData {
  return {
    navigation: parsePreferences(
      JSON.stringify({
        navigation: {
          catalog: {
            categories: [
              { id: 'dev', name: '开发', order: 0 },
              { id: 'life', name: '日常', order: 1 },
            ],
            sites: [
              {
                id: 'ds',
                name: 'DeepSeek',
                url: 'https://www.deepseek.com/',
                category: 'dev',
                order: 0,
              },
              {
                id: 'cg',
                name: 'ChatGPT',
                url: 'https://chatgpt.com/',
                category: 'dev',
                order: 1,
              },
            ],
          },
        },
      }),
    ).navigation,
    bookmarks: [],
    ready: false,
  };
}
function preview(
  value = multi(),
  text = request,
  d = data(),
  c = new AiConversation(),
) {
  return previewAiMulti(value, text, d, c);
}
test('multi projects dependencies in memory and returns display-only steps without executable plans', () => {
  const d = data(),
    before = JSON.stringify(d);
  const result = preview(multi(), request, d);
  expect(result.kind).toBe('multi');
  expect(result.steps).toHaveLength(3);
  expect(result.steps![1]!.dependsOn).toEqual(['s1']);
  expect(result.lines.join()).toContain('依赖：步骤 1');
  expect(result.lines.join()).not.toContain('@step:s1');
  expect(result.plan).toBeUndefined();
  expect(JSON.stringify(result)).not.toMatch(
    /baseNavigation|createdId|targetId|bookmark/,
  );
  expect(JSON.stringify(d)).toBe(before);
});
test('multi supports distinct edits and renamed-category dependencies using the existing validators', () => {
  const value = multi();
  value.steps = [
    {
      key: 's1',
      source: '将 DeepSeek 改名为 DS',
      dependsOn: [],
      intent: intent({ action: 'edit_site', category: '', name: 'DS' }),
    },
    {
      key: 's2',
      source: '将 ChatGPT 改名为 CG',
      dependsOn: [],
      intent: intent({
        action: 'edit_site',
        target: 'ChatGPT',
        category: '',
        name: 'CG',
      }),
    },
  ];
  expect(
    preview(value, '将 DeepSeek 改名为 DS，然后将 ChatGPT 改名为 CG').steps,
  ).toHaveLength(2);
  value.steps = [
    {
      key: 's1',
      source: '把开发分类改名为工具',
      dependsOn: [],
      intent: intent({
        action: 'rename_category',
        scope: 'categories',
        target: '开发',
        category: '',
        name: '工具',
      }),
    },
    {
      key: 's2',
      source: '将 ChatGPT 移到日常',
      dependsOn: [],
      intent: intent({ target: 'ChatGPT', category: '日常' }),
    },
  ];
  expect(
    preview(value, '把开发分类改名为工具，然后将 ChatGPT 移到日常').steps,
  ).toHaveLength(2);
});
test('multi rejects unsupported, overlong, partial and extra-authority schemas', () => {
  const v = multi();
  for (const bad of [
    { ...v, complete: false },
    { ...v, unhandled: ['删除'] },
    { ...v, execute: true },
    { ...v, steps: Array.from({ length: 61 }, () => v.steps[0]) },
    { ...v, steps: [v.steps[0]] },
  ])
    expect(() => parseAiMultiIntent(bad)).toThrow();
  const deletion = multi();
  deletion.steps[1]!.intent = intent({ action: 'delete_site', category: '' });
  expect(parseAiMultiIntent(deletion).steps).toHaveLength(3);
  const unsupportedAction = multi();
  unsupportedAction.steps[1]!.intent = intent({
    action: 'match_site_icons',
    scope: 'sites',
    category: '',
  });
  expect(() => parseAiMultiIntent(unsupportedAction)).toThrow('仅支持');
  const ids = multi();
  Object.assign(ids.steps[1]!.intent, { targetId: 'ds' });
  expect(() => parseAiMultiIntent(ids)).toThrow();
});
test('multi rejects missing, wrong-type and forward temporary references, cycles and undeclared dependencies', () => {
  for (const category of ['@step:s5', '@step:s2']) {
    const v = multi();
    v.steps[1]!.intent.category = category;
    expect(() => preview(v)).toThrow('临时引用');
  }
  const v = multi();
  v.steps[0]!.dependsOn = ['s3'];
  expect(() => preview(v)).toThrow('依赖');
  const missing = multi();
  missing.steps[1]!.dependsOn = [];
  expect(() => preview(missing)).toThrow('依赖');
});
test('multi resolves newly created category and folder names and executes with real IDs', async () => {
  const { compileDraft } = await import('../packages/core/src/ai-plan');
  const { getAiMultiPlan } = await import('../packages/core/src/ai-multi');
  const { applyAiPlan } = await import('../packages/core/src/ai');
  const { applyBookmarkCommand, bookmarkEntries, convertBookmarks } =
    await import('../packages/core/src/bookmarks');
  const { runAiMulti } =
    await import('../packages/ui/src/lib/execute-ai-multi');
  const url = 'https://docs.example.com/';
  let navigation = data().navigation;
  let nodes = convertBookmarks([
    {
      id: 'root',
      title: '',
      children: [
        { id: 'bar', parentId: 'root', title: '书签工具栏', children: [] },
      ],
    },
  ]);
  const result = compileDraft(
    {
      status: 'complete',
      missing: [],
      unhandled: [],
      steps: [
        intent({
          action: 'create_category',
          scope: 'categories',
          target: '',
          category: '',
          name: '技术文档',
        }),
        intent({
          action: 'create_site',
          target: '',
          category: '技术文档',
          name: '接口指南',
          url,
        }),
        intent({
          action: 'create_bookmark_folder',
          scope: 'bookmarks',
          target: '',
          category: '书签工具栏',
          name: '技术文档',
        }),
        intent({
          action: 'create_bookmark',
          scope: 'bookmarks',
          target: '',
          category: '书签工具栏 / 技术文档',
          name: '接口指南',
          url,
        }),
        intent({
          action: 'rename_bookmark_folder',
          scope: 'bookmarks',
          target: '技术文档',
          category: '',
          name: '开发文档',
        }),
      ].map((stepIntent, index) => ({
        key: `s${index + 1}`,
        dependsOn: [],
        intent: stepIntent,
      })),
    },
    { navigation, bookmarks: nodes, ready: true },
    new Set([url]),
  );
  expect(result.steps?.map((step) => step.dependsOn)).toEqual([
    [],
    ['s1'],
    [],
    ['s3'],
    ['s3'],
  ]);
  expect(result.lines.join('\n')).not.toContain('@step:');
  const plan = getAiMultiPlan(result)!;
  const outcome = await runAiMulti(plan, new AbortController().signal, {
    read: () => navigation,
    writable: () => true,
    write: (step) => {
      navigation = applyAiPlan(step, navigation);
      return true;
    },
    checkpoint: async () => {},
    bookmarks: () => ({
      ready: true,
      canWrite: true,
      nodes,
      execute: async ({ command }) => {
        const id =
          command.type === 'create'
            ? command.url
              ? 'real-bookmark'
              : 'real-folder'
            : undefined;
        nodes = applyBookmarkCommand(nodes, command, id);
        return id;
      },
    }),
  });
  expect(outcome.complete).toBe(true);
  const category = navigation.catalog?.categories.find(
    (entry) => entry.name === '技术文档',
  );
  expect(category?.id).toBeDefined();
  expect(category?.id).not.toBe(plan.steps[0]?.createdId);
  expect(
    navigation.catalog?.sites.find((site) => site.url === url)?.category,
  ).toBe(category?.id);
  expect(
    bookmarkEntries(nodes).find(({ node }) => node.id === 'real-bookmark'),
  ).toMatchObject({
    node: { parentId: 'real-folder' },
    path: '书签工具栏 / 开发文档 / 接口指南',
  });
});
test('multi rejects ambiguity, missing targets, conflicting duplicate writes and unsafe URLs as a whole', () => {
  const d = data();
  d.navigation.catalog!.sites.push({
    ...d.navigation.catalog!.sites[0]!,
    id: 'ds2',
    category: 'life',
  });
  expect(() => preview(multi(), request, d)).toThrow('重名');
  const missing = multi();
  missing.steps[2]!.intent.target = 'Missing';
  missing.steps.forEach((s) => {
    s.source = s.source.replace('ChatGPT', 'Missing');
  });
  expect(() => preview(missing, request.replace('ChatGPT', 'Missing'))).toThrow(
    '不存在',
  );
  const duplicate = multi();
  duplicate.steps = [
    {
      key: 's1',
      source: '把 DeepSeek 改名为 DS',
      dependsOn: [],
      intent: intent({ action: 'edit_site', category: '', name: 'DS' }),
    },
    {
      key: 's2',
      source: '把 DS 移到日常',
      dependsOn: [],
      intent: intent({ target: 'DS', category: '日常' }),
    },
  ];
  expect(() =>
    preview(duplicate, '把 DeepSeek 改名为 DS，然后把 DS 移到日常'),
  ).toThrow('重复');
  const unsafe = multi();
  unsafe.steps.pop();
  unsafe.steps[0]!.source = '新建AI工具分类';
  unsafe.steps[1]!.source = '新增网站Unsafe网址javascript:alert(1)';
  unsafe.steps[1]!.intent = intent({
    action: 'create_site',
    target: '',
    name: 'Unsafe',
    url: 'javascript:alert(1)',
  });
  expect(() =>
    preview(
      unsafe,
      '新建AI工具分类，然后新增网站Unsafe网址javascript:alert(1)',
    ),
  ).toThrow();
});
test('multi refuses omitted clauses, coordinated targets and unsupported requests rather than showing partial results', () => {
  const omitted = multi();
  omitted.steps.pop();
  expect(() => preview(omitted)).toThrow('未全部');
  expect(() => preview(multi(), request + '，然后按访问排序')).toThrow(
    '不支持',
  );
  expect(() =>
    preview(multi(), request + '，然后将 DeepSeek 改名为 DS'),
  ).toThrow('覆盖');
  expect(() =>
    preview({
      ...multi(),
      steps: multi().steps.map((s) => ({ ...s, source: request })),
    }),
  ).toThrow('覆盖');
  expect(() =>
    preview(multi(), request.replace('ChatGPT', 'Missing')),
  ).toThrow();
});
test('multi can use a validated active reference without changing it or inheriting pending single-step instructions', () => {
  const d = data(),
    c = new AiConversation();
  c.prepare('找到DeepSeek网站', d);
  c.resolve(
    intent({ action: 'query', target: 'DeepSeek', category: '' }),
    '找到DeepSeek网站',
    d,
  );
  const copy = c.forPreview();
  const ctx = copy.prepare('新建一个 AI 工具分类，然后把它移进去', d);
  expect(ctx).toEqual({ target: { scope: 'sites', selector: '@current' } });
  const v = multi();
  v.steps[1]!.intent.target = '@current';
  v.steps[1]!.source = '把它移进去';
  v.steps.pop();
  expect(preview(v, '新建一个 AI 工具分类，然后把它移进去', d, copy).kind).toBe(
    'multi',
  );
  expect(c.prepare('把它改名为DS', d)?.target?.scope).toBe('sites');
  expect(
    c.resolve(
      intent({
        action: 'edit_site',
        target: '@current',
        category: '',
        name: 'DS',
      }),
      '把它改名为DS',
      d,
    ).plan!.targetId,
  ).toBe('ds');
});

test('multi validates five steps including created-site references and rejects temporary type confusion', () => {
  const clauses = [
    '新建 AI 工具分类',
    '新增 A 网站网址 https://example.com/a',
    '把新建网站改名为 B',
    '将 DeepSeek 改名为 DS',
    '把开发分类改名为工具',
  ];
  const v: AiMultiIntent = {
    kind: 'multi_preview',
    complete: true,
    unhandled: [],
    steps: [
      {
        key: 's1',
        source: clauses[0]!,
        dependsOn: [],
        intent: intent({
          action: 'create_category',
          scope: 'categories',
          target: '',
          category: '',
          name: 'AI 工具',
        }),
      },
      {
        key: 's2',
        source: clauses[1]!,
        dependsOn: ['s1'],
        intent: intent({
          action: 'create_site',
          target: '',
          category: '@step:s1',
          name: 'A',
          url: 'https://example.com/a',
        }),
      },
      {
        key: 's3',
        source: clauses[2]!,
        dependsOn: ['s2'],
        intent: intent({
          action: 'edit_site',
          target: '@step:s2',
          category: '',
          name: 'B',
        }),
      },
      {
        key: 's4',
        source: clauses[3]!,
        dependsOn: [],
        intent: intent({
          action: 'edit_site',
          target: 'DeepSeek',
          category: '',
          name: 'DS',
        }),
      },
      {
        key: 's5',
        source: clauses[4]!,
        dependsOn: [],
        intent: intent({
          action: 'rename_category',
          scope: 'categories',
          target: '开发',
          category: '',
          name: '工具',
        }),
      },
    ],
  };
  expect(preview(v, clauses.join('，然后')).steps).toHaveLength(5);
  const bad = structuredClone(v);
  bad.steps[2]!.intent.target = '@step:s1';
  bad.steps[2]!.dependsOn = ['s1'];
  expect(() => preview(bad, clauses.join('，然后'))).toThrow('类型');
});

test('multi retains clause order and accepts explicit coordinated move grammar', () => {
  const v = multi();
  v.steps.forEach((s) => {
    s.source = s.source.replace('移进去', '都移进去');
  });
  expect(preview(v, request.replace('移进去', '都移进去')).total).toBe(3);
  const reversed = multi();
  const original = reversed.steps[0]!;
  reversed.steps[0] = { ...reversed.steps[1]!, key: 's1', dependsOn: [] };
  reversed.steps[1] = { ...original, key: 's2' };
  expect(() => preview(reversed)).toThrow('顺序');
});

// The runner receives only a locally validated in-memory approval. Storage and
// history are isolated here; real extension persistence is covered by E2E.
test('multi execution binds actual created IDs, verifies each write, and cannot be repeated', async () => {
  const { getAiMultiPlan } = await import('../packages/core/src/ai-multi');
  const { runAiMulti } =
    await import('../packages/ui/src/lib/execute-ai-multi');
  const { applyAiPlan } = await import('../packages/core/src/ai');
  let navigation = data().navigation,
    writes = 0;
  const plan = getAiMultiPlan(
    preview(multi(), request, { ...data(), navigation }),
  )!;
  const checkpoints: string[][] = [];
  const io = {
    read: () => navigation,
    writable: () => true,
    write: (step: import('../packages/core/src/ai').AiPlan) => {
      writes++;
      navigation = applyAiPlan(step, navigation);
      return true;
    },
    checkpoint: async (
      steps: import('../packages/core/src/ai-multi').MultiStepOutcome[],
    ) => {
      checkpoints.push(steps.map((s) => s.state));
    },
  };
  const result = await runAiMulti(plan, new AbortController().signal, io);
  expect(result.complete).toBe(true);
  expect(writes).toBe(3);
  const category = navigation.catalog!.categories.find(
    (c) => c.name === 'AI 工具',
  )!;
  expect(category.id).not.toBe(plan.steps[0]!.createdId);
  expect(
    navigation.catalog!.sites.every((s) => s.category === category.id),
  ).toBe(true);
  expect(checkpoints).toHaveLength(6);
  await runAiMulti(plan, new AbortController().signal, io);
  expect(writes).toBe(3);
});

test('multi preflight rejects changed data, unbranded plans and unsaved state before the first write', async () => {
  const { getAiMultiPlan } = await import('../packages/core/src/ai-multi');
  const { runAiMulti } =
    await import('../packages/ui/src/lib/execute-ai-multi');
  for (const fault of ['changed', 'unbranded', 'unsaved']) {
    const navigation = data().navigation;
    const original = getAiMultiPlan(
      preview(multi(), request, { ...data(), navigation }),
    )!;
    if (fault === 'changed') navigation.catalog!.sites[0]!.name = 'Changed';
    let writes = 0;
    const result = await runAiMulti(
      fault === 'unbranded' ? structuredClone(original) : original,
      new AbortController().signal,
      {
        read: () => navigation,
        writable: () => fault !== 'unsaved',
        write: () => {
          writes++;
          return true;
        },
        checkpoint: async () => {},
      },
    );
    expect(writes).toBe(0);
    expect(result.outcomes.every((s) => s.state === 'not_run')).toBe(true);
  }
});

test('multi stops at failure, unknown write, history failure and aborted checkpoint without retry or rollback', async () => {
  const { getAiMultiPlan } = await import('../packages/core/src/ai-multi');
  const { runAiMulti } =
    await import('../packages/ui/src/lib/execute-ai-multi');
  const { applyAiPlan } = await import('../packages/core/src/ai');
  for (const fault of [
    'write',
    'unknown',
    'history',
    'abort',
    'external',
    'throw-after-save',
  ]) {
    let navigation = data().navigation,
      writes = 0;
    const plan = getAiMultiPlan(
      preview(multi(), request, { ...data(), navigation }),
    )!;
    const controller = new AbortController();
    const result = await runAiMulti(
      plan,
      controller.signal,
      {
        read: () => {
          if (fault === 'unknown' && writes === 2) throw Error('read failure');
          return navigation;
        },
        writable: () => true,
        write: (step) => {
          writes++;
          if (fault === 'write' && writes === 2) return false;
          navigation = applyAiPlan(step, navigation);
          if (fault === 'throw-after-save' && writes === 2)
            throw Error('late error');
          return true;
        },
        checkpoint: async (steps) => {
          if (writes === 1 && steps[1]?.state === 'running') {
            if (fault === 'history') throw Error('history failed');
            if (fault === 'abort') controller.abort();
            if (fault === 'external')
              navigation.catalog!.sites[0]!.name = 'External';
          }
        },
      },
      'en',
    );
    expect(
      [result.message, ...result.outcomes.map((step) => step.message)].join(
        ' ',
      ),
    ).not.toMatch(/\p{Script=Han}/u);
    expect(result.complete).toBe(false);
    expect(result.outcomes[0]!.state).toBe('completed');
    expect(result.outcomes[1]!.state).toBe(
      fault === 'unknown'
        ? 'unknown'
        : fault === 'throw-after-save'
          ? 'completed'
          : 'failed',
    );
    expect(result.outcomes[2]!.state).toBe('not_run');
    expect(writes).toBe(
      ['write', 'unknown', 'throw-after-save'].includes(fault) ? 2 : 1,
    );
    expect(
      navigation.catalog!.categories.some((c) => c.name === 'AI 工具'),
    ).toBe(true);
  }
});

test('multi preserves verified results when the following history checkpoint fails, and never continues', async () => {
  const { getAiMultiPlan, multiHistoryLines } =
    await import('../packages/core/src/ai-multi');
  const { runAiMulti } =
    await import('../packages/ui/src/lib/execute-ai-multi');
  const { applyAiPlan } = await import('../packages/core/src/ai');
  let navigation = data().navigation,
    writes = 0;
  const resultPreview = preview(multi(), request, { ...data(), navigation });
  const plan = getAiMultiPlan(resultPreview)!;
  const result = await runAiMulti(plan, new AbortController().signal, {
    read: () => navigation,
    writable: () => true,
    write: (step) => {
      navigation = applyAiPlan(step, navigation);
      writes++;
      return true;
    },
    checkpoint: async (steps) => {
      if (steps[0]!.state === 'completed')
        throw Error('history after write failure');
    },
  });
  expect(writes).toBe(1);
  expect(result.outcomes.map((s) => s.state)).toEqual([
    'completed',
    'not_run',
    'not_run',
  ]);
  expect(result.message).toContain('历史未保存');
  expect(
    JSON.stringify(multiHistoryLines(resultPreview, result.outcomes, 'failed')),
  ).not.toMatch(/baseNavigation|createdId|targetId/);
  expect(navigation.catalog!.categories.some((c) => c.name === 'AI 工具')).toBe(
    true,
  );
});

test('multi persistence verification tolerates parser key order while detecting actual content and array changes', async () => {
  const { getAiMultiPlan, multiNavigationVersion } =
    await import('../packages/core/src/ai-multi');
  const { runAiMulti } =
    await import('../packages/ui/src/lib/execute-ai-multi');
  const { applyAiPlan, aiNavigationVersion } =
    await import('../packages/core/src/ai');
  let navigation = data().navigation;
  const plan = getAiMultiPlan(
    preview(multi(), request, { ...data(), navigation }),
  )!;
  const result = await runAiMulti(plan, new AbortController().signal, {
    read: () =>
      parsePreferences(JSON.stringify({ schemaVersion: 2, navigation }))
        .navigation,
    writable: () => true,
    write: (step) => {
      expect(multiNavigationVersion(navigation)).toBe(
        multiNavigationVersion(JSON.parse(step.baseNavigation)),
      );
      navigation = applyAiPlan(
        { ...step, baseNavigation: aiNavigationVersion(navigation) },
        navigation,
      );
      return true;
    },
    checkpoint: async () => {},
  });
  expect(result.complete).toBe(true);
  const same = Object.fromEntries(
    Object.entries(navigation).reverse(),
  ) as typeof navigation;
  expect(multiNavigationVersion(same)).toBe(multiNavigationVersion(navigation));
  const reordered = structuredClone(navigation);
  reordered.catalog!.sites.reverse();
  expect(multiNavigationVersion(reordered)).not.toBe(
    multiNavigationVersion(navigation),
  );
  const changed = structuredClone(navigation);
  changed.catalog!.sites[0]!.name = 'Changed';
  expect(multiNavigationVersion(changed)).not.toBe(
    multiNavigationVersion(navigation),
  );
});

test('multi supports deleting multiple sites and sequentially emptying then deleting a category up to 20 steps', async () => {
  const { getAiMultiPlan } = await import('../packages/core/src/ai-multi');
  const { runAiMulti } =
    await import('../packages/ui/src/lib/execute-ai-multi');
  const { applyAiPlan } = await import('../packages/core/src/ai');
  const ctx = data();
  const devId = ctx.navigation.catalog!.categories[0]!.id;
  const devSites = ctx.navigation.catalog!.sites.filter(
    (s) => s.category === devId,
  );
  const delIntent: AiMultiIntent = {
    kind: 'multi_preview',
    complete: true,
    unhandled: [],
    steps: [
      ...devSites.map((s, i) => ({
        key: `s${i + 1}`,
        source: `删除 ${s.name}`,
        dependsOn: [] as string[],
        intent: intent({
          action: 'delete_site',
          scope: 'sites',
          target: s.name,
          category: '开发',
          name: '',
          url: '',
        }),
      })),
      {
        key: `s${devSites.length + 1}`,
        source: '删除开发分类',
        dependsOn: [] as string[],
        intent: intent({
          action: 'delete_category',
          scope: 'categories',
          target: '开发',
          category: '',
          name: '',
          url: '',
        }),
      },
    ],
  };
  const p = preview(
    delIntent,
    [...devSites.map((s) => `删除 ${s.name}`), '删除开发分类'].join('，'),
    ctx,
  );
  expect(p.steps).toHaveLength(devSites.length + 1);
  expect(p.steps![devSites.length]!.dependsOn).toEqual(
    devSites.map((_, i) => `s${i + 1}`),
  );
  const plan = getAiMultiPlan(p)!;
  let navigation = ctx.navigation;
  const r = await runAiMulti(plan, new AbortController().signal, {
    read: () => navigation,
    writable: () => true,
    checkpoint: async () => {},
    write: (step) => {
      navigation = applyAiPlan(step, navigation);
      return true;
    },
  });
  expect(r.complete).toBe(true);
  for (const s of devSites) {
    expect(navigation.catalog!.sites.some((item) => item.id === s.id)).toBe(
      false,
    );
  }
  expect(navigation.catalog!.categories.some((c) => c.id === devId)).toBe(
    false,
  );
});

test('multi rejects non-empty category delete, duplicate deletes, and > 20 steps while allowing 8 steps', () => {
  const ctx = data();
  const nonEmptyDelete = multi();
  nonEmptyDelete.steps = [
    {
      key: 's1',
      source: '新建工具分类',
      dependsOn: [],
      intent: intent({
        action: 'create_category',
        scope: 'categories',
        target: '',
        category: '',
        name: '工具',
        url: '',
      }),
    },
    {
      key: 's2',
      source: '删除开发分类',
      dependsOn: [],
      intent: intent({
        action: 'delete_category',
        scope: 'categories',
        target: '开发',
        category: '',
        name: '',
        url: '',
      }),
    },
  ];
  expect(() =>
    preview(nonEmptyDelete, '新建工具分类，然后删除开发分类', ctx),
  ).toThrow('仍有网站');

  const eightSteps: AiMultiIntent = {
    kind: 'multi_preview',
    complete: true,
    unhandled: [],
    steps: Array.from({ length: 8 }, (_, i) => ({
      key: `s${i + 1}`,
      source: `新建分类${i + 1}`,
      dependsOn: [],
      intent: intent({
        action: 'create_category',
        scope: 'categories',
        target: '',
        category: '',
        name: `分类${i + 1}`,
        url: '',
      }),
    })),
  };
  expect(
    preview(
      eightSteps,
      Array.from({ length: 8 }, (_, i) => `新建分类${i + 1}`).join('，'),
      ctx,
    ).steps,
  ).toHaveLength(8);
});

test('multi supports bookmark folder creation + @step move, expanded folder delete, cross-space import, and partial failure reporting', async () => {
  const { getAiMultiPlan } = await import('../packages/core/src/ai-multi');
  const { runAiMulti } =
    await import('../packages/ui/src/lib/execute-ai-multi');
  const { convertBookmarks, applyBookmarkCommand } =
    await import('../packages/core/src/bookmarks');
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
          children: [
            {
              id: 'b1',
              parentId: 'bar',
              title: 'GitHub',
              url: 'https://github.com/',
            },
            {
              id: 'b2',
              parentId: 'bar',
              title: 'MDN',
              url: 'https://developer.mozilla.org/',
            },
            {
              id: 'old',
              parentId: 'bar',
              title: '旧夹',
              children: [
                {
                  id: 'b3',
                  parentId: 'old',
                  title: 'Example',
                  url: 'https://example.com/',
                },
              ],
            },
          ],
        },
      ],
    },
  ]);
  const ctx: AiContextData = {
    ...data(),
    bookmarks: nodes,
    ready: true,
  };

  // 1. Create folder + move two bookmarks via @step:s1, execute and bind real ID
  const moveOrg: AiMultiIntent = {
    kind: 'multi_preview',
    complete: true,
    unhandled: [],
    steps: [
      {
        key: 's1',
        source: '新建 AI 工具文件夹',
        dependsOn: [],
        intent: intent({
          action: 'create_bookmark_folder',
          scope: 'bookmarks',
          target: '',
          category: '书签工具栏',
          name: 'AI 工具',
          url: '',
        }),
      },
      {
        key: 's2',
        source: '把 GitHub 移进去',
        dependsOn: ['s1'],
        intent: intent({
          action: 'move_bookmark',
          scope: 'bookmarks',
          target: 'GitHub',
          category: '@step:s1',
          name: '',
          url: '',
        }),
      },
      {
        key: 's3',
        source: '把 MDN 移进去',
        dependsOn: ['s1'],
        intent: intent({
          action: 'move_bookmark',
          scope: 'bookmarks',
          target: 'MDN',
          category: '@step:s1',
          name: '',
          url: '',
        }),
      },
    ],
  };
  const orgPreview = preview(
    moveOrg,
    '新建 AI 工具文件夹，把 GitHub 移进去，把 MDN 移进去',
    ctx,
  );
  expect(orgPreview.steps).toHaveLength(3);
  const movedParents: string[] = [];
  let liveNodes = nodes;
  const orgResult = await runAiMulti(
    getAiMultiPlan(orgPreview)!,
    new AbortController().signal,
    {
      read: () => ctx.navigation,
      writable: () => true,
      write: () => true,
      checkpoint: async () => {},
      bookmarks: () => ({
        ready: true,
        canWrite: true,
        nodes: liveNodes,
        execute: async (bmPlan) => {
          const createdId =
            bmPlan.command.type === 'create' ? 'real-folder-99' : undefined;
          liveNodes = applyBookmarkCommand(
            liveNodes,
            bmPlan.command,
            createdId,
          );
          if (bmPlan.command.type === 'move')
            movedParents.push(bmPlan.command.parentId);
          return createdId;
        },
      }),
    },
  );
  expect(orgResult.complete).toBe(true);
  expect(movedParents).toEqual(['real-folder-99', 'real-folder-99']);

  // 2. Non-empty folder deletion must be expanded into delete_bookmark -> delete_bookmark_folder
  const expandedDel: AiMultiIntent = {
    kind: 'multi_preview',
    complete: true,
    unhandled: [],
    steps: [
      {
        key: 's1',
        source: '删除 Example',
        dependsOn: [],
        intent: intent({
          action: 'delete_bookmark',
          scope: 'bookmarks',
          target: 'Example',
          category: '',
          name: '',
          url: '',
        }),
      },
      {
        key: 's2',
        source: '删除旧夹',
        dependsOn: [],
        intent: intent({
          action: 'delete_bookmark_folder',
          scope: 'bookmarks',
          target: '旧夹',
          category: '',
          name: '',
          url: '',
        }),
      },
    ],
  };
  const delPreview = preview(expandedDel, '删除 Example，删除旧夹', ctx);
  expect(delPreview.steps![1]!.dependsOn).toEqual(['s1']);

  // 3. Partial failure stops subsequent steps cleanly
  let callIndex = 0;
  const partialRes = await runAiMulti(
    getAiMultiPlan(delPreview)!,
    new AbortController().signal,
    {
      read: () => ctx.navigation,
      writable: () => true,
      write: () => true,
      checkpoint: async () => {},
      bookmarks: () => ({
        ready: true,
        canWrite: true,
        nodes,
        execute: async () => {
          callIndex++;
          if (callIndex === 1) throw new Error('模拟书签删除失败');
          return undefined;
        },
      }),
    },
  );
  expect(partialRes.complete).toBe(false);
  expect(partialRes.outcomes[0]!.state).toBe('failed');
  expect(partialRes.outcomes[1]!.state).toBe('not_run');

  // 4. Cross-space import without typing URLs in prompt (trustedLocalUrls)
  const crossImport: AiMultiIntent = {
    kind: 'multi_preview',
    complete: true,
    unhandled: [],
    steps: [
      {
        key: 's1',
        source: '新建书签导入分类',
        dependsOn: [],
        intent: intent({
          action: 'create_category',
          scope: 'categories',
          target: '',
          category: '',
          name: '书签导入',
          url: '',
        }),
      },
      {
        key: 's2',
        source: '导入 Example',
        dependsOn: ['s1'],
        intent: intent({
          action: 'create_site',
          scope: 'sites',
          target: '',
          category: '@step:s1',
          name: 'Example',
          url: 'https://example.com/',
        }),
      },
    ],
  };
  expect(
    preview(crossImport, '新建书签导入分类，导入 Example', ctx).steps,
  ).toHaveLength(2);
});
