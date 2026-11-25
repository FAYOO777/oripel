import {
  parseLayoutPreferences,
  type LayoutPreferences,
  type WidthPreset,
} from '@oripel/core/preferences';
import { ToggleGroup, ToggleGroupItem } from './toggle-group';

const PRESETS: { id: WidthPreset; label: string }[] = [
  { id: 'compact', label: '紧凑' },
  { id: 'standard', label: '标准' },
  { id: 'spacious', label: '宽敞' },
];
const GROUPS = [
  {
    key: 'navigationWidth',
    title: '导航岛宽度',
    description: '调整首页左侧导航区域的宽度。',
  },
  {
    key: 'searchWidth',
    title: '搜索岛宽度',
    description: '调整首页搜索区域的宽度。',
  },
] as const;

export function LayoutPicker({
  layout,
  onChange,
}: {
  layout: LayoutPreferences | undefined;
  onChange: (patch: Partial<LayoutPreferences>) => void;
}) {
  const value = parseLayoutPreferences(layout);
  return (
    <section aria-label="布局">
      <div className="settings-section-head">
        <h2 className="type-section-title">布局</h2>
      </div>
      <div className="settings-group">
        {GROUPS.map(({ key, title, description }) => (
          <section
            key={key}
            aria-label={title}
            className="settings-group-row space-y-3"
          >
            <div className="space-y-0.5">
              <h3 className="type-label">{title}</h3>
              <p className="type-meta text-muted-foreground">{description}</p>
            </div>
            <ToggleGroup
              type="single"
              spacing={0}
              value={value[key]}
              onValueChange={(next) => {
                const preset = PRESETS.find(({ id }) => id === next);
                if (preset) onChange({ [key]: preset.id });
              }}
              aria-label={title}
              className="appearance-segments"
            >
              {PRESETS.map(({ id, label }) => (
                <ToggleGroupItem key={id} value={id} aria-label={label}>
                  <span>{label}</span>
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </section>
        ))}
      </div>
    </section>
  );
}
