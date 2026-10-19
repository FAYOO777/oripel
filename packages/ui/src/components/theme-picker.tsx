import { Monitor, Moon, Sun } from 'lucide-react';
import type { ThemeMode } from '@fff/core/theme';
import { ToggleGroup, ToggleGroupItem } from './toggle-group';
import { SelectionCheck } from './selection-check';

const MODES = [
  { id: 'dark', label: '深色', icon: Moon },
  { id: 'light', label: '浅色', icon: Sun },
  { id: 'system', label: '跟随系统', icon: Monitor },
] as const;

export function ThemePicker({
  mode,
  onChange,
}: {
  mode: ThemeMode;
  onChange: (mode: ThemeMode) => void;
}) {
  return (
    <section className="max-w-md space-y-5" aria-label="界面主题">
      <div>
        <h2 className="text-sm font-medium">主题</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          选择界面配色，立即生效。
        </p>
      </div>
      <ToggleGroup
        type="single"
        variant="outline"
        spacing={2}
        orientation="vertical"
        value={mode}
        onValueChange={(value) => {
          if (value) onChange(value as ThemeMode);
        }}
        className="w-full flex-col items-stretch"
        aria-label="主题模式"
      >
        {MODES.map(({ id, label, icon: Icon }) => (
          <ToggleGroupItem
            key={id}
            value={id}
            data-theme-option={id}
            aria-label={label}
            className="theme-option justify-start"
          >
            <Icon aria-hidden="true" />
            {label}
            {mode === id && (
              <SelectionCheck tone="theme" className="ml-auto shrink-0" />
            )}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </section>
  );
}
