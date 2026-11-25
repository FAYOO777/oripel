import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createServer } from 'vite';

test('run.mjs --live fails with non-zero exit when key file is missing or empty', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'oripel-eval-nokey-'));
  try {
    const missingPath = path.join(dir, 'missing.key');
    const missing = spawnSync(
      process.execPath,
      ['tooling/ai-evaluation/run.mjs', '--live', '--key-file', missingPath],
      { encoding: 'utf8' },
    );
    assert.notEqual(missing.status, 0);
    assert.match(missing.stderr, /missing\.key/);

    const emptyPath = path.join(dir, 'empty.key');
    await writeFile(emptyPath, '   \n', 'utf8');
    const empty = spawnSync(
      process.execPath,
      ['tooling/ai-evaluation/run.mjs', '--live', '--key-file', emptyPath],
      { encoding: 'utf8' },
    );
    assert.notEqual(empty.status, 0);
    assert.match(empty.stderr, /empty\.key/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('evaluate live mode runs sequentially, strips reasoning_content and never leaks API key', async () => {
  const secret = 'sk-test-only-never-leak-key-12345';
  const calls = [];
  const server = await createServer({
    configFile: false,
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, watch: null, hmr: false },
    appType: 'custom',
  });
  try {
    const { evaluate } = await server.ssrLoadModule(
      '/tooling/ai-evaluation/evaluate.ts',
    );
    const report = await evaluate(undefined, false, {
      profiles: ['flash-off'],
      caseIds: ['single-create'],
      live: {
        apiKey: secret,
        fetchImpl: async (url, init) => {
          calls.push({ url, init });
          return new Response(
            JSON.stringify({
              model: 'deepseek-flash',
              usage: { prompt_tokens: 100, completion_tokens: 40 },
              choices: [
                {
                  finish_reason: 'tool_calls',
                  message: {
                    reasoning_content: 'hidden-thinking',
                    tool_calls: [
                      {
                        type: 'function',
                        function: {
                          name: 'discuss_navigation',
                          arguments: JSON.stringify({
                            message: '已生成新建分类草案。',
                            draft: {
                              status: 'complete',
                              missing: [],
                              unhandled: [],
                              steps: [
                                {
                                  key: 's1',
                                  dependsOn: [],
                                  intent: {
                                    action: 'create_category',
                                    scope: 'categories',
                                    target: '',
                                    category: '',
                                    name: '观测区',
                                    url: '',
                                    emptyOnly: false,
                                  },
                                },
                              ],
                            },
                            query: null,
                          }),
                        },
                      },
                    ],
                  },
                },
              ],
            }),
            { status: 200 },
          );
        },
      },
    });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://api.deepseek.com/chat/completions');
    assert.equal(report.source, 'live-deepseek');
    assert.equal(report.results.length, 1);
    assert.equal(report.results[0].pass, true);
    const serialized = JSON.stringify(report);
    assert.equal(serialized.includes(secret), false);
    assert.equal(serialized.includes('reasoning_content'), false);
    assert.equal(serialized.includes('hidden-thinking'), false);
  } finally {
    await server.close();
  }
});

test('userRequestUrls extracts CJK-adjacent bare domains without matching emails or ASCII prefixes', async () => {
  const server = await createServer({
    configFile: false,
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, watch: null, hmr: false },
    appType: 'custom',
  });
  try {
    const { userRequestUrls, includesRequestUrl } = await server.ssrLoadModule(
      '/packages/core/src/ai-request-urls.ts',
    );
    const cjkBare = userRequestUrls('帮我加deepseek.com');
    assert.equal(includesRequestUrl(cjkBare, 'https://deepseek.com'), true);

    const cjkPath = userRequestUrls('添加github.com/openai');
    assert.equal(
      includesRequestUrl(cjkPath, 'https://github.com/openai'),
      true,
    );

    const withProto = userRequestUrls('https://deepseek.com');
    assert.equal(includesRequestUrl(withProto, 'https://deepseek.com'), true);

    const email = userRequestUrls(
      '联系 user@example.com 或 first.last@example.com',
    );
    assert.equal(email.size, 0);

    const prefixed = userRequestUrls('添加 abcdeepseek.com');
    assert.equal(includesRequestUrl(prefixed, 'https://deepseek.com'), false);
    assert.equal(includesRequestUrl(prefixed, 'https://abcdeepseek.com'), true);
  } finally {
    await server.close();
  }
});

