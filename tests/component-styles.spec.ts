import { writeFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

const evidence = process.env.LAB_EVIDENCE ?? '.output/oripel-style-20261111';
const ids = ['current', 'facet', 'soft'] as const;

test('同内容候选、双主题可读性、真实 Portal 和同步复原', async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/component-lab.html');
  const frame = (id: string) =>
    page.frameLocator(`[data-comparison="${id}"] iframe`);
  for (const id of ids)
    await expect(frame(id).getByLabel('网站名称', { exact: true })).toHaveValue(
      '灵感收集',
    );
  const baseline = () =>
    frame('current')
      .getByRole('button', { name: '添加网站', exact: true })
      .evaluate((node) => {
        const style = getComputedStyle(node);
        return {
          background: style.backgroundColor,
          color: style.color,
          radius: style.borderRadius,
          shadow: style.boxShadow,
        };
      });
  const before = await baseline();
  await frame('facet')
    .getByLabel('网站名称', { exact: true })
    .fill('Oripel 的灵感');
  await frame('soft')
    .getByLabel('网站网址', { exact: true })
    .fill('https://example.com');
  await frame('soft')
    .getByRole('switch', { name: '显示欢迎语', exact: true })
    .click();
  await frame('facet')
    .getByRole('radio', { name: '设计', exact: true })
    .click();
  await frame('soft')
    .getByRole('button', { name: /交互指南/ })
    .click();
  for (const id of ids) {
    await expect(frame(id).getByLabel('网站名称', { exact: true })).toHaveValue(
      'Oripel 的灵感',
    );
    await expect(
      frame(id).getByLabel('网站网址', { exact: true }),
    ).toHaveAttribute('aria-invalid', 'false');
    await expect(frame(id).getByRole('switch')).not.toBeChecked();
    await expect(
      frame(id).getByRole('radio', { name: '设计', exact: true }),
    ).toBeChecked();
    await expect(
      frame(id).getByRole('button', { name: /交互指南/ }),
    ).toHaveAttribute('aria-pressed', 'true');
  }
  await expect.poll(baseline).toEqual(before);
  await page.getByRole('button', { name: '复原小样演示', exact: true }).click();
  const colors = [];
  for (const theme of ['dark', 'light']) {
    if (theme === 'light')
      await page
        .getByRole('button', { name: '切换为浅色', exact: true })
        .click();
    for (const id of ids) {
      const sample = frame(id);
      await expect(sample.locator('html')).toHaveAttribute('data-theme', theme);
      await expect(sample.getByLabel('网站名称', { exact: true })).toHaveValue(
        '灵感收集',
      );
      if (id !== 'current') {
        const measured = await sample
          .locator('.experiment-samples')
          .evaluate((node) => {
            // Resolve the actual colors through the browser, including OKLCH.
            const canvas = document.createElement('canvas');
            canvas.width = canvas.height = 1;
            const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
            function rgb(color: string) {
              ctx.clearRect(0, 0, 1, 1);
              ctx.fillStyle = color;
              ctx.fillRect(0, 0, 1, 1);
              return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
            }
            function luminance(c: number[]) {
              return c
                .map((v) => {
                  const s = v / 255;
                  return s <= 0.04045
                    ? s / 12.92
                    : ((s + 0.055) / 1.055) ** 2.4;
                })
                .reduce(
                  (sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i]!,
                  0,
                );
            }
            function contrast(fg: string, bg: string) {
              const a = luminance(rgb(fg));
              const b = luminance(rgb(bg));
              return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
            }
            const root = getComputedStyle(document.documentElement);
            const value = (name: string) => root.getPropertyValue(name).trim();
            const input = getComputedStyle(
              node.querySelector('input[data-slot="input"]')!,
            );
            const button = getComputedStyle(
              node.querySelector('[data-variant="default"]')!,
            );
            const error = getComputedStyle(
              node.querySelector('#experiment-error')!,
            );
            const selected = node.querySelector('[aria-pressed="true"]')!;
            const selectedStyle = getComputedStyle(selected);
            const selectedMeta = getComputedStyle(
              selected.querySelector('.text-muted-foreground')!,
            );
            return {
              body: contrast(value('--foreground'), value('--background')),
              secondary: contrast(
                value('--muted-foreground'),
                value('--background'),
              ),
              selected: contrast(
                value('--foreground'),
                value('--lab-selected'),
              ),
              input: contrast(input.color, input.backgroundColor),
              primary: contrast(button.color, button.backgroundColor),
              error: contrast(error.color, value('--background')),
              selectedMeta: contrast(
                selectedMeta.color,
                selectedStyle.backgroundColor,
              ),
              focus: contrast(value('--ring'), value('--card')),
            };
          });
        colors.push({ id, theme, ...measured });
        for (const [role, ratio] of Object.entries(measured))
          expect(ratio, `${id}/${theme}/${role}`).toBeGreaterThanOrEqual(
            role === 'focus' ? 3 : 4.5,
          );
      }
      for (const [name, role] of [
        ['操作菜单', 'menu'],
        ['收藏详情', 'dialog'],
        ['编辑网站', 'dialog'],
        ['目标分类', 'listbox'],
      ] as const) {
        const trigger = sample.getByRole(
          name === '目标分类' ? 'combobox' : 'button',
          { name, exact: true },
        );
        await trigger.click();
        const overlay = sample.getByRole(role);
        await expect(overlay).toBeVisible();
        expect(
          await overlay.evaluate(
            (node) => node.closest('.experiment-samples') === null,
          ),
        ).toBe(true);
        if (name === '目标分类') {
          await page.keyboard.press('ArrowDown');
          await page.keyboard.press('Enter');
          await expect(overlay).toBeHidden();
        } else {
          await page.keyboard.press('Tab');
          await page.keyboard.press('Escape');
          await expect(overlay).toBeHidden();
        }
        if (name === '操作菜单')
          await expect(
            sample.locator('[data-slot="dropdown-menu-content"]'),
          ).toHaveCount(0);
        await expect(trigger).toBeFocused();
      }
      const tip = sample.getByRole('button', { name: '悬停提示', exact: true });
      await tip.focus();
      await expect(sample.getByRole('tooltip')).toBeVisible();
      await tip.press('Escape');
      await expect(sample.getByRole('tooltip')).toBeHidden();
      const input = sample.getByLabel('网站名称', { exact: true });
      await input.press('Tab');
      const focused = sample.getByLabel('网站网址', { exact: true });
      await expect(focused).toBeFocused();
      expect(
        await focused.evaluate(
          (node) =>
            parseFloat(getComputedStyle(node).outlineWidth) > 0 ||
            getComputedStyle(node).boxShadow !== 'none',
        ),
      ).toBe(true);
      const button = sample.getByRole('button', {
        name: '添加网站',
        exact: true,
      });
      if (id !== 'current') {
        const bounds = await button.boundingBox();
        await button.hover();
        const hover = await button.evaluate(
          (node) => getComputedStyle(node).boxShadow,
        );
        await page.mouse.down();
        await expect
          .poll(() =>
            button.evaluate((node) => getComputedStyle(node).boxShadow),
          )
          .not.toBe(hover);
        await page.mouse.up();
        const after = (await button.boundingBox())!;
        expect(after.width).toBe(bounds!.width);
        expect(after.height).toBe(bounds!.height);
      }
      await button.click();
      await expect(sample.getByRole('status')).toContainText('已添加');
      await expect(
        sample.getByRole('button', { name: '暂不可用', exact: true }),
      ).toBeDisabled();
    }
    await page.locator('#experiments').screenshot({
      path: `${evidence}/${info.project.name}-comparison-${theme}.png`,
    });
    await page
      .getByRole('button', { name: '展开浮层对照', exact: true })
      .click();
    for (const id of ids)
      await expect(frame(id).getByRole('dialog')).toBeVisible();
    await page.locator('#experiments').screenshot({
      path: `${evidence}/${info.project.name}-popovers-${theme}.png`,
    });
    await page
      .getByRole('button', { name: '收起浮层对照', exact: true })
      .click();
  }
  await writeFile(
    `${evidence}/${info.project.name}-contrast.json`,
    JSON.stringify(colors, null, 2),
  );
  expect(errors).toEqual([]);
});

