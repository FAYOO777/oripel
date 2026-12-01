import { useI18n } from '../lib/use-i18n';
import { Button } from './button';
import { LanguagePicker } from './language-picker';
import { ScrollArea } from './scroll-area';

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
      <div className="w-full max-w-[50rem] space-y-6">
        <p className="type-body text-muted-foreground">
          {t('settings.general.description')}
        </p>
        <LanguagePicker />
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
              <Button size="sm" variant="outline" onClick={onReplayOnboarding}>
                {t('settings.general.replayOnboarding')}
              </Button>
            </div>
          </div>
        </section>
      </div>
    </ScrollArea>
  );
}
