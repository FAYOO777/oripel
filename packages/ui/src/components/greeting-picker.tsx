import { useId, useState } from 'react';
import { DraftField } from './draft-field';
import {
  DEFAULT_GREETING_SETTINGS,
  daysInMonth,
  DAILY_GREETINGS,
  type GreetingSettings,
  validateCustomText,
  validateNickname,
} from '@oripel/core/greeting';
import { Button } from './button';
import { Label } from './label';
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
          清除
        </Button>
      )}
      <Select
        open={active && monthOpen}
        onOpenChange={setMonthOpen}
        value={draft.month}
        onValueChange={changeMonth}
      >
        <SelectTrigger id={monthId} aria-label="生日月份" className="w-24">
          <SelectValue placeholder="月份" />
        </SelectTrigger>
        <SelectContent
          position="popper"
          align="start"
          collisionPadding={8}
          className="min-w-[var(--radix-select-trigger-width)] max-h-[min(16rem,var(--radix-select-content-available-height))]"
        >
          {MONTHS.map((month) => (
            <SelectItem key={month} value={month}>
              {month} 月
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
        <SelectTrigger aria-label="生日日期" className="w-24">
          <SelectValue placeholder="日期" />
        </SelectTrigger>
        <SelectContent
          position="popper"
          align="start"
          collisionPadding={8}
          className="min-w-[var(--radix-select-trigger-width)] max-h-[min(16rem,var(--radix-select-content-available-height))]"
        >
          {Array.from({ length: dayCount }, (_, i) => String(i + 1)).map(
            (day) => (
              <SelectItem key={day} value={day}>
                {day} 日
              </SelectItem>
            ),
          )}
        </SelectContent>
      </Select>
    </div>
  );
}

export function GreetingPicker({ settings, onChange }: GreetingPickerProps) {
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
    <section className="space-y-6" aria-label="欢迎语">
      <div className="settings-group">
        <div className="settings-group-row flex items-center justify-between gap-4">
          <div className="space-y-0.5">
            <Label htmlFor={enabledId}>显示欢迎语</Label>
            <p className="type-meta text-muted-foreground">
              关闭后保留欢迎语占位，搜索岛布局保持不变。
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
              模式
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
              <ToggleGroupItem value="daily">每日文案</ToggleGroupItem>
              <ToggleGroupItem value="custom">固定自定义</ToggleGroupItem>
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
            <p className="type-meta text-muted-foreground">当前每日文案库</p>
            <ul className="flex flex-wrap gap-1.5">
              {DAILY_GREETINGS.map((text) => (
                <li
                  key={text}
                  className="rounded-md border border-border/80 bg-background/60 px-2.5 py-1 type-meta text-muted-foreground"
                >
                  {text}
                </li>
              ))}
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
              label="自定义文案"
              value={value.customText}
              resetVersion={customResetVersion}
              onCommit={(customText) => update({ customText })}
              validate={validateCustomText}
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
                  恢复文案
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
          <h2 className="type-section-title">个性化点缀</h2>
          <p className="type-body text-muted-foreground">
            昵称、时段与节日问候会在日常文案中克制点缀。
          </p>
        </div>
        <div className="settings-group">
          <div className="settings-group-row">
            <DraftField
              id={nicknameId}
              label="昵称（可选）"
              placeholder="例如：小鱼"
              value={value.nickname}
              onCommit={(nickname) => update({ nickname })}
              validate={validateNickname}
            />
          </div>

          <div className="settings-group-row flex items-center justify-between gap-4">
            <div className="space-y-0.5">
              <Label htmlFor={timeOfDayId}>时段问候</Label>
              <p className="type-meta text-muted-foreground">
                根据设备时间显示早上好、下午好等问候。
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
              <Label htmlFor={birthdayMonthId}>生日</Label>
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
                非闰年将按 2 月 28 日问候。
              </p>
            )}
          </div>

          <div className="settings-group-row flex items-center justify-between gap-4">
            <div className="space-y-0.5">
              <Label htmlFor={newYearId}>节日问候</Label>
              <p className="type-meta text-muted-foreground">
                在元旦、春节、中秋等主要节日显示节日问候。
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
