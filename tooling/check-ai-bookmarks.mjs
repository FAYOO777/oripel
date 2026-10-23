// Run after both extension builds. Only fresh profiles and copied test manifests
// receive fixture bookmarks; no existing browser profile is opened.
import { chromium, firefox } from '@playwright/test';
import { createServer } from 'node:http';
import { resolve, dirname } from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import * as fs from 'node:fs/promises';
import assert from 'node:assert/strict';

const root = resolve(
  process.env.FFF_AI_EXTENSION_TEST_OUTPUT ?? '.output/ai-bookmarks',
);
await fs.mkdir(root, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn) {
  const end = Date.now() + 12000;
  while (!(await fn())) {
    if (Date.now() > end) throw Error('Extension check timed out');
    await sleep(70);
  }
}
const emptyIntent = {
  scope: 'bookmarks',
  target: '',
  category: '',
  sourceFolder: '',
  name: '',
  url: '',
  emptyOnly: false,
};
const completion = (intent) => ({
  choices: [
    {
      finish_reason: 'tool_calls',
      message: {
        tool_calls: [
          {
            type: 'function',
            function: {
              name:
                intent.kind === 'multi_preview'
                  ? 'preview_navigation_steps'
                  : 'interpret_navigation',
              arguments: JSON.stringify(intent),
            },
          },
        ],
      },
    },
  ],
});

