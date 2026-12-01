import { DEFAULT_GREETING } from './defaults';
import { translate, type AppLanguage, type MessageKey } from './i18n';

export type GreetingMode = 'daily' | 'custom';

export interface GreetingSettings {
  enabled: boolean;
  mode: GreetingMode;
  customText: string;
  /** Legacy v2 field: round-tripped for compatibility; never rendered. */
  showDate: boolean;
  nickname: string;
  timeOfDayEnabled: boolean;
  birthday: { month: number; day: number } | null;
  newYearEnabled: boolean;
}

export const DEFAULT_GREETING_SETTINGS: GreetingSettings = {
  enabled: true,
  mode: 'daily',
  customText: DEFAULT_GREETING,
  showDate: false,
  nickname: '',
  timeOfDayEnabled: true,
  birthday: null,
  newYearEnabled: false,
};

export const DAILY_GREETINGS = [
  '欢迎回来。',
  '今天想做点什么？',
  '新的一页。',
] as const;

const DAILY_GREETING_KEYS = [
  'greeting.daily.0',
  'greeting.daily.1',
  'greeting.daily.2',
] as const satisfies readonly MessageKey[];

const DAILY_NICKNAME_KEYS = [
  'greeting.daily.0.nickname',
  'greeting.daily.1.nickname',
  'greeting.daily.2.nickname',
] as const satisfies readonly MessageKey[];

export const TIME_OF_DAY_GREETINGS = [
  { start: 0, text: '夜深了' },
  { start: 5, text: '早上好' },
  { start: 12, text: '下午好' },
  { start: 18, text: '晚上好' },
] as const;

const TIME_OF_DAY_GREETING_KEYS = [
  { start: 0, key: 'greeting.time.night' },
  { start: 5, key: 'greeting.time.morning' },
  { start: 12, key: 'greeting.time.afternoon' },
  { start: 18, key: 'greeting.time.evening' },
] as const satisfies readonly { start: number; key: MessageKey }[];

export const MAX_NICKNAME_LENGTH = 30;
export const MAX_CUSTOM_LENGTH = 100;

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function asMonth(value: unknown): number | undefined {
  const n = typeof value === 'number' ? value : Number(value);
  if (Number.isInteger(n) && n >= 1 && n <= 12) return n;
  return undefined;
}

/** Days in a month; February always allows 29 so leap-day birthdays exist. */
export function daysInMonth(month: number): number {
  if (month === 2) return 29;
  if ([1, 3, 5, 7, 8, 10, 12].includes(month)) return 31;
  return 30;
}

function asDay(value: unknown, month: number): number | undefined {
  const n = typeof value === 'number' ? value : Number(value);
  if (Number.isInteger(n) && n >= 1 && n <= daysInMonth(month)) return n;
  return undefined;
}

/**
 * Storage/input contract: a saved greeting birthday must be a real calendar
 * day (February 29 allowed for leap-day birthdays). Invalid values fall back
 * to "not set" so saved data and UI controls follow the same rules.
 */
export function validateBirthday(
  month: unknown,
  day: unknown,
): GreetingValidation {
  const value = asMonth(month);
  if (value === undefined) return { valid: false, error: '请选择有效月份' };
  const d = asDay(day, value);
  if (d === undefined) return { valid: false, error: '请选择有效日期' };
  return { valid: true };
}

export interface GreetingValidation {
  valid: boolean;
  error?: string;
}

export function countGraphemes(value: string): number {
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    return Array.from(new Intl.Segmenter().segment(value)).length;
  }
  return Array.from(value).length;
}

export function validateNickname(value: string): GreetingValidation {
  const count = countGraphemes(value);
  if (count > MAX_NICKNAME_LENGTH)
    return { valid: false, error: `昵称最多 ${MAX_NICKNAME_LENGTH} 个字符` };
  return { valid: true };
}

