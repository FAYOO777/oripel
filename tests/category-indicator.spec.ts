import { expect, test } from '@playwright/test';
import { compactNavigation, useNavigationFixture } from './navigation-fixture';

test.beforeEach(async ({ page }) => {
  await useNavigationFixture(page, {
    ...compactNavigation,
    categories: compactNavigation.categories.map((category, index) => ({
      ...category,
      name: ['Alpha', 'Beta', 'Gamma'][index]!,
    })),
  });
  await page.goto('/');
  await page.evaluate(() => document.fonts.ready);
  // Keep the fixture fractional even when an engine rounds a glyph run to pixels.
  await page.addStyleTag({
    content: '.category-tabs [data-category] { padding-inline: 10.125px; }',
  });
});

test('fractional category geometry preserves the visible 450ms capsule slide', async ({
  page,
}, info) => {
  const pill = page.locator('[data-category-indicator]');
  const target = page.getByRole('tab', { name: 'Beta', exact: true });
  const initial = (await pill.boundingBox())!;
  const destination = (await target.boundingBox())!;
  // English glyph metrics expose the CSSOM rounding hidden by equal-width CJK tabs.
  expect(
    Math.abs(destination.width - Math.round(destination.width)),
  ).toBeGreaterThan(0.001);
  const probe = await pill.evaluateHandle((node) => {
    const records: {
      duration: number;
      canceled: boolean;
      finished: boolean;
    }[] = [];
    const original = Element.prototype.animate;
    Element.prototype.animate = function (...args) {
      const animation = original.apply(this, args);
      if (this === node) {
        const record = {
          duration: Number(animation.effect!.getTiming().duration),
          canceled: false,
          finished: false,
        };
        records.push(record);
        animation.addEventListener('cancel', () => (record.canceled = true));
        animation.addEventListener('finish', () => (record.finished = true));
      }
      return animation;
    };
    const start = performance.now();
    const frames: { at: number; x: number; width: number }[] = [];
    const done = new Promise<{
      frames: typeof frames;
      records: typeof records;
    }>((resolve) => {
      function sample() {
        const bounds = node.getBoundingClientRect();
        frames.push({
          at: performance.now() - start,
          x: bounds.x,
          width: bounds.width,
        });
        if (performance.now() - start < 750) requestAnimationFrame(sample);
        else {
          Element.prototype.animate = original;
          resolve({ frames, records });
        }
      }
      requestAnimationFrame(sample);
    });
    return { done };
  });
  await target.click();
  const result = await probe.evaluate((probe) => probe.done);
  await probe.dispose();
  await info.attach('fractional category capsule frames', {
    body: JSON.stringify(result, null, 2),
    contentType: 'application/json',
  });
  expect(result.records).toEqual([
    { duration: 450, canceled: false, finished: true },
  ]);
  expect(
    result.frames.some(
      (frame) => frame.x > initial.x + 1 && frame.x < destination.x - 1,
    ),
  ).toBe(true);
  await expect(target).toHaveAttribute('data-state', 'active');
  await expect(page.locator('[data-category-pane]')).toHaveAttribute(
    'data-category-pane',
    'design',
  );
  expect((await pill.boundingBox())!.x).toBeCloseTo(destination.x, 2);
  expect((await pill.boundingBox())!.width).toBeCloseTo(destination.width, 2);
});

test('fractional capsule retargets on rapid selection and settles with reduced motion', async ({
  page,
}) => {
  const pill = page.locator('[data-category-indicator]');
  const alpha = page.getByRole('tab', { name: 'Alpha', exact: true });
  const beta = page.getByRole('tab', { name: 'Beta', exact: true });
  const gamma = page.getByRole('tab', { name: 'Gamma', exact: true });
  const start = (await alpha.boundingBox())!;
  const end = (await gamma.boundingBox())!;
  await gamma.click();
  await expect
    .poll(async () => {
      const bounds = (await pill.boundingBox())!;
      return bounds.x > start.x + 1 && bounds.x < end.x - 1;
    })
    .toBe(true);
  await beta.click();
  await alpha.click();
  await expect(page.locator('[data-category-viewport]')).toHaveAttribute(
    'data-phase',
    'idle',
  );
  await expect
    .poll(() => pill.evaluate((node) => node.getAnimations().length))
    .toBe(0);
  await expect(alpha).toHaveAttribute('data-state', 'active');
  expect((await pill.boundingBox())!.x).toBeCloseTo(start.x, 2);

  await gamma.click();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect
    .poll(() => pill.evaluate((node) => node.getAnimations().length))
    .toBe(0);
  await expect(page.locator('[data-category-viewport]')).toHaveAttribute(
    'data-phase',
    'idle',
  );
  expect((await pill.boundingBox())!.x).toBeCloseTo(end.x, 2);
  await beta.focus();
  await page.keyboard.press('Enter');
  await expect(beta).toHaveAttribute('data-state', 'active');
  expect((await pill.boundingBox())!.x).toBeCloseTo(
    (await beta.boundingBox())!.x,
    2,
  );
});
