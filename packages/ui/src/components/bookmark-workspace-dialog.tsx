import { useRef, useState } from 'react';
import {
  bookmarkLinks,
  findOripelWorkspaceFolder,
} from '@oripel/core/bookmarks';
import { useBookmarks } from '../lib/bookmark-context';
import { useI18n } from '../lib/use-i18n';
import {
  usePreferences,
  updatePreferences,
  readPreferences,
} from '../lib/use-preferences';
import { Button } from './button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './dialog';

export function BookmarkWorkspaceGuide() {
  const { justAuthorized, status, canWrite } = useBookmarks();
  const [preferences] = usePreferences();
  if (
    !justAuthorized ||
    status !== 'ready' ||
    !canWrite ||
    preferences.bookmarkWorkspace === 'oripel' ||
    preferences.bookmarkWorkspaceDismissed
  )
    return null;
  return <BookmarkWorkspaceDialog recommended />;
}

export function BookmarkWorkspaceDialog({
  recommended = false,
  onDone,
}: {
  recommended?: boolean;
  onDone?: () => void;
}) {
  const { t } = useI18n();
  const bookmarks = useBookmarks();
  const [copyExisting, setCopyExisting] = useState(true);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const pending = useRef(false);
  const bound = findOripelWorkspaceFolder(
    bookmarks.nodes,
    readPreferences().bookmarkWorkspaceFolderId,
  );
  const canCopy =
    !bound?.children.length && bookmarkLinks(bookmarks.nodes).length > 0;
  async function enable() {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setFailed(false);
    try {
      const { folderId } = await bookmarks.setupWorkspace({
        copyExisting: canCopy && copyExisting,
        preferredId: readPreferences().bookmarkWorkspaceFolderId,
      });
      updatePreferences({
        bookmarkWorkspace: 'oripel',
        bookmarkWorkspaceDismissed: true,
        bookmarkWorkspaceFolderId: folderId,
      });
      onDone?.();
    } catch {
      setFailed(true);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  function dismiss() {
    if (pending.current) return;
    if (recommended) updatePreferences({ bookmarkWorkspaceDismissed: true });
    onDone?.();
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !recommended) dismiss();
      }}
    >
      <DialogContent
        showCloseButton={!recommended && !busy}
        className="max-h-[calc(100svh-2rem)] overflow-y-auto sm:max-w-lg"
        onEscapeKeyDown={(event) => {
          if (recommended || busy) event.preventDefault();
        }}
        onInteractOutside={(event) => {
          if (recommended || busy) event.preventDefault();
        }}
      >
        <DialogHeader>
          <DialogTitle>{t('bookmarks.workspace.title')}</DialogTitle>
          <DialogDescription>
            {t('bookmarks.workspace.description')}
          </DialogDescription>
        </DialogHeader>
        <ul className="list-disc space-y-2 ps-5 text-sm text-muted-foreground">
          <li>{t('bookmarks.workspace.clean')}</li>
          <li>{t('bookmarks.workspace.organize')}</li>
          <li>{t('bookmarks.workspace.portable')}</li>
        </ul>
        {canCopy && (
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={copyExisting}
              disabled={busy}
              onChange={(event) => setCopyExisting(event.currentTarget.checked)}
              className="size-4 shrink-0 accent-primary"
            />
            {t('bookmarks.workspace.copy')}
          </label>
        )}
        {failed && (
          <p role="alert" className="text-sm text-destructive">
            {t('bookmarks.workspace.setupFailed')}
          </p>
        )}
        <DialogFooter className="flex-wrap">
          <Button variant="ghost" disabled={busy} onClick={dismiss}>
            {t('bookmarks.workspace.keepNative')}
          </Button>
          <Button
            disabled={busy || bookmarks.status !== 'ready'}
            onClick={() => void enable()}
          >
            {t(
              busy
                ? 'bookmarks.workspace.settingUp'
                : recommended
                  ? 'bookmarks.workspace.recommended'
                  : 'bookmarks.workspace.enable',
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
