import { useEffect, useState } from 'react';
import { StartPage } from '@oripel/ui/start-page';
import { createDemoBookmarks, demoAi, demoHistory } from './fixtures';

export function ProductSpecimen() {
  const [source] = useState(createDemoBookmarks);
  useEffect(() => {
    parent.postMessage({ type: 'component-lab-ready' }, location.origin);
  }, []);
  return (
    <StartPage
      bookmarkSource={source}
      aiService={demoAi}
      aiHistory={demoHistory}
    />
  );
}
