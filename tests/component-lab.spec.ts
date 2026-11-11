import { writeFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

const evidence =
  process.env.LAB_EVIDENCE ??
  `.output/component-lab-20261110/${process.env.LAB_RUN ?? 'local'}`;

test('平铺样本、输入选择、弹层键盘和保存反馈', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.goto('/component-lab.html');
  await expect(
    page.getByRole('heading', { name: '组件拆解台', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: '组件拆解台', exact: true }),
  ).toBeInViewport();
  expect(await page.locator('main > section').count()).toBe(10);
  await page.getByLabel('网站名称', { exact: true }).fill('我的演示');
  await expect(page.getByLabel('网站名称', { exact: true })).toHaveValue(
    '我的演示',
  );
  await page.getByLabel('演示网址', { exact: true }).fill('不合法网址');
  await expect(page.getByLabel('演示网址', { exact: true })).toHaveAttribute(
    'aria-invalid',
    'true',
  );
  await page
    .getByLabel('演示网址', { exact: true })
    .fill('https://example.com/new');
  await expect(page.getByLabel('演示网址', { exact: true })).toHaveAttribute(
    'aria-invalid',
    'false',
  );
  const toggle = page.getByRole('switch', { name: '显示欢迎语', exact: true });
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  const slider = page.getByRole('slider', { name: '演示强度', exact: true });
  await slider.focus();
  await slider.press('ArrowRight');
  await expect(slider).toHaveAttribute('aria-valuenow', '36');
  const select = page.getByLabel('目标分类', { exact: true });
  await select.click();
  await page.getByRole('option', { name: '设计参考', exact: true }).click();
  await expect(select).toContainText('设计参考');
  for (const [label, role] of [
    ['打开对话框', 'dialog'],
    ['打开抽屉', 'dialog'],
    ['打开气泡', 'dialog'],
    ['打开菜单', 'menu'],
  ] as const) {
    const trigger = page.getByRole('button', { name: label, exact: true });
    await trigger.click();
    const overlay = page.getByRole(role);
    await expect(overlay).toBeVisible();
    await expect(overlay).toHaveCount(1);
    // Portals are mounted outside the specimen, with real focus and dismissal.
    expect(
      await overlay.evaluate((node) => node.closest('.lab-sample') === null),
    ).toBe(true);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Escape');
    await expect(overlay).toBeHidden();
    await expect(trigger).toBeFocused();
  }
  await expect(
    page.getByText('浏览器中还没有书签。', { exact: true }),
  ).toBeVisible();
  const tip = page.getByRole('button', { name: '悬停提示', exact: true });
  await tip.focus();
  await expect(page.getByRole('tooltip')).toBeVisible();
  await tip.press('Escape');
  await expect(page.getByRole('tooltip')).toBeHidden();
  await page.getByRole('button', { name: '模拟保存失败', exact: true }).click();
  await expect(page.getByTestId('preference-save-notice')).toContainText(
    '部分修改尚未保存',
  );
  await page.getByRole('button', { name: '重试保存', exact: true }).click();
  await expect(page.getByTestId('preference-save-notice')).toHaveCount(0);
  await page
    .getByRole('button', { name: '新建分类：灵感收集', exact: true })
    .click();
  await expect(page.getByText('仅本页演示数据', { exact: true })).toBeVisible();
  const sample = page.locator('.lab-sample').filter({
    has: page.getByRole('heading', { name: '分类标签与排序', exact: true }),
  });
  const tab = sample.getByRole('tab', { name: '日常', exact: true });
  const target = sample.getByRole('tab', { name: '空分类', exact: true });
  await tab.scrollIntoViewIfNeeded();
  const a = (await tab.boundingBox())!;
  const b = (await target.boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width - 2, b.y + b.height / 2, { steps: 12 });
  await page.mouse.up();
  await expect
    .poll(async () => sample.getByRole('tab').allTextContents())
    .toEqual(['设计参考', '空分类', '日常']);
  await page
    .getByRole('radio', { name: '使用壁纸 演示 · 冷色.png', exact: true })
    .click();
  await expect(
    page.getByRole('radio', { name: '使用壁纸 演示 · 冷色.png', exact: true }),
  ).toHaveAttribute('data-state', 'on');
  expect(errors).toEqual([]);
});

