import { writeFile } from 'node:fs/promises';
import { test, expect, type Page } from './app-test';
import {
  DEFAULT_PREFERENCES,
  PREFERENCES_KEY,
} from '../packages/core/src/preferences';
import {
  DEFAULT_GREETING_SETTINGS,
  type GreetingState,
  holidayGreetingText,
  parseGreetingSettings,
  resolveGreeting,
} from '../packages/core/src/greeting';
import { createPreferencesStore } from '../packages/core/src/preferences-storage';
import { returnHome } from './settings-helpers';
import { greetingControls, openGreetingSettings } from './greeting-helpers';

// Deterministic runner zone: day-key and accent boundaries are compared with
// device-local dates (Asia/Shanghai), matching the documented contract.
test.use({ locale: 'zh-CN', timezoneId: 'Asia/Shanghai' });

const DAILY_RUNTIME_KEY = 'oripel:greeting:daily';
const heading = (page: Page) =>
  page.locator('[data-search-background] > [data-home-greeting]');
const preview = (page: Page) =>
  page.locator('.home-preview-canvas [data-home-greeting]');
const homeDate = (page: Page) =>
  page.locator('[data-search-background] > .greeting-date');
const searchInput = (page: Page) =>
  page.getByRole('combobox', { name: '搜索或输入网址' });
const DAILY_TEXT = /^(欢迎回来。|今天想做点什么？|新的一页。)$/;

async function chooseBirthday(
  page: Page,
  name: '生日月份' | '生日日期',
  value: string,
) {
  if (!value) {
    const clear = page.getByRole('button', { name: '清除', exact: true });
    if (await clear.isVisible()) await clear.click();
    return;
  }
  await page.getByRole('combobox', { name, exact: true }).click();
  await expect(page.getByRole('listbox')).toBeVisible();
  const text = `${value} ${name === '生日月份' ? '月' : '日'}`;
  await page.getByRole('option', { name: text, exact: true }).click();
  await expect(page.getByRole('listbox')).toBeHidden();
}

interface SeedPatch {
  [key: string]: unknown;
}

async function seed(
  page: Page,
  greetingPatch: SeedPatch = {},
  date = '2026-11-07T09:00:00',
) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // Everything the injected script needs must arrive as arguments: the init
  // script body runs bare in the page and cannot see test-side imports.
  await page.addInitScript(
    ({ key, defaults, greetingPatch, date }) => {
      if (localStorage.getItem(key) === null)
        localStorage.setItem(
          key,
          JSON.stringify({
            ...defaults,
            greetingSettings: {
              ...defaults.greetingSettings,
              ...greetingPatch,
            },
            schemaVersion: 2,
          }),
        );
      window.__fff_greeting_now = new Date(date);
    },
    {
      key: PREFERENCES_KEY,
      defaults: {
        ...DEFAULT_PREFERENCES,
        onlineSuggestions: false,
        greetingSettings: { ...DEFAULT_GREETING_SETTINGS },
      },
      greetingPatch: { ...greetingPatch },
      date,
    },
  );
  await page.goto('/');
}

async function savedGreeting(page: Page) {
  const raw = await page.evaluate(
    (key) => localStorage.getItem(key) ?? 'null',
    PREFERENCES_KEY,
  );
  return JSON.parse(raw).greetingSettings;
}

async function savedRuntime(page: Page) {
  const raw = await page.evaluate(
    () => localStorage.getItem('oripel:greeting:daily') ?? 'null',
    null,
  );
  return JSON.parse(raw);
}

// ---------------------------------------------------------------------------
// Core semantics (pure, no browser): the sentence library, nickname
// composition, day-boundary avoidance and the persisted-value validity rules.
// ---------------------------------------------------------------------------

test('daily nickname composition keeps one sentence-ending punctuation', () => {
  const composedFor = (base: string, nickname: string): string => {
    if (!nickname) return base;
    if (base === '欢迎回来。') return `欢迎回来，${nickname}。`;
    if (base === '今天想做点什么？') return `${nickname}，今天想做点什么？`;
    return base;
  };
  for (const nickname of ['小鱼', 'agnosis', '🐟鱼']) {
    // All time-of-day segments insert the nickname before the final 。.
    for (const hour of [0, 3, 5, 11, 12, 17, 18, 23]) {
      const date = new Date(2026, 10, 7, hour, 0, 0);
      const result = resolveGreeting(
        { ...DEFAULT_GREETING_SETTINGS, nickname },
        date,
        { consumeAccent: true },
      );
      expect(result.greeting.text).toMatch(new RegExp(`，${nickname}。$`));
      expect(result.greeting.text.endsWith(`。，${nickname}。`)).toBe(false);
    }
    // Birthday and new year use the same single punctuation rule.
    const birthday = resolveGreeting(
      {
        ...DEFAULT_GREETING_SETTINGS,
        nickname,
        timeOfDayEnabled: false,
        birthday: { month: 11, day: 7 },
      },
      new Date(2026, 10, 7, 9),
      { consumeAccent: true },
    );
    expect(birthday.greeting.text).toBe(`生日快乐，${nickname}。`);
    const newYear = resolveGreeting(
      {
        ...DEFAULT_GREETING_SETTINGS,
        nickname,
        birthday: null,
        newYearEnabled: true,
      },
      new Date(2027, 0, 1, 9),
      { consumeAccent: true },
    );
    expect(newYear.greeting.text).toBe(`新年好，${nickname}。`);
    // The three daily sentences keep their documented shapes, exactly one of
    // which changes position instead of appending a name.
    for (let day = 0; day < 6; day++) {
      const date = new Date(2027, 2, 1 + day, 9);
      const plain = resolveGreeting(
        { ...DEFAULT_GREETING_SETTINGS, nickname: '', timeOfDayEnabled: false },
        date,
        { existingState: null },
      ).greeting.text;
      const composed = resolveGreeting(
        { ...DEFAULT_GREETING_SETTINGS, nickname, timeOfDayEnabled: false },
        date,
        { existingState: null },
      ).greeting.text;
      expect(composed).toBe(composedFor(plain, nickname));
    }
  }
});

