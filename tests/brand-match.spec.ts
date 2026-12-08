import { test, expect } from '@playwright/test';
import {
  siApplemusic,
  siDeepseek,
  siGoogle,
  siLinux,
  siGoogledrive,
  siGooglegemini,
} from 'simple-icons';
import {
  applyAiPlan,
  parseAiIntent,
  previewAiIntent,
} from '../packages/core/src/ai';
import { DEFAULT_PREFERENCES } from '../packages/core/src/preferences';
import { compactNavigation } from './navigation-fixture';
import {
  matchBrandIcon,
  matchesBrandQuery,
} from '../packages/core/src/brand-match';

test('Monochrome website logos: brand-match prioritizes product names and host labels before the parent brand', () => {
  const index = [
    siGoogle,
    siLinux,
    siGooglegemini,
    siGoogledrive,
    siApplemusic,
    siDeepseek,
  ].map(({ slug, title }) => ({ id: slug, title }));
  expect(matchesBrandQuery({ id: 'qwen', title: 'Qwen' }, '千问')).toBe(true);
  expect(matchBrandIcon('LINUX DO', 'https://linux.do/', index)).toBeNull();
  for (const [name, url, id] of [
    ['Gemini', 'https://gemini.google.com/', 'googlegemini'],
    ['网盘', 'https://www.docs.drive.google.co.uk/', 'googledrive'],
    ['网盘', 'https://drive.google.com/', 'googledrive'],
    ['Gemini', 'https://google.com/', 'googlegemini'],
    ['Google Drive', 'https://gemini.google.com/', 'googledrive'],
    ['音乐', 'https://music.apple.com/', 'applemusic'],
    ['Chat', 'https://chat.deepseek.com/', 'deepseek'],
    ['深度求索', 'https://example.com/', 'deepseek'],
  ] as const) {
    expect(matchBrandIcon(name, url, index)).toEqual({ type: 'brand', id });
  }
});

test('Monochrome website logos: Pel only applies suggestions from local icon catalogs', () => {
  const navigation = {
    ...DEFAULT_PREFERENCES.navigation,
    catalog: compactNavigation,
  };
  const options = {
    brandIndex: [
      { id: 'linux', title: 'Linux' },
      { id: 'googlegemini', title: 'Google Gemini' },
    ],
  };
  const create = {
    action: 'create_site',
    category: compactNavigation.categories[0]!.name,
    name: 'LINUX DO',
    url: 'https://linux.do/',
  };
  for (const [icon, expected] of [
    ['googlegemini', { type: 'brand', id: 'googlegemini' }],
    ['message-square', { type: 'icon', id: 'message-square' }],
    ['hard-drive', { type: 'icon', id: 'hard-drive' }],
    ['', null],
    ['not-in-the-catalog', null],
    [undefined, null],
  ] as const) {
    const preview = previewAiIntent(
      parseAiIntent({ ...create, icon }),
      navigation,
      [],
      true,
      undefined,
      options,
    );
    expect(preview.sitePreview?.logo).toEqual(expected);
    expect(
      applyAiPlan(preview.plan!, navigation).catalog!.sites.find(
        (site) => site.name === create.name,
      )?.logo ?? null,
    ).toEqual(expected);
  }
  const edit = previewAiIntent(
    parseAiIntent({ action: 'edit_site', target: 'GitHub', icon: 'server' }),
    navigation,
    [],
    true,
    undefined,
    options,
  );
  expect(
    applyAiPlan(edit.plan!, navigation).catalog!.sites.find(
      (site) => site.id === 'github',
    )?.logo,
  ).toEqual({ type: 'icon', id: 'server' });
});