export function validateCustomText(value: string): GreetingValidation {
  const count = countGraphemes(value);
  if (count > MAX_CUSTOM_LENGTH)
    return { valid: false, error: `文案最多 ${MAX_CUSTOM_LENGTH} 个字符` };
  if (value.trim().length === 0) return { valid: false, error: '文案不能为空' };
  return { valid: true };
}

/**
 * Parses the persisted greeting settings. Unknown keys are preserved so an
 * unrelated preference write never drops forward-compatible data. Known
 * values are normalized against the same validity rules the editing UI
 * enforces: impossible birthdays, whitespace-only or oversized custom text
 * and oversized nicknames fall back to their defaults.
 */
export function parseGreetingSettings(value: unknown): GreetingSettings {
  if (!isRecord(value)) return { ...DEFAULT_GREETING_SETTINGS };
  const record = { ...value };
  const mode = record.mode === 'custom' ? 'custom' : 'daily';
  const enabled =
    typeof record.enabled === 'boolean'
      ? record.enabled
      : DEFAULT_GREETING_SETTINGS.enabled;
  const showDate =
    typeof record.showDate === 'boolean'
      ? record.showDate
      : DEFAULT_GREETING_SETTINGS.showDate;
  const timeOfDayEnabled =
    typeof record.timeOfDayEnabled === 'boolean'
      ? record.timeOfDayEnabled
      : DEFAULT_GREETING_SETTINGS.timeOfDayEnabled;
  const newYearEnabled =
    typeof record.newYearEnabled === 'boolean'
      ? record.newYearEnabled
      : DEFAULT_GREETING_SETTINGS.newYearEnabled;
  let customText: string = DEFAULT_GREETING_SETTINGS.customText;
  if (
    typeof record.customText === 'string' &&
    validateCustomText(record.customText).valid
  )
    customText = record.customText;
  let nickname = '';
  if (
    typeof record.nickname === 'string' &&
    validateNickname(record.nickname).valid
  )
    nickname = record.nickname;
  let birthday: { month: number; day: number } | null = null;
  if (isRecord(record.birthday)) {
    const month = asMonth(record.birthday.month);
    if (month !== undefined) {
      const day = asDay(record.birthday.day, month);
      if (day !== undefined) birthday = { ...record.birthday, month, day };
    }
  }
  return {
    ...record,
    enabled,
    mode,
    customText,
    showDate,
    nickname,
    timeOfDayEnabled,
    birthday,
    newYearEnabled,
  } as GreetingSettings;
}

export interface GreetingState {
  date: string;
  dailyIndex: number;
  accentShown: boolean;
  accentType?: 'birthday' | 'newYear' | 'timeOfDay' | undefined;
}