test('adjacent daily sentences never repeat through month, year and leap bounds', () => {
  const settings = { ...DEFAULT_GREETING_SETTINGS, timeOfDayEnabled: false };
  let previous: GreetingState | null = null;
  let lastText = '';
  const repeats: string[] = [];
  const start = new Date(2024, 0, 1, 12);
  for (let i = 0; i < 400; i++) {
    const date = new Date(start);
    date.setDate(start.getDate() + i);
    const result = resolveGreeting(settings, date, { existingState: previous });
    if (result.greeting.text === lastText) repeats.push(date.toDateString());
    previous = result.state;
    lastText = result.greeting.text;
  }
  expect(repeats).toEqual([]);
});

test('saved greeting values follow the same validity rules as the editor', () => {
  // Impossible calendar days fall back to "not set"; February 29 is allowed.
  expect(
    parseGreetingSettings({
      ...DEFAULT_GREETING_SETTINGS,
      birthday: { month: 2, day: 31 },
      customText: '\n',
      nickname: 'x'.repeat(31),
      future: { keep: true },
    }),
  ).toEqual({ ...DEFAULT_GREETING_SETTINGS, future: { keep: true } });
  expect(
    parseGreetingSettings({
      ...DEFAULT_GREETING_SETTINGS,
      birthday: { month: 4, day: 31 },
    }).birthday,
  ).toBeNull();
  expect(
    parseGreetingSettings({
      ...DEFAULT_GREETING_SETTINGS,
      birthday: { month: 2, day: 29 },
    }).birthday,
  ).toEqual({ month: 2, day: 29 });
  expect(
    parseGreetingSettings({
      ...DEFAULT_GREETING_SETTINGS,
      nickname: 42,
      customText: 42,
    }),
  ).toEqual(DEFAULT_GREETING_SETTINGS);
});

test('unknown greeting fields survive a real preference read-modify-write', () => {
  const map = new Map<string, string | null>([
    [
      PREFERENCES_KEY,
      JSON.stringify({
        ...DEFAULT_PREFERENCES,
        schemaVersion: 2,
        greetingSettings: {
          ...DEFAULT_GREETING_SETTINGS,
          showDate: true,
          future: { keep: true },
          birthday: { month: 2, day: 29, future: { keep: true } },
        },
      }),
    ],
  ]);
  const store = createPreferencesStore(() => ({
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
  }));
  store.getSnapshot();
  expect(store.update({ themeMode: 'light' })).toBe(true);
  expect(JSON.parse(map.get(PREFERENCES_KEY)!).greetingSettings.showDate).toBe(
    true,
  );
  expect(JSON.parse(map.get(PREFERENCES_KEY)!).greetingSettings.future).toEqual(
    { keep: true },
  );
  expect(
    JSON.parse(map.get(PREFERENCES_KEY)!).greetingSettings.birthday.future,
  ).toEqual({ keep: true });
});

// ---------------------------------------------------------------------------
// Real pages. Every browser case below seeds its own isolated storage.
// ---------------------------------------------------------------------------

test('defaults show a daily sentence and per-day runtime state', async ({
  page,
}) => {
  await seed(page, { timeOfDayEnabled: false });
  await expect(heading(page)).toHaveText(DAILY_TEXT);
  const text = await heading(page).textContent();
  expect(text).toMatch(DAILY_TEXT);
  const runtime = await savedRuntime(page);
  expect(runtime.date).toBe('2026-11-07');
  expect(runtime.accentShown).toBe(false);
});

test('morning accent claims once, its own page keeps it on refresh, later tabs show the daily sentence', async ({
  page,
  context,
}) => {
  await seed(page, { showDate: true });
  await expect(heading(page)).toHaveText('早上好。');
  expect((await savedRuntime(page))?.accentShown).toBe(true);

  await expect(homeDate(page)).toHaveCount(0);
  expect((await savedGreeting(page)).showDate).toBe(true);
  await page.reload();
  await expect(heading(page)).toHaveText('早上好。');

  const other = await context.newPage();
  await other.addInitScript(() => {
    window.__fff_greeting_now = new Date('2026-11-07T15:00:00');
  });
  await other.goto('/');
  const later = await heading(other).textContent();
  expect(later).toMatch(DAILY_TEXT);
  expect(later).not.toBe('早上好。');
  expect((await savedRuntime(page))?.accentShown).toBe(true);
});

test('every tab shares one daily sentence and a late tab cannot re-claim', async ({
  page,
  context,
}) => {
  await seed(page, { timeOfDayEnabled: false }, '2026-11-10T09:00:00');
  const first = await heading(page).textContent();
  expect(first).toMatch(DAILY_TEXT);

  const other = await context.newPage();
  await other.addInitScript(() => {
    window.__fff_greeting_now = new Date('2026-11-10T21:00:00');
  });
  await other.goto('/');
  const second = await heading(other).textContent();
  expect(second).toBe(first);

  // A refresh on the later tab keeps the shared day sentence and never
  // re-introduces a consumed accent.
  await other.reload();
  await expect(heading(other)).toHaveText(first!);
  expect((await savedRuntime(page))?.accentShown).toBe(false);
});

test('simultaneous home pages share exactly one accent claim', async ({
  page,
  context,
}) => {
  await context.addInitScript(
    ({ key, preferences }) => {
      if (localStorage.getItem(key) === null)
        localStorage.setItem(key, JSON.stringify(preferences));
      window.__fff_greeting_now = new Date('2026-11-07T09:00:00');
    },
    {
      key: PREFERENCES_KEY,
      preferences: { ...DEFAULT_PREFERENCES, onlineSuggestions: false },
    },
  );
  const other = await context.newPage();
  await Promise.all([page.goto('/'), other.goto('/')]);
  await expect
    .poll(
      async () =>
        [
          await heading(page).textContent(),
          await heading(other).textContent(),
        ].filter((text) => text === '早上好。').length,
    )
    .toBe(1);
  expect((await savedRuntime(page))?.accentShown).toBe(true);
  for (const tab of [page, other])
    await tab.evaluate(() =>
      document.dispatchEvent(new Event('visibilitychange')),
    );
  const texts = [
    await heading(page).textContent(),
    await heading(other).textContent(),
  ];
  expect(texts.filter((text) => text === '早上好。')).toHaveLength(1);
  expect(texts.find((text) => text !== '早上好。')).toMatch(DAILY_TEXT);
});

