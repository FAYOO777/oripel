export interface SearchModifiers {
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}

export function hasSearchModifier(event: SearchModifiers) {
  return event.ctrlKey || event.metaKey || event.shiftKey || event.altKey;
}

// Input submissions use the same browser link action as modified result clicks.
export function openModifiedSearch(url: string, event: SearchModifiers) {
  const link = document.createElement('a');
  link.href = url;
  link.rel = 'noopener noreferrer';
  document.body.append(link);
  try {
    link.dispatchEvent(
      new MouseEvent('click', { ...event, bubbles: true, cancelable: true }),
    );
  } finally {
    link.remove();
  }
}

export async function openSearchDestination(
  url: string,
  mode: 'current' | 'new-tab',
  openTab?: (url: string) => Promise<void>,
) {
  if (mode === 'current') {
    window.location.assign(url);
  } else if (openTab) {
    await openTab(url);
  } else {
    // Development fallback: detect blocking before severing opener and navigating.
    const tab = window.open('about:blank', '_blank');
    if (!tab) throw new Error('New tab blocked');
    tab.opener = null;
    tab.location.replace(url);
  }
}
