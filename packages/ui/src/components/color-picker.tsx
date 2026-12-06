import { useEffect, useRef, useState } from 'react';
import { Pipette } from 'lucide-react';
import { normalizeHex } from '@oripel/core/background';
import { useI18n } from '../lib/use-i18n';
import { Button } from './button';
import { Input } from './input';
import { Popover, PopoverContent, PopoverTrigger } from './popover';
import { Slider } from './slider';

type Hsv = { hue: number; saturation: number; value: number };
type ScreenPicker = new () => {
  open(options: { signal: AbortSignal }): Promise<{ sRGBHex: string }>;
};
const presets = [
  '#e5dfd3',
  '#bea998',
  '#bc9ea7',
  '#ada5c2',
  '#92a6bc',
  '#8ca7a1',
  '#a5ac8a',
  '#54616d',
];
const clamp = (value: number) => Math.max(0, Math.min(1, value));

function toHsv(hex: string): Hsv {
  const rgb = Number.parseInt(hex.slice(1), 16);
  const r = (rgb >> 16) / 255;
  const g = ((rgb >> 8) & 255) / 255;
  const b = (rgb & 255) / 255;
  const max = Math.max(r, g, b);
  const delta = max - Math.min(r, g, b);
  const sector = !delta
    ? 0
    : max === r
      ? (g - b) / delta
      : max === g
        ? (b - r) / delta + 2
        : (r - g) / delta + 4;
  return {
    hue: (sector * 60 + 360) % 360,
    saturation: max ? delta / max : 0,
    value: max,
  };
}

function toHex({ hue, saturation, value }: Hsv) {
  return (
    '#' +
    [5, 3, 1]
      .map((offset) => {
        const k = (offset + hue / 60) % 6;
        const channel =
          value * (1 - saturation * Math.max(0, Math.min(k, 4 - k, 1)));
        return Math.round(channel * 255)
          .toString(16)
          .padStart(2, '0');
      })
      .join('')
  );
}

interface ColorPickerProps {
  label: string;
  value: string;
  onChange: (hex: string) => void;
}

export function ColorPicker(props: ColorPickerProps) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          aria-label={props.label}
          className="w-12 px-1.5"
        >
          <span
            aria-hidden="true"
            className="h-5 w-full rounded-sm border border-border"
            style={{ backgroundColor: props.value }}
          />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        data-color-picker=""
        aria-label={props.label}
        align="start"
        sideOffset={8}
        className="max-w-[var(--radix-popover-content-available-width)] rounded-xl"
      >
        <ColorControls {...props} />
      </PopoverContent>
    </Popover>
  );
}

function ColorControls({ value, onChange }: ColorPickerProps) {
  const { t } = useI18n();
  const [selection, setSelection] = useState<{ hex: string; hsv: Hsv }>();
  const [draft, setDraft] = useState<string>();
  const [invalid, setInvalid] = useState(false);
  const [sampling, setSampling] = useState(false);
  const request = useRef<AbortController>(null);
  const EyeDropper = (window as Window & { EyeDropper?: ScreenPicker })
    .EyeDropper;
  useEffect(() => () => request.current?.abort(), []);

  // Keep the last hue at black/white and avoid losing precision on each RGB round trip.
  const hsv = selection?.hex === value ? selection.hsv : toHsv(value);
  const hue = Math.round(hsv.hue);
  function apply(next: Hsv) {
    const hex = toHex(next);
    setSelection({ hex, hsv: next });
    setDraft(undefined);
    setInvalid(false);
    onChange(hex);
  }
  function commit() {
    if (draft === undefined) return;
    const text = draft.trim();
    const hex = normalizeHex(text.startsWith('#') ? text : '#' + text);
    if (hex) apply(toHsv(hex));
    else setInvalid(true);
  }
  async function sample() {
    if (!EyeDropper || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setSampling(true);
    try {
      const { sRGBHex } = await new EyeDropper().open({
        signal: controller.signal,
      });
      if (!controller.signal.aborted) {
        const hex = normalizeHex(sRGBHex);
        if (hex) apply(toHsv(hex));
      }
    } catch {
      // Cancelling screen sampling leaves the current color in place.
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setSampling(false);
    }
  }
  function point(node: HTMLButtonElement, x: number, y: number) {
    const bounds = node.getBoundingClientRect();
    apply({
      ...hsv,
      saturation: clamp((x - bounds.left) / bounds.width),
      value: clamp(1 - (y - bounds.top) / bounds.height),
    });
  }
  return (
    <div className="space-y-3">
      <button
        type="button"
        aria-label={t('colorPicker.field')}
        aria-description={t('colorPicker.position', {
          saturation: Math.round(hsv.saturation * 100),
          value: Math.round(hsv.value * 100),
        })}
        className="relative block aspect-[1.75] w-full touch-none cursor-crosshair rounded-md border border-border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        style={{
          background: `linear-gradient(to top, black, transparent), linear-gradient(to right, white, hsl(${hue} 100% 50%))`,
        }}
        onPointerDown={(event) => {
          if (!event.isPrimary || event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          point(event.currentTarget, event.clientX, event.clientY);
        }}
        onPointerMove={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId))
            point(event.currentTarget, event.clientX, event.clientY);
        }}
        onKeyDown={(event) => {
          const delta = event.shiftKey ? 0.1 : 0.01;
          const horizontal =
            Number(event.key === 'ArrowRight') -
            Number(event.key === 'ArrowLeft');
          const vertical =
            Number(event.key === 'ArrowUp') - Number(event.key === 'ArrowDown');
          if (!horizontal && !vertical) return;
          event.preventDefault();
          apply({
            ...hsv,
            saturation: clamp(hsv.saturation + horizontal * delta),
            value: clamp(hsv.value + vertical * delta),
          });
        }}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white ring-1 ring-black/70"
          style={{
            left: `${hsv.saturation * 100}%`,
            top: `${(1 - hsv.value) * 100}%`,
            backgroundColor: value,
          }}
        />
      </button>
      <Slider
        thumbLabel={t('colorPicker.hue')}
        min={0}
        max={360}
        value={[hue]}
        onValueChange={([hue = 0]) => apply({ ...hsv, hue })}
        className="h-5 [&_[data-slot=slider-range]]:hidden [&_[data-slot=slider-track]]:h-2 [&_[data-slot=slider-track]]:bg-[linear-gradient(to_right,red,yellow,lime,cyan,blue,magenta,red)]"
      />
      <form
        className="flex items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          commit();
        }}
      >
        <Input
          aria-label="HEX"
          aria-invalid={invalid || undefined}
          autoComplete="off"
          spellCheck={false}
          className="h-8 min-w-0 font-mono"
          value={draft ?? value.toUpperCase()}
          onChange={(event) => {
            setDraft(event.target.value);
            setInvalid(false);
          }}
          onBlur={commit}
        />
        {EyeDropper && (
          <Button
            type="button"
            size="icon-sm"
            variant="outline"
            aria-label={t('colorPicker.sample')}
            disabled={sampling}
            onClick={() => void sample()}
          >
            <Pipette aria-hidden="true" />
          </Button>
        )}
      </form>
      <div className="flex justify-between gap-1">
        {presets.map((hex) => (
          <Button
            key={hex}
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={hex.toUpperCase()}
            aria-pressed={value === hex}
            className="size-7 rounded-full p-1 aria-pressed:ring-1 aria-pressed:ring-ring"
            onClick={() => apply(toHsv(hex))}
          >
            <span
              aria-hidden="true"
              className="size-full rounded-full border border-border"
              style={{ backgroundColor: hex }}
            />
          </Button>
        ))}
      </div>
    </div>
  );
}