test('a same local day keeps the accent across the UTC date boundary', async ({
  page,
}) => {
  // 2026-11-07 07:00 in Shanghai is 2026-11-06 23:00 UTC.
  await seed(page, {}, '2026-11-07T07:00:00');
  await expect(heading(page)).toHaveText('早上好。');
  await page.addInitScript(() => {
    window.__fff_greeting_now = new Date('2026-11-07T09:00:00');
  });
  await page.reload();
  await expect(heading(page)).toHaveText('早上好。');
  expect((await savedRuntime(page))?.accentShown).toBe(true);
  expect((await savedRuntime(page))?.date).toBe('2026-11-07');
});

test('a long-lived page never changes its own text around midnight; the next open does', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.install({ time: new Date('2026-11-07T23:59:00') });
  await page.addInitScript(
    ({ key, defaults }) => {
      localStorage.setItem(key, JSON.stringify(defaults));
    },
    {
      key: PREFERENCES_KEY,
      defaults: {
        ...DEFAULT_PREFERENCES,
        schemaVersion: 2,
        onlineSuggestions: false,
        greetingSettings: {
          ...DEFAULT_GREETING_SETTINGS,
          timeOfDayEnabled: false,
        },
      },
    },
  );
  await page.goto('/');
  const greeting = heading(page);
  await expect(greeting).toBeVisible();
  const before = await greeting.textContent();
  expect((await savedRuntime(page))?.date).toBe('2026-11-07');

  await page.clock.fastForward('01:01');
  expect(await greeting.textContent()).toBe(before);
  expect((await savedRuntime(page))?.date).toBe('2026-11-07');
  await expect(heading(page)).toHaveText(before!);

  // A refresh on or after the next local day adopts the new day.
  await page.clock.fastForward('05:00');
  await page.reload();
  expect((await savedRuntime(page))?.date).toBe('2026-11-08');
  const renewed = await heading(page).textContent();
  expect(renewed).toMatch(DAILY_TEXT);
  expect(renewed).not.toBe(before);
});

for (const item of [
  {
    name: 'birthday wins over other accents',
    date: '2027-01-01T09:00:00',
    patch: { birthday: { month: 1, day: 1 }, newYearEnabled: true },
    text: '生日快乐。',
  },
  {
    name: 'Feb 29 birthday uses Feb 28 in a common year',
    date: '2027-02-28T09:00:00',
    patch: { birthday: { month: 2, day: 29 } },
    text: '生日快乐。',
  },
  {
    name: 'new year wins over time of day',
    date: '2027-01-01T09:00:00',
    patch: { newYearEnabled: true },
    text: '新年好。',
  },
]) {
  test(item.name, async ({ page }) => {
    await seed(page, item.patch, item.date);
    await expect(heading(page)).toHaveText(item.text);
  });
}

test('old home and settings preview cannot roll back the next day shared state', async ({
  page,
  context,
}) => {
  await seed(page, { timeOfDayEnabled: false });
  await expect(heading(page)).toHaveText(DAILY_TEXT);
  const original = await heading(page).textContent();
  const other = await context.newPage();
  await other.addInitScript(() => {
    window.__fff_greeting_now = new Date('2026-11-08T09:00:00');
  });
  await other.goto('/');
  await expect(heading(other)).toHaveText(DAILY_TEXT);
  await expect
    .poll(async () => (await savedRuntime(other))?.date)
    .toBe('2026-11-08');
  await other.evaluate(() => {
    const key = 'oripel:greeting:daily';
    const state = JSON.parse(localStorage.getItem(key)!);
    localStorage.setItem(
      key,
      JSON.stringify({ ...state, accentShown: true, accentType: 'birthday' }),
    );
  });
  await openGreetingSettings(page);
  await page.evaluate(() =>
    document.dispatchEvent(new Event('visibilitychange')),
  );
  await expect(preview(page)).toHaveText(DAILY_TEXT);
  expect((await savedRuntime(page))?.date).toBe('2026-11-08');
  await returnHome(page);
  await expect(heading(page)).toHaveText(original!);
  expect((await savedRuntime(other))?.date).toBe('2026-11-08');
  expect((await savedRuntime(other))?.accentShown).toBe(true);
});

test('a used daily quota stays used even when a new accent becomes eligible the same day', async ({
  page,
}) => {
  // Birthday on the day claims the single accent. Once the quota is consumed,
  // removing the birthday later the same day must not hand the slot to the
  // still-enabled time greeting on a follow-up page.
  await seed(page, { birthday: { month: 11, day: 7 } });
  await expect(heading(page)).toHaveText('生日快乐。');
  await page.evaluate((key) => {
    const prefs = JSON.parse(localStorage.getItem(key)!);
    prefs.greetingSettings.birthday = null;
    localStorage.setItem(key, JSON.stringify(prefs));
  }, PREFERENCES_KEY);
  await page.goto('/');
  const later = await heading(page).textContent();
  expect(later).toMatch(DAILY_TEXT);
  expect(later).not.toBe('早上好。');
  expect((await savedRuntime(page))?.accentShown).toBe(true);
});

test('custom mode shows the saved text and never consumes the accent', async ({
  page,
}) => {
  await seed(page, {
    mode: 'custom',
    customText: '自定义文案。',
    nickname: '小鱼',
  });
  await expect(heading(page)).toHaveText('自定义文案。');
  expect((await savedRuntime(page))?.accentShown ?? false).toBe(false);
});

test('switching to custom takes effect on the previously accent-claiming home', async ({
  page,
}) => {
  await seed(page);
  await expect(heading(page)).toHaveText('早上好。');
  await openGreetingSettings(page);
  await page.getByRole('radio', { name: '固定自定义', exact: true }).click();
  await page.getByLabel('自定义文案', { exact: true }).fill('设置已经更新。');
  await expect(preview(page)).toHaveText('设置已经更新。');
  await returnHome(page);
  await expect(heading(page)).toHaveText('设置已经更新。');
});