test('原尺寸岛屿、双主题、窄宽度、书签展开和 AI 确认', async ({
  page,
}, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.goto('/component-lab.html');
  const product = page.frameLocator('iframe.lab-product');
  await expect(product.getByTestId('primary-island')).toHaveAttribute(
    'data-mode',
    'home',
  );
  await page.screenshot({
    path: `${evidence}/${testInfo.project.name}-overview-dark.png`,
    fullPage: true,
  });
  await product.getByTestId('primary-island').evaluate((node) => {
    const samples: {
      t: number;
      width: number;
      morphing: string | undefined;
      homeOpacity: number;
      settingsOpacity: number;
    }[] = [];
    const observer = new MutationObserver(() => {
      if (node.getAttribute('data-mode') !== 'settings') return;
      observer.disconnect();
      const start = performance.now();
      const sample = () => {
        samples.push({
          t: performance.now() - start,
          width: node.getBoundingClientRect().width,
          morphing: (node as HTMLElement).dataset.morphing,
          homeOpacity: Number(
            getComputedStyle(node.querySelector('.primary-home')!).opacity,
          ),
          settingsOpacity: Number(
            getComputedStyle(node.querySelector('.primary-settings')!).opacity,
          ),
        });
        if (performance.now() - start < 1000) requestAnimationFrame(sample);
        else (node as HTMLElement).dataset.labMotion = JSON.stringify(samples);
      };
      sample();
    });
    observer.observe(node, {
      attributes: true,
      attributeFilter: ['data-mode'],
    });
  });
  await page
    .getByRole('button', { name: '回放搜索 → 设置', exact: true })
    .click();
  await expect(product.getByTestId('primary-island')).toHaveAttribute(
    'data-mode',
    'settings',
  );
  await expect(product.getByTestId('primary-island')).toHaveAttribute(
    'data-morphing',
    'false',
  );
  await expect
    .poll(() =>
      product.getByTestId('primary-island').getAttribute('data-lab-motion'),
    )
    .not.toBeNull();
  const motion = JSON.parse(
    (await product
      .getByTestId('primary-island')
      .getAttribute('data-lab-motion'))!,
  ) as {
    width: number;
    morphing: string;
    homeOpacity: number;
    settingsOpacity: number;
  }[];
  const firstWidth = motion[0]!.width;
  const finalWidth = motion.at(-1)!.width;
  expect(
    motion.some(
      (sample) =>
        sample.morphing === 'true' &&
        sample.width > Math.min(firstWidth, finalWidth) + 1 &&
        sample.width < Math.max(firstWidth, finalWidth) - 1,
    ),
  ).toBe(true);
  expect(
    motion.some((sample) => sample.homeOpacity > 0 && sample.homeOpacity < 1),
  ).toBe(true);
  expect(
    motion.some(
      (sample) => sample.settingsOpacity > 0 && sample.settingsOpacity < 1,
    ),
  ).toBe(true);
  await writeFile(
    `${evidence}/${testInfo.project.name}-motion.json`,
    JSON.stringify(motion, null, 2),
  );
  await page
    .locator('#islands')
    .screenshot({ path: `${evidence}/${testInfo.project.name}-settings.png` });
  await product.getByRole('button', { name: '书签', exact: true }).click();
  await expect(
    product.getByRole('heading', { name: '书签', exact: true }).first(),
  ).toBeVisible();
  const tree = product.getByRole('list', { name: '书签管理树', exact: true });
  const toolbar = tree.getByRole('button', { name: '书签工具栏', exact: true });
  if ((await toolbar.getAttribute('aria-expanded')) === 'false')
    await toolbar.click();
  await tree
    .getByRole('button', { name: '更多操作 组件资料', exact: true })
    .click();
  await product.getByRole('menuitem', { name: '编辑', exact: true }).click();
  const editor = product.getByRole('dialog', { name: '编辑书签', exact: true });
  await editor
    .getByRole('textbox', { name: '名称', exact: true })
    .fill('组件资料（演示改名）');
  await editor.getByRole('button', { name: '保存', exact: true }).click();
  await expect(editor).toBeHidden();
  await expect(
    tree.getByRole('button', {
      name: '更多操作 组件资料（演示改名）',
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    tree.getByRole('button', {
      name: '拖动 组件资料（演示改名）',
      exact: true,
    }),
  ).toBeEnabled();
  await page.getByRole('button', { name: 'AI / 形变', exact: true }).click();
  await expect(product.getByTestId('primary-island')).toHaveAttribute(
    'data-mode',
    'ai',
  );
  await expect(product.getByTestId('primary-island')).toHaveAttribute(
    'data-morphing',
    'false',
  );
  const composer = product.getByRole('textbox', {
    name: '管理请求',
    exact: true,
  });
  await composer.fill('新建分类');
  await product.getByRole('button', { name: '发送请求', exact: true }).click();
  await expect(
    product.getByRole('button', { name: '取消请求', exact: true }),
  ).toBeVisible();
  await expect(
    product.getByRole('heading', { name: /最终计划.*新建分类/ }),
  ).toBeVisible();
  await product
    .getByRole('button', { name: '确认并执行', exact: true })
    .click();
  await expect(
    product.getByText('执行成功', { exact: false }).first(),
  ).toBeVisible();
  await page
    .locator('#islands')
    .screenshot({ path: `${evidence}/${testInfo.project.name}-ai.png` });
  await page.getByRole('button', { name: '搜索 / 收起', exact: true }).click();
  await expect(product.getByTestId('primary-island')).toHaveAttribute(
    'data-mode',
    'home',
  );
  await expect(product.getByTestId('primary-island')).toHaveAttribute(
    'data-morphing',
    'false',
  );
  const homeToolbar = product.getByRole('button', {
    name: '书签工具栏',
    exact: true,
  });
  if ((await homeToolbar.getAttribute('aria-expanded')) === 'false')
    await homeToolbar.click();
  const folder = product.getByRole('button', { name: '设计资料', exact: true });
  await folder.click();
  await expect(folder).toHaveAttribute('aria-expanded', 'true');
  await expect(
    product.getByRole('link', { name: '交互指南 1', exact: true }),
  ).toBeVisible();
  const separator = product.getByRole('separator');
  const bar = (await separator.boundingBox())!;
  const before = bar.y;
  await page.mouse.move(bar.x + bar.width / 2, bar.y + bar.height / 2);
  await page.mouse.down();
  await page.mouse.move(bar.x + bar.width / 2, bar.y - 60, { steps: 10 });
  await page.mouse.up();
  expect((await separator.boundingBox())!.y).toBeLessThan(before - 30);
  await page.getByRole('button', { name: '切换为浅色', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(product.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.screenshot({
    path: `${evidence}/${testInfo.project.name}-overview-light.png`,
    fullPage: true,
  });
  await page.getByLabel('展示区域宽度', { exact: true }).click();
  await page.getByRole('option', { name: '窄屏 · 390px', exact: true }).click();
  await expect
    .poll(async () => (await page.locator('main').boundingBox())!.width)
    .toBe(390);
  expect(
    (await page.locator('iframe.lab-product').boundingBox())!.width,
  ).toBeLessThan(390);
  await expect(page.getByRole('listbox')).toBeHidden();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByRole('button', { name: '设置 / 形变', exact: true }).click();
  await expect(product.getByTestId('primary-island')).toHaveAttribute(
    'data-mode',
    'settings',
  );
  await expect(product.getByTestId('primary-island')).toHaveAttribute(
    'data-morphing',
    'false',
  );
  await expect(product.getByRole('dialog')).toHaveCount(0);
  expect(
    await product
      .locator('html')
      .evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBe(true);
  await page
    .locator('#islands')
    .screenshot({ path: `${evidence}/${testInfo.project.name}-narrow.png` });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(() =>
      page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    )
    .toBe(true);
  expect(errors).toEqual([]);
});

test('内存隔离、搜索导航拦截与正式首页入口', async ({ context, page }) => {
  const external: string[] = [];
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (!['127.0.0.1', 'localhost'].includes(url.hostname)) {
      external.push(url.href);
      await route.abort();
    } else await route.continue();
  });
  await context.route('**/__storage-probe', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><title>isolated storage probe</title>',
    }),
  );
  // A deliberately separate same-origin document writes a sentinel into native
  // Storage. The lab must not read it or write through it, including in iframe.
  await page.goto('/__storage-probe');
  await page.evaluate(() => {
    localStorage.setItem(
      'fff-start:preferences:v2',
      JSON.stringify({
        schemaVersion: 2,
        secretMarker: 'untouched',
        themeMode: 'light',
      }),
    );
  });
  const sentinel = await page.evaluate(() =>
    localStorage.getItem('fff-start:preferences:v2'),
  );
  await page.goto('/component-lab.html');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('body')).not.toContainText('untouched');
  const search = page
    .locator('#forms')
    .getByRole('combobox', { name: '搜索或输入网址', exact: true });
  await search.fill('https://example.com');
  await search.press('Enter');
  await expect(page.getByRole('status').first()).toContainText(
    '已拦截演示导航',
  );
  await page.getByRole('link', { name: '演示网站链接', exact: true }).click();
  expect(page.url()).toContain('/component-lab.html');
  expect(
    await page.evaluate(async () => {
      try {
        await fetch('https://example.com/no-request');
        return false;
      } catch {
        return true;
      }
    }),
  ).toBe(true);
  await page.getByRole('button', { name: '模拟保存失败', exact: true }).click();
  await page.getByRole('button', { name: '重试保存', exact: true }).click();
  const nativePage = await context.newPage();
  await nativePage.goto('/__storage-probe');
  expect(
    await nativePage.evaluate(() =>
      localStorage.getItem('fff-start:preferences:v2'),
    ),
  ).toBe(sentinel);
  await nativePage.close();
  expect(external).toEqual([]);
  await page.goto('/');
  await expect(page).toHaveURL(/component-lab\.html$/);
  // Actual ordinary Vite configuration, on another task-owned loopback port.
  await page.goto('http://127.0.0.1:5188/');
  await expect(
    page.getByRole('combobox', { name: '搜索或输入网址', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: '设置', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: '组件拆解台', exact: true }),
  ).toHaveCount(0);
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await expect(page.getByTestId('primary-island')).toHaveAttribute(
    'data-mode',
    'settings',
  );
  await expect(page.getByTestId('primary-island')).toHaveAttribute(
    'data-morphing',
    'false',
  );
});
