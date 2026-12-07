import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { StartPage } from '@oripel/ui/start-page';
import { StartPageErrorBoundary } from '@oripel/ui/components/start-page-error-boundary';
import '@oripel/ui/styles.css';
import { createDevAiService } from './dev-ai';
import { createDevAiUsage } from './dev-ai-usage';

const devAiUsage =
  import.meta.env.DEV && import.meta.env.VITE_ORIPEL_DEV_AI === '1'
    ? createDevAiUsage()
    : undefined;
const devAiProps = devAiUsage
  ? { aiService: createDevAiService(devAiUsage), aiUsage: devAiUsage }
  : {};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StartPageErrorBoundary>
      <StartPage suggestionTransport="same-origin" {...devAiProps} />
    </StartPageErrorBoundary>
  </StrictMode>,
);
