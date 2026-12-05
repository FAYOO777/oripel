import { aiUsage } from '../../ai-usage';
import { browser } from 'wxt/browser';
import { aiHistory } from '../../ai-history';
import { aiService } from '../../ai';
import { nativeBookmarks } from '../../bookmarks';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { StartPage } from '@oripel/ui/start-page';
import '@oripel/ui/styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StartPage
      openSearchTab={async (url) => {
        await browser.tabs.create({ url, active: true });
      }}
      authorizeWebsiteIcon={(url) =>
        browser.permissions.request({
          origins: [
            import.meta.env.BROWSER === 'firefox'
              ? `${url.protocol}//${url.hostname}/*`
              : `${url.origin}/*`,
          ],
        })
      }
      bookmarkSource={nativeBookmarks}
      aiService={aiService}
      aiHistory={aiHistory}
      aiUsage={aiUsage}
    />
  </StrictMode>,
);