test('cross-tab greeting settings edits reach the other home without stale text', async ({
  page,
  context,
}) => {
  await seed(page);
  await expect(heading(page)).toHaveText('早上好。');
  const other = await context.newPage();
  await other.addInitScript(() => {
    window.__fff_greeting_now = new Date('2026-11-07T15:00:00');
  });
  await other.goto('/');
  await other.evaluate((key) => {
    const prefs = JSON.parse(localStorage.getItem(key)!);
    prefs.greetingSettings = {
      ...prefs.greetingSettings,
      mode: 'custom',
      customText: '外部标签页更新。',
    };
    localStorage.setItem(key, JSON.stringify(prefs));
  }, PREFERENCES_KEY);
  await expect(
    page.locator('[data-search-background] > [data-home-greeting]'),
  ).toHaveText('外部标签页更新。');
});

test('re-enabling the greeting from settings does not consume a hidden home accent', async ({
  page,
}) => {
  await seed(page);
  await expect(heading(page)).toHaveText('早上好。');
  await openGreetingSettings(page);
  await page.getByRole('switch', { name: '显示欢迎语', exact: true }).click();
  await page.evaluate((key) => {
    sessionStorage.clear();
    localStorage.removeItem(key);
  }, DAILY_RUNTIME_KEY);
  // Reload while disabled, then re-enable while the home stays hidden.
  await page.reload();
  await openGreetingSettings(page);
  await page.getByRole('switch', { name: '显示欢迎语', exact: true }).click();
  await expect(preview(page)).toBeVisible();
  await page.waitForTimeout(200);
  const runtime = await savedRuntime(page);
  expect(runtime?.accentShown ?? false).toBe(false);
});

test('a visibility callback cannot consume through a queued Web Lock', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(
    ({ preferences, preferencesKey }) => {
      localStorage.setItem(
        preferencesKey,
        JSON.stringify({ ...preferences, onlineSuggestions: false }),
      );
      // Deterministic coordination probe: the lock callback is never granted.
      let requested = 0;
      Object.defineProperty(navigator, 'locks', {
        configurable: true,
        value: {
          request: () => {
            requested += 1;
            (window as unknown as { __lockRequests?: number }).__lockRequests =
              requested;
            return new Promise(() => {});
          },
        },
      });
    },
    {
      preferences: {
        ...DEFAULT_PREFERENCES,
        schemaVersion: 2,
        onlineSuggestions: false,
      },
      preferencesKey: PREFERENCES_KEY,
    },
  );
  await page.goto('/');
  await expect(heading(page)).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { __lockRequests?: number }).__lockRequests,
      ),
    )
    .toBe(1);
  await page.evaluate(() =>
    document.dispatchEvent(new Event('visibilitychange')),
  );
  await page.waitForTimeout(150);
  // Still waiting for the queued lock: nothing consumed and no second rush in.
  expect(
    await page.evaluate(
      () => (window as unknown as { __lockRequests?: number }).__lockRequests,
    ),
  ).toBe(1);
  expect((await savedRuntime(page))?.accentShown ?? false).toBe(false);
});

test('runtime-state write failures degrade conservatively without a claimed accent', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(
    ({ preferencesKey, defaults, runtimeKey }) => {
      localStorage.setItem(preferencesKey, JSON.stringify(defaults));
      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key: string, value: string) {
        if (key === runtimeKey)
          throw new DOMException('blocked', 'QuotaExceededError');
        return original.call(this, key, value);
      };
    },
    {
      preferencesKey: PREFERENCES_KEY,
      defaults: {
        ...DEFAULT_PREFERENCES,
        schemaVersion: 2,
        onlineSuggestions: false,
        greetingSettings: { ...DEFAULT_GREETING_SETTINGS },
      },
      runtimeKey: DAILY_RUNTIME_KEY,
    },
  );
  await page.goto('/');
  // No persisted consumption: the accent never shows and the daily sentence
  // is the honest fallback.
  await expect(heading(page)).toBeVisible();
  const text = await heading(page).textContent();
  expect(text).not.toBe('早上好。');
  expect(text).toMatch(DAILY_TEXT);
  await page.evaluate(() =>
    document.dispatchEvent(new Event('visibilitychange')),
  );
  await page.waitForTimeout(150);
  expect((await savedRuntime(page))?.accentShown ?? false).toBe(false);
  expect(await heading(page).textContent()).toBe(text);
});

test('malformed runtime state never blanks the greeting and is re-established', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(
    ({ preferencesKey, defaults }) => {
      window.__fff_greeting_now = new Date('2026-11-07T09:00:00');
      localStorage.setItem(preferencesKey, JSON.stringify(defaults));
      localStorage.setItem('oripel:greeting:daily', 'not-json{');
    },
    {
      preferencesKey: PREFERENCES_KEY,
      defaults: {
        ...DEFAULT_PREFERENCES,
        schemaVersion: 2,
        onlineSuggestions: false,
        greetingSettings: { ...DEFAULT_GREETING_SETTINGS },
      },
    },
  );
  await page.goto('/');
  await expect(heading(page)).toBeVisible();
  const text = await heading(page).textContent();
  expect(text).toMatch(/^(欢迎回来。|今天想做点什么？|新的一页。|早上好。)$/);
  const runtime = await savedRuntime(page);
  expect(runtime?.date).toBe('2026-11-07');
});

// ---------------------------------------------------------------------------
// Editing UX: stable nodes while typing, composition lifecycle, birthday
// stepwise selection and validation/restore behaviour.
// ---------------------------------------------------------------------------

test('typing keeps the input node, focus and caret; a valid keystroke saves', async ({
  page,
}) => {
  await seed(page, { mode: 'custom', customText: '旧文案。' });
  await openGreetingSettings(page);
  const input = page.getByLabel('自定义文案', { exact: true });
  await input.fill('');
  await input.focus();
  const node = await input.elementHandle();
  await page.keyboard.type('a', { delay: 30 });
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.type('b', { delay: 30 });
  await page.keyboard.type('c', { delay: 30 });
  const actual = {
    value: await input.inputValue(),
    sameNode: await node!.evaluate((element) => element.isConnected),
    focused: await input.evaluate(
      (element) => element === document.activeElement,
    ),
  };
  expect(actual).toEqual({ value: 'bca', sameNode: true, focused: true });
  expect((await savedGreeting(page)).customText).toBe('bca');
});

