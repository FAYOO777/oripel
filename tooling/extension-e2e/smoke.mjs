/* global document, window, location, HTMLInputElement, HTMLTextAreaElement */
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { until } from './runtime.mjs';
import {
  preferencesKey,
  preferences,
  fakeKey,
  multiFixture,
  singleFixture,
  completion,
} from './fixtures.mjs';

export function helpers(driver) {
  const ev = (fn, ...args) =>
    driver.evaluate(
      `(${fn.toString()})(${args.map((v) => JSON.stringify(v)).join(',')})`,
    );
  const native = async (body) => {
    await driver.evaluate(
      `(()=>{window.__e2eNative={done:false};(async()=>{const api=globalThis.browser||globalThis.chrome;${body}})().then(value=>window.__e2eNative={done:true,value},error=>window.__e2eNative={done:true,error:String(error)});true})()`,
    );
    await until(
      () => driver.evaluate('window.__e2eNative.done'),
      'native extension API result',
    );
    const result = await driver.evaluate('window.__e2eNative');
    assert.equal(result.error, undefined);
    return result.value;
  };
  const directClick = (label, role = 'button') =>
    driver.click
      ? driver.click(label, role)
      : ev((label) => {
          const buttons = [...document.querySelectorAll('button')].filter(
            (b) =>
              (b.getAttribute('aria-label') || b.textContent.trim()) ===
                label &&
              b.getClientRects().length &&
              !b.closest('[inert]'),
          );
          if (buttons.length !== 1 || buttons[0].disabled)
            throw Error(
              `Expected one enabled button: ${label}, found ${buttons.length}`,
            );
          buttons[0].click();
        }, label);
  const click = async (label, role = 'button') => {
    if (
      role === 'button' &&
      ['切换到单次操作', '切换到 Plan 对话'].includes(label)
    ) {
      await directClick('更多 AI 选项');
      return directClick(label, 'menuitem');
    }
    return directClick(label, role);
  };
  const fill = (selector, value) =>
    driver.fill
      ? driver.fill(selector, value)
      : ev(
          (selector, value) => {
            const input = document.querySelector(selector);
            if (!input || input.disabled || input.closest('[inert]'))
              throw Error(`Unavailable input ${selector}`);
            input.focus();
            Object.getOwnPropertyDescriptor(
              input instanceof HTMLTextAreaElement
                ? HTMLTextAreaElement.prototype
                : HTMLInputElement.prototype,
              'value',
            ).set.call(input, value);
            input.dispatchEvent(new Event('input', { bubbles: true }));
          },
          selector,
          value,
        );
  const mode = (expected) =>
    until(
      () =>
        ev((mode) => {
          const shell = document.querySelector('[data-testid=primary-island]');
          return (
            shell?.dataset.mode === mode && shell.dataset.morphing === 'false'
          );
        }, expected),
      `island settled: ${expected}`,
    );
  const legacy = async () => {
    if (
      await ev(() => {
        const b = document.querySelector('button[aria-label="更多 AI 选项"]');
        return (
          !b ||
          b.disabled ||
          !b.getClientRects().length ||
          Boolean(b.closest('[inert]'))
        );
      })
    )
      return;
    await directClick('更多 AI 选项');
    if (
      await ev(() =>
        [...document.querySelectorAll('[role="menuitem"]')].some(
          (b) =>
            b.getAttribute('aria-label') === '切换到单次操作' &&
            b.getAttribute('aria-disabled') !== 'true',
        ),
      )
    )
      await directClick('切换到单次操作', 'menuitem');
    else await driver.press('Escape');
  };
  const ready = async () => {
    await until(
      () =>
        ev(
          () =>
            document.readyState === 'complete' &&
            Boolean(document.querySelector('input[name=q]')),
        ),
      'extension rendered',
    );
    assert.equal(await ev(() => location.href), driver.source);
    await ev(() => {
      window.__e2eErrors = [];
      window.addEventListener('error', (e) =>
        window.__e2eErrors.push(e.message),
      );
      window.addEventListener('unhandledrejection', (e) =>
        window.__e2eErrors.push(String(e.reason)),
      );
      // No external network is needed by this smoke test. Real browser APIs and
      // the extension's CSP/manifest remain untouched.
      window.fetch = async () => {
        throw Error('E2E blocked external fetch');
      };
    });
    await mode('home');
  };
  const noErrors = async () => {
    await driver.evidence.collectErrors?.();
    assert.deepEqual(driver.errors, [], 'Browser JavaScript errors');
    assert.deepEqual(
      await ev(() => window.__e2eErrors),
      [],
      'Unhandled page errors',
    );
  };
  const snapshot = () => ev((key) => localStorage.getItem(key), preferencesKey);
  return { ev, native, click, fill, mode, ready, noErrors, snapshot, legacy };
}

