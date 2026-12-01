import { useId, useState } from 'react';
import type { MessageKey } from '@oripel/core/i18n';
import { DraftField } from './draft-field';
import {
  DEFAULT_GREETING_SETTINGS,
  daysInMonth,
  DAILY_GREETINGS,
  MAX_CUSTOM_LENGTH,
  MAX_NICKNAME_LENGTH,
  type GreetingSettings,
  validateCustomText,
  validateNickname,
} from '@oripel/core/greeting';
import { Button } from './button';
import { Label } from './label';
import { useI18n } from '../lib/use-i18n';
import { Switch } from './switch';
import { ToggleGroup, ToggleGroupItem } from './toggle-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './select';

const MONTHS = Array.from({ length: 12 }, (_, i) => `${i + 1}`);
const MAX_DAY = 31;

export interface GreetingPickerProps {
  settings: GreetingSettings | undefined;
  onChange: (settings: GreetingSettings) => void;
}

interface BirthdayDraft {
  month: string;
  day: string;
}

const EMPTY_DRAFT: BirthdayDraft = { month: '', day: '' };

const birthdaySignature = (value: GreetingSettings['birthday']): string =>
  value ? `${value.month}-${value.day}` : '';

const toDraft = (value: GreetingSettings['birthday']): BirthdayDraft =>
  value
    ? { month: String(value.month), day: String(value.day) }
    : { ...EMPTY_DRAFT };

/**
 * Month/day selects keep an incomplete selection as a draft: picking one side
 * never writes or resets the other. Selecting "unset" on either side clears
 * the saved birthday; re-selecting the other side saves again. External
 * settings updates reset the half-picked draft, matching the text fields.
 */
