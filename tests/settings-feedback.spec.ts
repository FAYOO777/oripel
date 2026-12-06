import { test, expect, type Page } from './app-test';
import {
  DEFAULT_PREFERENCES,
  PREFERENCES_KEY,
} from '../packages/core/src/preferences';
import {
  DEFAULT_WALLPAPER_OVERLAY,
  DEFAULT_WALLPAPER_BLUR,
} from '../packages/core/src/background';
import { enterSettings, returnHome } from './settings-helpers';
import { deleteAiKey, openAiFromSettings } from './ai-ui-actions';

async function seed(page: Page, patch: object = {}) {
  await page.addInitScript(
    ({ key, defaults, patch }) => {
      if (!localStorage.getItem(key))
        localStorage.setItem(
          key,
          JSON.stringify({
            ...defaults,
            schemaVersion: 2,
            onlineSuggestions: false,
            ...patch,
          }),
        );
    },
    { key: PREFERENCES_KEY, defaults: DEFAULT_PREFERENCES, patch },
  );
  await page.goto('/');
}
async function settings(page: Page) {
  if (
    !(await page.getByRole('button', { name: '设置', exact: true }).isVisible())
  )
    await page
      .getByRole('button', { name: '打开资源导航', exact: true })
      .click();
  await enterSettings(page);
  await expect(
    page.getByRole('dialog', { name: 'Oripel', exact: true }),
  ).toBeHidden();
}
async function nav(page: Page, name: string) {
  if (!(await page.getByRole('navigation', { name: '设置导航' }).isVisible()))
    await page
      .getByRole('button', { name: '打开设置导航', exact: true })
      .click();
  const trigger = page
    .getByRole('navigation', { name: '设置导航' })
    .getByRole('button', { name, exact: true });
  await trigger.focus();
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('dialog', { name: 'Oripel', exact: true }),
  ).toBeHidden();
  await expect(page.locator('.settings-content')).toHaveAttribute(
    'data-content-phase',
    'idle',
  );
  await expect(
    page.getByRole('heading', {
      name: name === '搜索设置' ? '搜索' : name,
      exact: true,
      level: 1,
    }),
  ).toBeFocused();
}
async function read(page: Page) {
  return page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)!),
    PREFERENCES_KEY,
  );
}
async function image(page: Page) {
  return Buffer.from(
    await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      c.getContext('2d')!.fillStyle = '#416080';
      c.getContext('2d')!.fillRect(0, 0, 128, 128);
      return c.toDataURL().split(',')[1]!;
    }),
    'base64',
  );
}

test('feedback distinguishes invalid drafts and persistence; default-valued individual restores clear drafts only', async ({
  page,
}, info) => {
  await seed(page, {
    identity: {
      tabTitle: '',
      wordmark: 'Keep Start',
      favicon: null,
      futureIdentity: 1,
    },
    greetingSettings: {
      ...DEFAULT_PREFERENCES.greetingSettings,
      mode: 'custom',
    },
    future: { keep: true },
  });
  await settings(page);
  await nav(page, '名称与图标');
  const title = page.getByRole('textbox', { name: '标签页名称', exact: true });
  await title.fill('a'.repeat(61));
  await expect(title).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByText(/尚未保存：.*此前有效值继续生效/)).toBeVisible();
  expect((await read(page)).identity.tabTitle).toBe('');
  await expect(page.getByTestId('preference-save-notice')).toHaveCount(0);
  await page.getByRole('button', { name: '恢复名称', exact: true }).click();
  await expect(title).toHaveValue('');
  await expect(title).toHaveAttribute('aria-invalid', 'false');
  expect((await read(page)).identity).toMatchObject({
    tabTitle: '',
    wordmark: 'Keep Start',
    favicon: null,
    futureIdentity: 1,
  });
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'oripel:preferences:v2')
        throw new DOMException('isolated quota', 'QuotaExceededError');
      original.call(this, key, value);
    };
    Reflect.set(window, 'restorePreferenceWrites', () => {
      Storage.prototype.setItem = original;
    });
  });
  await title.fill('有效但未保存');
  await expect(page).toHaveTitle('有效但未保存');
  await expect(title).toHaveAttribute('aria-invalid', 'false');
  const notice = page.getByTestId('preference-save-notice');
  await expect(notice).toContainText('部分修改尚未保存');
  await expect(notice).toContainText('存储空间不足');
  expect((await read(page)).identity.tabTitle).toBe('');
  await page.screenshot({
    path: `.output/settings-feedback/${info.project.name}-save-failure.png`,
  });
  await page.evaluate(() => Reflect.get(window, 'restorePreferenceWrites')());
  await notice.getByRole('button', { name: '重试保存' }).click();
  await expect(notice).toHaveCount(0);
  expect((await read(page)).identity.tabTitle).toBe('有效但未保存');
  await nav(page, '欢迎语');
  const custom = page.getByLabel('自定义文案', { exact: true });
  await custom.fill('文'.repeat(101));
  await expect(custom).toHaveAttribute('aria-invalid', 'true');
  await page.getByRole('button', { name: '恢复文案', exact: true }).click();
  await expect(custom).toHaveValue(
    DEFAULT_PREFERENCES.greetingSettings!.customText,
  );
  await expect(custom).toHaveAttribute('aria-invalid', 'false');
  expect((await read(page)).future).toEqual({ keep: true });
  await nav(page, '通用');
  await expect(
    page
      .locator('#settings-page-appearance')
      .getByText('修改会自动保存', { exact: true }),
  ).toHaveCount(0);
});

