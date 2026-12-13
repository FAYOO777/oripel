import { test, expect } from '@playwright/test';
import {
  AiCompletionReadError,
  readAiCompletion,
} from '../packages/core/src/ai-completion';
import { parseLearnedHabit } from '../packages/core/src/ai-habits';
import {
  createHistoryRepository,
  parseHistory,
  parseHistorySession,
  type HistoryData,
  type HistorySession,
} from '../packages/core/src/ai-history';
const sample = (): HistorySession => ({
  id: crypto.randomUUID(),
  owner: crypto.randomUUID(),
  revision: 1,
  title: '测试',
  createdAt: 1,
  updatedAt: 1,
  archived: false,
  entries: [
    {
      id: crypto.randomUUID(),
      at: 1,
      updatedAt: 1,
      executionAt: null,
      text: '查询',
      state: 'pending',
      title: '目标',
      lines: ['原值 → 新值'],
      operation: true,
      error: '',
      note: '',
    },
  ],
});
test('history serializes concurrent sessions, rejects secrets/executable data and never resurrects deletions', async () => {
  let raw: unknown;
  const repository = createHistoryRepository({
    read: async () => raw,
    write: async (d) => {
      raw = structuredClone(d);
    },
    key: async () => 'fake-secret-key',
  });
  const initial = await repository({ action: 'read' });
  const a = sample(),
    b = sample();
  await Promise.all(
    [a, b].map((session) =>
      repository({
        action: 'put',
        epoch: initial.epoch,
        session,
        create: true,
      }),
    ),
  );
  expect(parseHistory(raw).sessions).toHaveLength(2);
  expect(() =>
    parseHistorySession({ ...a, plan: { command: 'delete' } }),
  ).toThrow();
  const secret = sample();
  secret.entries[0]!.text = 'fake-secret-key';
  await expect(
    repository({
      action: 'put',
      epoch: initial.epoch,
      session: secret,
      create: true,
    }),
  ).rejects.toThrow('API Key');
  await repository({ action: 'delete', epoch: initial.epoch, id: a.id });
  await expect(
    repository({
      action: 'put',
      epoch: initial.epoch,
      session: { ...a, revision: 2 },
      create: true,
    }),
  ).rejects.toThrow('删除');
  await repository({ action: 'clear' });
  await expect(
    repository({
      action: 'put',
      epoch: initial.epoch,
      session: b,
      create: true,
    }),
  ).rejects.toThrow('清空');
});
test('history preserves corrupt data and enforces size limits without truncation', async () => {
  let raw: unknown = { version: 99 };
  const repo = createHistoryRepository({
    read: async () => raw,
    write: async (d) => {
      raw = d;
    },
    key: async () => '',
  });
  await expect(repo({ action: 'read' })).rejects.toThrow();
  expect(raw).toEqual({ version: 99 });
  const d = await repo({ action: 'clear' });
  const s = sample();
  s.entries[0]!.lines = ['长'.repeat(90_000)];
  await expect(
    repo({ action: 'put', epoch: d.epoch, session: s, create: true }),
  ).rejects.toThrow('256 KiB');
  expect(parseHistory(raw).sessions).toHaveLength(0);
});

test('history evicts the oldest session at 50 and keeps the current write under clock skew', async () => {
  const sessions = Array.from({ length: 50 }, (_, index) => {
    const s = { ...sample(), updatedAt: index + 1 };
    s.entries[0]!.state = index === 1 ? 'running' : 'unsaved';
    return s;
  });
  const deleted = [crypto.randomUUID()];
  let raw: HistoryData = {
    version: 1,
    epoch: crypto.randomUUID(),
    sessions,
    deleted,
  };
  const repo = createHistoryRepository({
    read: async () => raw,
    write: async (data) => {
      raw = structuredClone(data);
    },
    key: async () => '',
  });
  const current = { ...sample(), updatedAt: 0 };
  const result = await repo({
    action: 'put',
    epoch: raw.epoch,
    session: current,
    create: true,
  });
  expect(parseHistory(raw)).toEqual(result);
  expect(result.deleted).toEqual(deleted);
  expect(result.sessions.map((s) => s.id)).toEqual([
    ...sessions
      .slice(1)
      .reverse()
      .map((s) => s.id),
    current.id,
  ]);
  expect(result.sessions.at(-2)?.entries[0]?.state).toBe('running');
  expect(result.sessions[0]?.entries[0]?.state).toBe('unsaved');
  // The reader still rejects externally supplied over-limit history.
  expect(() =>
    parseHistory({ ...raw, sessions: [...raw.sessions, sessions[0]] }),
  ).toThrow('历史数据无法识别');
});

test('history fits the byte budget by evicting oldest sessions and leaves storage intact when the current session alone is too large', async () => {
  const sessions = Array.from({ length: 10 }, (_, index) => {
    const s = { ...sample(), updatedAt: index + 1 };
    s.entries[0]!.lines = ['长'.repeat(63_000)];
    return s;
  });
  let raw: HistoryData = {
    version: 1,
    epoch: crypto.randomUUID(),
    sessions,
    deleted: [crypto.randomUUID()],
  };
  const repo = createHistoryRepository({
    read: async () => raw,
    write: async (data) => {
      raw = structuredClone(data);
    },
    key: async () => '',
  });
  const makeLargeSession = (entries: number) => ({
    ...sample(),
    updatedAt: 0,
    entries: Array.from({ length: entries }, () => ({
      ...sample().entries[0]!,
      lines: ['大'.repeat(70_000)],
    })),
  });
  const current = makeLargeSession(2);
  const before = parseHistory(raw);
  const result = await repo({
    action: 'put',
    epoch: raw.epoch,
    session: current,
    create: true,
  });
  expect(parseHistory(raw)).toEqual(result);
  expect(Buffer.byteLength(JSON.stringify(raw))).toBeLessThanOrEqual(
    2 * 1024 * 1024,
  );
  expect(result.sessions.map((s) => s.id)).toEqual([
    ...sessions
      .slice(2)
      .reverse()
      .map((s) => s.id),
    current.id,
  ]);
  expect(result.sessions.at(-1)?.entries).toEqual(current.entries);
  expect(result.deleted).toEqual(before.deleted);
  const saved = raw;
  await expect(
    repo({
      action: 'put',
      epoch: raw.epoch,
      session: makeLargeSession(11),
      create: true,
    }),
  ).rejects.toThrow('当前会话超过 2 MiB');
  expect(raw).toBe(saved);
});

