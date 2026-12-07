import { Component, type ReactNode } from 'react';
import { useI18n } from '../lib/use-i18n';
import { Button } from './button';

function StartPageError() {
  const { t } = useI18n();
  return (
    <main className="grid min-h-svh place-items-center bg-background p-6 text-foreground">
      <section
        role="alert"
        className="w-full max-w-md space-y-3 rounded-xl border bg-card p-6 text-card-foreground"
      >
        <h1 className="type-section-title">{t('start.error.title')}</h1>
        <p className="type-body text-muted-foreground">
          {t('start.error.description')}
        </p>
        <Button variant="outline" onClick={() => window.location.reload()}>
          {t('start.error.reload')}
        </Button>
      </section>
    </main>
  );
}

export class StartPageErrorBoundary extends Component<{ children: ReactNode }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override render() {
    return this.state.failed ? <StartPageError /> : this.props.children;
  }
}
