/* global window, document */
import assert from 'node:assert/strict';
import { helpers } from './smoke.mjs';
import { until } from './runtime.mjs';
import {
  completion,
  preferences,
  preferencesKey,
  multiFixture,
} from './fixtures.mjs';

const intent = (patch) => ({
  action: 'move_site',
  scope: 'sites',
  target: '',
  category: '',
  name: '',
  url: '',
  emptyOnly: false,
  ...patch,
});
const moves = () => ({
  request: '新建 AI 工具分类，然后把 DeepSeek 和 ChatGPT 移进去',
  result: {
    kind: 'multi_preview',
    complete: true,
    unhandled: [],
    steps: [
      {
        key: 's1',
        source: '新建 AI 工具分类',
        dependsOn: [],
        intent: intent({
          action: 'create_category',
          scope: 'categories',
          name: 'AI 工具',
        }),
      },
      ...['DeepSeek', 'ChatGPT'].map((target, i) => ({
        key: `s${i + 2}`,
        source: '把 DeepSeek 和 ChatGPT 移进去',
        dependsOn: ['s1'],
        intent: intent({ target, category: '@step:s1' }),
      })),
    ],
  },
});
const edits = () => ({
  request: '将 DeepSeek 改名为 DS，然后将 ChatGPT 改名为 CG',
  result: {
    kind: 'multi_preview',
    complete: true,
    unhandled: [],
    steps: ['DeepSeek', 'ChatGPT'].map((target, i) => ({
      key: `s${i + 1}`,
      source: `将 ${target} 改名为 ${i ? 'CG' : 'DS'}`,
      dependsOn: [],
      intent: intent({ action: 'edit_site', target, name: i ? 'CG' : 'DS' }),
    })),
  },
});