test('ai-settings validates whitelist, builds privacy-safe context, previews diffs, and applies preserving v2 fields', async () => {
  const server = await createServer({
    configFile: false,
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, watch: null, hmr: false },
    appType: 'custom',
  });
  try {
    const {
      parseAiSettingsPatch,
      buildSettingsContext,
      previewAiSettingsPlan,
      applyAiSettingsPlan,
    } = await server.ssrLoadModule('/packages/core/src/ai-settings.ts');
    const { parseDiscussion } = await server.ssrLoadModule(
      '/packages/core/src/ai-discussion.ts',
    );
    const { parsePreferences } = await server.ssrLoadModule(
      '/packages/core/src/preferences.ts',
    );

    // Reject unknown/sensitive keys, empty object, invalid enums, control chars
    assert.throws(() => parseAiSettingsPatch({ aiShareCatalog: true }));
    assert.throws(() => parseAiSettingsPatch({}));
    assert.throws(() => parseAiSettingsPatch({ themeMode: 'neon' }));
    assert.throws(() =>
      parseAiSettingsPatch({ greetingNickname: 'bad\u0007name' }),
    );

    const prefs = parsePreferences(
      JSON.stringify({
        schemaVersion: 2,
        unknownFutureField: 'keep-me',
        aiShareCatalog: true,
        themeMode: 'dark',
        engine: 'google',
        enabledEngineIds: ['google'],
        backgroundSettings: {
          mode: 'wallpaper',
          wallpaperId: 'wp-123',
          color: '#151819',
          wallpaperOverlay: 65,
          wallpaperBlur: 8,
        },
        greetingSettings: {
          enabled: false,
          mode: 'daily',
          customText: '旧文案',
          nickname: '秘密昵称',
          timeOfDayEnabled: true,
        },
      }),
    );

    // Context must exclude nickname, customText, aiShareCatalog
    const ctx = buildSettingsContext(prefs);
    assert.equal(ctx.includes('秘密昵称'), false);
    assert.equal(ctx.includes('旧文案'), false);
    assert.equal(ctx.includes('aiShareCatalog'), false);
    assert.equal(JSON.parse(ctx).background, 'wallpaper');

    // No-op throws
    assert.throws(
      () => previewAiSettingsPlan({ themeMode: 'dark' }, prefs),
      /无需修改/,
    );

    // Diff + auto-enable engine + auto-custom greeting + solid preset keeping wallpaperId
    const preview = previewAiSettingsPlan(
      {
        themeMode: 'light',
        background: 'sand',
        engine: 'bing',
        greetingCustomText: '专注工作',
      },
      prefs,
    );
    assert.ok(preview.lines.some((l) => l.includes('深色 → 浅色')));
    assert.ok(preview.lines.some((l) => l.includes('将同时启用 Bing')));

    const updated = applyAiSettingsPlan(preview.plan, prefs);
    assert.equal(updated.themeMode, 'light');
    assert.equal(updated.engine, 'bing');
    assert.equal(updated.enabledEngineIds.includes('bing'), true);
    assert.equal(updated.backgroundSettings.mode, 'solid');
    assert.equal(updated.backgroundSettings.wallpaperId, 'wp-123');
    assert.equal(updated.backgroundSettings.wallpaperOverlay, 65);
    assert.equal(updated.backgroundSettings.wallpaperBlur, 8);
    assert.equal(updated.greetingSettings.mode, 'custom');
    assert.equal(updated.greetingSettings.enabled, true);
    assert.equal(updated.greetingSettings.customText, '专注工作');
    assert.equal(updated.unknownFutureField, 'keep-me');
    assert.equal(updated.aiShareCatalog, true);

    // Stale baseline throws
    assert.throws(
      () => applyAiSettingsPlan(preview.plan, updated),
      /已发生变化/,
    );

    // parseDiscussion allows omitting draft and query, and parses draft.settings
    const minimal = parseDiscussion({ message: '你好' });
    assert.equal(minimal.draft, null);
    assert.equal(minimal.query, null);

    const withEmptySettings = parseDiscussion({
      message: 'ok',
      draft: {
        status: 'complete',
        missing: [],
        unhandled: [],
        steps: [],
        settings: {},
      },
    });
    assert.equal(withEmptySettings.draft?.settings, undefined);

    const withSettings = parseDiscussion({
      message: '已生成设置草案',
      draft: {
        status: 'complete',
        missing: [],
        unhandled: [],
        steps: [],
        settings: { themeMode: 'light' },
      },
    });
    assert.equal(withSettings.draft?.settings?.themeMode, 'light');
    assert.equal(withSettings.query, null);
  } finally {
    await server.close();
  }
});
