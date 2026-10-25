/* global window, document */
import assert from 'node:assert/strict';
import { helpers } from './smoke.mjs';
import { until } from './runtime.mjs';
import { completion, multiFixture } from './fixtures.mjs';
const intent = (patch = {}) => ({
  action: 'create_category',
  scope: 'categories',
  target: '',
  category: '',
  name: 'Plan A',
  url: '',
  emptyOnly: false,
  ...patch,
});
const reply = (names = ['Plan A', 'Plan B']) => ({
  message: '以下是讨论中的只读草案。',
  query: null,
  draft: {
    status: 'complete',
    missing: [],
    unhandled: [],
    steps: names.map((name, i) => ({
      key: `s${i + 1}`,
      dependsOn: [],
      intent: intent({ name }),
    })),
  },
});
const envelope = (value) => ({
  choices: [
    {
      finish_reason: 'tool_calls',
      message: {
        tool_calls: [
          {
            type: 'function',
            function: {
              name: 'discuss_navigation',
              arguments: JSON.stringify(value),
            },
          },
        ],
      },
    },
  ],
});
export async function planningSuite(driver, scenario) {
  const h = helpers(driver),
    { ev, click, fill, mode, snapshot } = h;
  const home = async () => {
    const m = await ev(
      () => document.querySelector('.primary-island').dataset.mode,
    );
    if (m === 'ai') await click('返回搜索');
    if (m === 'settings') await click('返回首页');
    await mode('home');
  };
  const begin = async () => {
    await home();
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
      'new planning session',
    );
    // Entering AI now defaults to Plan; no mode switch is needed.
  };
  const ask = async (text, value, tool = 'discuss_navigation') => {
    const count = await ev(
      () => document.querySelectorAll('[data-ai-turn]').length,
    );
    await ev(
      (response, tool) => {
        window.__planBodies ??= [];
        window.fetch = async (_url, options) => {
          const body = JSON.parse(options.body);
          if (body.tool_choice.function.name !== tool)
            throw Error('Wrong planning tool');
          window.__planBodies.push(body);
          return new Response(JSON.stringify(response));
        };
      },
      tool === 'discuss_navigation' ? envelope(value) : completion(value),
      tool,
    );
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
      'planning response',
    );
  };
  const noConfirm = async (executable = false) => {
    await finalButton(executable ? 1 : 0);
    assert.equal(
      await ev(() =>
        [...document.querySelectorAll('button')].some(
          (b) => b.textContent === '确认执行',
        ),
      ),
      false,
    );
  };
  const finalButton = async (expected) =>
    assert.equal(
      await ev(
        () =>
          [...document.querySelectorAll('button')].filter(
            (b) => b.textContent === '确认并执行',
          ).length,
      ),
      expected,
    );
  const last = () =>
    ev(
      () =>
        [...document.querySelectorAll('[aria-label="AI 结果"]')].at(-1)
          ?.textContent,
    );
  await scenario(
    'planning',
    'dialogue-revisions-and-readonly',
    [
      'Ordinary discussion uses distinct tool',
      'Actual failed category/site instruction',
      'Remove, rename and add steps across turns',
      'More than 5 steps preview only',
      'Spoken execute never writes',
      'Sticky restriction and old versions',
    ],
    async () => {
      await begin();
      const bytes = await snapshot();
      await ask('帮我讨论一下网站怎么整理。', {
        message: '可以先讨论分类原则，再按你的反馈形成草案。',
        draft: null,
        query: null,
      });
      assert.match(await last(), /讨论/);
      await noConfirm();
      const r = reply(['FFF-AI-MULTI-TEST']);
      r.draft.steps.push({
        key: 's2',
        dependsOn: ['s1'],
        intent: intent({
          action: 'create_site',
          scope: 'sites',
          target: '',
          category: '@step:s1',
          name: 'Example Test',
          url: 'https://example.com',
        }),
      });
      await ask(
        '请创建一个名为 FFF-AI-MULTI-TEST 的网站分类，然后在这个新分类中添加一个名为 Example Test 的网站，网址为 https://example.com。',
        r,
      );
      assert.match(await last(), /最终计划/);
      await noConfirm(true);
      await finalButton(1);
      await ask('这个网站不要了，分类先留着。', reply(['FFF-AI-MULTI-TEST']));
      assert.match(await last(), /操作数量：1/);
      await ask('分类就叫开发吧。', reply(['开发讨论分类']));
      assert.match(await last(), /开发讨论分类/);
      const add = reply(['开发讨论分类']);
      add.draft.steps.push({
        ...r.draft.steps[1],
        intent: { ...r.draft.steps[1].intent, name: '新网站' },
      });
      await ask('再把这个网站加回来，名称改成新网站。', add);
      assert.match(await last(), /操作数量：2/);
      await ask(
        '先看看最后会改动什么，再讨论六个分类。',
        reply(Array.from({ length: 6 }, (_, i) => `Plan Six ${i}`)),
      );
      assert.match(await last(), /超过现有执行器/);
      await noConfirm();
      await finalButton(0);
      await ask('执行吧。', {
        message: '当前仅规划，聊天不能授权执行。',
        draft: null,
        query: null,
      });
      await noConfirm();
      assert.equal(await snapshot(), bytes);
      await click('更多 AI 选项');
      assert.equal(
        await ev(() =>
          document
            .querySelector('[role="menuitem"][aria-label="切换到单次操作"]')
            .getAttribute('aria-disabled'),
        ),
        'true',
      );
      await driver.press('Escape');
      assert.equal(
        await ev(
          () =>
            [...document.querySelectorAll('[data-draft-version]')].filter((n) =>
              n.textContent.includes('当前有效版本'),
            ).length,
        ),
        1,
      );
      assert.ok(
        await ev(() =>
          [...document.querySelectorAll('[data-draft-version]')].some((n) =>
            n.textContent.includes('已失效'),
          ),
        ),
      );
      await finalButton(0);
      const body = await ev(() => window.__planBodies.at(-1));
      assert.equal(body.messages.length, 3);
      const summary = JSON.parse(
        body.messages[1].content.split('：').slice(1).join('：'),
      );
      assert.equal(summary.recent.length, 2);
      assert.equal(summary.draft.steps.length, 6);
      assert.equal(
        new TextEncoder().encode(JSON.stringify(summary)).length <= 8192,
        true,
      );
    },
  );
  await scenario(
    'planning',
    'missing-query-history-isolation',
    [
      'Missing fields survive',
      'Natural supplement completes draft',
      'Local query uses existing data',
      'Actual numbered failure instruction',
      'Archive/reload are read-only',
      'No history is sent to model',
    ],
    async () => {
      await begin();
      const bytes = await snapshot();
      let r = reply(['']);
      r.draft.status = 'needs_info';
      r.draft.missing = ['分类叫什么名称？', '网站叫什么名称？'];
      r.draft.steps.push({
        key: 's2',
        dependsOn: ['s1'],
        intent: intent({
          action: 'create_site',
          scope: 'sites',
          name: '',
          url: 'https://example.com',
          category: '@step:s1',
        }),
      });
      await ask('新建一个分类，然后添加网站，网址是 https://example.com。', r);
      assert.match(await last(), /待补充：分类叫什么名称？/);
      assert.match(await last(), /待补充：网站叫什么名称？/);
      await finalButton(0);
      r.draft.steps[0].intent.name = 'Plan Named';
      r.draft.missing = ['网站叫什么名称？'];
      await ask('分类就叫 Plan Named。', r);
      assert.match(await last(), /待补充：网站叫什么名称？/);
      await finalButton(0);
      r.draft.steps[1].intent.name = 'Example';
      r.draft.missing = [];
      r.draft.status = 'complete';
      await ask('网站名称就叫 Example。', r);
      assert.match(await last(), /最终计划/);
      await ask('有哪些分类？', {
        message: '以下是本地查询结果。',
        draft: null,
        query: intent({ action: 'query', target: '', name: '' }),
      });
      assert.match(await last(), /本地查询/);
      await noConfirm(true);
      await click('新建会话');
      await click('确认');
      await until(
        () =>
          ev(
            () =>
              document.querySelector('[data-ai-assistant]').dataset
                .historyReadonly === 'false' &&
              document.querySelectorAll('[data-ai-turn]').length === 0,
          ),
        'new planning session',
      );
      await ask(
        '请生成一个包含以下两个步骤的管理计划：\n第一步：新建分类 FFF-AI-TEST-A。\n第二步：新建分类 FFF-AI-TEST-B。\n只生成这两个步骤，不执行任何操作。',
        reply(['FFF-AI-TEST-A', 'FFF-AI-TEST-B']),
      );
      assert.match(await last(), /只读预览|只规划/);
      await finalButton(0);
      const body = await ev(() => window.__planBodies.at(-1));
      const summary = JSON.parse(
        body.messages[1].content.split('：').slice(1).join('：'),
      );
      assert.equal(summary.draft, null);
      assert.deepEqual(summary.recent, []);
      await noConfirm();
      assert.equal(await snapshot(), bytes);
      await home();
      await click('AI 助手');
      await mode('ai');
      await noConfirm();
      assert.equal(await snapshot(), bytes);
      await driver.reload();
      await h.ready();
      await click('AI 助手');
      await mode('ai');
      await until(
        () =>
          ev(() =>
            document
              .querySelector('[aria-label="聊天历史"]')
              ?.textContent.includes('只读'),
          ),
        'readonly plan history',
      );
      await noConfirm();
      assert.equal(await snapshot(), bytes);
    },
  );
  await scenario(
    'planning',
    'legacy-confirmation-isolation',
    [
      'Existing operation still produces confirmation',
      'Switch invalidates old confirmation',
      'Draft never reactivates old buttons',
      'Invalid query cannot cause writes',
    ],
    async () => {
      await begin();
      await click('切换到单次操作');
      const bytes = await snapshot();
      const fixture = multiFixture(2);
      await ask(fixture.request, fixture.result, 'preview_navigation_steps');
      assert.equal(
        await ev(
          () => document.querySelectorAll('[data-ai-state=pending]').length,
        ),
        1,
      );
      await click('切换到 Plan 对话');
      await noConfirm();
      await ask('只规划，不执行。', reply(['Plan Isolated']));
      await noConfirm();
      await ask('执行吧。', {
        message: '不能写入。',
        draft: null,
        query: intent({ name: 'Injected' }),
      });
      assert.equal(
        await ev(
          () =>
            [...document.querySelectorAll('[aria-label="AI 结果"]')].at(-1)
              .dataset.aiState,
        ),
        'failed',
      );
      await noConfirm();
      assert.equal(await snapshot(), bytes);
      await home();
    },
  );
}