export async function multiExecution(driver, scenario) {
  const h = helpers(driver),
    { ev, native, click, fill, mode, snapshot } = h;
  const catalog = async () => JSON.parse(await snapshot()).navigation.catalog;
  const reset = async () => {
    // This module runs only in the runner's disposable profile. Preserve all
    // non-catalog preferences; restore the smoke theme for restart assertions.
    await ev(
      (key, nav) => {
        const p = JSON.parse(localStorage.getItem(key));
        p.navigation = nav;
        p.themeMode = 'light';
        localStorage.setItem(key, JSON.stringify(p));
      },
      preferencesKey,
      preferences.navigation,
    );
    await driver.reload();
    await h.ready();
    await click('AI 助手');
    await mode('ai');
    await h.legacy();
    await click('新建会话');
    await until(
      () => ev(() => !document.querySelector('#ai-request').closest('[inert]')),
      'new live session',
    );
  };
  const ask = async (fixture) => {
    const count = await ev(
      () => document.querySelectorAll('[data-ai-turn]').length,
    );
    await ev((response) => {
      window.fetch = async () =>
        new Response(JSON.stringify(response), {
          headers: { 'Content-Type': 'application/json' },
        });
    }, completion(fixture.result));
    await fill('#ai-request', fixture.request);
    await click('发送请求');
    await until(
      () =>
        ev(
          (count) =>
            document.querySelectorAll('[data-ai-turn]').length === count + 1,
          count,
        ),
      'new multi turn',
    );
    await until(
      () =>
        ev(() => {
          const n = [...document.querySelectorAll('[aria-label="AI 结果"]')].at(
            -1,
          );
          return n && n.dataset.aiState !== 'loading';
        }),
      'multi response',
    );
  };
  const states = () =>
    ev(() =>
      [
        ...[...document.querySelectorAll('[aria-label="AI 结果"]')]
          .at(-1)
          .querySelectorAll('[data-step-state]'),
      ].map((n) => n.dataset.stepState),
    );
  const settled = () =>
    until(
      () =>
        ev(() => {
          const s = [...document.querySelectorAll('[aria-label="AI 结果"]')].at(
            -1,
          )?.dataset.aiState;
          return s === 'saved' || s === 'failed';
        }),
      'multi finished',
    );
  const entry = async (text) => {
    let result;
    await until(async () => {
      result = await native(
        `return (await api.storage.local.get('fff-start:ai-history:v1'))['fff-start:ai-history:v1'].sessions.flatMap(s=>s.entries).filter(e=>e.text===${JSON.stringify(text)}).sort((a,b)=>b.updatedAt-a.updatedAt)[0];`,
      );
      return (
        result && !['running', 'pending', 'loading'].includes(result.state)
      );
    }, 'terminal native history');
    return result;
  };
  await scenario(
    'multi',
    'confirm-cancel-and-real-ids',
    [
      'No writes before confirmation',
      'Cancel leaves bytes unchanged',
      'One whole-plan confirmation',
      'Created ID used by both moves',
      'Repeated click writes once',
    ],
    async () => {
      await reset();
      const fixture = moves(),
        before = await snapshot();
      await ask(fixture);
      assert.equal(await snapshot(), before);
      assert.deepEqual(await states(), ['waiting', 'waiting', 'waiting']);
      await click('取消');
      assert.equal(await snapshot(), before);
      assert.equal((await entry(fixture.request)).state, 'cancelled');
      await ask(fixture);
      await ev(() => {
        window.__multiWrites = 0;
        const set = window.Storage.prototype.setItem;
        window.Storage.prototype.setItem = function (key, value) {
          if (key === 'fff-start:preferences:v2') window.__multiWrites++;
          return set.call(this, key, value);
        };
      });
      // Deliberately dispatch both events before React can disable the button.
      // Other cases use the driver's trusted confirmation click.
      await ev(() => {
        const button = [...document.querySelectorAll('button')].find(
          (n) => n.textContent === '确认执行',
        );
        if (!button) throw Error('Missing confirmation');
        button.click();
        button.click();
      });
      await settled();
      assert.deepEqual(await states(), ['completed', 'completed', 'completed']);
      assert.equal(await ev(() => window.__multiWrites), 3);
      const c = await catalog(),
        target = c.categories.find((c) => c.name === 'AI 工具');
      assert.match(target.id, /^[0-9a-f-]{36}$/);
      assert.equal(c.sites.filter((s) => s.category === target.id).length, 2);
      assert.equal(c.sites.find((s) => s.name === 'Example').category, 'dev');
      // The second turn shares the request text; select it explicitly, not the cancelled turn.
      await until(async () => {
        const lines = await native(
          "return (await api.storage.local.get('fff-start:ai-history:v1'))['fff-start:ai-history:v1'].sessions.flatMap(s=>s.entries).filter(e=>e.state==='saved'&&e.title==='多步骤计划 · 3 项').map(e=>e.lines.join(' '));",
        );
        return lines.some((l) => l.includes('已完成（已核验保存）'));
      }, 'verified multi history');
      const bytes = await snapshot();
      await driver.reload();
      await h.ready();
      assert.equal(await snapshot(), bytes);
      await click('AI 助手');
      await mode('ai');
      await h.legacy();
      assert.equal(
        await ev(
          () =>
            document.querySelector('[data-ai-assistant]').dataset
              .historyReadonly === 'true' &&
            Boolean(document.querySelector('[aria-label="聊天历史"]')) &&
            [...document.querySelectorAll('button')].some(
              (b) =>
                b.getAttribute('aria-label') === '新建会话' &&
                b.getClientRects().length,
            ),
        ),
        true,
      );
      assert.equal(
        await ev(() =>
          [...document.querySelectorAll('button')].some(
            (b) => b.textContent === '确认执行',
          ),
        ),
        false,
      );
    },
  );
  await scenario(
    'multi',
    'distinct-edits-and-five-step-bindings',
    [
      'Two distinct edits',
      'Five step chain',
      'Actual created site and category IDs',
      'No single-step replay buttons in history',
    ],
    async () => {
      await reset();
      await ask(edits());
      await click('确认执行');
      await settled();
      assert.deepEqual(
        (await catalog()).sites.map((s) => s.name),
        ['DS', 'CG', 'Example'],
      );
      await reset();
      await ask(multiFixture(5));
      await click('确认执行');
      await settled();
      assert.deepEqual(await states(), Array(5).fill('completed'));
      const c = await catalog(),
        site = c.sites.find((s) => s.name === 'B');
      assert.ok(site);
      assert.equal(
        site.category,
        c.categories.find((c) => c.name === 'AI 工具').id,
      );
      assert.equal(c.categories.find((c) => c.id === 'dev').name, '工具');
    },
  );
  await scenario(
    'multi',
    'stale-and-conflict-rejected',
    [
      'Fresh complete validation before first write',
      'Conflicting repeated targets rejected',
    ],
    async () => {
      await reset();
      await ask(moves());
      await ev((key) => {
        const p = JSON.parse(localStorage.getItem(key));
        p.navigation.catalog.sites[0].name = 'Changed externally';
        localStorage.setItem(key, JSON.stringify(p));
      }, preferencesKey);
      const before = await snapshot();
      await click('确认执行');
      await settled();
      assert.equal(await snapshot(), before);
      assert.deepEqual(await states(), Array(3).fill('not_run'));
      await reset();
      const fixture = edits();
      fixture.result.steps[1].intent.target = 'DS';
      fixture.result.steps[1].source = '将 DS 改名为 CG';
      fixture.request = '将 DeepSeek 改名为 DS，然后将 DS 改名为 CG';
      await ask(fixture);
      assert.equal(
        await ev(
          () =>
            [...document.querySelectorAll('[aria-label="AI 结果"]')].at(-1)
              .dataset.aiState,
        ),
        'failed',
      );
      assert.equal(
        await ev(() =>
          [...document.querySelectorAll('button')].some(
            (b) => b.textContent === '确认执行',
          ),
        ),
        false,
      );
    },
  );
  await scenario(
    'multi',
    'partial-save-failure',
    [
      'Second preference write fails',
      'First persisted modification retained',
      'Third step not run',
      'Accurate native history and refresh, no replay',
    ],
    async () => {
      await reset();
      const fixture = moves();
      await ask(fixture);
      await ev(() => {
        window.__multiWrites = 0;
        const set = window.Storage.prototype.setItem;
        window.Storage.prototype.setItem = function (key, value) {
          if (
            key === 'fff-start:preferences:v2' &&
            ++window.__multiWrites === 2
          )
            throw new window.DOMException(
              'Isolated second-step fault',
              'QuotaExceededError',
            );
          return set.call(this, key, value);
        };
      });
      await click('确认执行');
      await settled();
      assert.deepEqual(await states(), ['completed', 'failed', 'not_run']);
      assert.equal(await ev(() => window.__multiWrites), 2);
      const c = await catalog();
      assert.equal(
        c.categories.some((c) => c.name === 'AI 工具'),
        true,
      );
      assert.equal(
        c.sites.every((s) => s.category === 'dev'),
        true,
      );
      const e = await entry(fixture.request);
      assert.equal(e.state, 'failed');
      assert.match(e.note, /1\/3/);
      assert.match(e.lines.join(' '), /执行失败/);
      assert.match(e.lines.join(' '), /未执行/);
      const bytes = await snapshot();
      await driver.reload();
      await h.ready();
      assert.equal(await snapshot(), bytes);
      await click('AI 助手');
      await mode('ai');
      await h.legacy();
      assert.equal(
        await ev(() =>
          [...document.querySelectorAll('button')].some(
            (b) => b.textContent === '确认执行',
          ),
        ),
        false,
      );
    },
  );
  await scenario(
    'multi',
    'interrupted-checkpoint-no-replay',
    [
      'Pause after step one at durable history checkpoint',
      'Leave protection',
      'Refresh during execution',
      'Unknown current step is read-only',
      'No continuation or replay',
    ],
    async () => {
      await reset();
      await ask(moves());
      await ev(() => {
        const api = globalThis.browser || globalThis.chrome;
        const send = api.runtime.sendMessage.bind(api.runtime);
        api.runtime.sendMessage = function (message, ...args) {
          const pending = send(message, ...args);
          if (
            message?.type === 'fff-ai-history' &&
            message.command.action === 'put' &&
            message.command.session.entries.some(
              (e) =>
                e.state === 'running' &&
                e.lines.includes('状态：已完成（已核验保存）') &&
                e.lines.filter((l) => l === '状态：执行中 · 结果未确认').length,
            )
          ) {
            window.__multiPaused = true;
            return pending.then(() => new Promise(() => {}));
          }
          return pending;
        };
      });
      await click('确认执行');
      await until(
        () => ev(() => window.__multiPaused === true),
        'step two pre-write checkpoint paused',
      );
      const c = await catalog();
      assert.equal(
        c.categories.some((c) => c.name === 'AI 工具'),
        true,
      );
      assert.equal(
        c.sites.every((s) => s.category === 'dev'),
        true,
      );
      await click('设置');
      await mode('ai');
      await h.legacy();
      const bytes = await snapshot();
      await driver.reload();
      await h.ready();
      assert.equal(await snapshot(), bytes);
      await click('AI 助手');
      await mode('ai');
      await h.legacy();
      await until(
        () =>
          ev(() =>
            document
              .querySelector('[aria-label="聊天历史"]')
              ?.textContent.includes('结果未确认'),
          ),
        'interrupted readonly history',
      );
      assert.equal(
        await ev(() =>
          [...document.querySelectorAll('button')].some(
            (b) => b.textContent === '确认执行',
          ),
        ),
        false,
      );
      assert.equal(await snapshot(), bytes);
    },
  );
  await scenario(
    'multi',
    'fresh-install-defaults',
    [
      'No existing preference record',
      'Validate against effective defaults',
      'Two category writes persist and verify',
    ],
    async () => {
      await ev((key) => localStorage.removeItem(key), preferencesKey);
      await driver.reload();
      await h.ready();
      await click('AI 助手');
      await mode('ai');
      await h.legacy();
      await click('新建会话');
      await until(
        () =>
          ev(() => !document.querySelector('#ai-request').closest('[inert]')),
        'fresh chat',
      );
      const clauses = ['新建 Fresh A 分类', '新建 Fresh B 分类'];
      await ask({
        request: clauses.join('，然后'),
        result: {
          kind: 'multi_preview',
          complete: true,
          unhandled: [],
          steps: clauses.map((source, i) => ({
            key: `s${i + 1}`,
            source,
            dependsOn: [],
            intent: intent({
              action: 'create_category',
              scope: 'categories',
              name: i ? 'Fresh B' : 'Fresh A',
            }),
          })),
        },
      });
      // Existing migration initializes a v2 marker before any user edit.
      // Require that exact marker, with no catalog or operation writes.
      assert.deepEqual(JSON.parse(await snapshot()), { schemaVersion: 2 });
      await click('确认执行');
      await settled();
      assert.deepEqual(await states(), ['completed', 'completed']);
      const c = await catalog();
      assert.equal(
        c.categories.filter((c) => ['Fresh A', 'Fresh B'].includes(c.name))
          .length,
        2,
      );
    },
  );
  // Leave a completed multi task in native storage and persisted catalog for the
  // runner's same-profile browser restart verification.
  await scenario(
    'multi',
    'completed-task-for-restart',
    [
      'Persist completed task with real native history',
      'Keep exact bytes for browser restart',
    ],
    async () => {
      await reset();
      await ask(edits());
      await click('确认执行');
      await settled();
      assert.deepEqual(await states(), ['completed', 'completed']);
      await entry(edits().request);
      await click('返回搜索');
      await mode('home');
    },
  );
}