export async function smoke(driver, output, record) {
  const h = helpers(driver);
  const { ev, native, click, fill, mode, ready, noErrors, snapshot } = h;
  await driver.newTab();
  await ready();
  await noErrors();
  const identity = await native(
    'return {id:api.runtime.id,manifest:api.runtime.getManifest(),url:api.runtime.getURL("newtab.html"),bookmarksGranted:await api.permissions.contains({permissions:["bookmarks"]})};',
  );
  assert.equal(identity.manifest.name, 'FFF Start');
  assert.equal(identity.manifest.manifest_version, 3);
  assert.equal(identity.url, driver.source);
  assert.equal(identity.bookmarksGranted, false);
  record('real-extension-newtab', {
    url: driver.source,
    nativeRuntime: true,
    manifestUnmodified: true,
    optionalBookmarksNotGranted: true,
  });
  await ev(
    (key, value) => localStorage.setItem(key, JSON.stringify(value)),
    preferencesKey,
    preferences,
  );
  await driver.reload();
  await ready();
  const original = await snapshot();
  assert.deepEqual(
    JSON.parse(original).navigation.catalog,
    preferences.navigation.catalog,
  );
  await driver.screenshot(join(output, '01-newtab.png'));
  await fill('input[name=q]', 'island state');
  assert.equal(
    await ev(
      () => document.activeElement === document.querySelector('input[name=q]'),
    ),
    true,
  );
  await click('清空搜索内容');
  assert.equal(
    await ev(() => document.querySelector('input[name=q]').value),
    '',
  );
  await fill('input[name=q]', 'retained search');
  await ev(() => {
    window.__e2eNodes = [
      '.primary-island',
      'input[name=q]',
      '[data-ai-assistant]',
    ].map((s) => document.querySelector(s));
  });
  await click('设置');
  await mode('settings');
  await click('常规');
  await until(
    () =>
      ev(() =>
        [...document.querySelectorAll('h1,h2,h3')].some(
          (n) => n.textContent === '常规' && n.getClientRects().length,
        ),
      ),
    'general settings',
  );
  await driver.screenshot(join(output, '02-settings.png'));
  await click('返回首页');
  await mode('home');
  assert.equal(
    await ev(() => document.querySelector('input[name=q]').value),
    'retained search',
  );
  record('search-settings', {
    focusInputClear: true,
    settingsOpenReturn: true,
    searchStateRetained: true,
  });
  await click('AI 助手');
  await mode('ai');
  await h.legacy();
  await until(
    () =>
      ev(
        () =>
          document.querySelector('[data-ai-assistant]').dataset
            .historyReadonly !== undefined,
      ),
    'history readiness',
  );
  if (
    await ev(
      () =>
        document.querySelector('[data-ai-assistant]').dataset
          .historyReadonly === 'true',
    )
  )
    await click('新建会话');
  await until(
    () =>
      ev(() =>
        Boolean(
          document.querySelector('[aria-label="AI 对话"]')?.getClientRects()
            .length,
        ),
      ),
    'chat area visible',
  );
  assert.equal(
    await ev(() =>
      Boolean(
        document.querySelector('[aria-label="AI 对话"]')?.getClientRects()
          .length,
      ),
    ),
    true,
  );
  await fill('#ai-request', '未配置 Key 的测试请求');
  assert.equal(
    await ev(
      () =>
        [...document.querySelectorAll('button')].find(
          (b) => b.textContent.trim() === '发送请求',
        ).disabled,
    ),
    true,
  );
  await driver.screenshot(join(output, '03-ai-without-key.png'));
  await click('前往 AI 设置');
  await mode('settings');
  await until(
    () =>
      ev(() =>
        Boolean(
          document
            .querySelector(
              '#settings-page-ai[data-active=true] #deepseek-key:not([disabled])',
            )
            ?.closest('[inert]') === null,
        ),
      ),
    'AI settings',
  );
  await driver.screenshot(join(output, '03-ai-settings.png'));
  await fill('#deepseek-key', 'fake-input-only');
  await click('AI 助手');
  await mode('ai');
  assert.equal(
    await ev(() => document.querySelector('#ai-request').value),
    '未配置 Key 的测试请求',
  );
  assert.equal(
    await ev(() => document.querySelector('#deepseek-key').value),
    '',
  );
  await click('返回搜索');
  await mode('home');
  assert.equal(
    await ev(() => document.querySelector('input[name=q]').value),
    'retained search',
  );
  assert.equal(
    await ev(() =>
      ['.primary-island', 'input[name=q]', '[data-ai-assistant]'].every(
        (s, i) =>
          document.querySelectorAll(s).length === 1 &&
          document.querySelector(s) === window.__e2eNodes[i],
      ),
    ),
    true,
  );
  await noErrors();
  record('ai-no-key-and-island-lifecycle', {
    noKeySendDisabled: true,
    configOpenReturn: true,
    instancesPreserved: true,
  });

  // Write only the fixture key using the real extension storage API. This does
  // not claim to test Firefox's OS/browser permission/consent prompt.
  await native(
    `await api.storage.local.set({"fff-e2e:probe":{value:42},"fff-start:deepseek-key:v1":${JSON.stringify(fakeKey)}});return true;`,
  );
  assert.deepEqual(
    await native(
      'return (await api.storage.local.get("fff-e2e:probe"))["fff-e2e:probe"];',
    ),
    { value: 42 },
  );
  await click('AI 助手');
  await mode('ai');
  await h.legacy();
  await until(
    () =>
      ev(
        () =>
          document.querySelector('[data-ai-assistant]').dataset.configured ===
          'true',
      ),
    'synthetic key configured',
  );
  assert.equal(
    await ev(
      () => document.querySelector('#ai-request').closest('[inert]') === null,
    ),
    true,
  );
  // Native history messaging runs through the actual background. Only the
  // structured model response is replaced in the extension page's JS realm.
  await ev(() => {
    window.__e2eRequests = [];
    window.fetch = async (url, options) => {
      if (String(url) !== 'https://api.deepseek.com/chat/completions')
        throw Error('Unexpected network destination');
      const body = JSON.parse(options.body);
      if (
        options.headers.Authorization !== 'Bearer fff-e2e-fake-key-never-send'
      )
        throw Error('Unexpected test authorization');
      const expected =
        window.__e2eResponse.choices[0].message.tool_calls[0].function.name;
      if (body.tool_choice.function.name !== expected)
        throw Error('Wrong model tool');
      window.__e2eRequests.push({
        tool: expected,
        messageCount: body.messages.length,
      });
      return new Response(JSON.stringify(window.__e2eResponse), {
        headers: { 'Content-Type': 'application/json' },
      });
    };
  });
  const ask = async (fixture) => {
    if (
      await ev(
        () =>
          document.querySelector('[data-ai-assistant]').dataset
            .historyReadonly === 'true',
      )
    )
      await click('新建会话');
    const count = await ev(
      () => document.querySelectorAll('[data-ai-turn]').length,
    );
    await ev((response) => {
      window.__e2eResponse = response;
    }, completion(fixture.result));
    await fill('#ai-request', fixture.request);
    await click('发送请求');
    await until(
      () =>
        ev((count) => {
          const cards = [
            ...document.querySelectorAll('[aria-label="AI 结果"]'),
          ];
          const text = cards.at(-1)?.textContent || '';
          if (/请求失败|需要补充信息/.test(text)) throw Error(text);
          return (
            document.querySelectorAll('[data-ai-turn]').length === count + 1 &&
            text.includes('尚未执行')
          );
        }, count),
      `model preview: ${fixture.request}`,
    );
  };
  for (const count of [2, 3, 4, 5]) {
    const fixture = multiFixture(count);
    await ask(fixture);
    const rendered = await ev(() => {
      const card = [...document.querySelectorAll('[aria-label="AI 结果"]')].at(
        -1,
      );
      return {
        text: card.textContent,
        steps: [...card.querySelectorAll('[aria-label="多步骤计划"] > li')].map(
          (n) => n.textContent,
        ),
        actions: [...card.querySelectorAll('button,input,[role=button]')].map(
          (n) => n.textContent,
        ),
      };
    });
    assert.ok(rendered.text.includes('计划预览 · 尚未执行'));
    assert.equal(rendered.steps.length, count);
    for (let i = 0; i < count; i++) {
      assert.ok(rendered.steps[i].includes(`步骤 ${i + 1}：`));
      const expected = [
        ['新建分类', '分类名称：AI 工具'],
        [
          '新增网站',
          '网站名称：A',
          'https://example.com/a',
          '目标分类：AI 工具',
        ],
        ['编辑网站', 'A', 'B'],
        ['编辑网站', 'DeepSeek', 'DS'],
        ['重命名分类', '开发', '工具'],
      ][i];
      for (const text of expected)
        assert.ok(
          rendered.steps[i].includes(text),
          `Step ${i + 1} missing ${text}: ${rendered.steps[i]}`,
        );
      if (i === 1 || i === 2) {
        assert.ok(rendered.steps[i].includes(`依赖：步骤 ${i}`));
        assert.ok(rendered.text.includes(`@step:s${i}`));
      }
    }
    assert.deepEqual(
      rendered.actions,
      ['确认执行', '取消'],
      'Whole plan requires explicit confirmation',
    );
    await click('取消');
    assert.equal(
      await ev(
        () => document.querySelectorAll('[data-ai-state=pending]').length,
      ),
      0,
    );
    assert.equal(
      await snapshot(),
      original,
      'Preferences/catalog bytes must be unchanged',
    );
    await driver.screenshot(join(output, `04-multi-${count}.png`));
    record(`multi-preview-${count}`, {
      orderedSteps: count,
      dependencies: true,
      temporaryReferences: true,
      explicitConfirmationThenCancel: true,
      preferenceBytesUnchanged: true,
      modelResponse: 'simulated fetch; real extension UI/validator/history',
    });
  }
  assert.equal(await ev(() => window.__e2eRequests.length), 4);
  await noErrors();
  // Read-only plan history must survive reload without writes or execution.
  await driver.reload();
  await ready();
  assert.equal(await snapshot(), original);
  assert.deepEqual(
    await native(
      'return (await api.storage.local.get("fff-e2e:probe"))["fff-e2e:probe"];',
    ),
    { value: 42 },
  );
  await click('AI 助手');
  await mode('ai');
  await h.legacy();
  await until(
    () =>
      ev(() =>
        document
          .querySelector('[aria-label="聊天历史"]')
          ?.textContent.includes('已取消／未执行'),
      ),
    'real background history after reload',
  );
  assert.equal(
    await ev(() =>
      [...document.querySelectorAll('button')].some(
        (b) => b.textContent.trim() === '确认执行',
      ),
    ),
    false,
  );
  assert.equal(await snapshot(), original);
  await driver.screenshot(join(output, '05-history-after-reload.png'));
  record('reload-no-historical-execution', {
    nativeStorageRestored: true,
    catalogUnchanged: true,
    readonlyHistory: true,
  });

  // Regression boundary: a single-step preview still exposes its established
  // confirmation entry. Cancel it; the smoke phase never executes any AI write.
  await ev((response) => {
    window.fetch = async () =>
      new Response(JSON.stringify(response), {
        headers: { 'Content-Type': 'application/json' },
      });
  }, completion(singleFixture.result));
  await ask(singleFixture);
  assert.equal(
    await ev(() => {
      const b = [...document.querySelectorAll('button')].find(
        (b) => b.textContent.trim() === '确认执行',
      );
      return Boolean(b && !b.disabled && !b.closest('[inert]'));
    }),
    true,
  );
  await driver.screenshot(join(output, '06-single-preview.png'));
  await click('取消');
  assert.equal(await snapshot(), original);
  await click('返回搜索');
  await mode('home');
  await noErrors();
  record('single-preview-cancel', {
    confirmEntryAvailable: true,
    canceledWithoutWrite: true,
  });

  // Exercise a real UI preference write, distinct from business data snapshots.
  await click('设置');
  await mode('settings');
  await click('主题与布局');
  await click('浅色', 'radio');
  await until(
    () => ev(() => document.documentElement.dataset.theme === 'light'),
    'UI theme preference saved',
  );
  const persisted = await snapshot();
  assert.equal(JSON.parse(persisted).themeMode, 'light');
  assert.deepEqual(
    JSON.parse(persisted).navigation.catalog,
    preferences.navigation.catalog,
  );
  await driver.reload();
  await ready();
  assert.equal(await ev(() => document.documentElement.dataset.theme), 'light');
  assert.equal(await snapshot(), persisted);
  record('preference-write-reload', {
    uiTheme: 'light',
    catalogUnchanged: true,
  });
  return persisted;
}