test('an invalid draft stays in the field with its node and a concise hint', async ({
  page,
}) => {
  await seed(page, { mode: 'custom', customText: '旧文案。' });
  await openGreetingSettings(page);
  const input = page.getByLabel('自定义文案', { exact: true });
  const node = await input.elementHandle();
  await input.fill('好'.repeat(101));
  await expect(page.getByText('文案最多 100 个字符')).toBeVisible();
  expect(await input.inputValue()).toBe('好'.repeat(101));
  expect(await node!.evaluate((element) => element.isConnected)).toBe(true);
  // The home and the preview keep the last valid content.
  await expect(preview(page)).toHaveText('旧文案。');
  await page.getByRole('radio', { name: '每日文案', exact: true }).check();
  const nickname = page.getByLabel('昵称（可选）', { exact: true });
  const nicknameNode = await nickname.elementHandle();
  await nickname.fill('昵'.repeat(31));
  await expect(page.getByText('昵称最多 30 个字符')).toBeVisible();
  expect(await nicknameNode!.evaluate((element) => element.isConnected)).toBe(
    true,
  );
  expect((await savedGreeting(page)).nickname).toBe('');
});

test('synthetic IME composition keeps the node and saves once after it ends', async ({
  page,
}) => {
  // Disclosure: composition events are synthesized here; they exercise the
  // application lifecycle, not a real system IME.
  await seed(page, { mode: 'custom', customText: '旧文案。' });
  await openGreetingSettings(page);
  const input = page.getByLabel('自定义文案', { exact: true });
  const node = await input.elementHandle();
  await input.focus();
  await input.evaluate((element) =>
    element.dispatchEvent(
      new CompositionEvent('compositionstart', { data: '', bubbles: true }),
    ),
  );
  const type = (text: string) =>
    input.evaluate((element, value) => {
      const native = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      )!.set!;
      native.call(element, value);
      element.dispatchEvent(new Event('input', { bubbles: true }));
    }, text);
  await type('abc');
  await type('abc错误'); // Mid-composition edits are never validated or saved.
  // A real composition end always carries the committed text in the field.
  await type('你好世界。');
  await input.evaluate((element) =>
    element.dispatchEvent(
      new CompositionEvent('compositionend', {
        data: '你好世界。',
        bubbles: true,
      }),
    ),
  );
  const actual = {
    value: await input.inputValue(),
    sameNode: await node!.evaluate((element) => element.isConnected),
    focused: await input.evaluate(
      (element) => element === document.activeElement,
    ),
  };
  expect(actual).toEqual({
    value: '你好世界。',
    sameNode: true,
    focused: true,
  });
  expect((await savedGreeting(page)).customText).toBe('你好世界。');
  await expect(
    page.locator('[data-search-background] > [data-home-greeting]'),
  ).toHaveText('你好世界。');
});

test('restore default resets the text field without breaking other values', async ({
  page,
}) => {
  await seed(page, {
    mode: 'custom',
    customText: '旧的文案。',
    nickname: '小鱼',
    timeOfDayEnabled: false,
    birthday: { month: 11, day: 7 },
    newYearEnabled: true,
  });
  await openGreetingSettings(page);
  await page.getByRole('button', { name: '恢复文案' }).click();
  await expect(page.getByLabel('自定义文案', { exact: true })).toHaveValue(
    '欢迎回来。',
  );
  await expect(page.getByLabel('昵称（可选）', { exact: true })).toHaveValue(
    '小鱼',
  );
  await page.getByRole('radio', { name: '每日文案', exact: true }).check();
  await expect(page.getByRole('switch', { name: '节日问候' })).toBeChecked();
  expect((await savedGreeting(page)).birthday).toEqual({ month: 11, day: 7 });
});

test('invalid committed composition keeps its draft and validation feedback', async ({
  page,
}) => {
  await seed(page, { mode: 'custom', customText: '旧文案。' });
  await openGreetingSettings(page);
  const input = page.getByLabel('自定义文案', { exact: true });
  await input.evaluate((el) => {
    el.dispatchEvent(
      new CompositionEvent('compositionstart', { bubbles: true }),
    );
  });
  await input.evaluate((el) => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )!.set!.call(el, '好'.repeat(101));
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
  });
  await expect(input).toHaveAttribute('aria-invalid', 'true');
  await expect(
    page.getByText('尚未保存：文案最多 100 个字符。此前有效值继续生效。', {
      exact: true,
    }),
  ).toBeVisible();
  expect((await savedGreeting(page)).customText).toBe('旧文案。');
});

test('restore default also resets an invalid draft when the saved value already matches', async ({
  page,
}) => {
  await seed(page, { mode: 'custom' });
  await openGreetingSettings(page);
  const input = page.getByLabel('自定义文案', { exact: true });
  const node = await input.elementHandle();
  await input.fill('');
  await expect(input).toHaveAttribute('aria-invalid', 'true');
  await page.getByRole('button', { name: '恢复文案', exact: true }).click();
  await expect(input).toHaveValue('欢迎回来。');
  await expect(input).toHaveAttribute('aria-invalid', 'false');
  expect(await node!.evaluate((el) => el.isConnected)).toBe(true);
});

