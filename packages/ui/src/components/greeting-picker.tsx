import { useId, useState, type ChangeEvent, type ReactNode } from 'react';
import {
  DEFAULT_GREETING_SETTINGS,
  daysInMonth,
  DAILY_GREETINGS,
  type GreetingSettings,
  type GreetingValidation,
  validateCustomText,
  validateNickname,
} from '@fff/core/greeting';
import { Button } from './button';
import { Input } from './input';
import { Label } from './label';
import { Switch } from './switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './select';

const MONTHS = Array.from({ length: 12 }, (_, i) => `${i + 1}`);
const MAX_DAY = 31;
const UNSET = 'unset';

export interface GreetingPickerProps {
  settings: GreetingSettings | undefined;
  onChange: (settings: GreetingSettings) => void;
}

interface DraftFieldProps {
  id: string;
  label: string;
  placeholder?: string;
  value: string;
  onCommit: (next: string) => void;
  validate: (value: string) => GreetingValidation;
  rightElement?: ReactNode;
  resetVersion?: number;
}

/**
 * A free-form text field whose draft lives in local state. The input keeps
 * its element across renders: external settings updates (another tab, the
 * restore button) replace the draft through the React "adjust state when a
 * prop changes" pattern below, while every own valid commit simply matches
 * the incoming value, so typing never rebuilds the node or drops focus.
 * IME composition is validated only after it ends.
 */