export async function verifyRestart(
  driver,
  persisted,
  output,
  record,
  full = false,
) {
  const h = helpers(driver);
  await driver.newTab();
  await h.ready();
  assert.equal(
    await h.snapshot(),
    persisted,
    'Same isolated profile must retain preferences across browser restart',
  );
  assert.equal(
    await h.ev(() => document.documentElement.dataset.theme),
    'light',
  );
  assert.deepEqual(
    await h.native(
      'return (await api.storage.local.get("fff-e2e:probe"))["fff-e2e:probe"];',
    ),
    { value: 42 },
  );
  await h.click('AI 助手');
  await h.mode('ai');
  const stored = await h.native(`
    const data=(await api.storage.local.get('fff-start:ai-history:v1'))['fff-start:ai-history:v1'];
    const session=data.sessions.find(s=>s.entries.length===4&&s.entries.every((e,i)=>e.title==='多步骤计划 · '+(i+2)+' 项'));
    if(!session)throw Error('Missing multi-preview history after restart');
    return {title:session.title,position:data.sessions.filter(s=>s.title===session.title).findIndex(s=>s.id===session.id),entries:session.entries.map(e=>({title:e.title,executionAt:e.executionAt,state:e.state})),serialized:JSON.stringify(data)};
  `);
  assert.deepEqual(
    stored.entries.map((entry) => entry.title),
    [2, 3, 4, 5].map((n) => `多步骤计划 · ${n} 项`),
  );
  assert.ok(
    stored.entries.every(
      (entry) => entry.executionAt === null && entry.state === 'cancelled',
    ),
  );
  assert.doesNotMatch(
    stored.serialized,
    /baseNavigation|createdId|targetId|dependsOn/,
  );
  if (full) {
    const completed = await h.native(
      "return (await api.storage.local.get('fff-start:ai-history:v1'))['fff-start:ai-history:v1'].sessions.flatMap(s=>s.entries).filter(e=>e.title==='多步骤计划 · 2 项'&&e.state==='saved');",
    );
    assert.ok(
      completed.length > 0,
      'Completed multi execution must survive browser restart',
    );
    assert.ok(
      completed.every(
        (e) =>
          e.executionAt &&
          e.lines.filter((l) => l === '状态：已完成（已核验保存）').length ===
            2,
      ),
    );
    const c = JSON.parse(persisted).navigation.catalog;
    assert.equal(c.sites.find((s) => s.id === 'fixture-0').name, 'DS');
    assert.equal(c.sites.find((s) => s.id === 'fixture-1').name, 'CG');
  }
  await h.ev(() => {
    const toggle = document.querySelector('button[aria-label="历史会话"]');
    if (toggle?.getAttribute('aria-expanded') !== 'true') toggle?.click();
  });
  await until(
    () =>
      h.ev(
        (title) =>
          [...document.querySelectorAll('button')].some(
            (b) =>
              b.textContent.trim() === title &&
              b.getClientRects().length &&
              !b.closest('[inert]'),
          ),
        stored.title,
      ),
    'persisted multistep session selector',
  );
  // Session titles are intentionally short and may repeat. Select the exact
  // persisted session in the unchanged, native repository ordering.
  await h.ev(({ title, position }) => {
    const buttons = [...document.querySelectorAll('button')].filter(
      (b) =>
        b.textContent.trim() === title &&
        b.getClientRects().length &&
        !b.closest('[inert]'),
    );
    if (!buttons[position]) throw Error('Missing exact history session');
    buttons[position].click();
  }, stored);
  await until(
    () =>
      h.ev(() =>
        document
          .querySelector('[aria-label="聊天历史"]')
          ?.textContent.includes('已取消／未执行'),
      ),
    'history after browser restart',
  );
  assert.equal(
    await h.ev(() =>
      [...document.querySelectorAll('button')].some(
        (b) => b.textContent.trim() === '确认执行',
      ),
    ),
    false,
  );
  assert.equal(await h.snapshot(), persisted);
  await h.noErrors();
  await driver.screenshot(join(output, '07-browser-restart.png'));
  record('browser-restart-persistence', {
    localStoragePreferences: true,
    nativeExtensionStorage: true,
    readonlyHistory: true,
    historicalExecution: false,
  });
}
