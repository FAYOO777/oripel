/// <reference types="vite/client" />

import { expect, test } from '@playwright/test';
import { createAiAuthorizer } from '../apps/extension/src/ai';

const origin = 'https://opencode.ai/*';

test('Pel rechecks Chromium host grants on async hops and prompts only when missing', async () => {
  const events: string[] = [];
  let granted = false;
  let gesture = true;
  const permissions = {
    async contains({ origins }: { origins: string[] }) {
      expect(origins).toEqual([origin]);
      events.push('contains');
      return granted;
    },
    async request({ origins }: { origins: string[] }) {
      expect(origins).toEqual([origin]);
      expect(gesture).toBe(true);
      events.push('request');
      return (granted = true);
    },
  };
  const authorize = createAiAuthorizer(
    permissions as Parameters<typeof createAiAuthorizer>[0],
    false,
  );
  expect(await authorize('opencode-go')).toBe(true);
  gesture = false;
  expect(await authorize('opencode-go')).toBe(true);
  expect(await authorize('opencode-go')).toBe(true);
  expect(await authorize('deepseek')).toBe(true);
  expect(events).toEqual(['contains', 'request', 'contains', 'contains']);
});

test('Pel keeps Firefox consent requests synchronous and checks every data grant', async () => {
  let consent: string[] = [];
  let gesture = true;
  let containsCount = 0;
  let requestCount = 0;
  const permissions = {
    onAdded: { addListener() {} },
    onRemoved: { addListener() {} },
    async getAll() {
      return { origins: [origin], data_collection: consent };
    },
    async contains(value: { origins: string[]; data_collection: string[] }) {
      expect(value.origins).toEqual([origin]);
      expect(value.data_collection).toHaveLength(4);
      containsCount++;
      // Simulate implementations that report the host but omit the data grants.
      return true;
    },
    async request(value: { origins: string[]; data_collection: string[] }) {
      expect(gesture).toBe(true);
      expect(value.origins).toEqual([origin]);
      requestCount++;
      consent = value.data_collection;
      return true;
    },
  };
  const authorize = createAiAuthorizer(
    permissions as unknown as Parameters<typeof createAiAuthorizer>[0],
    true,
    () => gesture,
  );
  const first = authorize('opencode-go');
  gesture = false;
  await expect(first).resolves.toBe(true);
  expect(await authorize('opencode-go')).toBe(true);
  consent = consent.slice(1);
  expect(await authorize('opencode-go')).toBe(false);
  expect(requestCount).toBe(1);
  expect(containsCount).toBe(3);
});
