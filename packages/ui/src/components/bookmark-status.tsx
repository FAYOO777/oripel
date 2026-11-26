import { bookmarkLinks } from '@oripel/core/bookmarks';
import { useBookmarks } from '../lib/bookmark-context';
import { Button } from './button';

export function BookmarkStatus({
  readOnly = false,
  detailed = false,
}: {
  readOnly?: boolean;
  detailed?: boolean;
}) {
  const bookmarks = useBookmarks();
  const count = bookmarkLinks(bookmarks.nodes).length;
  const message =
    bookmarks.status === 'unavailable'
      ? '浏览器书签仅在扩展中可用，Web 版无法读取。'
      : bookmarks.status === 'permission'
        ? '授权后显示当前浏览器的书签。'
        : bookmarks.status === 'loading'
          ? '正在读取浏览器书签…'
          : bookmarks.status === 'error'
            ? '浏览器书签读取失败，请重试。'
            : !count
              ? '浏览器中还没有书签。'
              : detailed
                ? `已连接浏览器书签，共 ${count} 条。`
                : '';
  if (!message && !bookmarks.mock) return null;
  return (
    <div className="space-y-2 px-2 py-2 text-xs font-normal" role="status">
      {bookmarks.mock && (
        <p className="text-muted-foreground">Mock 测试书签 · 非浏览器数据</p>
      )}
      {message && <p className="text-muted-foreground">{message}</p>}
      {bookmarks.error && (
        <p className="text-muted-foreground">{bookmarks.error}</p>
      )}
      {!readOnly && bookmarks.status === 'permission' && (
        <Button
          variant="default"
          size="sm"
          onClick={bookmarks.requestPermission}
        >
          授权读取书签
        </Button>
      )}
      {!readOnly && bookmarks.status === 'error' && (
        <Button
          variant="outline"
          size="sm"
          className="text-foreground"
          onClick={() => {
            void bookmarks.refresh();
          }}
        >
          重试读取
        </Button>
      )}
    </div>
  );
}
