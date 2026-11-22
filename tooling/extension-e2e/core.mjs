/* global document, window */
import assert from 'node:assert/strict';
import { join } from 'node:path';
import * as fs from 'node:fs/promises';
import { helpers } from './smoke.mjs';
import { until } from './runtime.mjs';
import { completion } from './fixtures.mjs';
import { multiExecution } from './multi.mjs';
import { planningSuite } from './planning.mjs';
import { planExecutionSuite } from './plan-execution.mjs';
import { verifyNativeHistoryQuota } from './history-quota.mjs';

export async function core(driver, output, record) {
  const h = helpers(driver);
  await h.ready();
  const { ev, native, click, fill, mode, snapshot } = h;
  const catalog = async () => JSON.parse(await snapshot()).navigation.catalog;
  const ui = (text) =>
    until(
      () => ev((text) => document.body.textContent.includes(text), text),
      `UI contains ${text}`,
    );
  const tap = async (role, label) => {
    await click(label, role);
  };
  const field = async (label, value) => {
    await until(
      () =>
        ev(
          (label) =>
            [...document.querySelectorAll('label')].some(
              (n) =>
                n.textContent.trim() === label &&
                n.getClientRects().length &&
                !n.closest('[inert]'),
            ),
          label,
        ),
      `field ${label}`,
    );
    const selector = await ev((label) => {
      const n = [...document.querySelectorAll('label')].find(
        (n) => n.textContent.trim() === label,
      );
      if (!n) throw Error(label);
      return '#' + n.htmlFor;
    }, label);
    await fill(selector, value);
  };
  const choose = async (label, value) => {
    await until(
      () =>
        ev(
          (label) =>
            [...document.querySelectorAll('[role=combobox]')].some(
              (n) =>
                n.getAttribute('aria-label') === label &&
                n.getClientRects().length &&
                !n.closest('[inert]'),
            ),
          label,
        ),
      `select ready: ${label}`,
    );
    const current = await ev((label) => {
      const n = [...document.querySelectorAll('[role=combobox]')].find(
        (n) =>
          n.getAttribute('aria-label') === label &&
          n.getClientRects().length &&
          !n.closest('[inert]'),
      );
      if (!n) throw Error(label);
      return n.textContent.trim();
    }, label);
    if (current !== value) {
      await tap('combobox', label);
      await tap('option', value);
    }
  };
  const home = async () => {
    const m = await ev(
      () => document.querySelector('.primary-island').dataset.mode,
    );
    if (m === 'ai') await click('返回搜索');
    if (m === 'settings') await click('返回首页');
    await mode('home');
  };
  const manage = async () => {
    await home();
    await click('设置');
    await mode('settings');
    await click('网站与分类');
  };
  const scenario = async (module, name, steps, fn) => {
    const started = Date.now();
    try {
      if (module === 'ai' || module === 'history') {
        await home();
        await click('AI 助手');
        await mode('ai');
        await h.legacy();
      }
      await fn();
      await h.noErrors();
      await driver.screenshot(join(output, `${module}-${name}.png`));
      record(`${module}/${name}`, {
        module,
        status: 'passed',
        durationMs: Date.now() - started,
        steps,
      });
    } catch (error) {
      const details = String(error.stack || error);
      record(`${module}/${name}`, {
        module,
        status: 'failed',
        passed: false,
        error: details,
        steps,
        durationMs: Date.now() - started,
      });
      await fs.writeFile(
        join(output, `${module}-${name}-failure.txt`),
        details,
      );
      try {
        await driver.screenshot(join(output, `${module}-${name}-failure.png`));
        await driver.captureDisplay(
          join(output, `${module}-${name}-screen.png`),
        );
        await fs.writeFile(
          join(output, `${module}-${name}-dom.html`),
          String(await driver.evaluate('document.documentElement.outerHTML')),
        );
      } catch {
        /* disconnected browser */
      }
      await driver.reload();
      await h.ready();
    }
  };
  await scenario(
    'catalog',
    'category-lifecycle',
    [
      'Open manager',
      'Create empty category',
      'Check hidden homepage',
      'Rename and reject nonempty delete',
    ],
    async () => {
      await manage();
      await tap('tab', '分类管理');
      await click('新增分类');
      await field('分类名称', 'E2E 分类');
      await click('保存');
      await until(
        async () =>
          (await catalog()).categories.some((c) => c.name === 'E2E 分类'),
        'stored category',
      );
      await ui('0 个网站 · 首页隐藏');
      await home();
      assert.equal(
        await ev(() =>
          [
            ...document
              .querySelector('[aria-label="资源侧边栏"]')
              .querySelectorAll('[role=tab]'),
          ].some(
            (n) =>
              n.textContent === 'E2E 分类' &&
              n.getClientRects().length &&
              !n.closest('[inert]'),
          ),
        ),
        false,
      );
      await manage();
      await tap('tab', '分类管理');
      await click('重命名分类 E2E 分类');
      await field('分类名称', 'E2E 目标');
      await click('保存');
      await until(
        async () =>
          (await catalog()).categories.some((c) => c.name === 'E2E 目标'),
        'renamed category',
      );
      await click('删除分类 开发');
      assert.equal(
        await ev(
          () =>
            [...document.querySelectorAll('button')].find(
              (b) => b.textContent === '确认删除',
            ).disabled,
        ),
        true,
      );
      await click('取消');
    },
  );
  await scenario(
    'catalog',
    'website-lifecycle',
    [
      'Create website using UI',
      'Reject invalid URL without saving',
      'Edit and move',
      'Delete with confirmation',
    ],
    async () => {
      await manage();
      await tap('tab', '网站管理');
      await click('新增网站');
      await field('网站名称', 'E2E Site');
      await field('网站网址', 'https://example.invalid/e2e');
      await choose('所属分类', '开发');
      await click('保存');
      await until(
        async () => (await catalog()).sites.some((s) => s.name === 'E2E Site'),
        'stored site',
      );
      await choose('管理分类', '开发');
      await click('编辑网站 E2E Site');
      await field('网站网址', 'javascript:alert(1)');
      const before = await snapshot();
      await click('保存');
      assert.equal(await snapshot(), before);
      await field('网站名称', 'E2E Edited');
      await field('网站网址', 'https://example.invalid/edited');
      await choose('所属分类', 'E2E 目标');
      await click('保存');
      await until(async () => {
        const data = await catalog();
        return data.sites.some(
          (s) =>
            s.name === 'E2E Edited' &&
            s.url === 'https://example.invalid/edited' &&
            s.category ===
              data.categories.find((c) => c.name === 'E2E 目标')?.id,
        );
      }, 'edited site and destination category');
      await home();
      await tap('tab', 'E2E 目标');
      await ui('E2E Edited');
      await driver.reload();
      await h.ready();
      assert.ok((await catalog()).sites.some((s) => s.name === 'E2E Edited'));
      await manage();
      await tap('tab', '网站管理');
      await choose('管理分类', 'E2E 目标');
      await click('删除网站 E2E Edited');
      await click('确认删除');
      await until(
        async () =>
          (await catalog()).sites.every((s) => s.name !== 'E2E Edited'),
        'deleted site',
      );
    },
  );
  await home();
  if (
    !(await native(
      'return await api.permissions.contains({permissions:["bookmarks"]});',
    ))
  ) {
    await scenario(
      'permissions',
      'request-revoke',
      [
        'Assert no optional permission',
        'Deny native request',
        'Grant native request',
        'Remove permission and verify recovery',
      ],
      async () => {
        assert.equal(
          await native(
            'return await api.permissions.contains({permissions:["bookmarks"]});',
          ),
          false,
        );
        for (const allow of [false, true]) {
          driver.setBookmarkDecision(allow);
          await click('授权读取书签');
          await until(
            async () =>
              (await native(
                'return await api.permissions.contains({permissions:["bookmarks"]});',
              )) === allow,
            'native permission outcome',
          );
          if (!allow)
            await until(
              () =>
                ev(() =>
                  document
                    .querySelector('[aria-label="资源侧边栏"]')
                    .textContent.includes('授权后显示当前浏览器的书签'),
                ),
              'denial feedback remains actionable',
            );
        }
        assert.equal(
          await native(
            'return await api.permissions.remove({permissions:["bookmarks"]});',
          ),
          true,
        );
        assert.equal(
          await native(
            'return await api.permissions.contains({permissions:["bookmarks"]});',
          ),
          false,
        );
      },
    );
  }
  // Independently try a trusted grant even if the denial scenario was unsupported.
  let granted = await native(
    'return await api.permissions.contains({permissions:["bookmarks"]});',
  );
  if (!granted) {
    try {
      driver.setBookmarkDecision(true);
      await click('授权读取书签');
      await until(
        () =>
          native(
            'return api.permissions.contains({permissions:["bookmarks"]});',
          ),
        'regrant native bookmarks',
      );
      granted = await native(
        'return await api.permissions.contains({permissions:["bookmarks"]});',
      );
    } catch (error) {
      record('bookmarks/permission-unavailable', {
        module: 'bookmarks',
        status: 'skipped',
        passed: false,
        reason: String(error),
      });
    }
  }
  let tree;
  if (granted)
    await scenario(
      'bookmarks',
      'native-crud-events',
      [
        'Create dedicated native folders',
        'Create update move delete link via real API',
        'Verify native events and rendered tree',
        'Refresh',
      ],
      async () => {
        tree = await native(
          `const roots=await api.bookmarks.getTree();const parent=roots[0].children.find(n=>!n.url&&!n.unmodifiable);const folder=await api.bookmarks.create({parentId:parent.id,title:'E2E isolated'});const dest=await api.bookmarks.create({parentId:folder.id,title:'E2E target'});window.__bookmarkEvents=[];for(const event of ['onCreated','onChanged','onMoved','onRemoved'])api.bookmarks[event].addListener((...args)=>window.__bookmarkEvents.push(event));return {folder,dest};`,
        );
        const id = await native(
          `return (await api.bookmarks.create({parentId:${JSON.stringify(tree.folder.id)},title:'E2E bookmark',url:'https://example.invalid/bookmark'})).id;`,
        );
        for (let n = 0; n < 5; n++)
          await ev(() => {
            for (const b of document.querySelectorAll(
              '[data-folder] button[aria-expanded="false"]',
            ))
              b.click();
          });
        await ui('E2E isolated');
        await native(
          `await api.bookmarks.update(${JSON.stringify(id)},{title:'E2E updated',url:'https://example.invalid/updated'});await api.bookmarks.move(${JSON.stringify(id)},{parentId:${JSON.stringify(tree.dest.id)}});return true;`,
        );
        assert.equal(
          (
            await native(
              `return (await api.bookmarks.get(${JSON.stringify(id)}))[0];`,
            )
          ).parentId,
          tree.dest.id,
        );
        await until(
          () =>
            ev(() => {
              for (const b of document.querySelectorAll(
                '[data-folder] button[aria-expanded="false"]',
              ))
                b.click();
              return [...document.querySelectorAll('a')].some(
                (a) =>
                  a.href === 'https://example.invalid/updated' &&
                  a.textContent.includes('E2E updated') &&
                  a.getClientRects().length &&
                  !a.closest('[inert]'),
              );
            }),
          'native changed/moved link rendered',
        );
        await native(
          `await api.bookmarks.remove(${JSON.stringify(id)});return true;`,
        );
        assert.deepEqual(
          [...new Set(await ev(() => window.__bookmarkEvents))].sort(),
          ['onChanged', 'onCreated', 'onMoved', 'onRemoved'].sort(),
        );
        await driver.reload();
        await h.ready();
        assert.equal(
          (
            await native(
              `return await api.bookmarks.getChildren(${JSON.stringify(tree.dest.id)});`,
            )
          ).length,
          0,
        );
      },
    );
  await scenario(
    'sync',
    'alternating-tabs',
    [
      'Open second native new tab',
      'A and B alternate UI category creations',
      'Rename an existing category in A and observe B without reload',
      'Assert event-driven convergence',
      'Reload both documents',
    ],
    async () => {
      await driver.selectTab(0);
      await home();
      await driver.newTab();
      await h.ready();
      for (const [index, name] of [
        [0, 'E2E A'],
        [1, 'E2E B'],
      ]) {
        await driver.selectTab(index);
        await manage();
        await tap('tab', '分类管理');
        await click('新增分类');
        await field('分类名称', name);
        await click('保存');
        await until(
          async () => (await catalog()).categories.some((c) => c.name === name),
          'local category saved',
        );
        await driver.selectTab(1 - index);
        await until(
          async () => (await catalog()).categories.some((c) => c.name === name),
          'cross-tab storage event',
        );
        await manage();
        await tap('tab', '分类管理');
        await ui(name);
      }
      await driver.selectTab(0);
      await manage();
      await tap('tab', '分类管理');
      await click('重命名分类 E2E A');
      await field('分类名称', 'E2E A Synced');
      await click('保存');
      await driver.selectTab(1);
      await until(
        async () =>
          (await catalog()).categories.some((c) => c.name === 'E2E A Synced'),
        'cross-tab renamed category',
      );
      await manage();
      await tap('tab', '分类管理');
      await ui('E2E A Synced');
      const a = await snapshot();
      await driver.selectTab(0);
      assert.equal(await snapshot(), a);
      await driver.reload();
      await h.ready();
      assert.equal(await snapshot(), a);
      await driver.selectTab(1);
      await driver.reload();
      await h.ready();
      assert.equal(await snapshot(), a);
      await driver.selectTab(0);
    },
  );
  await scenario(
    'sync',
    'prepared-concurrent-forms',
    [
      'Prepare two category dialogs on the same initial data',
      'Save A then B without refreshing either dialog',
      'Verify both updates survive',
    ],
    async () => {
      for (const [i, name] of [
        [0, 'Concurrent A'],
        [1, 'Concurrent B'],
      ]) {
        await driver.selectTab(i);
        await manage();
        await tap('tab', '分类管理');
        await click('新增分类');
        await field('分类名称', name);
      }
      for (const i of [0, 1]) {
        await driver.selectTab(i);
        await click('保存');
        await until(
          async () =>
            (await catalog()).categories.some(
              (c) => c.name === `Concurrent ${i === 0 ? 'A' : 'B'}`,
            ),
          'concurrent form saved',
        );
      }
      for (const i of [0, 1]) {
        await driver.selectTab(i);
        await until(async () => {
          const c = await catalog();
          return ['Concurrent A', 'Concurrent B'].every((name) =>
            c.categories.some((v) => v.name === name),
          );
        }, 'both prepared writes retained');
      }
    },
  );
  await scenario(
    'sync',
    'website-create-edit-delete',
    [
      'A creates site via UI; B sees local search link without reload',
      'A edits name/URL; B sees new link',
      'A deletes; B removes result',
    ],
    async () => {
      await driver.selectTab(0);
      await manage();
      await tap('tab', '网站管理');
      await click('新增网站');
      await field('网站名称', 'Sync Site');
      await field('网站网址', 'https://example.invalid/sync');
      await choose('所属分类', '开发');
      await click('保存');
      await driver.selectTab(1);
      await home();
      await fill('input[name=q]', 'Sync Site');
      await until(
        () =>
          ev(() =>
            Boolean(
              document.querySelector(
                '[role=option][href="https://example.invalid/sync"]',
              ),
            ),
          ),
        'B shows added site',
      );
      await driver.selectTab(0);
      await choose('管理分类', '开发');
      await click('编辑网站 Sync Site');
      await field('网站名称', 'Sync Renamed');
      await field('网站网址', 'https://example.invalid/sync2');
      await click('保存');
      await driver.selectTab(1);
      await fill('input[name=q]', 'Sync Renamed');
      await until(
        () =>
          ev(() =>
            Boolean(
              document.querySelector(
                '[role=option][href="https://example.invalid/sync2"]',
              ),
            ),
          ),
        'B shows edited site',
      );
      await driver.selectTab(0);
      await click('删除网站 Sync Renamed');
      await click('确认删除');
      await driver.selectTab(1);
      await until(
        () =>
          ev(
            () =>
              !document.querySelector(
                '[role=option][href="https://example.invalid/sync2"]',
              ),
          ),
        'B removes deleted result',
      );
      assert.ok(
        (await catalog()).sites.every((s) => s.name !== 'Sync Renamed'),
      );
      await driver.selectTab(0);
    },
  );
  await scenario(
    'catalog',
    'empty-delete-order',
    [
      'Delete an empty category',
      'Keyboard reorder category',
      'Reload and verify exact stored order',
    ],
    async () => {
      await driver.selectTab(0);
      await manage();
      await tap('tab', '分类管理');
      if ((await catalog()).categories.some((c) => c.name === 'E2E 目标')) {
        await click('删除分类 E2E 目标');
        await click('确认删除');
        await until(
          async () =>
            (await catalog()).categories.every((c) => c.name !== 'E2E 目标'),
          'empty category deleted',
        );
      }
      const before = JSON.parse(await snapshot()).navigation.categoryOrder;
      await ev(() => {
        const b = document.querySelector(
          '[aria-label="调整分类 Concurrent B 顺序"]',
        );
        if (!b) throw Error('Missing order handle');
        b.focus();
      });
      await driver.press('ArrowUp');
      await until(
        async () =>
          JSON.stringify(
            JSON.parse(await snapshot()).navigation.categoryOrder,
          ) !== JSON.stringify(before),
        'category order persisted',
      );
      const order = JSON.parse(await snapshot()).navigation.categoryOrder;
      await driver.reload();
      await h.ready();
      assert.deepEqual(
        JSON.parse(await snapshot()).navigation.categoryOrder,
        order,
      );
    },
  );
  await driver.selectTab(0);
  await home();
  await click('AI 助手');
  await mode('ai');
  await h.legacy();
  const ask = async (intent, text) => {
    if (
      await ev(
        () =>
          document.querySelector('[data-ai-assistant]').dataset
            .historyReadonly === 'true',
      )
    )
      await click('新建会话');
    await ev(
      (response) => {
        window.__modelBodies ??= [];
        window.fetch = async (_url, options) => {
          window.__modelBodies.push(JSON.parse(options.body));
          return new Response(JSON.stringify(response), {
            headers: { 'Content-Type': 'application/json' },
          });
        };
      },
      completion({
        action: 'query',
        scope: 'sites',
        target: '',
        category: '',
        name: '',
        url: '',
        emptyOnly: false,
        ...intent,
      }),
    );
    const count = await ev(
      () => document.querySelectorAll('[data-ai-turn]').length,
    );
    await fill('#ai-request', text);
    await click('发送请求');
    await until(
      () =>
        ev(
          (count) =>
            document.querySelectorAll('[data-ai-turn]').length === count + 1 &&
            !document.querySelector('[data-ai-assistant]').dataset.busy &&
            ![...document.querySelectorAll('button')].some(
              (b) => b.textContent === '取消请求' && b.getClientRects().length,
            ),
          count,
        ),
      'AI turn',
    );
    await until(
      () =>
        ev(() => {
          const t =
            [...document.querySelectorAll('[aria-label="AI 结果"]')].at(-1)
              ?.textContent || '';
          if (t.includes('请求失败')) throw Error(t);
          return (
            t.includes('尚未执行') ||
            [...document.querySelectorAll('[aria-label="AI 结果"]')].at(-1)
              ?.dataset.aiState === 'ready'
          );
        }),
      'AI result',
    );
  };
  const execute = async (intent, text, check) => {
    const before = await snapshot();
    await ask(intent, text);
    assert.equal(await snapshot(), before);
    await click('确认执行');
    await until(
      () =>
        ev(() =>
          [...document.querySelectorAll('[aria-label="AI 结果"]')]
            .at(-1)
            ?.textContent.includes('执行成功'),
        ),
      'verified AI execution',
    );
    assert.ok(await check());
  };
  await scenario(
    'ai',
    'single-crud',
    [
      'Mock structured model only',
      'Preview and confirm category/site operations',
      'Verify actual persisted catalog after each action',
    ],
    async () => {
      await execute(
        { action: 'create_category', scope: 'categories', name: 'AI E2E' },
        '新建AI E2E分类',
        async () =>
          (await catalog()).categories.some((c) => c.name === 'AI E2E'),
      );
      await execute(
        {
          action: 'rename_category',
          scope: 'categories',
          target: 'AI E2E',
          name: 'AI Target',
        },
        '将AI E2E分类改名为AI Target',
        async () =>
          (await catalog()).categories.some((c) => c.name === 'AI Target'),
      );
      await execute(
        {
          action: 'create_site',
          name: 'AI Site',
          url: 'https://example.invalid/ai',
          category: 'AI Target',
        },
        '新增AI Site网站，网址 https://example.invalid/ai',
        async () => (await catalog()).sites.some((s) => s.name === 'AI Site'),
      );
      await execute(
        {
          action: 'edit_site',
          target: 'AI Site',
          name: 'AI Edited',
          url: 'https://example.invalid/ai2',
        },
        '修改AI Site名称与网址，网址 https://example.invalid/ai2',
        async () =>
          (await catalog()).sites.some(
            (s) => s.name === 'AI Edited' && s.url.endsWith('/ai2'),
          ),
      );
      await execute(
        { action: 'move_site', target: 'AI Edited', category: '开发' },
        '将AI Edited移动到开发',
        async () =>
          (await catalog()).sites.find((s) => s.name === 'AI Edited')
            ?.category === 'dev',
      );
      await execute(
        { action: 'delete_site', target: 'AI Edited' },
        '删除AI Edited网站',
        async () =>
          (await catalog()).sites.every((s) => s.name !== 'AI Edited'),
      );
      await execute(
        {
          action: 'delete_category',
          scope: 'categories',
          target: 'AI Target',
          emptyOnly: false,
        },
        '删除空分类AI Target',
        async () =>
          (await catalog()).categories.every((c) => c.name !== 'AI Target'),
      );
    },
  );
  if (granted && tree)
    await scenario(
      'ai',
      'native-bookmark-crud',
      [
        'Preview and confirm one native bookmark operation at a time',
        'Read real API result after each confirmation',
      ],
      async () => {
        const find = () =>
          native(`return (await api.bookmarks.search({title:'AI Native'}));`);
        await execute(
          {
            action: 'create_bookmark',
            scope: 'bookmarks',
            name: 'AI Native',
            url: 'https://example.invalid/ai-bookmark',
            category: 'E2E target',
          },
          '新增一条AI Native书签到E2E target，网址 https://example.invalid/ai-bookmark',
          async () => (await find()).length === 1,
        );
        const id = (await find())[0].id;
        await execute(
          {
            action: 'edit_bookmark',
            scope: 'bookmarks',
            target: 'AI Native',
            name: 'AI Native Edited',
            url: 'https://example.invalid/native2',
            sourceFolder: 'E2E target',
          },
          '修改AI Native书签，网址 https://example.invalid/native2',
          async () =>
            (
              await native(
                `return (await api.bookmarks.get(${JSON.stringify(id)}))[0];`,
              )
            ).title === 'AI Native Edited',
        );
        await execute(
          {
            action: 'move_bookmark',
            scope: 'bookmarks',
            target: 'AI Native Edited',
            sourceFolder: 'E2E target',
            category: 'E2E isolated',
          },
          '移动AI Native Edited书签到E2E isolated',
          async () =>
            (
              await native(
                `return (await api.bookmarks.get(${JSON.stringify(id)}))[0];`,
              )
            ).parentId === tree.folder.id,
        );
        await execute(
          {
            action: 'delete_bookmark',
            scope: 'bookmarks',
            target: 'AI Native Edited',
            sourceFolder: 'E2E isolated',
          },
          '删除AI Native Edited书签',
          async () =>
            (
              await native(
                `return await api.bookmarks.search({title:'AI Native Edited'});`,
              )
            ).length === 0,
        );
      },
    );
  await scenario(
    'ai',
    'double-confirm',
    [
      'Preview one new category',
      'Dispatch two confirmation clicks in the same event turn',
      'Assert exactly one persisted object',
    ],
    async () => {
      await ask(
        {
          action: 'create_category',
          scope: 'categories',
          name: 'Exactly Once',
        },
        '新建Exactly Once分类',
      );
      await ev(() => {
        const b = [...document.querySelectorAll('button')].find(
          (b) => b.textContent === '确认执行',
        );
        b.click();
        b.click();
      });
      await until(
        async () =>
          (await catalog()).categories.filter((c) => c.name === 'Exactly Once')
            .length === 1,
        'one confirmed object',
      );
      await until(
        () =>
          ev(() =>
            [...document.querySelectorAll('[aria-label="AI 结果"]')]
              .at(-1)
              ?.textContent.includes('执行成功'),
          ),
        'verified double-click result',
      );
      assert.equal(
        (await catalog()).categories.filter((c) => c.name === 'Exactly Once')
          .length,
        1,
      );
    },
  );
  await scenario(
    'ai',
    'cancel-stale-history',
    [
      'Cancel without writes',
      'Invalidate preview with other tab update',
      'Reload readonly history',
      'Ensure history is not sent to model',
    ],
    async () => {
      await ask(
        { action: 'create_category', scope: 'categories', name: 'Canceled' },
        '新建Canceled分类',
      );
      const before = await snapshot();
      await click('取消');
      assert.equal(await snapshot(), before);
      await ask(
        { action: 'edit_site', target: 'DeepSeek', name: 'Stale' },
        '将DeepSeek改名为Stale',
      );
      await driver.selectTab(1);
      await manage();
      await tap('tab', '分类管理');
      await click('新增分类');
      await field('分类名称', 'Invalidate');
      await click('保存');
      await driver.selectTab(0);
      await until(
        () =>
          ev(() =>
            [...document.querySelectorAll('[aria-label="AI 结果"]')]
              .at(-1)
              ?.textContent.includes('过期'),
          ),
        'stale plan',
      );
      assert.equal(
        await ev(
          () =>
            [...document.querySelectorAll('button')].find(
              (b) => b.textContent === '确认执行',
            ).disabled,
        ),
        true,
      );
      await click('取消');
      const bodies = await ev(() => window.__modelBodies);
      assert.ok(bodies.every((b) => b.messages.length <= 3));
      assert.ok(
        bodies.every(
          (b) => !JSON.stringify(b.messages.slice(0, -1)).includes('Canceled'),
        ),
      );
      await home();
      await driver.reload();
      await h.ready();
      await click('AI 助手');
      await mode('ai');
      await h.legacy();
      assert.equal(
        await ev(() =>
          [...document.querySelectorAll('button')].some(
            (b) => b.textContent === '确认执行' && !b.closest('[inert]'),
          ),
        ),
        false,
      );
    },
  );
  await scenario(
    'history',
    'sessions-delete-context',
    [
      'Query a local object',
      'Start a new session',
      'Verify no previous target context sent',
      'Delete one persisted session and refresh',
    ],
    async () => {
      await ask(
        { action: 'query', scope: 'sites', target: 'DeepSeek' },
        '找到DeepSeek网站',
      );
      await click('新建会话');
      await ask(
        { action: 'query', scope: 'sites', target: 'ChatGPT' },
        '找到ChatGPT网站',
      );
      const last = await ev(() => window.__modelBodies.at(-1));
      assert.equal(last.messages.length, 2);
      const sessions = await native(
        "return (await api.storage.local.get('fff-start:ai-history:v1'))['fff-start:ai-history:v1'].sessions;",
      );
      const saved = sessions.find((s) =>
        s.entries.some((entry) => entry.state === 'saved'),
      );
      assert.ok(saved, 'A confirmed operation must be present in history');
      const unchanged = await snapshot();
      await ev(() => {
        const toggle = document.querySelector('button[aria-label="历史会话"]');
        if (toggle?.getAttribute('aria-expanded') !== 'true') toggle?.click();
      });
      await click(saved.title);
      await ui('· 只读');
      await ui('执行成功（已核验）');
      assert.equal(
        await ev(() =>
          [...document.querySelectorAll('button')].some(
            (b) => b.textContent === '确认执行' && !b.closest('[inert]'),
          ),
        ),
        false,
      );
      await home();
      await click('AI 助手');
      await mode('ai');
      await h.legacy();
      await ui('执行成功（已核验）');
      assert.equal(await snapshot(), unchanged);
      await ev(() => {
        const toggle = document.querySelector('button[aria-label="历史会话"]');
        if (toggle?.getAttribute('aria-expanded') !== 'true') toggle?.click();
      });
      await ev(() =>
        document.querySelector('button[aria-label^="会话选项："]')?.click(),
      );
      await ev(() => {
        const b = [...document.querySelectorAll('[role=menuitem]')].find(
          (b) =>
            b.textContent.includes('删除会话') && b.getClientRects().length,
        );
        if (!b) throw Error('Missing session delete');
        b.click();
      });
      await click('确认');
      await until(
        async () =>
          (
            await native(
              "return (await api.storage.local.get('fff-start:ai-history:v1'))['fff-start:ai-history:v1'].sessions;",
            )
          ).length ===
          sessions.length - 1,
        'native history session deleted',
      );
      const before = await snapshot();
      await driver.reload();
      await h.ready();
      assert.equal(await snapshot(), before);
    },
  );
  await scenario(
    'history',
    'new-session-reference',
    [
      'Bind DeepSeek in old session',
      'Start new session',
      'Try @current edit',
      'Require clarification without mutation or executable card',
    ],
    async () => {
      await ask(
        { action: 'query', scope: 'sites', target: 'DeepSeek' },
        '找到DeepSeek网站',
      );
      await click('新建会话');
      const before = await snapshot();
      await ev(
        (response) => {
          window.__freshBodies = [];
          window.fetch = async (_url, options) => {
            window.__freshBodies.push(JSON.parse(options.body));
            return new Response(JSON.stringify(response), {
              headers: { 'Content-Type': 'application/json' },
            });
          };
        },
        completion({
          action: 'edit_site',
          scope: 'sites',
          target: '@current',
          category: '',
          name: 'Wrong Context',
          url: '',
          emptyOnly: false,
        }),
      );
      await fill('#ai-request', '把它改名为Wrong Context');
      await click('发送请求');
      await until(
        () =>
          ev(() => {
            const text =
              [...document.querySelectorAll('[aria-label="AI 结果"]')].at(-1)
                ?.textContent || '';
            return /指代|补充|明确|找不到/.test(text);
          }),
        'new session has no inherited target',
      );
      assert.equal(
        await ev(() =>
          [...document.querySelectorAll('button')].some(
            (b) => b.textContent === '确认执行' && !b.closest('[inert]'),
          ),
        ),
        false,
      );
      assert.equal(await snapshot(), before);
      const bodies = await ev(() => window.__freshBodies);
      assert.equal(bodies.length, 1);
      assert.equal(bodies[0].messages.length, 3);
      assert.equal(bodies[0].messages[1].role, 'system');
      // A pronoun request sends an empty type summary even in a fresh session.
      // Verify its contents, so an inherited target or pending intent fails.
      assert.deepEqual(
        JSON.parse(bodies[0].messages[1].content.split('上下文：')[1]),
        {},
      );
    },
  );
  await scenario(
    'integration',
    'preference-save-failure',
    [
      'Inject QuotaExceededError only for this page preference writes',
      'Confirm one synthetic AI operation',
      'Verify unsaved UI/native history state and unchanged durable bytes',
      'Restore storage method and reload',
    ],
    async () => {
      await home();
      await click('AI 助手');
      await mode('ai');
      await h.legacy();
      await ask(
        {
          action: 'create_category',
          scope: 'categories',
          name: 'Fault Candidate',
        },
        '新建Fault Candidate分类',
      );
      const before = await snapshot();
      await ev(() => {
        window.__originalSetItem = window.Storage.prototype.setItem;
        window.Storage.prototype.setItem = function (key, value) {
          if (key === 'fff-start:preferences:v2')
            throw new window.DOMException(
              'Injected isolated preference failure',
              'QuotaExceededError',
            );
          return window.__originalSetItem.call(this, key, value);
        };
      });
      try {
        await click('确认执行');
        await until(
          () =>
            ev(() =>
              [...document.querySelectorAll('[aria-label="AI 结果"]')]
                .at(-1)
                ?.textContent.includes('尚未保存'),
            ),
          'unsaved AI result',
        );
        assert.equal(await snapshot(), before);
        const entry = await native(
          "const data=(await api.storage.local.get('fff-start:ai-history:v1'))['fff-start:ai-history:v1'];return data.sessions.flatMap(s=>s.entries).find(e=>e.text==='新建Fault Candidate分类');",
        );
        assert.equal(entry.state, 'unsaved');
        await driver.screenshot(
          join(output, 'integration-save-failure-visible.png'),
        );
      } finally {
        await ev(() => {
          window.Storage.prototype.setItem = window.__originalSetItem;
        });
        await driver.reload();
        await h.ready();
      }
      assert.equal(await snapshot(), before);
    },
  );
  if (driver.source.startsWith('chrome-extension://')) {
    await scenario(
      'history',
      'native-quota-failure',
      [
        'Use only disposable-profile storage to approach the actual native quota',
        'Verify background history rejects a new session and preserves stored history',
        'Free fixture capacity, retry once, and verify exactly one saved session',
        'Restore fixture history and verify business data/model calls were unchanged',
      ],
      async () => {
        await verifyNativeHistoryQuota(h, output);
      },
    );
  }
  for (const [module, name, reason] of [
    [
      'history',
      'native-storage-failure',
      driver.source.startsWith('chrome-extension://')
        ? 'Real native quota rejection is tested separately; disk I/O failure not induced.'
        : 'Real native history backend quota/I/O failure not induced in Firefox. Chromium native quota and preference fault injection are separately labelled.',
    ],
  ])
    record(`${module}/${name}`, {
      module,
      status: 'skipped',
      passed: false,
      reason,
    });
  // Multi's final case establishes the catalog checked after browser restart.
  // Run reset-owning Plan execution fixtures before that persistence sentinel.
  await planExecutionSuite(driver, scenario);
  await multiExecution(driver, scenario);
  await planningSuite(driver, scenario);
  await home();
  return await snapshot();
}
