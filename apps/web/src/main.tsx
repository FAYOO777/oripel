import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { StartPage } from '@oripel/ui/start-page';
import '@oripel/ui/styles.css';
import { createDevAiService } from './dev-ai';

const devAiProps =
  import.meta.env.DEV && import.meta.env.VITE_ORIPEL_DEV_AI === '1'
    ? { aiService: createDevAiService() }
    : {};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StartPage suggestionTransport="same-origin" {...devAiProps} />
  </StrictMode>,
);