test('an unset birthday can be picked step by step, changed and cleared', async ({
  page,
}) => {
  await seed(page, {
    timeOfDayEnabled: false,
    birthday: { month: 1, day: 31 },
  });
  await openGreetingSettings(page);
  const region = greetingControls(page);
  const month = region.getByLabel('生日月份', { exact: true });
  const day = region.getByLabel('生日日期', { exact: true });
  await expect(month).toHaveText('1 月');
  await expect(day).toHaveText('31 日');

  // Half-picked month is a draft: nothing is saved yet.
  await chooseBirthday(page, '生日月份', '');
  await expect(month).toHaveText('月份');
  await expect(day).toHaveText('日期');
  expect((await savedGreeting(page)).birthday ?? null).toBeNull();
  await chooseBirthday(page, '生日月份', '11');
  await expect(day).toBeVisible();
  await expect(month).toHaveText('11 月');
  await expect(day).toHaveText('日期');
  expect((await savedGreeting(page)).birthday ?? null).toBeNull();

  await chooseBirthday(page, '生日日期', '7');
  expect((await savedGreeting(page)).birthday).toEqual({ month: 11, day: 7 });

  // Changing the month keeps the day when it still exists in that month.
  await chooseBirthday(page, '生日月份', '3');
  expect((await savedGreeting(page)).birthday).toEqual({ month: 3, day: 7 });

  // A day that cannot exist in the new month waits as a half-draft.
  await chooseBirthday(page, '生日月份', '');
  await chooseBirthday(page, '生日日期', '31');
  await chooseBirthday(page, '生日月份', '1');
  expect((await savedGreeting(page)).birthday).toEqual({ month: 1, day: 31 });
  await chooseBirthday(page, '生日月份', '2');
  await expect(day).toHaveText('日期');
  expect((await savedGreeting(page)).birthday ?? null).toBeNull();
  await chooseBirthday(page, '生日日期', '29');
  expect((await savedGreeting(page)).birthday).toEqual({ month: 2, day: 29 });
  await expect(region.getByText('非闰年将按 2 月 28 日问候。')).toBeVisible();

  // Explicit clearing resets both sides.
  await chooseBirthday(page, '生日月份', '');
  await expect(month).toHaveText('月份');
  await expect(day).toHaveText('日期');
  await expect(region.getByText('非闰年将按 2 月 28 日问候。')).toHaveCount(0);
  expect((await savedGreeting(page)).birthday ?? null).toBeNull();

  // And the cleared birthday removes the accent for that day.
  await returnHome(page);
  const text = await heading(page).textContent();
  expect(text).toMatch(DAILY_TEXT);
});

test('the birthday accent follows the picker without manual injection', async ({
  page,
}) => {
  await seed(page, { timeOfDayEnabled: false });
  await openGreetingSettings(page);
  await chooseBirthday(page, '生日月份', '11');
  await chooseBirthday(page, '生日日期', '7');
  await returnHome(page);
  await expect(heading(page)).toHaveText('生日快乐。');
});

// ---------------------------------------------------------------------------
// Layout, fade and accessibility contracts.
// ---------------------------------------------------------------------------

for (const mode of ['dark', 'light'] as const) {
  test(`birthday menus use readable ${mode} theme and preserve keyboard focus`, async ({
    page,
  }, testInfo) => {
    await seed(page, { birthday: { month: 1, day: 31 } });
    await page.evaluate(
      ({ key, mode }) => {
        const prefs = JSON.parse(localStorage.getItem(key)!);
        localStorage.setItem(
          key,
          JSON.stringify({ ...prefs, themeMode: mode }),
        );
      },
      { key: PREFERENCES_KEY, mode },
    );
    await page.reload();
    await openGreetingSettings(page);
    const month = page.getByRole('combobox', { name: '生日月份', exact: true });
    await month.click();
    const menu = page.getByRole('listbox');
    await expect(
      page.getByRole('option', { name: '1 月', exact: true }),
    ).toHaveAttribute('aria-selected', 'true');
    const contrast = await menu.evaluate((el) => {
      const style = getComputedStyle(el);
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      const ctx = canvas.getContext('2d')!;
      const lum = (color: string) => {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 1, 1);
        const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
        if (a !== 255) throw new Error('Menu must have an opaque background');
        const values = [r!, g!, b!].map((v) => {
          const n = v / 255;
          return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
        });
        return values[0]! * 0.2126 + values[1]! * 0.7152 + values[2]! * 0.0722;
      };
      const fg = lum(style.color),
        bg = lum(style.backgroundColor);
      return (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
    });
    expect(contrast).toBeGreaterThanOrEqual(4.5);
    await menu.screenshot({ path: testInfo.outputPath(`month-${mode}.png`) });
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(month).toBeFocused();
    const day = page.getByRole('combobox', { name: '生日日期', exact: true });
    await day.press('ArrowDown');
    await expect(menu).toBeVisible();
    await expect(
      page.getByRole('option', { name: '31 日', exact: true }),
    ).toBeFocused();
    await menu.screenshot({ path: testInfo.outputPath(`day-${mode}.png`) });
    await page.keyboard.press('Home');
    await expect(
      page.getByRole('option', { name: '1 日', exact: true }),
    ).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(
      page.getByRole('option', { name: '2 日', exact: true }),
    ).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(
      page.getByRole('option', { name: '1 日', exact: true }),
    ).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(menu).toBeHidden();
    await expect(day).toBeFocused();
    expect((await savedGreeting(page)).birthday).toEqual({ month: 1, day: 1 });
  });
}

test('birthday menus stay within a short viewport and scroll to the last day', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1000, height: 600 });
  await seed(page, { timeOfDayEnabled: false, birthday: { month: 1, day: 1 } });
  await openGreetingSettings(page);
  await page.getByRole('combobox', { name: '生日日期', exact: true }).click();
  const menu = page.getByRole('listbox');
  await expect(menu).toBeVisible();
  const box = (await menu.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(7);
  expect(box.y + box.height).toBeLessThanOrEqual(593);
  expect(box.height).toBeLessThanOrEqual(257);
  await page.getByRole('option', { name: '31 日', exact: true }).click();
  expect((await savedGreeting(page)).birthday).toEqual({ month: 1, day: 31 });
});

test('closing the greeting keeps the search island at its layout baseline', async ({
  page,
}) => {
  await seed(page, { mode: 'custom', showDate: true });
  const before = await searchInput(page).boundingBox();
  await openGreetingSettings(page);
  await page.getByRole('switch', { name: '显示欢迎语', exact: true }).click();
  await returnHome(page);
  const after = await searchInput(page).boundingBox();
  expect(after!.y).toBeCloseTo(before!.y, 1);
  expect(after!.x).toBeCloseTo(before!.x, 1);
  // The greeting slot still exists but shows no glyph; no date slot remains.
  expect(await heading(page).textContent()).toBe('​');
  await expect(homeDate(page)).toHaveCount(0);
  await openGreetingSettings(page);
  await page.getByRole('switch', { name: '显示欢迎语', exact: true }).click();
  await returnHome(page);
  expect(await searchInput(page).boundingBox()).toEqual(before);
  await expect(heading(page)).toHaveText(DEFAULT_GREETING_SETTINGS.customText);
  expect((await savedGreeting(page)).showDate).toBe(true);
});