test('consent is prepared in the gesture without sending an API request', async () => {
  const { createAiService } = await import('../packages/core/src/ai');
  let consent = 0,
    fetches = 0;
  const old = globalThis.fetch;
  globalThis.fetch = async () => {
    fetches++;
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
                      query: {
                        action: 'query',
                        scope: 'sites',
                        target: 'GitHub',
                        category: '',
                        name: '',
                        url: '',
                        emptyOnly: false,
                      },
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
    const service = createAiService({
      read: async () => 'fake-test-key',
      save: async () => {},
      remove: async () => {},
      subscribe: () => () => {},
      authorize: () => {
        consent++;
        return Promise.resolve(true);
      },
    });
    service.prepareRequest?.();
    expect(consent).toBe(1);
    expect(fetches).toBe(0);
    await service.discuss('GitHub', new AbortController().signal, '{}');
    expect(consent).toBe(1);
    expect(fetches).toBe(1);
  } finally {
    globalThis.fetch = old;
  }
});

test('Pel providers route credentials, reasoning streams, model lists and local usage', async () => {
  const { AiPermissionError, createAiService } =
    await import('../packages/core/src/ai');
  const { createAiUsageRepository } =
    await import('../packages/core/src/ai-usage');
  const { AI_PROVIDERS } = await import('../packages/core/src/ai-providers');
  const { DEFAULT_PREFERENCES, parsePreferences } =
    await import('../packages/core/src/preferences');
  const { validatePreferences } =
    await import('../packages/core/src/backup-format');
  const keys = {
    deepseek: 'fixture-deepseek-token',
    'opencode-go': 'fixture-go-token',
  };
  const calls: { endpoint: string; init?: RequestInit | undefined }[] = [];
  const grants: string[] = [];
  let allowGo = false;
  let usage: unknown;
  let modelListFails = false;
  let chatErrorStatus = 0;
  const now = () => new Date(2026, 11, 5, 12);
  const repository = createAiUsageRepository(
    {
      read: async () => usage,
      write: async (data) => {
        usage = data;
      },
    },
    now,
  );
  const service = createAiService(
    {
      authorize: async (provider = 'deepseek') => {
        grants.push(provider);
        return provider === 'deepseek' || allowGo;
      },
      read: async (provider = 'deepseek') =>
        keys[provider as keyof typeof keys] ?? '',
      save: async () => {},
      remove: async () => {},
      subscribe: () => () => {},
    },
    { usage: repository },
  );
  const original = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const endpoint = String(url);
    calls.push({ endpoint, init });
    if (endpoint === AI_PROVIDERS['opencode-go'].modelsEndpoint) {
      return modelListFails
        ? new Response(null, { status: 503 })
        : Response.json({
            data: [
              {
                id: 'z',
                type: 'chat',
                api: { 'chat-completions': {} },
                cost: { text: { input: { price: 0.5 } } },
              },
              {
                id: 'claude-haiku-5-5',
                type: 'chat',
                api: { messages: {} },
                cost: { text: { input: { price: 1 } } },
              },
              {
                id: 'gpt-6-luna',
                type: 'chat',
                api: { responses: {} },
              },
              { id: 'go-decision', type: 'decision' },
              { id: 'go-embed', type: 'embedding' },
              {
                id: 'zero-cost',
                type: 'chat',
                cost: { text: { input: { price: 0 } } },
              },
              { id: 'gpt-5-free', type: 'chat' },
              { id: 'big-pickle', type: 'chat' },
              {},
              null,
              { id: ' a ' },
              { id: 'a' },
              { id: '' },
              { id: keys['opencode-go'] },
            ],
          });
    }
    if (endpoint === AI_PROVIDERS.deepseek.chatEndpoint)
      return Response.json({
        choices: [
          { finish_reason: 'stop', message: { content: 'DeepSeek 回复' } },
        ],
      });
    if (endpoint !== AI_PROVIDERS['opencode-go'].chatEndpoint)
      throw new Error('Unexpected endpoint');
    if (chatErrorStatus)
      return Response.json(
        {
          error: {
            message: `Workspace privacy must be enabled; key ${keys['opencode-go']}\nline2 ${'x'.repeat(180)}`,
          },
        },
        { status: chatErrorStatus },
      );
    const body = JSON.parse(String(init?.body));
    if (!body.stream)
      return Response.json({
        model: 'resolved-test-model',
        usage: { prompt_tokens: 2, completion_tokens: 3 },
        choices: [
          {
            finish_reason: 'stop',
            message: {
              content: 'OK',
            },
          },
        ],
      });
    return new Response(
      [
        {
          model: 'resolved-go-model',
          choices: [{ delta: { reasoning_content: 'OpenCode 思考' } }],
        },
        {
          choices: [
            { finish_reason: 'stop', delta: { content: 'OpenCode 回复' } },
          ],
        },
        { choices: [], usage: { prompt_tokens: 4, completion_tokens: 7 } },
      ]
        .map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`)
        .join('') + 'data: [DONE]\n\n',
      {
        headers: { 'content-type': 'text/event-stream' },
      },
    );
  };
  try {
    const denied = new AbortController().signal;
    service.prepareRequest?.('opencode-go', denied);
    expect(grants).toEqual(['opencode-go']);
    await expect(
      service.discuss(
        '查询',
        denied,
        '{}',
        undefined,
        undefined,
        'en',
        undefined,
        { provider: 'opencode-go' },
      ),
    ).rejects.toBeInstanceOf(AiPermissionError);
    expect(calls).toHaveLength(0);
    expect(grants).toEqual(['opencode-go']);

    await expect(
      service.discuss('查询', new AbortController().signal, '{}'),
    ).resolves.toMatchObject({ message: 'DeepSeek 回复' });
    expect(calls[0]).toMatchObject({
      endpoint: AI_PROVIDERS.deepseek.chatEndpoint,
      init: { headers: { Authorization: `Bearer ${keys.deepseek}` } },
    });
    expect(JSON.parse(String(calls[0]?.init?.body))).toMatchObject({
      model: 'deepseek-flash',
      thinking: { type: 'enabled' },
      stream_options: { include_usage: true },
    });

    allowGo = true;
    await expect(service.listModels('opencode-go')).resolves.toEqual([
      'a',
      'claude-haiku-5-5',
      'gpt-6-luna',
      'z',
    ]);
    expect(calls[1]).toMatchObject({
      endpoint: AI_PROVIDERS['opencode-go'].modelsEndpoint,
      init: { headers: { Authorization: `Bearer ${keys['opencode-go']}` } },
    });
    expect(calls[1]?.init?.body).toBeUndefined();
    modelListFails = true;
    await expect(
      service.listModels('opencode-go', undefined, 'en'),
    ).rejects.toThrow('enter a model ID');
    const signal = new AbortController().signal;
    const progress: { text: string; thinking: boolean }[] = [];
    service.prepareRequest?.('opencode-go', signal);
    await expect(
      service.discuss(
        '整理建议',
        signal,
        '{}',
        undefined,
        undefined,
        'zh-CN',
        undefined,
        {
          provider: 'opencode-go',
          model: 'glm-5.4',
          sessionId: 'ses_customsession1234567890',
          onProgress: (text, thinking) => progress.push({ text, thinking }),
        },
      ),
    ).resolves.toMatchObject({
      message: 'OpenCode 回复',
      metrics: { totalTokens: 11 },
    });
    expect(progress).toContainEqual({ text: 'OpenCode 思考', thinking: true });
    const request = calls.at(-1)!;
    expect(request).toMatchObject({
      endpoint: AI_PROVIDERS['opencode-go'].chatEndpoint,
      init: {
        headers: {
          Authorization: `Bearer ${keys['opencode-go']}`,
          'x-opencode-session': 'ses_customsession1234567890',
        },
      },
    });
    const body = JSON.parse(String(request.init?.body));
    expect(body).toMatchObject({
      model: 'glm-5.4',
      stream: true,
      stream_options: { include_usage: true },
    });
    expect(body).not.toHaveProperty('thinking');
    await expect(
      service.testConnection(new AbortController().signal, 'zh-CN', {
        provider: 'opencode-go',
        model: 'glm-5.4',
      }),
    ).resolves.toMatchObject({
      responseModel: 'resolved-test-model',
      inputTokens: 2,
      outputTokens: 3,
    });
    expect(
      (calls.at(-1)?.init?.headers as Record<string, string>)[
        'x-opencode-session'
      ],
    ).toMatch(/^ses_[A-Za-z0-9]{32}$/);
    expect(JSON.parse(String(calls.at(-1)?.init?.body))).not.toHaveProperty(
      'stream_options',
    );
    chatErrorStatus = 403;
    let caughtError: unknown;
    try {
      await service.testConnection(new AbortController().signal, 'zh-CN', {
        provider: 'opencode-go',
        model: 'glm-5.4',
      });
    } catch (error) {
      caughtError = error;
    }
    expect(caughtError).toBeInstanceOf(Error);
    const errorMessage = (caughtError as Error).message;
    expect(errorMessage).toContain('访问被拒绝');
    expect(errorMessage).toContain(
      'Workspace privacy must be enabled; key [敏感内容已隐藏] line2',
    );
    expect(errorMessage).not.toContain(keys['opencode-go']);
    expect(errorMessage).not.toContain('\n');
    expect(errorMessage).toContain('…');
    chatErrorStatus = 0;
    await expect(repository.read()).resolves.toMatchObject({
      '2026-12-05': {
        requests: 2,
        models: {
          'deepseek-flash': { requests: 1 },
          'resolved-go-model': { requests: 1, totalTokens: 11 },
        },
      },
    });

    const selection = {
      aiProvider: 'opencode-go',
      aiModels: { deepseek: 'deepseek-chat', 'opencode-go': 'glm-5.2' },
    };
    expect(parsePreferences(JSON.stringify(selection))).toMatchObject(
      selection,
    );
    const portable = {
      ...DEFAULT_PREFERENCES,
      schemaVersion: 2,
      navigation: {
        categoryOrder: [],
        siteOrder: {},
        favoritesPercent: null,
        catalog: { categories: [], sites: [] },
      },
    };
    expect(() =>
      validatePreferences({ ...portable, ...selection }, new Set(), new Set()),
    ).not.toThrow();
    expect(() =>
      validatePreferences(portable, new Set(), new Set()),
    ).not.toThrow();
    expect(() =>
      validatePreferences(
        { ...portable, aiModels: { deepseek: 'bad model ID' } },
        new Set(),
        new Set(),
      ),
    ).toThrow();
  } finally {
    globalThis.fetch = original;
  }
});

test('continued history claims a fresh revision without recovering execution authority', async () => {
  let raw: unknown;
  const repo = createHistoryRepository({
    read: async () => raw,
    write: async (d) => {
      raw = structuredClone(d);
    },
    key: async () => '',
  });
  const initial = await repo({ action: 'read' });
  const original = { ...sample(), archived: true };
  await repo({
    action: 'put',
    epoch: initial.epoch,
    session: original,
    create: true,
  });
  const resumed = await repo({
    action: 'resume',
    epoch: initial.epoch,
    id: original.id,
    revision: original.revision,
    owner: crypto.randomUUID(),
  });
  const continued = resumed.sessions[0]!;
  expect(continued.entries).toEqual(original.entries);
  expect(continued.owner).not.toBe(original.owner);
  expect(continued.archived).toBe(false);
  expect(continued.revision).toBe(2);
  await expect(
    repo({
      action: 'put',
      epoch: initial.epoch,
      session: { ...original, revision: 3 },
      create: false,
    }),
  ).rejects.toThrow('其他标签');
  await expect(
    repo({
      action: 'resume',
      epoch: initial.epoch,
      id: original.id,
      revision: 1,
      owner: crypto.randomUUID(),
    }),
  ).rejects.toThrow('更新');
  await repo({ action: 'delete', epoch: initial.epoch, id: original.id });
  await expect(
    repo({
      action: 'resume',
      epoch: initial.epoch,
      id: original.id,
      revision: 2,
      owner: crypto.randomUUID(),
    }),
  ).rejects.toThrow('删除');
});

test('history accepts 60-step plans over 128 KiB (up to 500) and rejects over 500 lines', async () => {
  let raw: unknown;
  const repo = createHistoryRepository({
    read: async () => raw,
    write: async (d) => {
      raw = structuredClone(d);
    },
    key: async () => '',
  });
  const initial = await repo({ action: 'read' });
  const lines480 = Array.from(
    { length: 480 },
    (_, i) =>
      `步骤 ${Math.floor(i / 8) + 1}：详情行 ${i + 1} ${'长'.repeat(100)}`,
  );
  const base = sample();
  const s: HistorySession = {
    ...base,
    entries: [
      {
        ...base.entries[0]!,
        state: 'saved',
        text: '测'.repeat(8000),
        title: '多步骤计划 · 60 项',
        lines: lines480,
        note: '已完成 60/60 项',
      },
    ],
  };
  const saved = await repo({
    action: 'put',
    epoch: initial.epoch,
    session: s,
    create: true,
  });
  expect(saved.sessions[0]!.entries[0]!.lines).toHaveLength(480);

  const over500 = {
    ...s,
    entries: [
      {
        ...s.entries[0]!,
        lines: Array.from({ length: 501 }, (_, i) => `行 ${i + 1}`),
      },
    ],
  };
  expect(() => parseHistorySession(over500)).toThrow('历史数据无法识别');
});

test('Pel upgrade round-trips v1 display snapshots and retains older records', async () => {
  let raw: unknown;
  const repository = createHistoryRepository({
    read: async () => raw,
    write: async (data) => {
      raw = structuredClone(data);
    },
    key: async () => 'fake-secret-key',
  });
  const { epoch } = await repository({ action: 'read' });
  const session = sample();
  const legacy = structuredClone(session.entries[0]!);
  session.entries.push({
    ...legacy,
    id: crypto.randomUUID(),
    message: '- **整理归档** fake-secret-key',
    reasoning: '先比较原名。fake-secret-key',
    steps: [
      {
        action: 'edit_bookmark',
        title: '示例',
        category: '归档',
        url: 'https://example.com/',
        renameFrom: '旧名',
        renameTo: '新名 fake-secret-key',
        dependsOn: ['s1'],
        status: 'completed',
      },
    ],
  });
  await repository({ action: 'put', epoch, session, create: true });
  const stored = await repository({ action: 'read' });
  expect(stored.version).toBe(1);
  expect(stored.sessions[0]?.entries[0]).toEqual(legacy);
  expect(stored.sessions[0]?.entries[1]).toMatchObject({
    message: '- **整理归档** [敏感内容已隐藏]',
    reasoning: '先比较原名。[敏感内容已隐藏]',
    steps: [
      { ...session.entries[1]!.steps![0], renameTo: '新名 [敏感内容已隐藏]' },
    ],
  });
  expect(JSON.stringify(raw)).not.toContain('fake-secret-key');
  const invalidStep = { title: '示例', plan: { command: 'delete' } };
  expect(() =>
    parseHistorySession({
      ...session,
      entries: [{ ...legacy, steps: [invalidStep] }],
    }),
  ).toThrow();
  expect(() =>
    parseHistorySession({
      ...session,
      entries: [{ ...legacy, reasoning: 'a'.repeat(8001) }],
    }),
  ).toThrow();
});

test('history v1 round-trips overview, quick replies and usage alongside old entries', async () => {
  let raw: unknown;
  const repo = createHistoryRepository({
    read: async () => raw,
    write: async (data) => {
      raw = structuredClone(data);
    },
    key: async () => 'fake-secret-key',
  });
  const { epoch } = await repo({ action: 'read' });
  const session = sample();
  const old = structuredClone(session.entries[0]!);
  const overview = {
    metrics: [
      { label: '书签', value: '4' },
      { label: '长标题', value: '1' },
      { label: '重复', value: '0' },
      { label: '其他书签', value: '0' },
    ],
    groups: [
      {
        title: '工作',
        items: [
          {
            name: '网站 fake-secret-key',
            url: 'https://example.com/',
            badge: '长标题',
          },
        ],
      },
    ],
  };
  const metrics = {
    durationMs: 3200,
    promptTokens: 1000,
    completionTokens: 240,
    totalTokens: 1240,
    reasoningTokens: 40,
    cachedTokens: 500,
  };
  session.entries.push(
    {
      ...old,
      id: crypto.randomUUID(),
      overview,
      metrics,
      options: [
        {
          title: '按用途整理',
          summary: '整理 fake-secret-key',
          prompt: '比较用途 fake-secret-key',
          recommended: true,
        },
      ],
      suggestions: [{ label: '与方案重复', prompt: '忽略这条建议' }],
    },
    {
      ...old,
      id: crypto.randomUUID(),
      suggestions: [
        { label: '查看 fake-secret-key', prompt: '列出 fake-secret-key' },
      ],
    },
  );
  await repo({ action: 'put', epoch, session, create: true });
  const stored = parseHistory(raw);
  expect(stored.version).toBe(1);
  expect(stored.sessions[0]?.entries[0]).toEqual(old);
  expect(stored.sessions[0]?.entries[1]).toMatchObject({
    metrics,
    options: [
      {
        title: '按用途整理',
        summary: '整理 [敏感内容已隐藏]',
        prompt: '比较用途 [敏感内容已隐藏]',
        recommended: true,
      },
    ],
    overview: {
      ...overview,
      metrics: overview.metrics.slice(0, 3),
      groups: [
        {
          title: '工作',
          items: [
            {
              name: '网站 [敏感内容已隐藏]',
              url: 'https://example.com/',
              badge: '长标题',
            },
          ],
        },
      ],
    },
  });
  expect(stored.sessions[0]?.entries[1]).not.toHaveProperty('suggestions');
  expect(stored.sessions[0]?.entries[2]?.suggestions).toEqual([
    { label: '查看 [敏感内容已隐藏]', prompt: '列出 [敏感内容已隐藏]' },
  ]);
  expect(JSON.stringify(raw)).not.toContain('fake-secret-key');
});

test('Pel usage fills local periods, trims to 180 days and recovers damaged storage', async () => {
  const { createAiUsageRepository, summarizeAiUsage } =
    await import('../packages/core/src/ai-usage');
  const today = new Date(2026, 7, 31, 12);
  const bucket = {
    requests: 1,
    durationMs: 100,
    promptTokens: 5,
    completionTokens: 6,
    reasoningTokens: 3,
    totalTokens: 11,
  };
  let raw: unknown = {
    '2026-03-04': bucket,
    '2026-03-05': bucket,
    '2026-08-31': bucket,
  };
  const repo = createAiUsageRepository(
    {
      read: async () => raw,
      write: async (data) => {
        raw = structuredClone(data);
      },
    },
    () => today,
  );
  await Promise.all([
    repo.record({
      durationMs: 700,
      promptTokens: 13,
      completionTokens: 2,
      reasoningTokens: 1,
      totalTokens: 15,
    }),
    repo.record({ durationMs: 200 }),
  ]);
  const data = await repo.read();
  expect(Object.keys(raw as object)).toEqual(['2026-03-05', '2026-08-31']);
  const week = summarizeAiUsage(data, '7d', today);
  expect(week.buckets).toHaveLength(7);
  expect(week.buckets[0]).toMatchObject({ start: '2026-08-25', requests: 0 });
  expect(week.totals).toEqual({
    requests: 3,
    durationMs: 1000,
    totalTokens: 26,
    promptTokens: 18,
    completionTokens: 8,
    reasoningTokens: 4,
  });
  const month = summarizeAiUsage(data, '30d', today);
  expect(month.buckets).toHaveLength(30);
  expect(month.buckets[0]?.start).toBe('2026-08-02');
  const half = summarizeAiUsage(data, '180d', today);
  expect(half.buckets).toHaveLength(27);
  expect(half.buckets[0]).toMatchObject({
    start: '2026-03-05',
    end: '2026-03-08',
    requests: 1,
  });
  expect(half.totals.requests).toBe(4);

  raw = { '2026-08-31': { requests: 'broken' } };
  await expect(repo.read()).resolves.toEqual({});
  await repo.record({ durationMs: 53 });
  expect(await repo.read()).toMatchObject({
    '2026-08-31': { requests: 1, totalTokens: 0, durationMs: 53 },
  });
  await repo.clear();
  await expect(repo.read()).resolves.toEqual({});
});

test('Pel normalizes tool replies with content fallback and incidental intent fields', async () => {
  const { createAiService, parseAiIntent } =
    await import('../packages/core/src/ai');
  const { parseDiscussion } =
    await import('../packages/core/src/ai-discussion');
  const rawIntent = {
    action: 'create_bookmark',
    scope: 'sites',
    target: 'ignored',
    sourceFolder: 'also ignored',
    category: '工作',
    name: 'Oripel',
    url: 'https://example.com/',
    irrelevant: { display: true },
  };
  const normalized = {
    action: 'create_bookmark',
    scope: 'bookmarks',
    target: '',
    sourceFolder: '',
    category: '工作',
    name: 'Oripel',
    url: 'https://example.com/',
    emptyOnly: false,
  };
  expect(parseAiIntent(rawIntent)).toEqual(normalized);
  expect(
    parseAiIntent({ action: 'create_site', target: 'unused' }),
  ).toMatchObject({ scope: 'sites', target: '' });
  expect(() => parseAiIntent({ action: 'query', scope: 'unknown' })).toThrow();
  expect(() => parseAiIntent({ ...rawIntent, name: 12 })).toThrow();

  const raw = {
    draft: {
      status: 'complete',
      extra: 'ignored',
      steps: [{ key: 's1', intent: rawIntent }],
    },
    options: [
      { title: '按用途', summary: '先整理工作区', prompt: '按用途整理' },
    ],
    suggestions: [{ label: '多余建议', prompt: '多余跟进' }],
    annotation: { display: true },
  };
  const key = 'fake-pel-secret-key';
  const service = createAiService({
    read: async () => key,
    save: async () => {},
    remove: async () => {},
    subscribe: () => () => {},
  });
  const ask = (language: 'zh-CN' | 'en' = 'zh-CN') =>
    service.discuss(
      '预览新增书签',
      new AbortController().signal,
      '{}',
      undefined,
      undefined,
      language,
    );
  const call = (args: string) => ({
    function: { name: 'discuss_navigation', arguments: args },
  });
  const reply = (calls: ReturnType<typeof call>[], content: string) =>
    new Response(
      JSON.stringify({
        choices: [
          { finish_reason: 'stop', message: { content, tool_calls: calls } },
        ],
      }),
    );
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () =>
      reply([call(JSON.stringify(raw))], '  新增一个书签到工作区。  ');
    const answer = await ask();
    expect(answer).toMatchObject({
      message: '新增一个书签到工作区。',
      draft: {
        status: 'complete',
        missing: [],
        unhandled: [],
        steps: [{ key: 's1', dependsOn: [], intent: normalized }],
      },
      options: raw.options,
    });
    expect(answer).not.toHaveProperty('suggestions');
    expect(answer).not.toHaveProperty('annotation');
    expect(answer.draft).not.toHaveProperty('extra');
    expect(parseDiscussion({ ...raw, message: '  ' }).message).toBe('');

    const message = '按用途\n分组\r后续\t说明 "引号" \\ 路径 ,} ,]';
    const almostJson = JSON.stringify({ ...raw, message })
      .replace('\\n', '\n')
      .replace('\\r', '\r')
      .replace('\\t', '\t')
      .replace(']},"options"', ',]},"options"');
    const fence = '```';
    globalThis.fetch = async () =>
      reply(
        [
          call(
            '  ' +
              fence +
              'json\n' +
              almostJson.slice(0, -1) +
              ',\n}\n' +
              fence +
              '  ',
          ),
        ],
        '',
      );
    await expect(ask()).resolves.toMatchObject({
      message,
      draft: answer.draft,
    });

    globalThis.fetch = async () =>
      reply([call('{"draft":')], '  先按用途分组。  ');
    await expect(ask()).resolves.toMatchObject({
      message: '先按用途分组。',
      draft: null,
      query: null,
    });
    globalThis.fetch = async () =>
      reply([call(JSON.stringify({ ...raw, annotation: key }))], '');
    await expect(ask()).rejects.toThrow('结构校验');
    globalThis.fetch = async () => reply([call(JSON.stringify(raw))], key);
    await expect(ask()).rejects.toThrow('结构校验');
    globalThis.fetch = async () =>
      reply([call('{"draft":"' + key)], '先按用途分组。');
    await expect(ask()).rejects.toThrow('结构校验');
    globalThis.fetch = async () => reply([call('{"draft":')], '');
    await expect(ask()).rejects.toThrow('Pel 没能读懂模型的回复，请再发一次。');
    await expect(ask('en')).rejects.toThrow(
      "Pel couldn't read the model's reply. Send your message again.",
    );
    globalThis.fetch = async () =>
      reply([call(JSON.stringify(raw)), call('{}')], '');
    await expect(ask()).rejects.toThrow('结构校验');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Pel joins SSE tool fragments with and without an explicit index', async () => {
  const { readAiCompletion } =
    await import('../packages/core/src/ai-completion');
  const first = {
    index: 0,
    function: { name: 'discuss_navigation', arguments: '{"message":' },
  };
  const next = { function: { arguments: '"按用途分组"}' } };
  const body =
    [first, next]
      .map((fragment) =>
        JSON.stringify({ choices: [{ delta: { tool_calls: [fragment] } }] }),
      )
      .map((chunk) => 'data: ' + chunk + '\n\n')
      .join('') + 'data: [DONE]\n\n';
  const response = new Response(body, {
    headers: { 'Content-Type': 'text/event-stream' },
  });
  await expect(readAiCompletion(response, 1000)).resolves.toMatchObject({
    choices: [
      {
        message: {
          tool_calls: [
            {
              function: {
                name: 'discuss_navigation',
                arguments: '{"message":"按用途分组"}',
              },
            },
          ],
        },
      },
    ],
  });
});

test('Pel providers validate custom origins and normalize compatible model lists', async () => {
  const { createAiService } = await import('../packages/core/src/ai');
  const { AI_PROVIDERS, aiHostPermission, normalizeAiBaseUrl } =
    await import('../packages/core/src/ai-providers');
  const { DEFAULT_PREFERENCES, parsePreferences } =
    await import('../packages/core/src/preferences');
  const { validatePreferences } =
    await import('../packages/core/src/backup-format');
  for (const value of [
    'javascript:alert(1)',
    'file:///tmp/api',
    'http://example.com/v1',
    'https://*/v1',
    'https://*.example.com/v1',
    'https://user:credential@example.com/v1',
    'https://example.com/v1?key=credential',
  ]) {
    expect(normalizeAiBaseUrl(value)).toBeUndefined();
    expect(aiHostPermission('custom', value)).toBeUndefined();
  }
  const baseUrl = 'https://compatible.example:8443/v1/chat/completions///';
  expect(normalizeAiBaseUrl(baseUrl)).toBe(
    'https://compatible.example:8443/v1',
  );
  expect(normalizeAiBaseUrl('http://[::1]:11434/v1/models')).toBe(
    'http://[::1]:11434/v1',
  );
  expect(aiHostPermission('custom', baseUrl, true)).toBe(
    'https://compatible.example/*',
  );
  expect(aiHostPermission('ollama')).toBe('http://localhost:11434/*');
  expect(aiHostPermission('deepseek')).toBeUndefined();
  const preferences = parsePreferences(
    JSON.stringify({
      ...DEFAULT_PREFERENCES,
      aiProvider: 'custom',
      aiModels: { custom: 'test-chat' },
      aiBaseUrls: { custom: baseUrl },
    }),
  );
  expect(preferences.aiBaseUrls).toEqual({
    custom: normalizeAiBaseUrl(baseUrl),
  });
  const portable = {
    ...preferences,
    schemaVersion: 2,
    navigation: {
      categoryOrder: [],
      siteOrder: {},
      favoritesPercent: null,
      catalog: { categories: [], sites: [] },
    },
  };
  expect(() =>
    validatePreferences(portable, new Set(), new Set()),
  ).not.toThrow();
  expect(() =>
    validatePreferences(
      {
        ...portable,
        aiBaseUrls: { custom: 'https://*' },
      },
      new Set(),
      new Set(),
    ),
  ).toThrow('Pel 接口地址无效');

  const permissions: (string | undefined)[] = [];
  const requests: { url: string; headers: Headers }[] = [];
  let customKey: unknown = '';
  const { formatStoredAiKey } =
    await import('../packages/core/src/ai-providers');
  const service = createAiService({
    authorize: async (provider = 'deepseek', base) => {
      permissions.push(aiHostPermission(provider, base));
      return true;
    },
    read: async (provider = 'deepseek') =>
      provider === 'custom'
        ? (customKey as string | { key: string; baseUrl?: string })
        : provider === 'ollama'
          ? ''
          : 'mock-provider-key',
    save: async (key, provider = 'deepseek', base) => {
      customKey = formatStoredAiKey(provider, key, base);
    },
    remove: async () => {},
    subscribe: () => () => {},
  });

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    requests.push({ url, headers: new Headers(init?.headers) });
    if (url === AI_PROVIDERS.openai.modelsEndpoint) {
      return Response.json({
        data: [
          { id: 'gpt-4o' },
          { id: 'text-embedding-3-small' },
          { id: 'gpt-image-1' },
          { id: 'whisper-1' },
          { id: 'gpt-4o-realtime' },
        ],
      });
    }
    if (url === AI_PROVIDERS.gemini.modelsEndpoint) {
      return Response.json({
        data: [
          { id: 'models/gemini-2.5-flash' },
          { id: 'gemini-2.5-flash' },
          { id: 'models/text-embedding-004' },
          { id: 'models/veo-2.0' },
          { id: 'models/imagen-4.0' },
          { id: 'models/aqa' },
        ],
      });
    }
    if (url.endsWith('/models'))
      return Response.json({ data: [{ id: 'test-chat' }] });
    return Response.json({
      model: 'test-chat',
      choices: [
        {
          finish_reason: 'stop',
          message: { content: 'Hello from the fixture.' },
        },
      ],
    });
  };
  try {
    await expect(service.listModels('openai')).resolves.toEqual(['gpt-4o']);
    await expect(service.listModels('gemini')).resolves.toEqual([
      'gemini-2.5-flash',
    ]);
    const signal = new AbortController().signal;
    await service.testConnection(signal, 'en', { provider: 'openrouter' });
    expect(requests.at(-1)?.url).toBe(AI_PROVIDERS.openrouter.chatEndpoint);
    expect(requests.at(-1)?.headers.get('http-referer')).toBe(
      'https://github.com/FAYOO777/oripel',
    );
    expect(requests.at(-1)?.headers.get('x-title')).toBe('Oripel');
    await expect(service.listModels('ollama')).resolves.toEqual(['test-chat']);
    await expect(
      service.testConnection(signal, 'en', { provider: 'ollama' }),
    ).resolves.toMatchObject({ responseModel: 'test-chat' });
    await expect(
      service.discuss(
        'Hello',
        signal,
        '[]',
        undefined,
        undefined,
        'en',
        undefined,
        { provider: 'ollama' },
      ),
    ).resolves.toMatchObject({ message: 'Hello from the fixture.' });
    expect(requests.at(-1)?.url).toBe(AI_PROVIDERS.ollama.chatEndpoint);
    expect(requests.at(-1)?.headers.has('authorization')).toBe(false);
    await expect(
      service.listModels('custom', signal, 'en', 'https://*'),
    ).rejects.toThrow('HTTPS base URL');
    await expect(
      service.testConnection(signal, 'en', { provider: 'custom', baseUrl }),
    ).rejects.toThrow('model ID');
    await expect(
      service.listModels('custom', signal, 'en', baseUrl),
    ).resolves.toEqual(['test-chat']);
    expect(requests.at(-1)?.url).toBe(
      'https://compatible.example:8443/v1/models',
    );
    expect(requests.at(-1)?.headers.has('authorization')).toBe(false);
    await service.saveKey('custom-mock-key', 'custom', baseUrl);
    service.prepareRequest?.('custom', signal, baseUrl);
    expect(permissions.at(-1)).toBe('https://compatible.example:8443/*');
    const preparedCount = permissions.length;
    await service.discuss(
      'Hello',
      signal,
      '[]',
      undefined,
      undefined,
      'en',
      undefined,
      {
        provider: 'custom',
        baseUrl,
        model: 'test-chat',
      },
    );
    expect(permissions).toHaveLength(preparedCount);
    expect(requests.at(-1)?.url).toBe(
      'https://compatible.example:8443/v1/chat/completions',
    );
    expect(requests.at(-1)?.headers.get('authorization')).toBe(
      'Bearer custom-mock-key',
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Pel SSE accepts clean EOF without DONE and rejects interrupted payloads', async () => {
  const frame = (delta: object, finish_reason?: string) =>
    `data: ${JSON.stringify({ choices: [{ delta, finish_reason }] })}`;
  const read = (...frames: string[]) =>
    readAiCompletion(
      new Response(frames.join('\n\n'), {
        headers: { 'content-type': 'text/event-stream' },
      }),
      1000,
    );

  await expect(
    read(frame({ content: 'All set.' }), frame({}, 'stop')),
  ).resolves.toMatchObject({
    choices: [{ finish_reason: 'stop', message: { content: 'All set.' } }],
  });
  await expect(read(frame({ content: 'All set.' }))).resolves.toMatchObject({
    choices: [{ finish_reason: 'stop' }],
  });
  const tool = (args: string) =>
    frame({
      tool_calls: [
        {
          function: { name: 'discuss_navigation', arguments: args },
        },
      ],
    });
  await expect(read(tool('{"message":"All set."}'))).resolves.toMatchObject({
    choices: [
      {
        finish_reason: 'tool_calls',
        message: {
          tool_calls: [{ function: { arguments: '{"message":"All set."}' } }],
        },
      },
    ],
  });
  for (const frames of [
    [frame({ reasoning_content: 'Thinking' })],
    [tool('{"message":')],
    [frame({ content: 'Still going…' }), 'data: {"choices":'],
    [],
  ]) {
    await expect(read(...frames)).rejects.toBeInstanceOf(AiCompletionReadError);
  }
});

test('Pel habits exclude short private and loopback IPv4 addresses', () => {
  for (const address of [
    '10.0.0.1',
    '127.0.0.1',
    '192.168.1.2',
    '172.16.1.2',
    '172.31.255.9',
  ]) {
    expect(parseLearnedHabit(`默认归类 ${address}`)).toBeUndefined();
  }
  expect(parseLearnedHabit('默认用简短的中文标题')).toBe(
    '默认用简短的中文标题',
  );
});

test('Pel icon prompts explain manual custom images and favicons in both languages', async () => {
  const { createAiService } = await import('../packages/core/src/ai');
  const service = createAiService({
    read: async () => 'fixture-only-prompt-key',
    save: async () => {},
    remove: async () => {},
    subscribe: () => () => {},
  });
  const prompts: string[] = [];
  const previous = globalThis.fetch;
  globalThis.fetch = async (_input, init) => {
    prompts.push(JSON.parse(String(init?.body)).messages[0].content);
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
                  arguments: JSON.stringify({
                    message: 'Open the icon picker.',
                  }),
                },
              },
            ],
          },
        },
      ],
    });
  };
  try {
    for (const language of ['zh-CN', 'en'] as const)
      await service.discuss(
        'Use my favicon',
        new AbortController().signal,
        '{}',
        undefined,
        undefined,
        language,
      );
    expect(prompts[0]).toContain('Oripel 支持使用自定义图片和原站图标');
    expect(prompts[0]).toContain(
      '设置 → 网站与分类 → 编辑网站 → 更换图标 → 图片与原站',
    );
    expect(prompts[0]).toContain(
      'Pel 工具暂不能把聊天附图或外部 favicon 链接直接写成网站图标',
    );
    expect(prompts[1]).toContain(
      'Oripel supports custom images and site favicons',
    );
    expect(prompts[1]).toContain(
      'Settings → Sites & categories → Edit site → Change icon → Image & Site',
    );
    expect(prompts[1]).toContain(
      'Pel tools cannot directly set a website icon from a chat attachment or an external favicon URL',
    );
  } finally {
    globalThis.fetch = previous;
  }
});