test('单一真实产品、候选切换保留状态、宽窄布局与 reduced-motion', async ({
  page,
}, info) => {
  await page.goto('/component-lab.html');
  const product = page.frameLocator('.lab-product');
  const search = product.getByRole('combobox', {
    name: '搜索或输入网址',
    exact: true,
  });
  await search.fill('React');
  const initial = await search.evaluate((node) => {
    (node as HTMLElement).dataset.preserved = 'yes';
    return node.getBoundingClientRect().width;
  });
  for (const id of ['facet', 'soft', 'current']) {
    const label = {
      current: '当前 · 基线',
      facet: 'A · 棱面',
      soft: 'B · 软屿',
    }[id]!;
    await page
      .getByRole('group', { name: '完整岛屿风格', exact: true })
      .getByRole('button', { name: label, exact: true })
      .click();
    await expect(product.locator('html')).toHaveAttribute('data-lab-style', id);
    await expect(search).toHaveValue('React');
    await expect(search).toHaveAttribute('data-preserved', 'yes');
    expect(
      await search.evaluate((node) => node.getBoundingClientRect().width),
    ).toBeCloseTo(initial, 0);
  }
  await page.getByRole('button', { name: '设置 / 形变', exact: true }).click();
  await expect(product.getByTestId('primary-island')).toHaveAttribute(
    'data-morphing',
    'false',
  );
  await product.getByRole('button', { name: '书签', exact: true }).click();
  await expect(
    product.getByRole('list', { name: '书签管理树', exact: true }),
  ).toBeVisible();
  const tree = product.getByRole('list', { name: '书签管理树', exact: true });
  const folder = tree.getByRole('button', { name: '书签工具栏', exact: true });
  if ((await folder.getAttribute('aria-expanded')) === 'false')
    await folder.click();
  for (const [id, label] of [
    ['facet', 'A · 棱面'],
    ['soft', 'B · 软屿'],
  ] as const) {
    await page
      .getByRole('group', { name: '完整岛屿风格', exact: true })
      .getByRole('button', { name: label, exact: true })
      .click();
    await expect(
      product.getByRole('list', { name: '书签管理树', exact: true }),
    ).toBeVisible();
    await expect(folder).toHaveAttribute('aria-expanded', 'true');
    await page.locator('#islands').screenshot({
      path: `${evidence}/${info.project.name}-${id}-product.png`,
    });
  }
  await page.getByLabel('展示区域宽度', { exact: true }).click();
  await page.getByRole('option', { name: '窄屏 · 390px', exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect
    .poll(() =>
      page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    )
    .toBe(true);
  for (const id of ids) {
    const sample = page.frameLocator(`[data-comparison="${id}"] iframe`);
    expect(
      await sample
        .locator('html')
        .evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    ).toBe(true);
    await sample.getByRole('button', { name: '编辑网站', exact: true }).click();
    const dialog = sample.getByRole('dialog');
    await expect(dialog).toBeVisible();
    const bounds = (await dialog.boundingBox())!;
    expect(bounds.width).toBeLessThan(390);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await page.locator(`[data-comparison="${id}"]`).screenshot({
      path: `${evidence}/${info.project.name}-${id}-narrow.png`,
    });
  }
  expect(
    await product
      .locator('html')
      .evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBe(true);
  await page.getByRole('button', { name: 'AI / 形变', exact: true }).click();
  await expect(product.getByTestId('primary-island')).toHaveAttribute(
    'data-mode',
    'ai',
  );
  await expect(product.getByTestId('primary-island')).toHaveAttribute(
    'data-morphing',
    'false',
  );
});