test('legacy showDate remains compatible without date UI, spacing or query fade regressions', async ({
  page,
}, info) => {
  await seed(page, {
    showDate: true,
    mode: 'custom',
    customText: '旧偏好欢迎语。',
    future: { keep: true },
  });
  await expect(heading(page)).toHaveText('旧偏好欢迎语。');
  await expect(homeDate(page)).toHaveCount(0);
  const homeSlot = await heading(page).evaluate((el) => {
    const node = el as HTMLElement;
    const next = node.nextElementSibling as HTMLElement;
    return {
      children: node.parentElement!.children.length,
      gap: next.offsetTop - (node.offsetTop + node.offsetHeight),
    };
  });
  expect(homeSlot).toEqual({ children: 2, gap: 24 });
  const before = await searchInput(page).boundingBox();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const fading = page.evaluate(async () => {
    const node = document.querySelector<HTMLElement>(
      '[data-search-background] > [data-home-greeting]',
    )!;
    const frames: number[] = [];
    const begin = performance.now();
    do {
      await new Promise(requestAnimationFrame);
      const opacity = Number(getComputedStyle(node).opacity);
      frames.push(opacity);
      if (opacity === 0) return frames;
    } while (performance.now() - begin < 2000);
    throw Error('Greeting did not finish fading');
  });
  const [, fadeFrames] = await Promise.all([
    searchInput(page).fill('查询'),
    fading,
  ]);
  await writeFile(
    info.outputPath('greeting-fade.json'),
    JSON.stringify(fadeFrames),
  );
  expect(fadeFrames.some((opacity) => opacity > 0.1 && opacity < 0.9)).toBe(
    true,
  );
  await expect(heading(page)).toHaveCSS('opacity', '0');
  await expect(homeDate(page)).toHaveCount(0);
  await searchInput(page).fill('');
  await expect(heading(page)).toHaveCSS('opacity', '1');
  expect(await searchInput(page).boundingBox()).toEqual(before);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGreetingSettings(page);
  await expect(
    page.getByRole('switch', { name: '显示日期', exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByText('在欢迎语下方显示本地月日与星期。', { exact: true }),
  ).toHaveCount(0);
  await expect(page.locator('.home-preview-canvas .greeting-date')).toHaveCount(
    0,
  );
  const previewSlot = await preview(page).evaluate((el) => {
    const node = el as HTMLElement;
    const next = node.nextElementSibling as HTMLElement;
    return {
      children: node.parentElement!.children.length,
      gap: next.offsetTop - (node.offsetTop + node.offsetHeight),
    };
  });
  expect(previewSlot).toEqual(homeSlot);
  await page.getByRole('radio', { name: '每日文案', exact: true }).click();
  await page.getByLabel('昵称（可选）', { exact: true }).fill('小鱼');
  expect(await savedGreeting(page)).toMatchObject({
    showDate: true,
    future: { keep: true },
    nickname: '小鱼',
  });
  await page.getByRole('radio', { name: '固定自定义', exact: true }).click();
  await returnHome(page);
  await page.reload();
  await expect(heading(page)).toHaveText('旧偏好欢迎语。');
  await expect(homeDate(page)).toHaveCount(0);
  await page.screenshot({
    path: info.outputPath('home-with-legacy-date-enabled.png'),
  });
});

test('settings preview mirrors home display semantics without consuming', async ({
  page,
}) => {
  await seed(page);
  await expect(heading(page)).toHaveText('早上好。');
  await openGreetingSettings(page);
  // The preview is a second tab opened later: daily sentence, no accent.
  const previewText = await preview(page).textContent();
  expect(previewText).toMatch(DAILY_TEXT);
  expect(previewText).not.toBe('早上好。');
  await returnHome(page);
  await expect(heading(page)).toHaveText('早上好。');
});

test('long custom text and nickname stay readable without a date row in a narrow window', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page, {
    mode: 'custom',
    customText: '欢迎回到自转速轮观察站，今天也请多指教总之先干活吧。',
    nickname: '鳍足观察员',
    showDate: true,
  });
  const size = await page.evaluate(() => ({
    width: document.documentElement.scrollWidth,
    viewport: window.innerWidth,
  }));
  expect(size.width).toBeLessThanOrEqual(size.viewport);
  const greetingBox = (await heading(page).boundingBox())!;
  expect(greetingBox.height).toBeGreaterThan(32); // wraps, not clipped
  await expect(homeDate(page)).toHaveCount(0);
  const inputBox = (await searchInput(page).boundingBox())!;
  expect(inputBox.y).toBeGreaterThan(greetingBox.y + greetingBox.height);
  await searchInput(page).scrollIntoViewIfNeeded();
  const rebound = (await searchInput(page).boundingBox())!;
  expect(rebound.y + rebound.height).toBeLessThanOrEqual(844);
});

test('greeting contrast refreshes when the text changes shape', async ({
  page,
}) => {
  await seed(page, {
    mode: 'custom',
    customText:
      '超长的自定义文案用于改变问候语区域的宽度和位置めて测量在实际渲染中重测。',
  });
  const textWidth = () =>
    page.evaluate(() => {
      const node = document
        .querySelector('.home-preview-canvas')
        ?.querySelector('[data-home-greeting]');
      if (!node) return 0;
      const range = document.createRange();
      range.selectNodeContents(node);
      return range.getBoundingClientRect().width;
    });
  await openGreetingSettings(page);
  const before = await textWidth();
  expect(before).toBeGreaterThan(200); // the long draft wraps wide
  await page.getByLabel('自定义文案', { exact: true }).fill('短');
  await expect(preview(page)).toHaveText('短');
  expect(await textWidth()).toBeLessThan(before / 3);
});

