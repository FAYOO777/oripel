import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { StartPage } from '@fff/ui/start-page';
import '@fff/ui/styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StartPage suggestionTransport="same-origin" />
  </StrictMode>,
);
