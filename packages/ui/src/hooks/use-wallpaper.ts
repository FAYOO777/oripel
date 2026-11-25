import { useCallback, useEffect, useRef, useState } from 'react';
import { db, liveQuery } from '@oripel/core/storage';
import {
  forgetWallpaperSample,
  rememberWallpaperSample,
} from '../lib/wallpaper-sampling';

const noop = () => {};
export type RetainWallpaper = (url: string) => () => void;

// One decoded full-size resource is shared by the real canvas and its preview.
// Retain the previous decoded image until its replacement is ready.
export function useWallpaper(id: string | null) {
  const [attempt, setAttempt] = useState(0);
  const references = useRef(new Map<string, number>());
  const owners = useRef(new Set<() => void>());
  const retain = useCallback<RetainWallpaper>((url) => {
    const count = references.current.get(url);
    if (count === undefined) return noop;
    references.current.set(url, count + 1);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const remaining = (references.current.get(url) ?? 1) - 1;
      if (remaining) references.current.set(url, remaining);
      else {
        references.current.delete(url);
        forgetWallpaperSample(url);
        URL.revokeObjectURL(url);
      }
    };
  }, []);
  const [resource, setResource] = useState({
    url: '',
    error: '',
    missing: false,
    selection: null as string | null,
    release: noop,
  });
  useEffect(() => {
    const fallback = (error = '', missing = false) =>
      setResource({ url: '', error, missing, selection: id, release: noop });
    if (!id) {
      fallback();
      return;
    }
    let disposed = false;
    let revision = 0;
    const pending = new Set<() => void>();
    let unsubscribe = () => {};
    const failed = () => {
      revision++;
      if (!disposed) fallback('自定义壁纸存储暂不可用，已显示纯色背景。');
    };
    void db.open().then(() => {
      if (disposed) return;
      const subscription = liveQuery(() =>
        db.wallpaperImages.get(id),
      ).subscribe({
        next: (record) => {
          if (disposed) return;
          const current = ++revision;
          if (!record) {
            fallback('自定义壁纸已不存在，已显示纯色背景。', true);
            return;
          }
          let url: string;
          try {
            url = URL.createObjectURL(record.blob);
          } catch {
            fallback('自定义壁纸数据无法读取，已显示纯色背景。');
            return;
          }
          // The loader owns one reference; visible transition layers acquire
          // their own before this owner is released after the next commit.
          references.current.set(url, 0);
          const releaseReference = retain(url);
          const release = () => {
            owners.current.delete(release);
            pending.delete(release);
            releaseReference();
          };
          owners.current.add(release);
          pending.add(release);
          const image = new Image();
          image.src = url;
          void image.decode().then(
            () => {
              pending.delete(release);
              if (disposed || revision !== current) release();
              else {
                rememberWallpaperSample(url, image);
                setResource({
                  url,
                  error: '',
                  missing: false,
                  selection: id,
                  release,
                });
              }
            },
            () => {
              release();
              if (!disposed && revision === current)
                fallback('自定义壁纸无法解码，已显示纯色背景。');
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
      for (const release of pending) release();
    };
  }, [id, attempt, retain]);
  useEffect(() => resource.release, [resource.release]);
  useEffect(() => {
    const resources = owners.current;
    return () => {
      for (const release of resources) release();
    };
  }, []);
  return {
    url: id ? resource.url : '',
    error: id && resource.selection === id ? resource.error : '',
    missingId: id && resource.selection === id && resource.missing ? id : null,
    ready: !id || resource.selection === id,
    retain,
    retry: () => setAttempt((value) => value + 1),
  };
}
