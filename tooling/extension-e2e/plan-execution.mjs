/* global window, document */
import assert from 'node:assert/strict';
import { helpers } from './smoke.mjs';
import { until } from './runtime.mjs';
import { preferences, preferencesKey } from './fixtures.mjs';
const intent = (patch = {}) => ({
  action: 'create_category',
  scope: 'categories',
  target: '',
  category: '',
  name: 'Plan First',
  url: '',
  emptyOnly: false,
  ...patch,
});
const draft = (intents = [intent()]) => ({
  message: '请核对这份完整草案。',
  query: null,
  draft: {
    status: 'complete',
    missing: [],
    unhandled: [],
    steps: intents.map((i, index) => ({
      key: `s${index + 1}`,
      dependsOn: i.category.startsWith('@step:') ? ['s1'] : [],
      intent: i,
    })),
  },
});
const moves = () =>
  draft([
    intent({ name: 'Plan Group' }),
    ...['DeepSeek', 'ChatGPT'].map((target) =>
      intent({
        action: 'move_site',
        scope: 'sites',
        target,
        name: '',
        category: '@step:s1',
      }),
    ),
  ]);
export async function planExecutionSuite(driver, scenario) {
  const h = helpers(driver),
    { ev, native, click, fill, mode, snapshot } = h;
  const reset = async () => {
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
    await click('新建会话');
    await until(
      () =>
        ev(
          () =>
            document.querySelector('[data-ai-assistant]').dataset
              .historyReadonly === 'false' &&
            document.querySelectorAll('[data-ai-turn]').length === 0,
        ),
      'new Plan session',
    );
  };
  const ask = async (text, response) => {
    const count = await ev(
      () => document.querySelectorAll('[data-ai-turn]').length,
    );
    await ev((response) => {
      window.__planRequests ??= [];
      window.fetch = async (_u, o) => {
        const b = JSON.parse(o.body);
        window.__planRequests.push(b);
        assertTool(b);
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
                        arguments: JSON.stringify(response),
                      },
                    },
                  ],
                },
              },
            ],
          }),
        );
      };
      function assertTool(b) {
        if (b.tool_choice.function.name !== 'discuss_navigation')
          throw Error('Wrong tool');
      }
    }, response);
    await fill('#ai-request', text);
    await click('发送请求');
    await until(
      () =>
        ev(
          (count) =>
            document.querySelectorAll('[data-ai-turn]').length === count + 1 &&
            [...document.querySelectorAll('[aria-label="AI 结果"]')].at(-1)
              ?.dataset.aiState !== 'loading',
          count,
        ),
      'Plan response',
    );
  };
  const last = () =>
    ev(
      () =>
        [...document.querySelectorAll('[aria-label="AI 结果"]')].at(-1)
          ?.textContent,
    );
  const buttons = () =>
    ev(
      () =>
        [...document.querySelectorAll('button')].filter(
          (b) => b.textContent === '确认并执行',
        ).length,
    );
  const settled = () =>
    until(
      () =>
        ev(
          () =>
            [...document.querySelectorAll('[data-ai-state]')].some(
              (n) => n.dataset.aiState === 'running',
            ) === false &&
            !document.querySelector(
              '[data-ai-assistant] button[aria-label="更多 AI 选项"]',
            ).disabled,
        ),
      'execution settled',
    );
  const confirm = async () => {
    await click('确认并执行');
    await settled();
  };
  const catalog = async () => JSON.parse(await snapshot()).navigation.catalog;
  const outcomes = () =>
    ev(() =>
      [...document.querySelectorAll('[data-step-state]')].map(
        (n) => n.dataset.stepState,
      ),
    );
  await scenario(
    'plan-execution',
    'single-version-confirmation-and-chat',
    [
      'Latest version only',
      'Chat execute is not authorization',
      'Duplicate clicks write once',
      'Continue planning with verified outcome context',
    ],
    async () => {
      await reset();
      const before = await snapshot();
      await ask('新建一个分类。', draft());
      assert.equal(await buttons(), 1);
      await ev(() => {
        window.__oldPlanConfirm = [...document.querySelectorAll('button')].find(
          (b) => b.textContent === '确认并执行',
        );
      });
      await ask(
        '分类名称改叫 Plan Latest。',
        draft([intent({ name: 'Plan Latest' })]),
      );
      assert.equal(await buttons(), 1);
      assert.match(await last(), /v2/);
      await ev(() => window.__oldPlanConfirm.click());
      assert.equal(await snapshot(), before);
      await ask('执行吧，确认，就这么办。', {
        message: '请点击最终计划上的确认按钮。',
        draft: null,
        query: null,
      });
      assert.equal(await snapshot(), before);
      assert.equal(await buttons(), 1);
      await ev(() => {
        const b = [...document.querySelectorAll('button')].find(
          (b) => b.textContent === '确认并执行',
        );
        b.click();
        b.click();
      });
      await settled();
      const c = await catalog();
      assert.equal(
        c.categories.filter((c) => c.name === 'Plan Latest').length,
        1,
      );
      assert.equal(
        c.categories.some((c) => c.name === 'Plan First'),
        false,
      );
      assert.equal(await buttons(), 0);
      await ask('之后还可以怎么整理？', {
        message: '上一分类已经保存，可以继续讨论。',
        draft: null,
        query: null,
      });
      const body = await ev(() => window.__planRequests.at(-1));
      assert.match(body.messages[1].content, /全部修改已核验保存/);
      assert.equal(
        JSON.parse(body.messages[1].content.split('：').slice(1).join('：'))
          .draft,
        null,
      );
    },
  );
  await scenario(
    'plan-execution',
    'restriction-cancel-and-capability',
    [
      'Explicit restriction blocks buttons',
      'Local release only previews',
      'Cancel writes nothing',
      'Incomplete and oversized drafts stay readable',
    ],
    async () => {
      await reset();
      const before = await snapshot();
      await ask('只规划，不执行。', draft());
      assert.equal(await buttons(), 0);
      await ask('执行吧。', {
        message: '仍需解除只规划限制。',
        draft: null,
        query: null,
      });
      assert.equal(await buttons(), 0);
      assert.equal(await snapshot(), before);
      await click('解除只规划限制（不执行）');
      assert.equal(await buttons(), 1);
      assert.equal(await snapshot(), before);
      await click('取消');
      assert.equal(await buttons(), 0);
      assert.equal(await snapshot(), before);
      const incomplete = draft();
      incomplete.draft.missing = ['名称'];
      incomplete.draft.status = 'needs_info';
      await ask('名称以后再说。', incomplete);
      assert.equal(await buttons(), 0);
      assert.match(await last(), /补充/);
      await ask(
        '先讨论六个分类。',
        draft(
          Array.from({ length: 6 }, (_, i) =>
            intent({ name: `Plan Six ${i}` }),
          ),
        ),
      );
      assert.equal(await buttons(), 0);
      assert.match(await last(), /拆分/);
      assert.equal(await snapshot(), before);
      const unsupported = moves();
      unsupported.draft.steps[1].intent = intent({
        action: 'delete_site',
        scope: 'sites',
        target: 'DeepSeek',
        name: '',
      });
      await ask('还要删除一个网站。', unsupported);
      assert.equal(await buttons(), 0);
      assert.match(await last(), /多步骤仅支持/);
      assert.equal(await snapshot(), before);
      await ask('为什么这份计划不能执行？', {
        message: '请先按执行范围拆分，原有草案仍可讨论。',
        draft: null,
        query: null,
      });
      assert.match(
        await ev(() => window.__planRequests.at(-1).messages[1].content),
        /多步骤仅支持/,
      );
      assert.equal(await buttons(), 0);
    },
  );
  await scenario(
    'plan-execution',
    'multi-confirm-real-ids-and-readonly-history',
    [
      'Three steps via existing runner',
      'Actual category ID bindings',
      'Confirmation and step times recorded',
      'Reload cannot replay',
    ],
    async () => {
      await reset();
      const before = await snapshot();
      await ask('新建分类，然后移动两个网站。', moves());
      assert.equal(await buttons(), 1);
      assert.equal(await snapshot(), before);
      await confirm();
      assert.deepEqual(await outcomes(), [
        'completed',
        'completed',
        'completed',
      ]);
      const c = await catalog(),
        group = c.categories.find((c) => c.name === 'Plan Group');
      assert.ok(group);
      assert.equal(
        c.sites
          .filter((s) => ['DeepSeek', 'ChatGPT'].includes(s.name))
          .every((s) => s.category === group.id),
        true,
      );
      assert.equal(await buttons(), 0);
      const saved = await snapshot();
      await driver.reload();
      await h.ready();
      await click('AI 助手');
      await mode('ai');
      await until(
        () =>
          ev(() =>
            document
              .querySelector('[aria-label="聊天历史"]')
              ?.textContent.includes('已完成（已核验保存）'),
          ),
        'persisted Plan history',
      );
      assert.equal(await buttons(), 0);
      assert.equal(await snapshot(), saved);
      const record = await native(
        "return (await api.storage.local.get('fff-start:ai-history:v1'))['fff-start:ai-history:v1'].sessions.flatMap(s=>s.entries).filter(e=>e.text==='新建分类，然后移动两个网站。').at(-1);",
      );
      assert.equal(record.state, 'saved');
      assert.ok(record.executionAt);
      assert.ok(record.lines.some((l) => l.startsWith('用户确认时间：')));
      assert.equal(
        record.lines.filter((l) => l === '状态：已完成（已核验保存）').length,
        3,
      );
      assert.equal('plan' in record, false);
    },
  );
  await scenario(
    'plan-execution',
    'stale-data-preflight',
    [
      'External data changes after preview',
      'Fresh read rejects before any step',
      'Exact post-change bytes retained',
    ],
    async () => {
      await reset();
      await ask('新建分类再移动网站。', moves());
      await ev((key) => {
        const p = JSON.parse(localStorage.getItem(key));
        p.navigation.catalog.sites[0].name = 'Changed externally';
        localStorage.setItem(key, JSON.stringify(p));
      }, preferencesKey);
      const changed = await snapshot();
      await confirm();
      assert.equal(await snapshot(), changed);
      assert.match(await last(), /过期|变化/);
      assert.equal(
        (await catalog()).categories.some((c) => c.name === 'Plan Group'),
        false,
      );
      assert.equal(await buttons(), 0);
    },
  );
  await scenario(
    'plan-execution',
    'partial-save-failure',
    [
      'Second write fault injection',
      'Stop without rollback or replay',
      'Accurate per-step outcomes and next context',
    ],
    async () => {
      await reset();
      await ask('先建立分类并移动网站。', moves());
      await ev((key) => {
        window.__restorePlanWrite = Storage.prototype.setItem;
        let count = 0;
        Storage.prototype.setItem = function (k, v) {
          if (k === key && ++count === 2)
            throw new DOMException('Injected test quota', 'QuotaExceededError');
          return window.__restorePlanWrite.call(this, k, v);
        };
      }, preferencesKey);
      try {
        await confirm();
        assert.deepEqual(await outcomes(), ['completed', 'failed', 'not_run']);
        assert.match(await last(), /1\/3/);
        assert.equal(
          (await catalog()).sites.every((s) => s.category === 'dev'),
          true,
        );
        assert.equal(await buttons(), 0);
      } finally {
        await ev(() => {
          Storage.prototype.setItem = window.__restorePlanWrite;
        });
      }
      await ask('刚才是否全部成功？', {
        message: '只有已核验的步骤完成，后续需重新规划。',
        draft: null,
        query: null,
      });
      const body = await ev(() => window.__planRequests.at(-1));
      assert.match(body.messages[1].content, /未全部核验成功/);
      assert.match(body.messages[1].content, /执行失败/);
    },
  );
  await scenario(
    'plan-execution',
    'interrupted-history-no-replay',
    [
      'Pause after verified first step',
      'Leaving remains blocked',
      'Refresh restores readonly unknown outcomes',
    ],
    async () => {
      await reset();
      await ask('建立分类然后移动网站。', moves());
      await ev(() => {
        const api = globalThis.browser || globalThis.chrome;
        const send = api.runtime.sendMessage.bind(api.runtime);
        api.runtime.sendMessage = function (m, ...args) {
          const p = send(m, ...args);
          if (
            m?.type === 'fff-ai-history' &&
            m.command.action === 'put' &&
            m.command.session.entries.some(
              (e) =>
                e.state === 'running' &&
                e.lines.includes('状态：已完成（已核验保存）') &&
                e.lines.includes('状态：执行中 · 结果未确认'),
            )
          ) {
            window.__pausedPlan = true;
            return p.then(() => new Promise(() => {}));
          }
          return p;
        };
      });
      await click('确认并执行');
      await until(
        () => ev(() => window.__pausedPlan === true),
        'Plan interrupted checkpoint',
      );
      await click('设置');
      await mode('ai');
      const saved = await snapshot();
      await driver.reload();
      await h.ready();
      await click('AI 助手');
      await mode('ai');
      await until(
        () =>
          ev(() =>
            document
              .querySelector('[aria-label="聊天历史"]')
              ?.textContent.includes('结果未确认'),
          ),
        'interrupted readonly Plan history',
      );
      assert.equal(await buttons(), 0);
      assert.equal(await snapshot(), saved);
      assert.equal(
        (await catalog()).sites.every((s) => s.category === 'dev'),
        true,
      );
    },
  );
  await scenario(
    'plan-execution',
    'single-native-bookmarks',
    [
      'Plan single bookmark create edit move delete',
      'Real browser API and stable IDs',
      'No unconfirmed writes',
    ],
    async () => {
      await reset();
      const folders = await native(
        "const tree=await api.bookmarks.getTree();const p=tree[0].children.find(n=>!n.url);const a=await api.bookmarks.create({parentId:p.id,title:'Plan Native A'});const b=await api.bookmarks.create({parentId:p.id,title:'Plan Native B'});return {a:a.id,b:b.id};",
      );
      const link = async () =>
        await native(
          "const tree=await api.bookmarks.getTree();const all=[];const visit=n=>{all.push(n);(n.children||[]).forEach(visit);};tree.forEach(visit);return all.filter(n=>n.url==='https://plan.example.com/');",
        );
      for (const [text, i] of [
        [
          '添加这条书签 https://plan.example.com',
          intent({
            action: 'create_bookmark',
            scope: 'bookmarks',
            name: 'Plan Bookmark',
            url: 'https://plan.example.com',
            category: 'Plan Native A',
          }),
        ],
        [
          '改名书签',
          intent({
            action: 'edit_bookmark',
            scope: 'bookmarks',
            target: 'Plan Bookmark',
            name: 'Plan Renamed',
            sourceFolder: 'Plan Native A',
          }),
        ],
        [
          '移动书签',
          intent({
            action: 'move_bookmark',
            scope: 'bookmarks',
            target: 'Plan Renamed',
            name: '',
            category: 'Plan Native B',
            sourceFolder: 'Plan Native A',
          }),
        ],
        [
          '删除这条书签',
          intent({
            action: 'delete_bookmark',
            scope: 'bookmarks',
            target: 'Plan Renamed',
            name: '',
            sourceFolder: 'Plan Native B',
          }),
        ],
      ]) {
        const before = await link();
        await ask(text, draft([i]));
        assert.equal(await buttons(), 1);
        assert.deepEqual(await link(), before);
        await confirm();
        assert.equal(await buttons(), 0);
        if (i.action === 'delete_bookmark')
          assert.equal((await link()).length, 0);
        else {
          const after = await link();
          assert.equal(after.length, 1);
          assert.equal(
            after[0].parentId,
            i.action === 'move_bookmark' ? folders.b : folders.a,
          );
          if (i.action === 'edit_bookmark')
            assert.equal(after[0].title, 'Plan Renamed');
        }
      }
      await native(
        `await api.bookmarks.removeTree(${JSON.stringify(folders.a)});await api.bookmarks.removeTree(${JSON.stringify(folders.b)});return true;`,
      );
    },
  );
}
