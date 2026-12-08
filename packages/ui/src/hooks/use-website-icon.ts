import { useCallback, useSyncExternalStore } from 'react';
import { db, liveQuery } from '@oripel/core/storage';

import { hasWebsiteIconTransparency } from '@oripel/core/website-icons';

const empty = { url: '', error: '', hasTransparency: false };
type Entry = {
  snapshot: typeof empty;
  listeners: Set<() => void>;
  stop: () => void;
};
const resources = new Map<string, Entry>();

function subscribe(id: string, listener: () => void) {
  if (!id) return () => {};
  let entry = resources.get(id);
  if (!entry) {
    const current: Entry = {
      snapshot: empty,
      listeners: new Set(),
      stop: () => {},
    };
    entry = current;
    resources.set(id, current);
    let active = true;
    let revision = 0;
    const pending = new Set<string>();
    const publish = (snapshot: typeof empty) => {
      const previous = current.snapshot.url;
      current.snapshot = snapshot;
      current.listeners.forEach((notify) => notify());
      if (previous && previous !== snapshot.url) URL.revokeObjectURL(previous);
    };
    const failed = () => {
      revision++;
      if (active)
        publish({
          ...empty,
          error: '图标暂不可用，已显示默认图标；原选择仍保留。',
        });
    };
    const subscription = liveQuery(() => db.websiteIcons.get(id)).subscribe({
      next(record) {
        const generation = ++revision;
        if (!record) {
          failed();
          return;
        }
        let url: string;
        try {
          url = URL.createObjectURL(record.blob);
        } catch {
          failed();
          return;
        }
        pending.add(url);
        const image = new Image();
        image.src = url;
        void image.decode().then(
          () => {
            pending.delete(url);
            if (!active || generation !== revision) URL.revokeObjectURL(url);
            else {
              let hasTransparency = false;
              try {
                hasTransparency = hasWebsiteIconTransparency(image);
              } catch {
                // A decoded image can still be displayed if sampling fails.
              }
              publish({ url, error: '', hasTransparency });
            }
          },
          () => {
            pending.delete(url);
            URL.revokeObjectURL(url);
            if (active && generation === revision) failed();
          },
        );
      },
      error: failed,
    });
    current.stop = () => {
      active = false;
      revision++;
      subscription.unsubscribe();
      if (current.snapshot.url) URL.revokeObjectURL(current.snapshot.url);
      for (const url of pending) URL.revokeObjectURL(url);
      resources.delete(id);
    };
  }
  entry.listeners.add(listener);
  const selected = entry;
  return () => {
    selected.listeners.delete(listener);
    if (!selected.listeners.size) selected.stop();
  };
}

export function useWebsiteIcon(id: string) {
  return useSyncExternalStore(
    useCallback((listener) => subscribe(id, listener), [id]),
    useCallback(() => resources.get(id)?.snapshot ?? empty, [id]),
    () => empty,
  );
}