test('mode visibility preserves invalid text, birthday drafts and disabled configuration instances', async ({
  page,
}) => {
  await seed(page, {
    mode: 'daily',
    customText: '保存文案。',
    nickname: '小鱼',
    birthday: null,
    newYearEnabled: true,
  });
  await openGreetingSettings(page);
  const nickname = page.getByLabel('昵称（可选）', { exact: true });
  const nicknameNode = await nickname.elementHandle();
  await nickname.fill('昵'.repeat(31));
  await expect(nickname).toHaveAttribute('aria-invalid', 'true');
  await chooseBirthday(page, '生日月份', '2');
  expect((await savedGreeting(page)).birthday).toBeNull();
  const previewNode = await page.getByTestId('home-preview').elementHandle();
  const runtime = await savedRuntime(page);
  await page.getByRole('radio', { name: '固定自定义', exact: true }).check();
  await expect(nickname).toBeHidden();
  await expect(page.getByText('昵称最多 30 个字符')).toBeHidden();
  const custom = page.getByLabel('自定义文案', { exact: true });
  const customNode = await custom.elementHandle();
  await custom.fill('文'.repeat(101));
  await expect(custom).toHaveAttribute('aria-invalid', 'true');
  await expect(preview(page)).toHaveText('保存文案。');
  await page.getByRole('switch', { name: '显示欢迎语', exact: true }).click();
  await expect(custom).toBeHidden();
  await expect(page.getByRole('radio')).toHaveCount(0);
  expect(await customNode!.evaluate((node) => node.isConnected)).toBe(true);
  await page.getByRole('switch', { name: '显示欢迎语', exact: true }).click();
  await expect(custom).toHaveValue('文'.repeat(101));
  await expect(page.getByText('文案最多 100 个字符')).toBeVisible();
  await page.getByRole('radio', { name: '每日文案', exact: true }).check();
  await expect(custom).toBeHidden();
  await expect(nickname).toHaveValue('昵'.repeat(31));
  await expect(page.getByText('昵称最多 30 个字符')).toBeVisible();
  expect(await nicknameNode!.evaluate((node) => node.isConnected)).toBe(true);
  await expect(
    page.getByRole('combobox', { name: '生日月份', exact: true }),
  ).toHaveText('2 月');
  await chooseBirthday(page, '生日日期', '28');
  expect((await savedGreeting(page)).birthday).toEqual({ month: 2, day: 28 });
  expect(await previewNode!.evaluate((node) => node.isConnected)).toBe(true);
  expect(await savedRuntime(page)).toEqual(runtime);
  expect(await savedGreeting(page)).toMatchObject({
    customText: '保存文案。',
    nickname: '小鱼',
    newYearEnabled: true,
  });
});

test('hidden greeting configuration receives cross-tab updates and custom home matches preview after refresh', async ({
  page,
  context,
}) => {
  await seed(page, {
    mode: 'custom',
    customText: '原文。',
    nickname: '原昵称',
    birthday: { month: 2, day: 3 },
  });
  await openGreetingSettings(page);
  const other = await context.newPage();
  await other.goto('/');
  await other.evaluate((key) => {
    const prefs = JSON.parse(localStorage.getItem(key)!);
    prefs.greetingSettings = {
      ...prefs.greetingSettings,
      nickname: '新昵称',
      customText: '跨标签原文。',
      birthday: { month: 3, day: 4 },
    };
    localStorage.setItem(key, JSON.stringify(prefs));
  }, PREFERENCES_KEY);
  await expect(preview(page)).toHaveText('跨标签原文。');
  await page.getByRole('radio', { name: '每日文案', exact: true }).check();
  await expect(page.getByLabel('昵称（可选）', { exact: true })).toHaveValue(
    '新昵称',
  );
  await expect(
    page.getByRole('combobox', { name: '生日月份', exact: true }),
  ).toHaveText('3 月');
  await page.getByRole('radio', { name: '固定自定义', exact: true }).check();
  await returnHome(page);
  await expect(heading(page)).toHaveText('跨标签原文。');
  await page.reload();
  await expect(heading(page)).toHaveText('跨标签原文。');
  await openGreetingSettings(page);
  await expect(preview(page)).toHaveText('跨标签原文。');
  await expect(page.getByLabel('昵称（可选）', { exact: true })).toBeHidden();
  await other.close();
});

test('mode synchronization closes portaled birthday menus without clearing a half-picked draft', async ({
  page,
  context,
}) => {
  await seed(page, { mode: 'daily', birthday: null });
  await openGreetingSettings(page);
  await chooseBirthday(page, '生日月份', '2');
  const other = await context.newPage();
  await other.goto('/');
  await page.getByRole('combobox', { name: '生日日期', exact: true }).click();
  await expect(page.getByRole('listbox')).toBeVisible();
  await other.evaluate((key) => {
    const prefs = JSON.parse(localStorage.getItem(key)!);
    prefs.greetingSettings.mode = 'custom';
    localStorage.setItem(key, JSON.stringify(prefs));
  }, PREFERENCES_KEY);
  await expect(page.getByRole('listbox')).toBeHidden();
  await expect(page.getByLabel('自定义文案', { exact: true })).toBeVisible();
  await page.getByRole('radio', { name: '每日文案', exact: true }).check();
  await expect(page.getByRole('listbox')).toBeHidden();
  await expect(
    page.getByRole('combobox', { name: '生日月份', exact: true }),
  ).toHaveText('2 月');
  expect((await savedGreeting(page)).birthday).toBeNull();
  await chooseBirthday(page, '生日日期', '28');
  expect((await savedGreeting(page)).birthday).toEqual({ month: 2, day: 28 });
  await other.close();
});

test('holidayGreetingText covers solar and Chinese lunar holidays', () => {
  expect(holidayGreetingText(new Date(2026, 0, 1, 12))).toBe('新年好');
  expect(holidayGreetingText(new Date(2025, 0, 28, 12))).toBe('除夕快乐');
  expect(holidayGreetingText(new Date(2025, 0, 29, 12))).toBe('新春快乐');
  expect(holidayGreetingText(new Date(2025, 1, 12, 12))).toBe('元宵快乐');
  expect(holidayGreetingText(new Date(2025, 4, 1, 12))).toBe('劳动节快乐');
  expect(holidayGreetingText(new Date(2025, 4, 31, 12))).toBe('端午安康');
  expect(holidayGreetingText(new Date(2025, 9, 1, 12))).toBe('国庆节快乐');
  expect(holidayGreetingText(new Date(2025, 9, 6, 12))).toBe('中秋快乐');
  expect(holidayGreetingText(new Date(2020, 9, 1, 12))).toBe('双节快乐');
  expect(holidayGreetingText(new Date(2025, 6, 25, 12))).toBeNull();
  expect(holidayGreetingText(new Date(2026, 10, 26, 12))).toBeNull();
});