async function workflow(evaluate, visit, browser, setIntent) {
  // RDP does not await page promises: use a polled result for both engines.
  const native = async (body) => {
    await evaluate(
      `(()=>{window.nativeCheck={done:false};(async()=>{const api=globalThis.browser||globalThis.chrome;${body}})().then(value=>window.nativeCheck={done:true,value},error=>window.nativeCheck={done:true,error:String(error)});})()`,
    );
    await until(() => evaluate('window.nativeCheck.done'));
    const result = await evaluate('window.nativeCheck');
    if (result.error) throw Error(result.error);
    return result.value;
  };
  const click = (text) =>
    evaluate(
      `(()=>{const b=Array.from(document.querySelectorAll('button')).find(b=>(b.getAttribute('aria-label')||b.textContent.trim())===${JSON.stringify(text)}&&b.getClientRects().length&&!b.closest('[inert]'));if(!b||b.disabled)throw Error('Missing/enabled button: '+${JSON.stringify(text)});b.click();})()`,
    );
  const fill = (selector, value) =>
    evaluate(
      `(()=>{const i=document.querySelector(${JSON.stringify(selector)});i.focus();Object.getOwnPropertyDescriptor(i instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,'value').set.call(i,${JSON.stringify(value)});i.dispatchEvent(new Event('input',{bubbles:true}));})()`,
    );
  let loadedOnce = false;
  const load = async () => {
    console.log(
      `${browser}: loading ${loadedOnce ? 'a fresh document' : 'the extension page'}`,
    );
    if (loadedOnce) await evaluate('window.fffAiReloadPending=true');
    await visit();
    await until(() =>
      evaluate(
        "!window.fffAiReloadPending && document.readyState==='complete' && Boolean(document.querySelector('input[name=q]'))",
      ),
    );
    loadedOnce = true;
  };
  const mock = async () => {
    if (browser === 'firefox')
      await evaluate(
        `(()=>{browser.permissions.request=async permissions=>{if(!permissions.data_collection?.includes('authenticationInfo'))throw Error('Unexpected permission mock');return true;};window.fetch=async()=>new Response(JSON.stringify(window.aiCompletion),{headers:{'Content-Type':'application/json'}});})()`,
      );
  };
  const open = async () => {
    await click('AI 助手');
    await until(() =>
      evaluate(
        "document.querySelector('.primary-island').dataset.mode==='ai'&&document.querySelector('.primary-island').dataset.morphing==='false'",
      ),
    );
  };
  const text = () =>
    evaluate(
      "Array.from(document.querySelectorAll('[aria-label=\"AI 结果\"]')).at(-1)?.textContent||''",
    );
  const ask = async (patch, instruction = '处理指定的一条原生书签') => {
    const intent = { ...emptyIntent, ...patch };
    console.log(`${browser}: preview ${intent.action}`);
    setIntent(intent);
    await evaluate(`window.aiCompletion=${JSON.stringify(completion(intent))}`);
    if (
      await evaluate(
        "document.querySelector('[data-ai-assistant]').dataset.historyReadonly==='true'",
      )
    ) {
      await click('新建会话');
      await until(() =>
        evaluate(
          "document.querySelector('[data-ai-assistant]').dataset.historyReadonly==='false'",
        ),
      );
    }
    const count = await evaluate(
      "document.querySelectorAll('[data-ai-turn]').length",
    );
    await fill('#ai-request', instruction);
    const pending = await evaluate(
      "Array.from(document.querySelectorAll('button')).some(b=>b.textContent.trim()==='取消待确认并发送'&&!b.closest('[inert]'))",
    );
    await click(pending ? '取消待确认并发送' : '发送请求');
    await until(async () => {
      const output = await text();
      if (output.includes('请求失败') || output.includes('需要补充信息'))
        throw Error('Preview rejected: ' + output);
      return (
        (await evaluate(
          "document.querySelectorAll('[data-ai-turn]').length",
        )) ===
          count + 1 && output.includes('尚未执行')
      );
    });
  };
  const confirm = async () => {
    await click('确认执行');
    await until(async () => (await text()).includes('执行成功'));
  };
  await load();
  await mock();
  const fixture = await native(`
    if(!(await api.permissions.contains({permissions:['bookmarks']})))throw Error('Missing native permission');
    const tree=await api.bookmarks.getTree();
    const parent=tree[0].children.find(n=>!n.url&&!n.unmodifiable&&n.folderType!=='managed');
    if(!parent)throw Error('No writable native root');
    const folder=await api.bookmarks.create({parentId:parent.id,title:'FFF isolated AI test'});
    const work=await api.bookmarks.create({parentId:folder.id,title:'FFF work'});
    const ai=await api.bookmarks.create({parentId:folder.id,title:'FFF AI'});
    const audit=await api.bookmarks.create({parentId:work.id,title:'Audit unchanged',url:'https://example.invalid/audit'});
    return {folder,work,ai,audit,parent};`);
  const flatten = async () =>
    native(
      `const tree=await api.bookmarks.getTree();const all=[];const pending=[...tree];while(pending.length){const node=pending.pop();const {children,...identity}=node;all.push(identity);pending.push(...(children||[]));}return all;`,
    );
  await until(() =>
    evaluate(
      "document.querySelector('[aria-label=\"书签文件夹\"]').textContent.includes('FFF work')",
    ),
  );
  await open();
  await fill('input[type=password]', 'test-only-fake-key');
  await click('保存 Key');
  await until(() =>
    evaluate(
      "document.querySelector('[data-ai-assistant]').dataset.configured==='true'",
    ),
  );
  const prefs = await evaluate(
    "localStorage.getItem('fff-start:preferences:v2')",
  );
  const create = {
    action: 'create_bookmark',
    name: 'DeepSeek isolated',
    url: 'https://www.deepseek.com/',
    category: 'FFF AI',
  };
  const before = await flatten();
  await ask(create);
  assert.deepEqual(await flatten(), before);
  await click('取消');
  assert.deepEqual(await flatten(), before);
  await ask(create);
  // Both clicks occur before React can disable/re-render the confirmation.
  await evaluate(
    `(()=>{const b=Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='确认执行');b.click();b.click();})()`,
  );
  await until(async () => (await text()).includes('执行成功'));
  let all = await flatten();
  let created = all.filter((n) => n.title === 'DeepSeek isolated');
  assert.equal(created.length, 1);
  const id = created[0].id;
  assert.equal(created[0].parentId, fixture.ai.id);
  const expected = {
    id,
    parentId: fixture.ai.id,
    title: 'DeepSeek isolated',
    url: 'https://www.deepseek.com/',
  };
  for (const [k, v] of Object.entries(expected)) assert.equal(created[0][k], v);
  await ask({
    action: 'edit_bookmark',
    target: 'DeepSeek isolated',
    sourceFolder: 'FFF AI',
    name: 'DeepSeek work',
    url: 'https://www.deepseek.com/en',
  });
  await confirm();
  all = await flatten();
  assert.equal(all.find((n) => n.id === id).title, 'DeepSeek work');
  assert.equal(all.find((n) => n.id === id).url, 'https://www.deepseek.com/en');
  await ask(
    {
      action: 'move_bookmark',
      target: '@current',
      sourceFolder: 'FFF AI',
      category: 'FFF work',
    },
    '把它移动到 FFF work 文件夹',
  );
  await confirm();
  all = await flatten();
  assert.equal(all.find((n) => n.id === id).parentId, fixture.work.id);
  assert.equal(
    await evaluate("document.querySelectorAll('[data-ai-turn]').length"),
    4,
  );
  assert.equal(
    await evaluate(
      'document.querySelectorAll(\'[data-ai-state="saved"]\').length',
    ),
    3,
  );
  assert.equal(
    await evaluate("localStorage.getItem('fff-start:preferences:v2')"),
    prefs,
  );
  // Read the actual rendered navigation tree after native onChanged/onMoved.
  await evaluate(
    "Array.from(document.querySelectorAll('button')).find(b=>b.getAttribute('aria-label')==='返回搜索').click()",
  );
  await until(() =>
    evaluate(
      "document.querySelector('.primary-island').dataset.mode==='home'&&document.querySelector('.primary-island').dataset.morphing==='false'",
    ),
  );
  for (const folder of [fixture.parent, fixture.folder, fixture.work]) {
    await evaluate(
      `(()=>{const row=document.querySelector('[data-folder="'+${JSON.stringify(folder.id)}+'"]');const b=row?.querySelector('button[aria-expanded]');if(!b)throw Error('Missing native tree folder');if(b.getAttribute('aria-expanded')==='false')b.click();})()`,
    );
  }
  await until(() =>
    evaluate(
      "Array.from(document.querySelectorAll('[aria-label=\"书签文件夹\"] a')).some(a=>a.textContent.includes('DeepSeek work')&&a.href==='https://www.deepseek.com/en')",
    ),
  );
  const historyState = await native(
    `const d=(await api.storage.local.get('fff-start:ai-history:v1'))['fff-start:ai-history:v1'];return {count:d.sessions.length,saved:d.sessions.flatMap(s=>s.entries).filter(e=>e.state==='saved').length,serialized:JSON.stringify(d).includes('baseNavigation')};`,
  );
  assert.equal(historyState.count, 1);
  assert.equal(historyState.saved, 3);
  assert.equal(historyState.serialized, false);
  const browsingPrefs = await evaluate(
    "localStorage.getItem('fff-start:preferences:v2')",
  );
  await load();
  await mock();
  all = await flatten();
  assert.equal(all.find((n) => n.id === id).parentId, fixture.work.id);
  assert.equal(all.find((n) => n.id === id).title, 'DeepSeek work');
  assert.equal(all.find((n) => n.id === id).url, 'https://www.deepseek.com/en');
  await open();
  assert.equal(
    await evaluate("document.querySelectorAll('[data-ai-turn]').length"),
    0,
  );
  assert.equal(
    await evaluate(
      "document.querySelector('[data-ai-assistant]').dataset.historyReadonly==='true'",
    ),
    true,
  );
  assert.equal(
    await evaluate(
      "document.querySelector('[aria-label=\"聊天历史\"]').textContent.includes('移动原生书签')",
    ),
    true,
  );

  await ask({
    action: 'delete_bookmark',
    target: 'DeepSeek work',
    sourceFolder: 'FFF work',
  });
  assert.equal((await text()).includes('其他设备'), true);
  await native(
    `await api.bookmarks.update(${JSON.stringify(id)},{title:'Changed externally'});return true;`,
  );
  await until(async () => (await text()).includes('过期'));
  assert.equal(
    await evaluate(
      "Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='确认执行').disabled",
    ),
    true,
  );
  await ask({
    action: 'delete_bookmark',
    target: 'Changed externally',
    sourceFolder: 'FFF work',
  });
  await confirm();
  assert.equal(
    (await flatten()).some((n) => n.id === id),
    false,
  );
  const audit = (await flatten()).find((n) => n.id === fixture.audit.id);
  assert.equal(audit.title, fixture.audit.title);
  assert.equal(audit.url, fixture.audit.url);
  assert.equal(audit.parentId, fixture.work.id);
  assert.equal(
    await evaluate("localStorage.getItem('fff-start:preferences:v2')"),
    browsingPrefs,
  );
  await load();
  await mock();
  all = await flatten();
  assert.equal(
    all.some((n) => n.id === id),
    false,
  );
  assert.equal(
    all.some((n) => n.id === fixture.audit.id),
    true,
  );
  // A multi-step preview must leave both real business stores untouched.
  await open();
  await click('新建会话');
  const previewRequest =
    '新建FFF预览分类，然后新增Preview网站网址https://example.invalid/preview';
  const siteIntent = {
    scope: 'sites',
    target: '',
    category: '@step:s1',
    name: 'Preview',
    url: 'https://example.invalid/preview',
    emptyOnly: false,
    action: 'create_site',
  };
  const multiIntent = {
    kind: 'multi_preview',
    complete: true,
    unhandled: [],
    steps: [
      {
        key: 's1',
        source: '新建FFF预览分类',
        dependsOn: [],
        intent: {
          ...siteIntent,
          scope: 'categories',
          action: 'create_category',
          category: '',
          name: 'FFF预览',
          url: '',
        },
      },
      {
        key: 's2',
        source: '新增Preview网站网址https://example.invalid/preview',
        dependsOn: ['s1'],
        intent: siteIntent,
      },
    ],
  };
  setIntent(multiIntent);
  await evaluate(
    `window.aiCompletion=${JSON.stringify(completion(multiIntent))}`,
  );
  const previewPreferences = await evaluate(
    "localStorage.getItem('fff-start:preferences:v2')",
  );
  const previewBookmarks = await flatten();
  await fill('#ai-request', previewRequest);
  await click('发送请求');
  await until(async () => {
    const output = await text();
    if (output.includes('请求失败')) throw Error(output);
    return output.includes('多步骤计划') && output.includes('尚未执行');
  });
  assert.equal(
    await evaluate(
      'document.querySelectorAll(\'[aria-label="多步骤计划"] > li\').length',
    ),
    2,
  );
  assert.equal(
    await evaluate(
      "Array.from(document.querySelectorAll('button')).some(b=>b.textContent==='确认执行')",
    ),
    false,
  );
  assert.equal(
    await evaluate("localStorage.getItem('fff-start:preferences:v2')"),
    previewPreferences,
  );
  assert.deepEqual(await flatten(), previewBookmarks);
  // Remove only the unique fixture folder in this disposable browser profile.
  await native(
    `await api.bookmarks.removeTree(${JSON.stringify(fixture.folder.id)});return true;`,
  );
  return {
    multiPreviewWithoutWrites: true,
    nativeCreate: true,
    nativeEditNameAndUrl: true,
    nativeMove: true,
    referenceAfterVerifiedEdit: true,
    nativeDelete: true,
    cancelNoWrite: true,
    doubleConfirmOnce: true,
    staleRejected: true,
    navigationEventSync: true,
    reloadPersists: true,
    unrelatedBookmarkUnchanged: true,
    preferencesUnchanged: true,
    model: 'mocked Tool Call; no live DeepSeek request',
    permission:
      'bookmarks granted in copied test manifest; shipping optional permission prompt remains manual',
    network:
      browser === 'firefox'
        ? 'fetch and authenticationInfo consent stubbed'
        : 'real browser fetch intercepted with simulated HTTPS response',
  };
}

