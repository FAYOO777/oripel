import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';

export default defineBackground(() => {
  // Only a random installation/profile namespace is stored, never bookmark data.
  // A single background owns initialization, avoiding first-tab creation races.
  let scope: Promise<string> | undefined;
  browser.runtime.onMessage.addListener((message: unknown) => {
    if (
      !message ||
      typeof message !== 'object' ||
      !('type' in message) ||
      message.type !== 'fff-bookmark-scope'
    )
      return;
    scope ??= browser.storage.local
      .get('bookmarkProfileScope')
      .then(async (value) => {
        if (
          typeof value.bookmarkProfileScope === 'string' &&
          value.bookmarkProfileScope
        )
          return value.bookmarkProfileScope;
        const id = crypto.randomUUID();
        await browser.storage.local.set({ bookmarkProfileScope: id });
        return id;
      })
      .catch((error: unknown) => {
        scope = undefined;
        throw error;
      });
    return scope;
  });
});
