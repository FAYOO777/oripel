import { useId } from 'react';
import {
  CARD_RADIUS_MAX,
  CARD_RADIUS_MIN,
  DEFAULT_CARD_RADIUS,
  parseLayoutPreferences,
  type AiIslandSize,
  type LayoutPreferences,
  type WidthPreset,
} from '@oripel/core/preferences';
import { Button } from './button';
import { Slider } from './slider';
import { Switch } from './switch';
import { ToggleGroup, ToggleGroupItem } from './toggle-group';

const PRESETS: { id: WidthPreset; label: string }[] = [
  { id: 'compact', label: '紧凑' },
  { id: 'standard', label: '标准' },
  { id: 'spacious', label: '宽敞' },
];
const AI_SIZE_PRESETS: { id: AiIslandSize; label: string }[] = [
  { id: 'medium', label: '中' },
  { id: 'large', label: '大' },
  { id: 'max', label: '最大' },
];
const GROUPS = [
  {
    key: 'navigationWidth',
    title: '导航岛宽度',
    description: '调整首页导航区域的宽度。',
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
  const mirrorId = useId();
  const mirrorDescriptionId = `${mirrorId}-description`;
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
        <section
          aria-label="Pel 岛大小"
          className="settings-group-row space-y-3"
        >
          <div className="space-y-0.5">
            <h3 className="type-label">Pel 岛大小</h3>
            <p className="type-meta text-muted-foreground">
              调整 Pel 对话窗口的显示尺寸。
            </p>
          </div>
          <ToggleGroup
            type="single"
            spacing={0}
            value={value.aiSize}
            onValueChange={(next) => {
              const preset = AI_SIZE_PRESETS.find(({ id }) => id === next);
              if (preset) onChange({ aiSize: preset.id });
            }}
            aria-label="Pel 岛大小"
            className="appearance-segments"
          >
            {AI_SIZE_PRESETS.map(({ id, label }) => (
              <ToggleGroupItem key={id} value={id} aria-label={label}>
                <span>{label}</span>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </section>
        <section aria-label="卡片圆角" className="settings-group-row space-y-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h3 className="type-label">卡片圆角</h3>
            <span className="ml-auto text-sm text-muted-foreground tabular-nums">
              {value.cardRadius}px
            </span>
            {value.cardRadius !== DEFAULT_CARD_RADIUS && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2"
                onClick={() => onChange({ cardRadius: DEFAULT_CARD_RADIUS })}
              >
                恢复默认
              </Button>
            )}
          </div>
          <Slider
            thumbLabel="卡片圆角"
            min={CARD_RADIUS_MIN}
            max={CARD_RADIUS_MAX}
            step={1}
            value={[value.cardRadius]}
            className="min-h-6"
            onValueChange={([cardRadius]) => {
              if (cardRadius !== undefined) onChange({ cardRadius });
            }}
          />
        </section>
        <section aria-label="导航岛位置" className="settings-group-row">
          <h3 className="type-label">导航岛位置</h3>
          <ToggleGroup
            type="single"
            spacing={0}
            value={value.navigationSide}
            onValueChange={(navigationSide) => {
              if (navigationSide === 'left' || navigationSide === 'right')
                onChange({ navigationSide });
            }}
            aria-label="导航岛位置"
            className="appearance-segments mt-3"
          >
            <ToggleGroupItem value="left">左侧</ToggleGroupItem>
            <ToggleGroupItem value="right">右侧</ToggleGroupItem>
          </ToggleGroup>
          <div
            className="layout-mirror-reveal"
            data-open={value.navigationSide === 'right'}
            aria-hidden={value.navigationSide !== 'right' || undefined}
            inert={value.navigationSide !== 'right'}
          >
            <div className="min-h-0 overflow-hidden">
              <div className="flex items-start justify-between gap-3 pt-3">
                <div className="min-w-0 space-y-0.5">
                  <label htmlFor={mirrorId} className="type-label">
                    同步镜像底部按钮与设置预览
                  </label>
                  <p
                    id={mirrorDescriptionId}
                    className="type-meta text-muted-foreground"
                  >
                    开启后，宽屏设置页改为左预览、右编辑，底部模式按钮顺序同步镜像。
                  </p>
                </div>
                <Switch
                  id={mirrorId}
                  aria-describedby={mirrorDescriptionId}
                  checked={value.mirrorRightLayout}
                  onCheckedChange={(mirrorRightLayout) =>
                    onChange({ mirrorRightLayout })
                  }
                />
              </div>
            </div>
          </div>
        </section>
      </div>
    </section>
  );
}