function DraftField({
  id,
  label,
  placeholder,
  value,
  onCommit,
  validate,
  rightElement,
  resetVersion = 0,
}: DraftFieldProps) {
  const [draft, setDraft] = useState({ value, error: null as string | null });
  const [savedValue, setSavedValue] = useState(value);
  const [composing, setComposing] = useState(false);
  const [savedResetVersion, setSavedResetVersion] = useState(resetVersion);

  if (value !== savedValue || resetVersion !== savedResetVersion) {
    // An outside edit replaced this field (restore default or another tab).
    setSavedValue(value);
    setSavedResetVersion(resetVersion);
    setDraft({ value, error: null });
  }

  const commit = (next: string) => {
    const validation = validate(next);
    if (validation.valid) onCommit(next);
    setDraft({
      value: next,
      error: validation.valid ? null : (validation.error ?? null),
    });
  };

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const next = event.target.value;
    // During composition the field mirrors the live composing string; the
    // final validation and save happen once the composition ends.
    if (composing) {
      setDraft({ value: next, error: null });
      return;
    }
    commit(next);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={id}>{label}</Label>
        {rightElement}
      </div>
      <Input
        id={id}
        placeholder={placeholder}
        value={draft.value}
        aria-invalid={draft.error ? 'true' : 'false'}
        aria-describedby={draft.error ? `${id}-error` : undefined}
        onChange={handleChange}
        onCompositionStart={() => setComposing(true)}
        onCompositionEnd={(event) => {
          setComposing(false);
          commit(event.currentTarget.value);
        }}
      />
      {draft.error && (
        <p id={`${id}-error`} className="type-body text-destructive">
          {draft.error}
        </p>
      )}
    </div>
  );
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
}: {
  birthday: GreetingSettings['birthday'];
  onCommit: (value: GreetingSettings['birthday']) => void;
  monthId: string;
}) {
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

  const changeMonth = (month: string) => {
    if (month === '') {
      // "未设置" is an explicit clear of both sides.
      const cleared = { ...EMPTY_DRAFT };
      setDraft(cleared);
      save(null);
      return;
    }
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
    if (day === '') {
      setDraft({ ...EMPTY_DRAFT });
      save(null);
      return;
    }
    if (draft.month) save({ month: Number(draft.month), day: Number(day) });
  };

  const dayCount = draft.month ? daysInMonth(Number(draft.month)) : MAX_DAY;

  return (
    <div className="flex items-center gap-2">
      <Select
        value={draft.month || UNSET}
        onValueChange={(next) => changeMonth(next === UNSET ? '' : next)}
      >
        <SelectTrigger id={monthId} aria-label="生日月份" className="w-24">
          <SelectValue />
        </SelectTrigger>
        <SelectContent
          position="popper"
          align="start"
          collisionPadding={8}
          className="min-w-[var(--radix-select-trigger-width)] max-h-[min(16rem,var(--radix-select-content-available-height))]"
        >
          <SelectItem value={UNSET}>未设置</SelectItem>
          {MONTHS.map((month) => (
            <SelectItem key={month} value={month}>
              {month} 月
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select
        value={draft.day || UNSET}
        onValueChange={(next) => changeDay(next === UNSET ? '' : next)}
      >
        <SelectTrigger aria-label="生日日期" className="w-20">
          <SelectValue />
        </SelectTrigger>
        <SelectContent
          position="popper"
          align="start"
          collisionPadding={8}
          className="min-w-[var(--radix-select-trigger-width)] max-h-[min(16rem,var(--radix-select-content-available-height))]"
        >
          <SelectItem value={UNSET}>-</SelectItem>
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
  const modeDailyId = useId();
  const modeCustomId = useId();
  const customId = useId();
  const nicknameId = useId();
  const dateId = useId();
  const timeOfDayId = useId();
  const newYearId = useId();
  const birthdayMonthId = useId();

  const update = (patch: Partial<GreetingSettings>) => {
    onChange({ ...value, ...patch });
  };

  return (
    <section className="space-y-6" aria-label="欢迎语">
      <div className="space-y-2">
        <h2 className="type-section-title">欢迎语</h2>
        <p className="type-body text-muted-foreground">
          自定义首页问候与日期显示。
        </p>
      </div>

      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <Label htmlFor={enabledId}>显示欢迎语</Label>
          <p className="type-body text-muted-foreground">
            关闭后日期一并隐藏，搜索岛布局保持不变。
          </p>
        </div>
        <Switch
          id={enabledId}
          checked={value.enabled}
          onCheckedChange={(checked) => update({ enabled: checked })}
        />
      </div>

      {value.enabled && (
        <>
          <fieldset className="space-y-3">
            <legend className="type-label">模式</legend>
            <div className="flex flex-col gap-3">
              <label className="flex items-center gap-3">
                <input
                  id={modeDailyId}
                  type="radio"
                  name="greeting-mode"
                  className="size-4"
                  checked={value.mode === 'daily'}
                  onChange={() => update({ mode: 'daily' })}
                />
                <span className="type-body">每日文案</span>
              </label>
              <label className="flex items-center gap-3">
                <input
                  id={modeCustomId}
                  type="radio"
                  name="greeting-mode"
                  className="size-4"
                  checked={value.mode === 'custom'}
                  onChange={() => update({ mode: 'custom' })}
                />
                <span className="type-body">固定自定义</span>
              </label>
            </div>
          </fieldset>

          {value.mode === 'daily' ? (
            <div className="space-y-3">
              <p className="type-body text-muted-foreground">
                当前每日文案库：
              </p>
              <ul className="list-inside list-disc space-y-1 type-body text-muted-foreground">
                {DAILY_GREETINGS.map((text) => (
                  <li key={text}>{text}</li>
                ))}
              </ul>
            </div>
          ) : (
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
                  恢复默认
                </Button>
              }
            />
          )}

          <DraftField
            id={nicknameId}
            label="昵称（可选）"
            placeholder="例如：小鱼"
            value={value.nickname}
            onCommit={(nickname) => update({ nickname })}
            validate={validateNickname}
          />

          <div className="space-y-3">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <Label htmlFor={timeOfDayId}>时段问候</Label>
                <p className="type-body text-muted-foreground">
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

            <div className="space-y-2">
              <Label htmlFor={birthdayMonthId}>生日</Label>
              <BirthdayDraftFields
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
              <p className="type-body text-muted-foreground">
                生日当天会优先显示生日问候。闰日生日在非闰年按 2 月 28 日显示。
              </p>
            </div>

            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <Label htmlFor={newYearId}>元旦问候</Label>
                <p className="type-body text-muted-foreground">
                  1 月 1 日显示“新年好。”
                </p>
              </div>
              <Switch
                id={newYearId}
                checked={value.newYearEnabled}
                onCheckedChange={(checked) =>
                  update({ newYearEnabled: checked })
                }
              />
            </div>
          </div>

          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1">
              <Label htmlFor={dateId}>显示日期</Label>
              <p className="type-body text-muted-foreground">
                在欢迎语下方显示本地月日与星期。
              </p>
            </div>
            <Switch
              id={dateId}
              checked={value.showDate}
              onCheckedChange={(checked) => update({ showDate: checked })}
            />
          </div>
        </>
      )}
    </section>
  );
}
