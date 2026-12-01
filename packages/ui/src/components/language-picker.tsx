import type { LanguagePreference, MessageKey } from '@oripel/core/i18n';
import { useI18n } from '../lib/use-i18n';
import { ToggleGroup, ToggleGroupItem } from './toggle-group';

const options = [
  { value: 'system', labelKey: 'language.system' },
  { value: 'zh-CN', labelKey: 'language.zh' },
  { value: 'en', labelKey: 'language.en' },
] as const satisfies readonly {
  value: LanguagePreference;
  labelKey: MessageKey;
}[];

export function LanguagePicker() {
  const { preference, t, setLanguage } = useI18n();
  return (
    <section aria-label={t('language.title')}>
      <div className="settings-section-head">
        <h2 className="type-section-title">{t('language.title')}</h2>
      </div>
      <div className="settings-group">
        <div className="settings-group-row space-y-3">
          <p className="type-meta text-muted-foreground">
            {t('language.description')}
          </p>
          <ToggleGroup
            type="single"
            spacing={0}
            value={preference}
            onValueChange={(value) => {
              if (value === 'system' || value === 'zh-CN' || value === 'en')
                setLanguage(value);
            }}
            className="appearance-segments"
            aria-label={t('language.aria')}
          >
            {options.map(({ value, labelKey }) => (
              <ToggleGroupItem
                key={value}
                value={value}
                data-language-option={value}
              >
                <span>{t(labelKey)}</span>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      </div>
    </section>
  );
}
