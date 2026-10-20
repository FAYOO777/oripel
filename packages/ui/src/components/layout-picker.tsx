import {
  parseLayoutPreferences,
  type LayoutPreferences,
  type WidthPreset,
} from '@fff/core/preferences';
import { ToggleGroup, ToggleGroupItem } from './toggle-group';
import { SelectionCheck } from './selection-check';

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
    <div className="max-w-md space-y-8">
      {GROUPS.map(({ key, title, description }) => (
        <section key={key} aria-label={title} className="space-y-5">
          <div>
            <h2 className="text-sm font-medium">{title}</h2>
            <p className="mt-2 text-sm text-muted-foreground">{description}</p>
          </div>
          <ToggleGroup
            type="single"
            variant="outline"
            spacing={2}
            value={value[key]}
            onValueChange={(next) => {
              if (next) onChange({ [key]: next as WidthPreset });
            }}
            aria-label={title}
            className="w-full"
          >
            {PRESETS.map(({ id, label }) => (
              <ToggleGroupItem
                key={id}
                value={id}
                aria-label={label}
                className="theme-option min-w-0 flex-1 justify-center px-2"
              >
                {label}
                <SelectionCheck
                  tone="theme"
                  className={
                    value[key] === id ? 'shrink-0' : 'invisible shrink-0'
                  }
                />
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </section>
      ))}
    </div>
  );
}
