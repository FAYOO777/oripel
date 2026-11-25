import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { StartPage } from '@oripel/ui/start-page';
import '@oripel/ui/styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StartPage suggestionTransport="same-origin" />
  </StrictMode>,
);
