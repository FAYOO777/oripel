export const MAX_AI_HABITS = 15;
export const MAX_AI_HABIT_LENGTH = 40;

const privateDetail =
  /[\p{Cc}@]|:\/\/|(?:^|[^\p{L}\p{N}])(?:www\.|(?:[a-z0-9-]+\.)+[a-z]{2,}\b)|\b(?:sk|ghp|pat|xox[baprs])[-_][a-z0-9_-]+\b|\b[a-z0-9_-]{24,}\b|\b(?:(?:10|127)\.\d{1,3}|192\.168|172\.(?:1[6-9]|2\d|3[01]))(?:\.\d{1,3}){2}\b|\d{5,}|(?:\d[ .()+-]*){8,}|\b(?:api[ _-]?key|password|passcode|secret|bearer|token|email|phone number|home address|my name|passport)\b|密[钥码]|口令|令牌|邮箱|电话|住址|身份证|姓名|护照|银行卡/iu;
const oneOff =
  /这次|本次|当前任务|只这一次|这[个条]书签|这个网站|今天|明天|\b(?:one[- ]off|just this once|this time|today|tomorrow|this (?:task|site|bookmark)|for now)\b/iu;
const standingPreference =
  /习惯|偏[好爱]|倾向|默认|总是|以后|命名|标题|归类|分类|归档|分组|回复|回答|主题|配色|外观|界面|\b(?:prefer\w*|usually|always|default|naming|titles?|group\w*|categori[sz]\w*|repl(?:y|ies)|responses?|theme|palettes?|appearance)\b/iu;

export function normalizeAiHabit(value: unknown): string | undefined {
  if (typeof value !== 'string' || privateDetail.test(value)) return;
  const text = Array.from(value.trim().replace(/\s+/gu, ' '))
    .slice(0, MAX_AI_HABIT_LENGTH)
    .join('')
    .trimEnd();
  return text || undefined;
}

export function parseLearnedHabit(value: unknown): string | undefined {
  if (typeof value !== 'string' || oneOff.test(value)) return;
  const habit = normalizeAiHabit(value);
  if (habit && standingPreference.test(habit)) return habit;
}

export function normalizeAiHabits(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Map<string, string>();
  for (const item of value) {
    const habit = normalizeAiHabit(item);
    if (!habit) continue;
    const key = habit.toLowerCase();
    if (!seen.has(key)) seen.set(key, habit);
  }
  return [...seen.values()].slice(-MAX_AI_HABITS);
}
