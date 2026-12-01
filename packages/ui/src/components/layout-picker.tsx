import { useId } from 'react';
import {
  CARD_RADIUS_MAX,
  CARD_RADIUS_MIN,
  DEFAULT_CARD_RADIUS,
  parseLayoutPreferences,
  type AiIslandSize,
  type LayoutPreferences,
  type WidthPreset,
} from '@oripel/core/preferences';
import type { MessageKey } from '@oripel/core/i18n';
import { useI18n } from '../lib/use-i18n';
import { Button } from './button';
import { Slider } from './slider';
import { Switch } from './switch';
import { ToggleGroup, ToggleGroupItem } from './toggle-group';

const PRESETS: { id: WidthPreset; labelKey: MessageKey }[] = [
  { id: 'compact', labelKey: 'layout.compact' },
  { id: 'standard', labelKey: 'layout.standard' },
  { id: 'spacious', labelKey: 'layout.spacious' },
];
const AI_SIZE_PRESETS: { id: AiIslandSize; labelKey: MessageKey }[] = [
  { id: 'medium', labelKey: 'layout.aiMedium' },
  { id: 'large', labelKey: 'layout.aiLarge' },
  { id: 'max', labelKey: 'layout.aiMax' },
];
const GROUPS = [
  {
    key: 'navigationWidth',
    titleKey: 'layout.navigationTitle',
    descriptionKey: 'layout.navigationDescription',
  },
  {
    key: 'searchWidth',
    titleKey: 'layout.searchTitle',
    descriptionKey: 'layout.searchDescription',
  },
] as const;

export function LayoutPicker({
  layout,
  onChange,
}: {
  layout: LayoutPreferences | undefined;
  onChange: (patch: Partial<LayoutPreferences>) => void;
}) {
  const { t } = useI18n();
  const value = parseLayoutPreferences(layout);
  const mirrorId = useId();
  const mirrorDescriptionId = `${mirrorId}-description`;
  return (
    <section aria-label={t('layout.section.aria')}>
      <div className="settings-section-head">
        <h2 className="type-section-title">{t('layout.section.title')}</h2>
      </div>
      <div className="settings-group">
        {GROUPS.map(({ key, titleKey, descriptionKey }) => (
          <section
            key={key}
            aria-label={t(titleKey)}
            className="settings-group-row space-y-3"
          >
            <div className="space-y-0.5">
              <h3 className="type-label">{t(titleKey)}</h3>
              <p className="type-meta text-muted-foreground">
                {t(descriptionKey)}
              </p>
            </div>
            <ToggleGroup
              type="single"
              spacing={0}
              value={value[key]}
              onValueChange={(next) => {
                const preset = PRESETS.find(({ id }) => id === next);
                if (preset) onChange({ [key]: preset.id });
              }}
              aria-label={t(titleKey)}
              className="appearance-segments"
            >
              {PRESETS.map(({ id, labelKey }) => (
                <ToggleGroupItem key={id} value={id} aria-label={t(labelKey)}>
                  <span>{t(labelKey)}</span>
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </section>
        ))}
        <section
          aria-label={t('layout.aiAria')}
          className="settings-group-row space-y-3"
        >
          <div className="space-y-0.5">
            <h3 className="type-label">{t('layout.aiTitle')}</h3>
            <p className="type-meta text-muted-foreground">
              {t('layout.aiDescription')}
            </p>
          </div>
          <ToggleGroup
            type="single"
            spacing={0}
            value={value.aiSize}
            onValueChange={(next) => {
              const preset = AI_SIZE_PRESETS.find(({ id }) => id === next);
              if (preset) onChange({ aiSize: preset.id });
            }}
            aria-label={t('layout.aiAria')}
            className="appearance-segments"
          >
            {AI_SIZE_PRESETS.map(({ id, labelKey }) => (
              <ToggleGroupItem key={id} value={id} aria-label={t(labelKey)}>
                <span>{t(labelKey)}</span>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </section>
        <section
          aria-label={t('layout.radiusAria')}
          className="settings-group-row space-y-2"
        >
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h3 className="type-label">{t('layout.radiusTitle')}</h3>
            <span className="ml-auto text-sm text-muted-foreground tabular-nums">
              {value.cardRadius}px
            </span>
            {value.cardRadius !== DEFAULT_CARD_RADIUS && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2"
                onClick={() => onChange({ cardRadius: DEFAULT_CARD_RADIUS })}
              >
                {t('layout.restoreDefault')}
              </Button>
            )}
          </div>
          <Slider
            thumbLabel={t('layout.radiusAria')}
            min={CARD_RADIUS_MIN}
            max={CARD_RADIUS_MAX}
            step={1}
            value={[value.cardRadius]}
            className="min-h-6"
            onValueChange={([cardRadius]) => {
              if (cardRadius !== undefined) onChange({ cardRadius });
            }}
          />
        </section>
        <section
          aria-label={t('layout.navigationSide')}
          className="settings-group-row"
        >
          <h3 className="type-label">{t('layout.navigationSide')}</h3>
          <ToggleGroup
            type="single"
            spacing={0}
            value={value.navigationSide}
            onValueChange={(navigationSide) => {
              if (navigationSide === 'left' || navigationSide === 'right')
                onChange({ navigationSide });
            }}
            aria-label={t('layout.navigationSide')}
            className="appearance-segments mt-3"
          >
            <ToggleGroupItem value="left">{t('layout.left')}</ToggleGroupItem>
            <ToggleGroupItem value="right">{t('layout.right')}</ToggleGroupItem>
          </ToggleGroup>
          <div
            className="layout-mirror-reveal"
            data-open={value.navigationSide === 'right'}
            aria-hidden={value.navigationSide !== 'right' || undefined}
            inert={value.navigationSide !== 'right'}
          >
            <div className="min-h-0 overflow-hidden">
              <div className="flex items-start justify-between gap-3 pt-3">
                <div className="min-w-0 space-y-0.5">
                  <label htmlFor={mirrorId} className="type-label">
                    {t('layout.mirror')}
                  </label>
                  <p
                    id={mirrorDescriptionId}
                    className="type-meta text-muted-foreground"
                  >
                    {t('layout.mirrorDescription')}
                  </p>
                </div>
                <Switch
                  id={mirrorId}
                  aria-describedby={mirrorDescriptionId}
                  checked={value.mirrorRightLayout}
                  onCheckedChange={(mirrorRightLayout) =>
                    onChange({ mirrorRightLayout })
                  }
                />
              </div>
            </div>
          </div>
        </section>
      </div>
    </section>
  );
}