const results = [];
for (const browser of ['chromium', 'firefox']) {
  let context, remote;
  try {
    const build = browser === 'chromium' ? 'chrome-mv3' : 'firefox-mv3';
    const extension = resolve(root, `${browser}-test-extension`);
    await fs.cp(resolve('apps/extension/.output', build), extension, {
      recursive: true,
    });
    const manifestPath = resolve(extension, 'manifest.json');
    const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
    manifest.permissions = [...new Set([...manifest.permissions, 'bookmarks'])];
    manifest.optional_permissions = manifest.optional_permissions.filter(
      (p) => p !== 'bookmarks',
    );
    await fs.writeFile(manifestPath, JSON.stringify(manifest));
    const profile = await fs.mkdtemp(root + '/' + browser + '-profile-');
    let evaluate, visit;
    let currentIntent;
    if (browser === 'chromium') {
      context = await chromium.launchPersistentContext(profile, {
        channel: 'chromium',
        headless: true,
        args: [
          '--disable-extensions-except=' + extension,
          '--load-extension=' + extension,
        ],
      });
      await context.route('https://api.deepseek.com/**', async (route) => {
        assert.equal(
          route.request().headers().authorization,
          'Bearer test-only-fake-key',
        );
        const body = route.request().postDataJSON();
        if (currentIntent.kind === 'multi_preview') {
          assert.equal(
            body.tool_choice.function.name,
            'preview_navigation_steps',
          );
          assert.equal(body.messages.length, 2);
        } else if (currentIntent.target === '@current') {
          assert.equal(body.messages.length, 3);
          assert.equal(
            body.messages.at(-1).content,
            '把它移动到 FFF work 文件夹',
          );
          assert.ok(body.messages[1].content.includes('"scope":"bookmarks"'));
          assert.ok(body.messages[1].content.includes('@current'));
          assert.equal(
            body.messages[1].content.includes('DeepSeek work'),
            false,
          );
        } else {
          assert.equal(body.messages.length, 2);
          assert.equal(body.messages[1].content, '处理指定的一条原生书签');
        }
        assert.equal(
          JSON.stringify(body).includes('example.invalid/audit'),
          false,
        );
        await route.fulfill({ json: completion(currentIntent) });
      });
      const worker =
        context.serviceWorkers()[0] ||
        (await context.waitForEvent('serviceworker'));
      const url =
        'chrome-extension://' + new URL(worker.url()).host + '/newtab.html';
      const page = await context.newPage();
      evaluate = (e) => page.evaluate(e);
      visit = () => page.goto(url);
    } else {
      const reserve = createServer();
      await new Promise((r) => reserve.listen(0, '127.0.0.1', r));
      const port = reserve.address().port;
      await new Promise((r) => reserve.close(r));
      context = await firefox.launchPersistentContext(profile, {
        headless: true,
        args: ['-start-debugger-server', String(port)],
        firefoxUserPrefs: {
          'devtools.debugger.remote-enabled': true,
          'devtools.debugger.prompt-connection': false,
          'devtools.debugger.force-local': true,
        },
      });
      const req = createRequire(resolve('apps/extension/package.json'));
      const module = await import(
        pathToFileURL(
          resolve(dirname(req.resolve('web-ext')), 'lib/firefox/remote.js'),
        ).href
      );
      remote = await module.connectWithMaxRetries({ port, maxRetries: 10 });
      await remote.installTemporaryAddon(extension, false);
      const addon = await remote.getInstalledAddon('fff-start@local.invalid');
      const url = new URL('newtab.html', addon.manifestURL).href;
      const request = async (message) => {
        let timer;
        try {
          return await Promise.race([
            remote.client.request(message),
            new Promise((_, reject) => {
              timer = setTimeout(
                () =>
                  reject(
                    Error(`Firefox RDP ${message.type ?? message} timed out`),
                  ),
                15000,
              );
            }),
          ]);
        } finally {
          clearTimeout(timer);
        }
      };
      const { tabs } = await request('listTabs');
      const descriptor = tabs[0].actor;
      let visited = false;
      visit = async () => {
        if (visited) {
          // Same-URL navigateTo(waitForLoad) can never reply although Firefox
          // loaded the page. Reply to eval first, then reload; load() checks that
          // the old document marker disappeared before any assertion continues.
          await evaluate('setTimeout(() => location.reload(), 0); true');
        } else {
          await request({
            to: descriptor,
            type: 'navigateTo',
            url,
            waitForLoad: false,
          });
          visited = true;
        }
      };
      evaluate = async (expression) => {
        const { frame } = await request({
          to: descriptor,
          type: 'getTarget',
        });
        const { evalResult } = await request({
          to: frame.webExtensionInspectedWindowActor,
          type: 'eval',
          webExtensionCallerInfo: {
            addonId: 'fff-start@local.invalid',
            url: addon.manifestURL,
          },
          expression,
          options: {},
        });
        if (evalResult.exceptionInfo)
          throw Error(JSON.stringify(evalResult.exceptionInfo));
        return evalResult.value;
      };
    }
    results.push({
      browser,
      ...(await workflow(evaluate, visit, browser, (intent) => {
        currentIntent = intent;
      })),
      passed: true,
    });
  } catch (error) {
    results.push({
      browser,
      passed: false,
      error: String(error.stack || error),
    });
  } finally {
    await fs.writeFile(
      root + '/extensions.json',
      JSON.stringify(results, null, 2),
    );
    remote?.disconnect();
    await context?.close();
  }
}
await fs.writeFile(root + '/extensions.json', JSON.stringify(results, null, 2));
console.log(JSON.stringify(results, null, 2));
if (results.some((r) => !r.passed)) process.exitCode = 1;
