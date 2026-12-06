import { useEffect, useRef, useState } from 'react';
import { MAX_AI_HABITS, normalizeAiHabit } from '@oripel/core/ai-habits';
import type { MessageKey } from '@oripel/core/i18n';
import {
  equalPreferenceValues,
  readPreferences,
  updatePreferences,
  usePreferencesSelector,
} from '../lib/use-preferences';
import { useI18n } from '../lib/use-i18n';
import { Button } from './button';
import { Input } from './input';
import { Label } from './label';
import { Switch } from './switch';
import { SettingsMarginRow } from './settings-margin-note';

export function AiHabitsSettings({ focusRequest }: { focusRequest: number }) {
  const { t } = useI18n();
  const { autoLearnHabits, habits } = usePreferencesSelector(
    (value) => ({
      autoLearnHabits: value.autoLearnHabits !== false,
      habits: value.habits ?? [],
    }),
    equalPreferenceValues,
  );
  const heading = useRef<HTMLHeadingElement>(null);
  const handled = useRef(0);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<MessageKey | null>(null);
  useEffect(() => {
    if (!focusRequest || handled.current === focusRequest) return;
    handled.current = focusRequest;
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: 'start' });
  }, [focusRequest]);

  function edit(value: string | null) {
    setEditing(value);
    setDraft(value ?? '');
    setError(null);
  }
  function save() {
    const habit = normalizeAiHabit(draft);
    if (!habit) return setError('ai.habits.invalid');
    const current = readPreferences().habits ?? [];
    if (editing === null && current.length >= MAX_AI_HABITS)
      return setError('ai.habits.limit');
    if (
      current.some(
        (item) =>
          item !== editing && item.toLowerCase() === habit.toLowerCase(),
      )
    )
      return setError('ai.habits.duplicate');
    if (editing !== null && !current.includes(editing)) return edit(null);
    updatePreferences({
      habits:
        editing === null
          ? [...current, habit]
          : current.map((item) => (item === editing ? habit : item)),
    });
    edit(null);
  }

  function editor() {
    return (
      <form
        className="flex min-w-0 flex-1 flex-wrap items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <Input
          autoFocus={editing !== null}
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
            setError(null);
          }}
          aria-label={t(
            editing === null ? 'ai.habits.addField' : 'ai.habits.editField',
          )}
          placeholder={t('ai.habits.placeholder')}
          className="min-w-0 flex-1"
        />
        <Button
          size="sm"
          variant="outline"
          type="submit"
          disabled={!draft.trim()}
        >
          {t(editing === null ? 'common.add' : 'common.save')}
        </Button>
        {editing !== null && (
          <Button
            size="sm"
            variant="ghost"
            type="button"
            onClick={() => edit(null)}
          >
            {t('common.cancel')}
          </Button>
        )}
        {error && (
          <p role="alert" className="basis-full type-meta text-destructive">
            {t(error)}
          </p>
        )}
      </form>
    );
  }

  return (
    <SettingsMarginRow note={<p>{t('ai.habits.marginNote')}</p>}>
      <section aria-labelledby="ai-habits-title">
        <div className="settings-section-head">
          <h2
            ref={heading}
            tabIndex={-1}
            id="ai-habits-title"
            className="type-section-title"
          >
            {t('ai.habits.title')}
          </h2>
        </div>
        <div className="settings-group">
          <div className="settings-group-row flex items-center justify-between gap-4">
            <Label htmlFor="ai-auto-learn-habits">{t('ai.habits.auto')}</Label>
            <Switch
              id="ai-auto-learn-habits"
              checked={autoLearnHabits}
              onCheckedChange={(value) =>
                updatePreferences({ autoLearnHabits: value })
              }
            />
          </div>
          {habits.length > 0 && (
            <ul>
              {habits.map((habit) => (
                <li
                  key={habit}
                  className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-t border-border px-4 py-2"
                >
                  {editing === habit ? (
                    editor()
                  ) : (
                    <>
                      <span className="min-w-0 flex-1 type-body [overflow-wrap:anywhere]">
                        {habit}
                      </span>
                      <div className="flex items-center">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => edit(habit)}
                        >
                          {t('common.edit')}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            updatePreferences(({ habits }) => ({
                              habits: (habits ?? []).filter(
                                (item) => item !== habit,
                              ),
                            }))
                          }
                        >
                          {t('common.delete')}
                        </Button>
                      </div>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap items-start gap-2 border-t border-border px-4 py-3">
            {editing === null && editor()}
            {habits.length > 0 && (
              <Button
                size="sm"
                variant="ghost"
                className="ml-auto"
                onClick={() => {
                  updatePreferences({ habits: [] });
                  edit(null);
                }}
              >
                {t('ai.habits.clear')}
              </Button>
            )}
          </div>
        </div>
      </section>
    </SettingsMarginRow>
  );
}