function BirthdayDraftFields({
  birthday,
  onCommit,
  monthId,
  active,
}: {
  active: boolean;
  birthday: GreetingSettings['birthday'];
  onCommit: (value: GreetingSettings['birthday']) => void;
  monthId: string;
}) {
  const { t } = useI18n();
  const [monthOpen, setMonthOpen] = useState(false);
  const [dayOpen, setDayOpen] = useState(false);
  // Select menus live in a portal, outside the hidden fields. Close only the
  // menus when their controls become inactive; keep the birthday draft intact.
  if (!active && (monthOpen || dayOpen)) {
    setMonthOpen(false);
    setDayOpen(false);
  }
  const [draft, setDraft] = useState<BirthdayDraft>(() => toDraft(birthday));
  const [savedSignature, setSavedSignature] = useState(() =>
    birthdaySignature(birthday),
  );

  if (birthdaySignature(birthday) !== savedSignature) {
    setSavedSignature(birthdaySignature(birthday));
    setDraft(toDraft(birthday));
  }

  const save = (next: GreetingSettings['birthday']) => {
    // Our own save must not replace a half-picked draft with the null value
    // just written. External changes still reset it through the prop check.
    setSavedSignature(birthdaySignature(next));
    onCommit(next);
  };

  const clearBirthday = () => {
    setDraft({ ...EMPTY_DRAFT });
    save(null);
  };

  const changeMonth = (month: string) => {
    const nextDraft: BirthdayDraft = {
      month,
      day:
        draft.day && Number(draft.day) > daysInMonth(Number(month))
          ? '' // The kept day no longer exists in the month; half-pick again.
          : draft.day,
    };
    setDraft(nextDraft);
    if (nextDraft.day)
      save({ month: Number(month), day: Number(nextDraft.day) });
    else if (birthday) save(null);
  };

  const changeDay = (day: string) => {
    const nextDraft: BirthdayDraft = { ...draft, day };
    setDraft(nextDraft);
    if (draft.month) save({ month: Number(draft.month), day: Number(day) });
  };

  const dayCount = draft.month ? daysInMonth(Number(draft.month)) : MAX_DAY;
  const hasDraft = Boolean(draft.month || draft.day);

  return (
    <div className="flex items-center gap-2">
      {hasDraft && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-8 px-2 text-muted-foreground hover:text-foreground"
          onClick={clearBirthday}
        >
          {t('greeting.picker.clear')}
        </Button>
      )}
      <Select
        open={active && monthOpen}
        onOpenChange={setMonthOpen}
        value={draft.month}
        onValueChange={changeMonth}
      >
        <SelectTrigger
          id={monthId}
          aria-label={t('greeting.picker.birthdayMonth')}
          className="w-24"
        >
          <SelectValue placeholder={t('greeting.picker.monthPlaceholder')} />
        </SelectTrigger>
        <SelectContent className="max-h-[min(16rem,var(--radix-select-content-available-height))]">
          {MONTHS.map((month) => (
            <SelectItem key={month} value={month}>
              {t('greeting.picker.monthOption', { month })}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select
        open={active && dayOpen}
        onOpenChange={setDayOpen}
        value={draft.day}
        onValueChange={changeDay}
      >
        <SelectTrigger
          aria-label={t('greeting.picker.birthdayDay')}
          className="w-24"
        >
          <SelectValue placeholder={t('greeting.picker.dayPlaceholder')} />
        </SelectTrigger>
        <SelectContent className="max-h-[min(16rem,var(--radix-select-content-available-height))]">
          {Array.from({ length: dayCount }, (_, i) => String(i + 1)).map(
            (day) => (
              <SelectItem key={day} value={day}>
                {t('greeting.picker.dayOption', { day })}
              </SelectItem>
            ),
          )}
        </SelectContent>
      </Select>
    </div>
  );
}

export function GreetingPicker({ settings, onChange }: GreetingPickerProps) {
  const { t } = useI18n();
  const value = settings ?? DEFAULT_GREETING_SETTINGS;
  const [customResetVersion, setCustomResetVersion] = useState(0);
  const enabledId = useId();
  const modeLabelId = useId();
  const customId = useId();
  const nicknameId = useId();
  const timeOfDayId = useId();
  const newYearId = useId();
  const birthdayMonthId = useId();

  const update = (patch: Partial<GreetingSettings>) => {
    onChange({ ...value, ...patch });
  };

  return (
    <section className="space-y-6" aria-label={t('greeting.picker.section')}>
      <div className="settings-group">
        <div className="settings-group-row flex items-center justify-between gap-4">
          <div className="space-y-0.5">
            <Label htmlFor={enabledId}>{t('greeting.picker.show')}</Label>
            <p className="type-meta text-muted-foreground">
              {t('greeting.picker.showDescription')}
            </p>
          </div>
          <Switch
            id={enabledId}
            checked={value.enabled}
            onCheckedChange={(checked) => update({ enabled: checked })}
          />
        </div>

        <div
          hidden={!value.enabled}
          inert={!value.enabled}
          className={value.enabled ? 'border-t border-border' : 'hidden'}
        >
          <div className="settings-group-row space-y-3">
            <p id={modeLabelId} className="type-label">
              {t('greeting.picker.mode')}
            </p>
            <ToggleGroup
              type="single"
              spacing={0}
              value={value.mode}
              aria-labelledby={modeLabelId}
              className="appearance-segments"
              onValueChange={(next) => {
                if (next === 'daily' || next === 'custom')
                  update({ mode: next });
              }}
            >
              <ToggleGroupItem value="daily">
                {t('greeting.picker.daily')}
              </ToggleGroupItem>
              <ToggleGroupItem value="custom">
                {t('greeting.picker.custom')}
              </ToggleGroupItem>
            </ToggleGroup>
          </div>

          <div
            hidden={value.mode !== 'daily'}
            inert={value.mode !== 'daily'}
            className={
              value.mode === 'daily'
                ? 'settings-group-row space-y-2.5 border-t border-border'
                : 'hidden'
            }
          >
            <p className="type-meta text-muted-foreground">
              {t('greeting.picker.currentDaily')}
            </p>
            <ul className="flex flex-wrap gap-1.5">
              {DAILY_GREETINGS.map((_, index) => {
                const text = t(`greeting.daily.${index}` as MessageKey);
                return (
                  <li
                    key={text}
                    className="rounded-md border border-border/80 bg-background/60 px-2.5 py-1 type-meta text-muted-foreground"
                  >
                    {text}
                  </li>
                );
              })}
            </ul>
          </div>

          <div
            hidden={value.mode !== 'custom'}
            inert={value.mode !== 'custom'}
            className={
              value.mode === 'custom'
                ? 'settings-group-row border-t border-border'
                : 'hidden'
            }
          >
            <DraftField
              id={customId}
              label={t('greeting.picker.customLabel')}
              value={value.customText}
              resetVersion={customResetVersion}
              onCommit={(customText) => update({ customText })}
              validate={(text) => {
                const result = validateCustomText(text);
                if (result.valid) return result;
                return {
                  valid: false,
                  error: text.trim()
                    ? t('greeting.picker.customMax', {
                        count: MAX_CUSTOM_LENGTH,
                      })
                    : t('greeting.picker.customEmpty'),
                };
              }}
              rightElement={
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setCustomResetVersion((current) => current + 1);
                    update({
                      customText: DEFAULT_GREETING_SETTINGS.customText,
                    });
                  }}
                >
                  {t('greeting.picker.restore')}
                </Button>
              }
            />
          </div>
        </div>
      </div>

      <div
        hidden={!value.enabled || value.mode !== 'daily'}
        inert={!value.enabled || value.mode !== 'daily'}
        className={
          value.enabled && value.mode === 'daily' ? undefined : 'hidden'
        }
      >
        <div className="settings-section-head">
          <h2 className="type-section-title">
            {t('greeting.picker.accentTitle')}
          </h2>
          <p className="type-body text-muted-foreground">
            {t('greeting.picker.accentDescription')}
          </p>
        </div>
        <div className="settings-group">
          <div className="settings-group-row">
            <DraftField
              id={nicknameId}
              label={t('greeting.picker.nickname')}
              placeholder={t('greeting.picker.nicknamePlaceholder')}
              value={value.nickname}
              onCommit={(nickname) => update({ nickname })}
              validate={(text) => {
                const result = validateNickname(text);
                return result.valid
                  ? result
                  : {
                      valid: false,
                      error: t('greeting.picker.nicknameMax', {
                        count: MAX_NICKNAME_LENGTH,
                      }),
                    };
              }}
            />
          </div>

          <div className="settings-group-row flex items-center justify-between gap-4">
            <div className="space-y-0.5">
              <Label htmlFor={timeOfDayId}>
                {t('greeting.picker.timeOfDay')}
              </Label>
              <p className="type-meta text-muted-foreground">
                {t('greeting.picker.timeOfDayDescription')}
              </p>
            </div>
            <Switch
              id={timeOfDayId}
              checked={value.timeOfDayEnabled}
              onCheckedChange={(checked) =>
                update({ timeOfDayEnabled: checked })
              }
            />
          </div>

          <div className="settings-group-row space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Label htmlFor={birthdayMonthId}>
                {t('greeting.picker.birthday')}
              </Label>
              <BirthdayDraftFields
                active={value.enabled && value.mode === 'daily'}
                birthday={value.birthday}
                onCommit={(birthday) =>
                  update({
                    birthday: birthday
                      ? { ...value.birthday, ...birthday }
                      : null,
                  })
                }
                monthId={birthdayMonthId}
              />
            </div>
            {value.birthday?.month === 2 && value.birthday?.day === 29 && (
              <p className="type-meta text-muted-foreground">
                {t('greeting.picker.leapDay')}
              </p>
            )}
          </div>

          <div className="settings-group-row flex items-center justify-between gap-4">
            <div className="space-y-0.5">
              <Label htmlFor={newYearId}>{t('greeting.picker.holiday')}</Label>
              <p className="type-meta text-muted-foreground">
                {t('greeting.picker.holidayDescription')}
              </p>
            </div>
            <Switch
              id={newYearId}
              checked={value.newYearEnabled}
              onCheckedChange={(checked) => update({ newYearEnabled: checked })}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
