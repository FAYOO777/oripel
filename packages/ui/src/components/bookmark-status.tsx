import { bookmarkLinks } from '@oripel/core/bookmarks';
import { useSidebarBookmarks } from '../lib/bookmark-context';
import { useI18n } from '../lib/use-i18n';
import { Button } from './button';

export function BookmarkStatus({
  readOnly = false,
  detailed = false,
}: {
  readOnly?: boolean;
  detailed?: boolean;
}) {
  const { t, language } = useI18n();
  const bookmarks = useSidebarBookmarks();
  const hasVisibleEntries = bookmarks.nodes.some(
    (node) => node.kind !== 'separator',
  );
  const message =
    bookmarks.status === 'unavailable'
      ? t('bookmarks.unavailable')
      : bookmarks.status === 'permission'
        ? t('bookmarks.permission')
        : bookmarks.status === 'loading'
          ? t('bookmarks.loading')
          : bookmarks.status === 'error'
            ? t('bookmarks.error')
            : !hasVisibleEntries
              ? t('bookmarks.empty')
              : detailed
                ? t('bookmarks.connected', {
                    count: bookmarkLinks(bookmarks.nodes).length,
                  })
                : '';
  if (!message && !bookmarks.mock) return null;
  return (
    <div className="space-y-2 px-2 py-2 text-xs font-normal" role="status">
      {bookmarks.mock && (
        <p className="text-muted-foreground">{t('bookmarks.mock')}</p>
      )}
      {message && <p className="text-muted-foreground">{message}</p>}
      {bookmarks.error && (
        <p className="text-muted-foreground">
          {language === 'en' ? t('bookmarks.error') : bookmarks.error}
        </p>
      )}
      {!readOnly && bookmarks.status === 'permission' && (
        <Button
          variant="default"
          size="sm"
          onClick={bookmarks.requestPermission}
        >
          {t('bookmarks.authorize')}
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
          {t('bookmarks.retry')}
        </Button>
      )}
    </div>
  );
}
