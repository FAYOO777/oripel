import { useEffect, useState } from 'react';
import { db, liveQuery } from '@fff/core/storage';
import mistyLake from '../assets/misty-lake.webp';

// One decoded full-size resource is shared by the real canvas and its preview.
// Retain the previous decoded image until its replacement is ready.
export function useWallpaper(id: string | null) {
  const [attempt, setAttempt] = useState(0);
  const [resource, setResource] = useState({ url: mistyLake, error: '' });
  useEffect(() => {
    if (!id) {
      setResource((current) =>
        current.url === mistyLake && !current.error
          ? current
          : { url: mistyLake, error: '' },
      );
      return;
    }
    let disposed = false;
    let revision = 0;
    let unsubscribe = () => {};
    const failed = () => {
      revision++;
      if (!disposed)
        setResource({
          url: mistyLake,
          error: '自定义壁纸存储暂不可用，已显示默认壁纸。',
        });
    };
    void db.open().then(() => {
      if (disposed) return;
      const subscription = liveQuery(() =>
        db.wallpaperImages.get(id),
      ).subscribe({
        next: (record) => {
          const current = ++revision;
          if (!record) {
            setResource({
              url: mistyLake,
              error: '自定义壁纸已不存在，已显示默认壁纸。',
            });
            return;
          }
          let url: string;
          try {
            url = URL.createObjectURL(record.blob);
          } catch {
            setResource({
              url: mistyLake,
              error: '自定义壁纸数据无法读取，已显示默认壁纸。',
            });
            return;
          }
          const image = new Image();
          image.src = url;
          void image.decode().then(
            () => {
              if (disposed || revision !== current) URL.revokeObjectURL(url);
              else setResource({ url, error: '' });
            },
            () => {
              URL.revokeObjectURL(url);
              if (!disposed && revision === current)
                setResource({
                  url: mistyLake,
                  error: '自定义壁纸无法解码，已显示默认壁纸。',
                });
            },
          );
        },
        error: failed,
      });
      unsubscribe = () => subscription.unsubscribe();
    }, failed);
    return () => {
      disposed = true;
      unsubscribe();
    };
  }, [id, attempt]);
  useEffect(
    () => () => {
      if (resource.url.startsWith('blob:')) URL.revokeObjectURL(resource.url);
    },
    [resource.url],
  );
  return {
    ...(id ? resource : { url: mistyLake, error: '' }),
    retry: () => setAttempt((value) => value + 1),
  };
}
