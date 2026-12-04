import { test, expect } from '@playwright/test';
import {
  siApplemusic,
  siDeepseek,
  siGoogle,
  siGoogledrive,
  siGooglegemini,
} from 'simple-icons';
import { matchBrandIcon } from '../packages/core/src/brand-match';

test('brand-match prioritizes product names and host labels before the parent brand', () => {
  const index = [
    siGoogle,
    siGooglegemini,
    siGoogledrive,
    siApplemusic,
    siDeepseek,
  ].map(({ slug, title }) => ({ id: slug, title }));
  for (const [name, url, id] of [
    ['Gemini', 'https://gemini.google.com/', 'googlegemini'],
    ['网盘', 'https://www.docs.drive.google.co.uk/', 'googledrive'],
    ['网盘', 'https://drive.google.com/', 'googledrive'],
    ['Gemini', 'https://google.com/', 'googlegemini'],
    ['Google Drive', 'https://gemini.google.com/', 'googledrive'],
    ['音乐', 'https://music.apple.com/', 'applemusic'],
    ['Chat', 'https://chat.deepseek.com/', 'deepseek'],
  ] as const) {
    expect(matchBrandIcon(name, url, index)).toEqual({ type: 'brand', id });
  }
});
