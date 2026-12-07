import { aiUsage } from '../../ai-usage';
import { browser } from 'wxt/browser';
import { aiHistory } from '../../ai-history';
import { nativeBookmarks } from '../../bookmarks';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { StartPage } from '@oripel/ui/start-page';
import { StartPageErrorBoundary } from '@oripel/ui/components/start-page-error-boundary';
import '@oripel/ui/styles.css';

const loadAiService = () =>
  import('../../ai').then(({ aiService }) => aiService);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StartPageErrorBoundary>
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
        loadAiService={loadAiService}
        aiHistory={aiHistory}
        aiUsage={aiUsage}
      />
    </StartPageErrorBoundary>
  </StrictMode>,
);
