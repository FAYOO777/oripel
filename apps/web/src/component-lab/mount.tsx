import { createRoot } from 'react-dom/client';
import { db } from '@fff/core/storage';
import { PREFERENCES_KEY } from '@fff/core/preferences';
import { seedDemo, seedDemoMedia } from './fixtures';
import { ProductSpecimen } from './product-specimen';
import { ComponentLab } from './page';
import '@fff/ui/styles.css';
import './page.css';

seedDemo();
window.addEventListener('pagehide', () => db.close());
const specimen =
  new URLSearchParams(location.search).get('specimen') === 'product';
if (specimen) {
  window.addEventListener('message', (event: MessageEvent) => {
    if (event.source !== parent || event.origin !== location.origin) return;
    const message = event.data;
    if (message?.type !== 'component-lab') return;
    if (message.theme === 'dark' || message.theme === 'light') {
      const prefs = JSON.parse(localStorage.getItem(PREFERENCES_KEY)!);
      localStorage.setItem(
        PREFERENCES_KEY,
        JSON.stringify({ ...prefs, themeMode: message.theme }),
      );
      window.dispatchEvent(
        new StorageEvent('storage', { key: PREFERENCES_KEY }),
      );
    }
    if (['home', 'settings', 'ai'].includes(message.mode)) {
      const current = document
        .querySelector('[data-testid="primary-island"]')
        ?.getAttribute('data-mode');
      if (current === message.mode) return;
      if (message.mode === 'home') {
        const back =
          document.querySelector<HTMLButtonElement>(
            'button[aria-label="返回搜索"], button[aria-label="返回首页"]',
          ) ??
          [
            ...document.querySelectorAll<HTMLButtonElement>(
              '.settings-page-header button',
            ),
          ].find((button) => button.textContent?.trim() === '返回首页');
        back?.click();
        return;
      }
      const invoke = () => {
        const ai =
          document.querySelector<HTMLButtonElement>('[data-ai-trigger]');
        const settings = document.querySelector<HTMLButtonElement>(
          'button[aria-label="设置"], button[aria-label="返回首页"]',
        );
        if (
          message.mode === 'ai' &&
          ai?.getAttribute('aria-current') !== 'page'
        )
          ai?.click();
        if (
          message.mode === 'settings' &&
          settings?.getAttribute('aria-label') === '设置'
        )
          settings.click();
        // ResourceNavigation's footer already closes the mobile Sheet.
        // A second toggle here would reopen the exiting Sheet.
      };
      if (!document.querySelector('[data-ai-trigger]')) {
        document
          .querySelector<HTMLButtonElement>(
            'button[aria-label="打开资源导航"], button[aria-label="打开设置导航"]',
          )
          ?.click();
        requestAnimationFrame(invoke);
      } else invoke();
    }
  });
  window.addEventListener('lab-navigation', () => {
    parent.postMessage({ type: 'component-lab-navigation' }, location.origin);
  });
}
async function mount() {
  await seedDemoMedia(!specimen);
  createRoot(document.getElementById('root')!).render(
    specimen ? <ProductSpecimen /> : <ComponentLab />,
  );
}
void mount();