test('custom and ollama bind API keys to normalized baseUrl and block mismatched or legacy unbound keys', async () => {
  const { createAiService } = await import('../packages/core/src/ai');
  const {
    OLLAMA_DEFAULT_BASE_URL,
    extractStoredAiKeySecret,
    formatStoredAiKey,
    parseStoredAiKey,
  } = await import('../packages/core/src/ai-providers');

  expect(parseStoredAiKey('legacy-raw-key')).toEqual({
    key: 'legacy-raw-key',
  });
  expect(
    extractStoredAiKeySecret({
      key: 'obj-secret-key',
      baseUrl: 'https://api.example/v1/',
    }),
  ).toBe('obj-secret-key');
  expect(extractStoredAiKeySecret('legacy-raw-key')).toBe('legacy-raw-key');
  expect(extractStoredAiKeySecret(null)).toBe('');

  const stored = new Map<string, unknown>();
  const service = createAiService({
    read: async (provider = 'deepseek') =>
      (parseStoredAiKey(stored.get(provider)) ?? '') as
        string | { key: string; baseUrl?: string },
    save: async (key, provider = 'deepseek', baseUrl) => {
      stored.set(provider, formatStoredAiKey(provider, key, baseUrl));
    },
    remove: async (provider = 'deepseek') => {
      stored.delete(provider);
    },
    subscribe: () => () => {},
  });

  const sent: Array<{ url: string; auth: string | null }> = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    const auth = new Headers(init?.headers).get('authorization');
    sent.push({ url, auth });
    if (url.endsWith('/models')) {
      return Response.json({ data: [{ id: 'm1' }] });
    }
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
                  arguments: JSON.stringify({ message: 'ok' }),
                },
              },
            ],
          },
        },
      ],
    });
  };
  try {
    const signal = new AbortController().signal;
    await service.saveKey(
      'sk-custom-bound',
      'custom',
      'https://one.example/v1/',
    );
    expect(stored.get('custom')).toEqual({
      key: 'sk-custom-bound',
      baseUrl: 'https://one.example/v1',
    });

    await service.testConnection(signal, 'zh-CN', {
      provider: 'custom',
      baseUrl: 'https://one.example/v1',
      model: 'm1',
    });
    expect(sent.at(-1)).toEqual({
      url: 'https://one.example/v1/chat/completions',
      auth: 'Bearer sk-custom-bound',
    });

    const countBeforeMismatch = sent.length;
    await expect(
      service.testConnection(signal, 'zh-CN', {
        provider: 'custom',
        baseUrl: 'https://two.example/v1',
        model: 'm1',
      }),
    ).rejects.toThrow('不会自动发送到当前地址');
    await expect(
      service.listModels('custom', signal, 'en', 'https://two.example/v1'),
    ).rejects.toThrow('will not be sent to the current address');
    expect(sent).toHaveLength(countBeforeMismatch);

    // Switching back to original baseUrl still works
    await expect(
      service.listModels('custom', signal, 'en', 'https://one.example/v1'),
    ).resolves.toEqual(['m1']);
    expect(sent.at(-1)).toEqual({
      url: 'https://one.example/v1/models',
      auth: 'Bearer sk-custom-bound',
    });

    // Legacy unbound string key is blocked until rebound
    stored.set('custom', 'sk-legacy-unbound');
    const countBeforeLegacy = sent.length;
    await expect(
      service.testConnection(signal, 'en', {
        provider: 'custom',
        baseUrl: 'https://two.example/v1',
        model: 'm1',
      }),
    ).rejects.toThrow('will not be sent to the current address');
    expect(sent).toHaveLength(countBeforeLegacy);
    await service.rebindKey?.('custom', 'https://two.example/v1');
    await service.testConnection(signal, 'en', {
      provider: 'custom',
      baseUrl: 'https://two.example/v1',
      model: 'm1',
    });
    expect(sent.at(-1)).toEqual({
      url: 'https://two.example/v1/chat/completions',
      auth: 'Bearer sk-legacy-unbound',
    });

    // Ollama binds to OLLAMA_DEFAULT_BASE_URL when baseUrl is omitted
    await service.saveKey('sk-ollama-local', 'ollama');
    expect(stored.get('ollama')).toEqual({
      key: 'sk-ollama-local',
      baseUrl: OLLAMA_DEFAULT_BASE_URL,
    });
    await expect(
      service.listModels('ollama', signal, 'en', 'http://127.0.0.1:11434/v1'),
    ).rejects.toThrow('will not be sent to the current address');

    // Concurrency: rebindKey queued behind deleteKey must not resurrect the deleted key
    await service.saveKey('sk-race-old', 'custom', 'https://one.example/v1');
    let releaseRead!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseRead = resolve;
    });
    let gated = false;
    const racedStore = createAiService({
      read: async (provider = 'deepseek') => {
        if (!gated && provider === 'custom') {
          gated = true;
          await gate;
        }
        return (parseStoredAiKey(stored.get(provider)) ?? '') as
          string | { key: string; baseUrl?: string };
      },
      save: async (key, provider = 'deepseek', baseUrl) => {
        stored.set(provider, formatStoredAiKey(provider, key, baseUrl));
      },
      remove: async (provider = 'deepseek') => {
        await new Promise((r) => setTimeout(r, 20));
        stored.delete(provider);
      },
      subscribe: () => () => {},
    });
    const delPromise = racedStore.deleteKey('custom');
    const rebindPromise = racedStore.rebindKey?.(
      'custom',
      'https://two.example/v1',
      'https://one.example/v1',
    );
    releaseRead();
    await delPromise;
    await expect(rebindPromise).rejects.toThrow('没有可绑定的已保存 API Key');
    expect(stored.has('custom')).toBe(false);

    // CAS mismatch: expectedBoundBaseUrl differs from stored baseUrl -> conflict error, no overwrite
    await racedStore.saveKey('sk-newer', 'custom', 'https://three.example/v1');
    await expect(
      racedStore.rebindKey?.(
        'custom',
        'https://two.example/v1',
        'https://one.example/v1',
      ),
    ).rejects.toThrow('已在其他标签页更改');
    expect(stored.get('custom')).toEqual({
      key: 'sk-newer',
      baseUrl: 'https://three.example/v1',
    });

    // English localization for AiKeyError via localizedError
    const { AiKeyError } = await import('../packages/core/src/ai');
    const { localizedError } =
      await import('../packages/ui/src/lib/localized-error');
    for (const key of [
      'ai.error.invalidBaseUrl',
      'ai.error.noKeyToRebind',
      'ai.error.rebindKeyFailed',
      'ai.error.rebindKeyConflict',
      'ai.error.invalidKeyFormat',
      'ai.error.saveKeyFailed',
      'ai.error.deleteKeyFailed',
    ] as const) {
      const enText = localizedError(new AiKeyError(key), 'en', 'Fallback');
      expect(enText).not.toBe('Fallback');
      expect(enText).not.toMatch(/[\u4e00-\u9fff]/u);
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});