test('wallpaper and icon failures keep prior resources; wallpaper effect restore affects only its two defaults', async ({
  page,
}, info) => {
  await seed(page);
  await settings(page);
  await page.getByRole('radio', { name: '壁纸', exact: true }).click();
  const buffer = await image(page);
  await page
    .getByLabel('上传壁纸文件')
    .setInputFiles({ name: 'isolated.png', mimeType: 'image/png', buffer });
  await expect(
    page.getByRole('radio', { name: '使用壁纸 isolated.png', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText('壁纸文件已处理并在本页应用。', { exact: true }),
  ).toBeVisible();
  const saved = (await read(page)).backgroundSettings;
  await page
    .getByRole('slider', { name: '遮罩强度', exact: true })
    .press('Home');
  await page
    .getByRole('slider', { name: '模糊程度', exact: true })
    .press('End');
  const before = await read(page);
  const preview = await page.getByTestId('home-preview').elementHandle();
  await page.getByRole('button', { name: '恢复壁纸效果', exact: true }).click();
  expect((await read(page)).backgroundSettings).toEqual({
    ...before.backgroundSettings,
    wallpaperOverlay: DEFAULT_WALLPAPER_OVERLAY,
    wallpaperBlur: DEFAULT_WALLPAPER_BLUR,
  });
  await expect(
    page.getByRole('button', { name: '恢复壁纸效果', exact: true }),
  ).toBeDisabled();
  expect(await preview!.evaluate((node) => node.isConnected)).toBe(true);
  for (const selector of [
    '[data-testid=canvas-background]',
    '.home-preview-canvas [data-home-wallpaper]',
  ]) {
    await expect(page.locator(selector)).toHaveCSS('filter', 'none');
    await expect(page.locator(selector)).toHaveCSS(
      '--wallpaper-overlay-strength',
      '50',
    );
  }
  await page.getByLabel('上传壁纸文件').setInputFiles({
    name: 'bad.png',
    mimeType: 'image/png',
    buffer: Buffer.from('invalid'),
  });
  await expect(page.getByText(/未更换壁纸，原背景仍在使用/)).toBeVisible();
  expect((await read(page)).backgroundSettings.wallpaperId).toBe(
    saved.wallpaperId,
  );
  await page.screenshot({
    path: `.output/settings-feedback/${info.project.name}-wallpaper-effects.png`,
  });
  await page.setViewportSize({ width: 390, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page
    .getByRole('button', { name: '恢复壁纸效果', exact: true })
    .scrollIntoViewIfNeeded();
  for (const name of ['恢复壁纸效果', '恢复原图']) {
    const box = (await page
      .getByRole('button', { name, exact: true })
      .boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
  }
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: `.output/settings-feedback/${info.project.name}-wallpaper-effects-narrow.png`,
  });

  await nav(page, '名称与图标');
  await page
    .getByLabel('上传标签页图标')
    .setInputFiles({ name: 'test.png', mimeType: 'image/png', buffer });
  await expect
    .poll(async () => (await read(page)).identity?.favicon)
    .toBeTruthy();
  const identity = (await read(page)).identity;
  await page.getByLabel('上传标签页图标').setInputFiles({
    name: 'bad.png',
    mimeType: 'image/png',
    buffer: Buffer.from('invalid'),
  });
  await expect(page.getByText(/未更换图标，原图标仍在使用/)).toBeVisible();
  expect((await read(page)).identity).toEqual(identity);
  await page.getByRole('button', { name: '恢复图标', exact: true }).click();
  expect((await read(page)).identity).toEqual({ ...identity, favicon: null });
  expect((await read(page)).backgroundSettings.wallpaperId).toBe(
    saved.wallpaperId,
  );
});

async function mockAiSummary(page: Page, delayed = false) {
  await page.addInitScript(
    (delayed) => Reflect.set(window, 'summaryDelay', delayed),
    delayed,
  );
  await page.route('**/src/main.tsx*', async (route) => {
    const response = await route.fetch();
    const source = await response.text();
    const injection = `let configured=false; const listeners=new Set();
const notify=()=>listeners.forEach(fn=>fn());
window.summaryNotify=notify;
const testAi={configured:async()=>{window.summaryReads=(window.summaryReads||0)+1;if(window.summaryDelay)await new Promise(r=>window.resolveSummary=()=>{window.summaryDelay=false;r()});if(window.summaryFailure)throw Error('Isolated summary read failure');return configured},subscribe:fn=>{listeners.add(fn);return()=>listeners.delete(fn)},saveKey:async()=>{configured=true;notify()},deleteKey:async()=>{configured=false;notify()},test:async()=>{throw Error('Must not send a test request')},interpret:async()=>{throw Error('Must not send inference')}};\n`;
    await route.fulfill({
      response,
      body:
        injection +
        source.replace(
          /suggestionTransport:\s*["']same-origin["']/u,
          (match) => `${match}, aiService:testAi`,
        ),
    });
  });
}
for (const [width, height] of [
  [1440, 900],
  [390, 620],
] as const) {
  test(`Search and Pel settings fit their responsive layouts at ${width}px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({
      reducedMotion: width === 390 ? 'reduce' : 'no-preference',
    });
    await mockAiSummary(page);
    await seed(page, { themeMode: 'dark' });
    await settings(page);

    const measure = async (label: string) => {
      const viewport = page.getByRole('region', { name: label, exact: true });
      return viewport
        .locator('.settings-margin-row')
        .first()
        .locator('section')
        .first()
        .evaluate((node) => {
          const area = node.closest<HTMLElement>(
            '[data-slot=scroll-area-viewport]',
          )!;
          const style = getComputedStyle(area);
          const available =
            area.clientWidth -
            parseFloat(style.paddingLeft) -
            parseFloat(style.paddingRight);
          const { x, y, width } = node.getBoundingClientRect();
          return {
            x,
            y,
            width,
            available,
            overflow: area.scrollWidth - area.clientWidth,
            documentOverflow: document.documentElement.scrollWidth - innerWidth,
          };
        });
    };
    const screenshot = (name: string) =>
      page.screenshot({
        path: `.output/ai-settings-polish/${info.project.name}-${width}x${height}-${name}.png`,
      });

    await nav(page, '搜索设置');
    const search = await measure('搜索设置内容');
    expect(search.width).toBeLessThanOrEqual(
      Math.min(search.available, 800) + 1,
    );
    expect(search.overflow).toBe(0);
    expect(search.documentOverflow).toBe(0);
    const tableFrame = page
      .getByRole('list', { name: '已启用搜索引擎' })
      .locator('../../..');
    await expect(tableFrame).toBeVisible();
    const table = (await tableFrame.boundingBox())!;
    expect(table.x).toBe(search.x);
    expect(table.width).toBe(search.width);
    await screenshot('search');
    const searchViewport = page.getByRole('region', { name: '搜索设置内容' });
    const scroll = await searchViewport.evaluate((node) => {
      node.scrollTop = 80;
      return node.scrollTop;
    });
    if (width === 390) expect(scroll).toBeGreaterThan(0);

    await nav(page, 'Pel');
    const ai = await measure('Pel 设置内容');
    expect(ai.x).toBe(search.x);
    expect(ai.y).toBe(search.y);
    expect(ai.overflow).toBe(0);
    expect(ai.documentOverflow).toBe(0);
    const aiBody = page
      .getByRole('region', { name: 'Pel 设置内容' })
      .locator('.settings-margin-layout');

    const serviceCard = (await aiBody
      .locator('[data-ai-service-card]')
      .boundingBox())!;
    expect(serviceCard.x).toBe(table.x);
    expect(serviceCard.width).toBe(ai.width);
    const keyInput = aiBody.getByLabel('DeepSeek API Key', { exact: true });
    await expect(keyInput).toBeVisible();
    const input = (await keyInput.boundingBox())!;
    expect(input.x - serviceCard.x).toBeCloseTo(
      serviceCard.x + serviceCard.width - (input.x + input.width),
      0,
    );
    const privacy = (await aiBody
      .getByRole('region', { name: '数据与隐私' })
      .boundingBox())!;
    expect(privacy.x).toBe(ai.x);
    expect(privacy.width).toBe(ai.width);
    await screenshot('ai-unconfigured');

    await keyInput.fill('test-only-fake-key');
    const saveKey = aiBody.getByRole('button', { name: '保存 Key' });
    await saveKey.click();
    await expect(aiBody.getByText('DeepSeek · 已保存 Key')).toBeVisible();
    await expect(keyInput).toBeHidden();
    await expect(saveKey).toBeHidden();
    await screenshot('ai-configured');
    const replace = aiBody.getByRole('button', { name: '更换 Key' });
    await replace.press('Enter');
    await expect(keyInput).toBeFocused();
    await expect(keyInput).toHaveValue('');
    const expanded = (await keyInput.boundingBox())!;
    expect(expanded.x).toBe(input.x);
    expect(expanded.width).toBe(input.width);
    await screenshot('ai-replace');
    await keyInput.fill('unsaved-key-draft');
    await nav(page, '搜索设置');
    expect(await searchViewport.evaluate((node) => node.scrollTop)).toBe(
      scroll,
    );
    await nav(page, 'Pel');
    await expect(keyInput).toBeHidden();
    await replace.press('Enter');
    await expect(keyInput).toHaveValue('');
  });
}

for (const [width, themeMode] of [
  [1440, 'dark'],
  [390, 'light'],
] as const) {
  test(`AI settings shortcut defers through composition and preserves the draft at ${width}px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({
      reducedMotion: width === 390 ? 'reduce' : 'no-preference',
    });
    let requests = 0;
    await page.route('https://api.deepseek.com/**', (route) => {
      requests++;
      return route.abort();
    });
    await mockAiSummary(page);
    await seed(page, { themeMode });
    const assistant = page.locator('[data-mode-switch]').getByRole('button', {
      name: 'Pel',
      exact: true,
    });
    if (!(await assistant.isVisible()))
      await page
        .getByRole('button', { name: '打开资源导航', exact: true })
        .click();
    await assistant.click();
    await expect(page.getByTestId('primary-island')).toHaveAttribute(
      'data-morphing',
      'false',
    );
    const composer = page.getByRole('textbox', {
      name: '管理请求',
      exact: true,
    });
    await expect(composer).toBeFocused();
    const instance = await page.locator('[data-ai-assistant]').elementHandle();
    const shortcut = page.locator('.ai-composer').getByRole('button', {
      name: '前往 Pel 设置',
      exact: true,
    });
    await expect(shortcut).toBeVisible();
    await page.screenshot({
      path: `.output/ai-settings-migration/${info.project.name}-${width}-ai-unconfigured.png`,
    });
    await composer.fill('保留的草稿');
    await composer.dispatchEvent('compositionstart');
    await shortcut.click();
    await expect(page.getByTestId('primary-island')).toHaveAttribute(
      'data-mode',
      'ai',
    );
    await composer.dispatchEvent('compositionend');
    await expect(
      page.getByRole('heading', { name: 'Pel', exact: true }),
    ).toBeFocused();
    const area = page.getByRole('region', { name: 'Pel 设置内容' });
    const field = area.getByLabel('DeepSeek API Key', { exact: true });
    await expect(area).toContainText('尚未保存 Key');
    await expect(area).not.toContainText('修改会自动保存');
    await page.screenshot({
      path: `.output/ai-settings-migration/${info.project.name}-${width}-ai-settings.png`,
    });
    await field.fill('test-only-fake-key');
    await area.getByRole('button', { name: '保存 Key', exact: true }).click();
    await expect(field).toBeHidden();
    await expect(area).toContainText('已保存 Key');
    await expect(page.getByTestId('primary-island')).toHaveAttribute(
      'data-mode',
      'settings',
    );
    await openAiFromSettings(page);
    await expect(composer).toHaveValue('保留的草稿');
    await expect(shortcut).toBeHidden();
    await settings(page);
    await expect(
      page.getByRole('heading', { name: 'Pel', exact: true }),
    ).toBeFocused();
    await deleteAiKey(page);
    await expect(area).toContainText('尚未保存 Key');
    await openAiFromSettings(page);
    await expect(composer).toHaveValue('保留的草稿');
    await expect(shortcut).toBeVisible();
    expect(await instance!.evaluate((node) => node.isConnected)).toBe(true);
    expect(requests).toBe(0);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  });
}

test('AI configuration summary distinguishes loading and failure from unconfigured and does not poll', async ({
  page,
}) => {
  await mockAiSummary(page, true);
  await seed(page);
  await settings(page);
  await nav(page, 'Pel');
  const entry = page.getByRole('region', { name: 'Pel 设置内容' });
  await expect(entry).toContainText('正在读取本地 API Key');
  await page.evaluate(() => {
    Reflect.set(window, 'summaryFailure', true);
    Reflect.get(window, 'resolveSummary')();
  });
  await expect(entry).toContainText('无法读取本地 API Key');
  await page.evaluate(() => {
    Reflect.set(window, 'summaryFailure', false);
    Reflect.get(window, 'summaryNotify')();
  });
  await expect(entry).toContainText('尚未保存 Key');
  const reads = await page.evaluate(() => Reflect.get(window, 'summaryReads'));
  await nav(page, '搜索设置');
  await nav(page, '名称与图标');
  expect(await page.evaluate(() => Reflect.get(window, 'summaryReads'))).toBe(
    reads,
  );
  await returnHome(page);
});

test('completed wallpaper processing never claims preference persistence after a failed write', async ({
  page,
}, info) => {
  await seed(page);
  await settings(page);
  await page.getByRole('radio', { name: '壁纸', exact: true }).click();
  const before = await read(page);
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'oripel:preferences:v2')
        throw new DOMException('test quota', 'QuotaExceededError');
      return original.call(this, key, value);
    };
    Reflect.set(window, 'retryWallpaperWrites', () => {
      Storage.prototype.setItem = original;
    });
  });
  await page.getByLabel('上传壁纸文件').setInputFiles({
    name: 'pending.png',
    mimeType: 'image/png',
    buffer: await image(page),
  });
  await expect(
    page.getByText('壁纸文件已处理并在本页应用。', { exact: true }),
  ).toBeVisible();
  await expect(page.getByTestId('preference-save-notice')).toContainText(
    '部分修改尚未保存',
  );
  await expect(page.locator('#settings-page-appearance')).not.toContainText(
    '壁纸已保存并应用',
  );
  expect((await read(page)).backgroundSettings).toEqual(
    before.backgroundSettings,
  );
  await expect(page.getByTestId('canvas-background')).toHaveCSS(
    'background-image',
    /blob:/,
  );
  await page.screenshot({
    path: `.output/settings-feedback/${info.project.name}-upload-pending.png`,
  });
  await page.evaluate(() => Reflect.get(window, 'retryWallpaperWrites')());
  await page
    .getByTestId('preference-save-notice')
    .getByRole('button', { name: '重试保存', exact: true })
    .click();
  await expect(page.getByTestId('preference-save-notice')).toHaveCount(0);
  expect((await read(page)).backgroundSettings.mode).toBe('wallpaper');
});

test('Web AI settings show the extension-only boundary', async ({ page }) => {
  await seed(page);
  await settings(page);
  await nav(page, 'Pel');
  await expect(page.getByTestId('primary-island')).toHaveAttribute(
    'data-mode',
    'settings',
  );
  await expect(
    page
      .getByRole('region', { name: 'Pel 设置内容', exact: true })
      .getByText(
        'Web 仅作开发预览。请在浏览器扩展中配置 API Key 并使用 Pel。',
        { exact: true },
      ),
  ).toBeVisible();
  await expect(
    page.getByLabel('DeepSeek API Key', { exact: true }),
  ).toBeHidden();
  await expect(
    page.getByRole('button', { name: '保存 Key', exact: true }),
  ).toBeHidden();
  await expect(page.locator('[data-settings-page=ai]')).toHaveAttribute(
    'data-active',
    'true',
  );
});
