import { test, expect } from '@playwright/test';
import {
  createHistoryRepository,
  parseHistory,
  parseHistorySession,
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
  s.entries[0]!.lines = ['长'.repeat(50000)];
  await expect(
    repo({ action: 'put', epoch: d.epoch, session: s, create: true }),
  ).rejects.toThrow('128KiB');
  expect(parseHistory(raw).sessions).toHaveLength(0);
});

test('history bounds session count and leaves running/unsaved states truthful', async () => {
  let raw: unknown;
  const repo = createHistoryRepository({
    read: async () => raw,
    write: async (d) => {
      raw = structuredClone(d);
    },
    key: async () => '',
  });
  const d = await repo({ action: 'read' });
  for (let i = 0; i < 50; i++) {
    const s = sample();
    s.entries[0]!.state = i === 0 ? 'running' : 'unsaved';
    await repo({ action: 'put', epoch: d.epoch, session: s, create: true });
  }
  await expect(
    repo({ action: 'put', epoch: d.epoch, session: sample(), create: true }),
  ).rejects.toThrow();
  expect(parseHistory(raw).sessions).toHaveLength(50);
  expect(
    parseHistory(raw).sessions.some((s) => s.entries[0]!.state === 'running'),
  ).toBe(true);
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

test('history accepts 20-step plans over 100 lines (up to 500) and rejects over 500 lines', async () => {
  let raw: unknown;
  const repo = createHistoryRepository({
    read: async () => raw,
    write: async (d) => {
      raw = structuredClone(d);
    },
    key: async () => '',
  });
  const initial = await repo({ action: 'read' });
  const lines180 = Array.from(
    { length: 180 },
    (_, i) => `步骤 ${Math.floor(i / 9) + 1}：详情行 ${i + 1}`,
  );
  const base = sample();
  const s: HistorySession = {
    ...base,
    entries: [
      {
        ...base.entries[0]!,
        state: 'saved',
        title: '多步骤计划 · 20 项',
        lines: lines180,
        note: '已完成 20/20 项',
      },
    ],
  };
  const saved = await repo({
    action: 'put',
    epoch: initial.epoch,
    session: s,
    create: true,
  });
  expect(saved.sessions[0]!.entries[0]!.lines).toHaveLength(180);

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
