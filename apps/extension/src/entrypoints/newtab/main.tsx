import { aiHistory } from '../../ai-history';
import { aiService } from '../../ai';
import { nativeBookmarks } from '../../bookmarks';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { StartPage } from '@fff/ui/start-page';
import '@fff/ui/styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StartPage
      bookmarkSource={nativeBookmarks}
      aiService={aiService}
      aiHistory={aiHistory}
    />
  </StrictMode>,
);
