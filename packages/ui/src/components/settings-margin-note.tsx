import type { ReactNode } from 'react';

export function SettingsMarginRow({
  children,
  note,
  noteLabelledBy,
}: {
  children: ReactNode;
  note?: ReactNode;
  noteLabelledBy?: string;
}) {
  return (
    <div className="settings-margin-row">
      {children}
      {note && (
        <aside
          aria-labelledby={noteLabelledBy}
          className="settings-margin-note type-meta text-muted-foreground"
        >
          {note}
        </aside>
      )}
    </div>
  );
}
