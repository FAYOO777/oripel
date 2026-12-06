import { lazy, Suspense } from 'react';
import { SettingsMarginRow } from './settings-margin-note';
import { version } from '../../package.json';
import { useI18n } from '../lib/use-i18n';
import { Button } from './button';
import { LanguagePicker } from './language-picker';
import { ScrollArea } from './scroll-area';

const DataManagement = lazy(() =>
  import('./data-management').then((module) => ({
    default: module.DataManagement,
  })),
);

type ManifestRuntime = {
  runtime?: { getManifest?: () => { version_name?: string; version: string } };
};

function installedVersion() {
  const { chrome, browser } = globalThis as typeof globalThis & {
    chrome?: ManifestRuntime;
    browser?: ManifestRuntime;
  };
  const manifest =
    chrome?.runtime?.getManifest?.() ?? browser?.runtime?.getManifest?.();
  return manifest?.version_name || manifest?.version || version;
}

const repository = 'https://github.com/FAYOO777/oripel';

export function GeneralSettings({
  onReplayOnboarding,
}: {
  onReplayOnboarding: () => void;
}) {
  const { t } = useI18n();
  return (
    <ScrollArea
      className="settings-controls-scroll"
      viewportProps={{
        className: 'settings-appearance-controls',
        role: 'region',
        'aria-label': t('settings.general.title'),
      }}
    >
      <div className="settings-margin-layout space-y-6">
        <SettingsMarginRow>
          <p className="type-body text-muted-foreground">
            {t('settings.general.description')}
          </p>
        </SettingsMarginRow>
        <SettingsMarginRow>
          <LanguagePicker />
        </SettingsMarginRow>
        <SettingsMarginRow>
          <section aria-labelledby="general-onboarding-title">
            <div className="settings-section-head">
              <h2 id="general-onboarding-title" className="type-section-title">
                {t('settings.general.onboardingTitle')}
              </h2>
            </div>
            <div className="settings-group">
              <div className="settings-group-row flex flex-wrap items-center justify-between gap-4">
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="type-meta text-muted-foreground">
                    {t('settings.general.onboardingDescription')}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={onReplayOnboarding}
                >
                  {t('settings.general.replayOnboarding')}
                </Button>
              </div>
            </div>
          </section>
        </SettingsMarginRow>
        <SettingsMarginRow note={<p>{t('data.marginNote')}</p>}>
          <Suspense
            fallback={
              <p className="type-meta text-muted-foreground">
                {t('settings.loading.data')}
              </p>
            }
          >
            <DataManagement />
          </Suspense>
        </SettingsMarginRow>
        <SettingsMarginRow>
          <section aria-labelledby="general-about-title">
            <div className="settings-section-head">
              <h2 id="general-about-title" className="type-section-title">
                {t('settings.general.aboutTitle')}
              </h2>
            </div>
            <div className="settings-group">
              <div className="settings-group-row space-y-2">
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <p className="type-label">Oripel</p>
                  <span className="type-meta text-muted-foreground">
                    v{installedVersion()}
                  </span>
                </div>
                <p className="type-body text-muted-foreground">
                  {t('settings.general.aboutDescription')}
                </p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <Button
                    asChild
                    size="sm"
                    variant="link"
                    className="h-auto p-0"
                  >
                    <a href={repository} target="_blank" rel="noreferrer">
                      {t('settings.general.aboutRepository')}
                    </a>
                  </Button>
                  <Button
                    asChild
                    size="sm"
                    variant="link"
                    className="h-auto p-0"
                  >
                    <a
                      href={`${repository}/issues`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {t('settings.general.aboutIssues')}
                    </a>
                  </Button>
                  <span className="type-meta text-muted-foreground">
                    {t('settings.general.aboutLicense')}
                  </span>
                </div>
              </div>
            </div>
          </section>
        </SettingsMarginRow>
      </div>
    </ScrollArea>
  );
}
