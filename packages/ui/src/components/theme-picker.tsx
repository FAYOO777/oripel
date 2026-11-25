import type { ThemeMode } from '@oripel/core/theme';
import { ToggleGroup, ToggleGroupItem } from './toggle-group';

const MODES = [
  { id: 'dark', label: '深色' },
  { id: 'light', label: '浅色' },
  { id: 'system', label: '跟随系统' },
] as const;

export function ThemePicker({
  mode,
  onChange,
}: {
  mode: ThemeMode;
  onChange: (mode: ThemeMode) => void;
}) {
  return (
    <section aria-label="界面主题">
      <div className="settings-section-head">
        <h2 className="type-section-title">主题</h2>
        <p className="type-body text-muted-foreground">
          选择界面配色，立即生效。
        </p>
      </div>
      <div className="settings-group">
        <div className="settings-group-row">
          <ToggleGroup
            type="single"
            spacing={0}
            value={mode}
            onValueChange={(value) => {
              const selected = MODES.find(({ id }) => id === value);
              if (selected) onChange(selected.id);
            }}
            className="appearance-segments"
            aria-label="主题模式"
          >
            {MODES.map(({ id, label }) => (
              <ToggleGroupItem
                key={id}
                value={id}
                data-theme-option={id}
                aria-label={label}
              >
                <span>{label}</span>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      </div>
    </section>
  );
}
