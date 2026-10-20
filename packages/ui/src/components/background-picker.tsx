import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Trash2, Upload } from 'lucide-react';
import {
  SOLID_BACKGROUNDS,
  normalizeHex,
  type BackgroundSettings,
  type BackgroundUpdate,
} from '@fff/core/background';
import { db, liveQuery, type Wallpaper } from '@fff/core/storage';
import {
  deleteWallpaper,
  saveWallpaper,
  wallpaperError,
} from '@fff/core/wallpapers';
import mistyLake from '../assets/misty-lake.webp';
import { AspectRatio } from './aspect-ratio';
import { Button } from './button';
import { Input } from './input';
import { ToggleGroup, ToggleGroupItem } from './toggle-group';
import { SelectionCheck } from './selection-check';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from './dialog';

function Thumbnail({ blob }: { blob: Blob }) {
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(blob);
    if (ref.current) ref.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  return <img ref={ref} alt="" className="size-full object-cover" />;
}

export function BackgroundPicker({
  background,
  onChange,
  active,
}: {
  background: BackgroundSettings;
  onChange: (update: BackgroundUpdate) => void;
  active: boolean;
}) {
  const [wallpapers, setWallpapers] = useState<Wallpaper[]>([]);
  const [readError, setReadError] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState<Wallpaper | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (!active) return;
    let disposed = false;
    let unsubscribe = () => {};
    // liveQuery suppresses DatabaseClosedError, including wrapped auto-open
    // failures. Observe open() directly instead of showing an empty library.
    const fail = (error: unknown) => {
      if (!disposed) setReadError(`无法读取壁纸库：${wallpaperError(error)}`);
    };
    void db.open().then(() => {
      if (disposed) return;
      const subscription = liveQuery(() =>
        db.wallpapers.orderBy('createdAt').toArray(),
      ).subscribe({
        next: (items) => {
          setWallpapers(items);
          setReadError('');
        },
        error: fail,
      });
      unsubscribe = () => subscription.unsubscribe();
    }, fail);
    return () => {
      disposed = true;
      unsubscribe();
    };
  }, [active, retry]);
  const [draft, setDraft] = useState(background.color);
  const [lastColor, setLastColor] = useState(background.color);
  const [colorError, setColorError] = useState('');
  if (lastColor !== background.color) {
    setLastColor(background.color);
    setDraft(background.color);
    setColorError('');
  }
  function commitColor() {
    const color = normalizeHex(draft);
    if (!color) {
      setColorError('请输入 #RGB 或 #RRGGBB 格式的颜色。');
      return;
    }
    setColorError('');
    setDraft(color);
    onChange({ color });
  }
  async function upload(file: File) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await saveWallpaper(file);
      if (mounted.current) setMessage('图片已保存，选择缩略图即可使用。');
    } catch (error) {
      if (mounted.current) setError(wallpaperError(error));
    } finally {
      if (mounted.current) setBusy(false);
    }
  }
  async function remove() {
    if (!deleting) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await deleteWallpaper(deleting.id);
      if (mounted.current) {
        onChange((current) =>
          current.wallpaperId === deleting.id ? { wallpaperId: null } : {},
        );
        setDeleting(null);
      }
    } catch (error) {
      if (mounted.current) setError(wallpaperError(error));
    } finally {
      if (mounted.current) setBusy(false);
    }
  }
  return (
    <section className="space-y-5" aria-label="画布背景">
      <div>
        <h2 className="text-sm font-medium">背景</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          选择壁纸或纯色，两种模式分别保留上次选择。
        </p>
      </div>
      <ToggleGroup
        type="single"
        spacing={0}
        value={background.mode}
        onValueChange={(mode) => {
          if (mode === 'wallpaper' || mode === 'solid') onChange({ mode });
        }}
        aria-label="背景模式"
        className="appearance-segments"
      >
        <ToggleGroupItem value="wallpaper">
          <span>壁纸</span>
        </ToggleGroupItem>
        <ToggleGroupItem value="solid">
          <span>纯色</span>
        </ToggleGroupItem>
      </ToggleGroup>
      {background.mode === 'wallpaper' ? (
        <div className="space-y-4">
          <ToggleGroup
            type="single"
            spacing={3}
            value={background.wallpaperId ?? 'default'}
            onValueChange={(id) => {
              if (id) onChange({ wallpaperId: id === 'default' ? null : id });
            }}
            aria-label="壁纸选项"
            className="grid w-full grid-cols-2 items-start gap-3"
          >
            <div className="min-w-0">
              <ToggleGroupItem
                value="default"
                aria-label="使用雾隐山湖背景"
                className="relative block h-auto w-full overflow-hidden rounded-lg border border-input p-0 data-[state=on]:ring-2 data-[state=on]:ring-ring"
              >
                <AspectRatio ratio={16 / 9}>
                  <img
                    src={mistyLake}
                    alt=""
                    className="size-full object-cover"
                  />
                </AspectRatio>
                {!background.wallpaperId && (
                  <SelectionCheck className="absolute right-2 bottom-2" />
                )}
              </ToggleGroupItem>
              <p className="mt-2 text-xs text-muted-foreground">
                雾隐山湖 · 默认
              </p>
            </div>
            {wallpapers.map((item) => (
              <div
                key={item.id}
                className="min-w-0"
                data-wallpaper-id={item.id}
              >
                <ToggleGroupItem
                  value={item.id}
                  aria-label={`使用壁纸 ${item.name}`}
                  className="relative block h-auto w-full overflow-hidden rounded-lg border border-input p-0 data-[state=on]:ring-2 data-[state=on]:ring-ring"
                >
                  <AspectRatio ratio={16 / 9}>
                    <Thumbnail blob={item.thumbnail} />
                  </AspectRatio>
                  {background.wallpaperId === item.id && (
                    <SelectionCheck className="absolute right-2 bottom-2" />
                  )}
                </ToggleGroupItem>
                <div className="mt-1 flex min-w-0 items-center gap-1">
                  <span
                    className="min-w-0 flex-1 truncate text-xs text-muted-foreground"
                    title={item.name}
                  >
                    {item.name}
                  </span>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`删除壁纸 ${item.name}`}
                    disabled={busy}
                    onClick={() => {
                      setError('');
                      setDeleting(item);
                    }}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              </div>
            ))}
          </ToggleGroup>
          <input
            ref={input}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            aria-label="上传壁纸文件"
            disabled={busy}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void upload(file);
            }}
          />
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => input.current?.click()}
          >
            <Upload />
            {busy ? '正在处理…' : '上传并保存壁纸'}
          </Button>
          <p className="text-xs leading-5 text-muted-foreground">
            JPG、PNG、WebP；每张 ≤10MB、≤2400 万像素。最多 20 张，总计
            ≤100MB。图片仅保存在此浏览器。
          </p>
          {readError && (
            <div role="status" className="space-y-2 text-sm text-destructive">
              <p>{readError}</p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setRetry((value) => value + 1)}
              >
                重新读取
              </Button>
            </div>
          )}
          <Button
            variant="link"
            size="sm"
            className="h-auto justify-start p-0 text-xs has-[>svg]:px-0"
            asChild
          >
            <a
              href="https://unsplash.com/photos/aM8XcigNdDg"
              target="_blank"
              rel="noreferrer"
            >
              默认壁纸：Raymond / Unsplash
              <ArrowUpRight />
            </a>
          </Button>
        </div>
      ) : (
        <div className="space-y-4">
          <ToggleGroup
            type="single"
            variant="outline"
            spacing={2}
            value={background.color}
            onValueChange={(color) => {
              if (color) onChange({ color });
            }}
            className="flex-wrap justify-start"
            aria-label="纯色预设"
          >
            {SOLID_BACKGROUNDS.map((option) => (
              <ToggleGroupItem
                key={option.id}
                value={option.color}
                aria-label={`使用${option.name}背景`}
              >
                <span
                  aria-hidden
                  className="size-4 rounded-full border border-input"
                  style={{ backgroundColor: option.color }}
                />
                {option.name}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <div className="flex items-end gap-3">
            <label className="space-y-2 text-sm">
              <span className="block">选择颜色</span>
              <Input
                type="color"
                aria-label="选择背景颜色"
                value={background.color}
                onChange={(event) => onChange({ color: event.target.value })}
                className="w-12 cursor-pointer p-1"
              />
            </label>
            <form
              className="min-w-0 flex-1 space-y-2"
              onSubmit={(event) => {
                event.preventDefault();
                commitColor();
              }}
            >
              <label htmlFor="background-hex" className="text-sm">
                HEX
              </label>
              <Input
                id="background-hex"
                value={draft}
                maxLength={7}
                spellCheck={false}
                autoComplete="off"
                aria-invalid={!!colorError}
                aria-describedby="background-hex-help"
                onChange={(event) => {
                  setDraft(event.target.value);
                  setColorError('');
                }}
                onBlur={commitColor}
              />
            </form>
          </div>
          <p id="background-hex-help" className="text-xs text-muted-foreground">
            输入 HEX 后按 Enter 或移开焦点应用。
          </p>
          {colorError && (
            <p role="status" className="text-sm text-destructive">
              {colorError}
            </p>
          )}
        </div>
      )}
      {message && (
        <p role="status" className="text-sm text-muted-foreground">
          {message}
        </p>
      )}
      {error && (
        <p role="status" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Dialog
        open={!!deleting}
        onOpenChange={(open) => {
          if (!open && !busy) setDeleting(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>删除壁纸？</DialogTitle>
            <DialogDescription>
              删除「{deleting?.name}」后无法恢复。如果正在使用，将恢复默认壁纸。
            </DialogDescription>
          </DialogHeader>
          {error && (
            <p role="status" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => setDeleting(null)}
            >
              取消
            </Button>
            <Button
              variant="destructive"
              disabled={busy}
              onClick={() => void remove()}
            >
              确认删除
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
