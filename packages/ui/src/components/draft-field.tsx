import { useState, type ChangeEvent, type ReactNode } from 'react';
import { Input } from './input';
import { Label } from './label';

interface DraftFieldProps {
  id: string;
  label: string;
  placeholder?: string;
  value: string;
  onCommit: (next: string) => void;
  validate: (value: string) => { valid: boolean; error?: string };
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
export function DraftField({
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
          尚未保存：{draft.error}
          {draft.error.endsWith('。') ? '' : '。'}此前有效值继续生效。
        </p>
      )}
    </div>
  );
}