export function isoDateString(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Date wording follows the resolved interface language, never a fixed locale. */
export function formatGreetingDate(date: Date, language: AppLanguage): string {
  return new Intl.DateTimeFormat(language, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  }).format(date);
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function parseStoredState(value: unknown): GreetingState | null {
  if (!isRecord(value)) return null;
  const { date, dailyIndex, accentShown, accentType } = value as Record<
    string,
    unknown
  >;
  if (
    typeof date !== 'string' ||
    !DATE_PATTERN.test(date) ||
    typeof dailyIndex !== 'number' ||
    !Number.isInteger(dailyIndex) ||
    dailyIndex < 0 ||
    dailyIndex >= DAILY_GREETINGS.length ||
    typeof accentShown !== 'boolean'
  )
    return null;
  if (
    accentType !== undefined &&
    accentType !== 'birthday' &&
    accentType !== 'newYear' &&
    accentType !== 'timeOfDay'
  )
    return null;
  return value as unknown as GreetingState;
}

/** Strictly validates persisted runtime state; malformed records are ignored. */
export function parseGreetingState(value: unknown): GreetingState | null {
  return parseStoredState(value);
}

function dateHash(date: string): number {
  let hash = 0;
  for (let i = 0; i < date.length; i++) {
    hash = (hash << 5) - hash + date.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash);
}

export function pickDailyIndex(
  date: string,
  previousIndex: number | undefined,
): number {
  const base = dateHash(date) % DAILY_GREETINGS.length;
  if (
    previousIndex === undefined ||
    !Number.isInteger(previousIndex) ||
    previousIndex < 0 ||
    previousIndex >= DAILY_GREETINGS.length
  )
    return base;
  if (base !== previousIndex) return base;
  return (base + 1) % DAILY_GREETINGS.length;
}

export function timeOfDayText(
  date: Date,
  language: AppLanguage = 'zh-CN',
): string {
  const hour = date.getHours();
  for (let i = TIME_OF_DAY_GREETING_KEYS.length - 1; i >= 0; i--) {
    const item = TIME_OF_DAY_GREETING_KEYS[i]!;
    if (hour >= item.start) return translate(language, item.key);
  }
  return translate(language, TIME_OF_DAY_GREETING_KEYS[0]!.key);
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function isBirthdayToday(
  birthday: { month: number; day: number } | null,
  date: Date,
): boolean {
  if (!birthday) return false;
  const month = date.getMonth() + 1;
  const day = date.getDate();
  if (birthday.month === month && birthday.day === day) return true;
  // A Feb 29 birthday is observed on Feb 28 in common years.
  if (
    birthday.month === 2 &&
    birthday.day === 29 &&
    month === 2 &&
    day === 28 &&
    !isLeapYear(date.getFullYear())
  )
    return true;
  return false;
}

const CHINESE_LUNAR_FORMAT = (() => {
  try {
    return new Intl.DateTimeFormat('en-US-u-ca-chinese', {
      month: 'numeric',
      day: 'numeric',
    });
  } catch {
    return null;
  }
})();

function chineseLunarMonthDay(
  date: Date,
): { month: number; day: number } | null {
  if (!CHINESE_LUNAR_FORMAT) return null;
  try {
    const parts = CHINESE_LUNAR_FORMAT.formatToParts(date);
    const monthPart = parts.find((part) => part.type === 'month')?.value;
    const dayPart = parts.find((part) => part.type === 'day')?.value;
    // Skip leap months (e.g. "6bis") so lunar holidays only match the regular month.
    if (!monthPart || !dayPart || !/^\d+$/.test(monthPart)) return null;
    const month = Number(monthPart);
    const day = Number(dayPart);
    if (!Number.isInteger(month) || !Number.isInteger(day)) return null;
    return { month, day };
  } catch {
    return null;
  }
}

export function holidayGreetingText(
  date: Date,
  language: AppLanguage = 'zh-CN',
): string | null {
  const solarMonth = date.getMonth() + 1;
  const solarDay = date.getDate();
  if (solarMonth === 1 && solarDay === 1)
    return translate(language, 'greeting.accent.newYear');

  const lunar = chineseLunarMonthDay(date);
  if (solarMonth === 10 && solarDay === 1) {
    if (lunar?.month === 8 && lunar.day === 15)
      return translate(language, 'greeting.accent.doubleFestival');
    return translate(language, 'greeting.accent.nationalDay');
  }
  if (solarMonth === 5 && solarDay === 1)
    return translate(language, 'greeting.accent.laborDay');

  if (lunar) {
    if (lunar.month === 1 && lunar.day === 1)
      return translate(language, 'greeting.accent.springFestival');
    if (lunar.month === 1 && lunar.day === 15)
      return translate(language, 'greeting.accent.lanternFestival');
    if (lunar.month === 5 && lunar.day === 5)
      return translate(language, 'greeting.accent.dragonBoat');
    if (lunar.month === 8 && lunar.day === 15)
      return translate(language, 'greeting.accent.midAutumn');
    const tomorrow = new Date(
      date.getFullYear(),
      date.getMonth(),
      date.getDate() + 1,
      12,
    );
    const nextLunar = chineseLunarMonthDay(tomorrow);
    if (nextLunar?.month === 1 && nextLunar.day === 1)
      return translate(language, 'greeting.accent.newYearsEve');
  }

  return null;
}

export type AccentType = 'birthday' | 'newYear' | 'timeOfDay';

export interface AccentCandidate {
  type: AccentType;
  text: string;
}

export function findAccentCandidate(
  settings: GreetingSettings,
  date: Date,
  language: AppLanguage = 'zh-CN',
): AccentCandidate | null {
  if (!settings.enabled || settings.mode !== 'daily') return null;
  if (isBirthdayToday(settings.birthday, date))
    return {
      type: 'birthday',
      text: translate(language, 'greeting.accent.birthday'),
    };
  if (settings.newYearEnabled) {
    const holiday = holidayGreetingText(date, language);
    if (holiday) return { type: 'newYear', text: holiday };
  }
  if (settings.timeOfDayEnabled)
    return { type: 'timeOfDay', text: timeOfDayText(date, language) };
  return null;
}

export interface ResolvedGreeting {
  text: string;
  enabled: boolean;
}

/**
 * Composes the final text. Bare accents take punctuation after the nickname
 * is inserted ("早上好" + 小鱼 → "早上好，小鱼。"), while plain sentences use
 * their localized nickname template ("欢迎回来。" → "欢迎回来，小鱼。").
 */
function composeAccentText(
  base: string,
  nickname: string,
  language: AppLanguage,
) {
  return translate(
    language,
    nickname ? 'greeting.accent.nickname' : 'greeting.accent.plain',
    { greeting: base, name: nickname },
  );
}

function dailyGreetingText(
  index: number,
  nickname: string,
  language: AppLanguage,
) {
  if (nickname)
    return translate(language, DAILY_NICKNAME_KEYS[index]!, {
      name: nickname,
    });
  return translate(language, DAILY_GREETING_KEYS[index]!);
}

export interface ResolveOptions {
  consumeAccent?: boolean;
  existingState?: GreetingState | null;
  language?: AppLanguage;
}

export function resolveGreeting(
  settings: GreetingSettings,
  date: Date,
  options: ResolveOptions = {},
): {
  greeting: ResolvedGreeting;
  state: GreetingState;
  consumedAccent: boolean;
} {
  const language = options.language ?? 'zh-CN';
  const today = isoDateString(date);
  const previous =
    options.existingState && parseGreetingState(options.existingState);
  // Only an earlier stored day establishes yesterday's sentence avoidance.
  const previousIndex =
    previous && previous.date < today ? previous.dailyIndex : undefined;
  const dailyIndex =
    previous && previous.date === today
      ? previous.dailyIndex
      : pickDailyIndex(today, previousIndex);

  const carryState = (accentShown: boolean): GreetingState => ({
    date: today,
    dailyIndex,
    accentShown,
    ...(previous && previous.date === today && previous.accentType
      ? { accentType: previous.accentType }
      : {}),
  });

  if (!settings.enabled) {
    return {
      greeting: { text: '', enabled: false },
      state: carryState(
        previous?.date === today ? previous.accentShown : false,
      ),
      consumedAccent: false,
    };
  }

  if (settings.mode === 'custom') {
    return {
      greeting: {
        text: settings.customText || DEFAULT_GREETING,
        enabled: true,
      },
      state: carryState(
        previous?.date === today ? previous.accentShown : false,
      ),
      consumedAccent: false,
    };
  }

  const accent = findAccentCandidate(settings, date, language);
  const quotaUsed = previous?.date === today ? previous.accentShown : false;

  if (accent && !quotaUsed && options.consumeAccent) {
    const text = composeAccentText(accent.text, settings.nickname, language);
    return {
      greeting: { text, enabled: true },
      state: {
        date: today,
        dailyIndex,
        accentShown: true,
        accentType: accent.type,
      },
      consumedAccent: true,
    };
  }

  return {
    greeting: {
      text: dailyGreetingText(dailyIndex, settings.nickname, language),
      enabled: true,
    },
    state: carryState(quotaUsed),
    consumedAccent: false,
  };
}
