import {
  parseLayoutPreferences,
  type LayoutPreferences,
  type WidthPreset,
} from '@fff/core/preferences';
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
    <section aria-label="布局" className="space-y-5">
      <h2 className="text-sm font-semibold">布局</h2>
      <div className="space-y-8">
        {GROUPS.map(({ key, title, description }) => (
          <section key={key} aria-label={title} className="space-y-5">
            <div>
              <h3 className="text-sm font-semibold">{title}</h3>
              <p className="mt-2 text-sm text-muted-foreground">
                {description}
              </p>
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
